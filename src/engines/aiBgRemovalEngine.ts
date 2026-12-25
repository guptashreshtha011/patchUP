export type BgModelTier = 'isnet_quint8' | 'isnet_fp16';

export type AiProgressStage = 'checking' | 'downloading' | 'loading' | 'isolating' | 'finalizing';

export interface AiProgressEvent {
  stage: AiProgressStage;
  percent: number;
  label: string;
}

export interface CachedModelInfo {
  cached: boolean;
  sizeBytes: number;
  fileCount: number;
}

export interface AiSegmentationResult {
  /** Working resolution RGB source pixels (max 1280px longest side) */
  workWidth: number;
  workHeight: number;
  sourceImageData: ImageData;
  /** Raw AI foreground alpha mask (0..255), length = workWidth * workHeight */
  rawAlpha: Uint8Array;
  /** Original image natural dimensions */
  naturalWidth: number;
  naturalHeight: number;
  /** Whether the model weights came straight from local offline cache */
  usedOfflineCache: boolean;
  model: BgModelTier;
}

export interface RefineMaskOptions {
  /** Edge feather/smooth radius in pixels (0..12) */
  feather: number;
  /** Optional subtle edge tightening / threshold shift (-50..50) */
  edgeShift: number;
  /**
   * Optional user manual brush override layer (length = width * height):
   *   0 = untouched (use AI alpha)
   *   1 = force erased (alpha 0)
   *   2 = force restored (alpha 255)
   *   Values in 1..127 interpolate erase, 128..255 interpolate restore.
   * Simpler format used here: Int8Array where:
   *   0 = untouched
   *   -127..-1 = erase strength (at -127 => alpha 0)
   *   1..127 = restore strength (at 127 => alpha 255)
   */
  brushMask?: Int8Array | null;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const IMGLY_VERSION = '1.7.0';
const IMGLY_PUBLIC_PATH = `https://staticimgly.com/@imgly/background-removal-data/${IMGLY_VERSION}/dist/`;
const CACHE_NAME = 'patchup-bg-removal-v1';
const IDB_NAME = 'patchup-bg-ai-cache';
const IDB_STORE = 'assets';
const MODEL_META_KEY = 'patchup_bg_ai_models_v1';

function readCachedModelFlags(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(MODEL_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function markModelCached(model: BgModelTier): void {
  try {
    const flags = readCachedModelFlags();
    flags[model] = true;
    localStorage.setItem(MODEL_META_KEY, JSON.stringify(flags));
  } catch {
    // ignore storage quota issues
  }
}

function clearCachedModelFlags(): void {
  try {
    localStorage.removeItem(MODEL_META_KEY);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Persistent Offline Cache (Cache API with IndexedDB fallback)
// ---------------------------------------------------------------------------

function canUseCacheApi(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result as { bytes: ArrayBuffer; contentType: string } | undefined;
        resolve(val ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

async function idbPut(key: string, bytes: ArrayBuffer, contentType: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ bytes, contentType }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

async function idbStats(): Promise<{ sizeBytes: number; count: number }> {
  const db = await openIdb();
  if (!db) return { sizeBytes: 0, count: 0 };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as Array<{ bytes?: ArrayBuffer }> | undefined) ?? [];
        const sizeBytes = items.reduce((sum, item) => sum + (item.bytes?.byteLength ?? 0), 0);
        resolve({ sizeBytes, count: items.length });
      };
      req.onerror = () => resolve({ sizeBytes: 0, count: 0 });
    } catch {
      resolve({ sizeBytes: 0, count: 0 });
    } finally {
      db.close();
    }
  });
}

async function idbClear(): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

async function readCachedAsset(url: string): Promise<Response | null> {
  if (canUseCacheApi()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) return hit;
    } catch {
      // Fall through to IndexedDB
    }
  }
  const idbHit = await idbGet(url);
  if (idbHit) {
    return new Response(idbHit.bytes, {
      status: 200,
      headers: { 'Content-Type': idbHit.contentType || 'application/octet-stream' },
    });
  }
  return null;
}

async function writeCachedAsset(url: string, response: Response): Promise<void> {
  const contentType = response.headers.get('Content-Type') || 'application/octet-stream';
  if (canUseCacheApi()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(url, response.clone());
      return;
    } catch {
      // Fall through to IndexedDB if Cache API is unavailable or denied
    }
  }
  try {
    const bytes = await response.clone().arrayBuffer();
    await idbPut(url, bytes, contentType);
  } catch {
    // Best-effort offline cache
  }
}

export async function getCachedModelInfo(model: BgModelTier = 'isnet_quint8'): Promise<CachedModelInfo> {
  const minExpectedBytes = model === 'isnet_fp16' ? 80 * 1024 * 1024 : 40 * 1024 * 1024;
  const flags = readCachedModelFlags();
  let totalBytes = 0;
  let count = 0;

  if (canUseCacheApi()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const keys = await cache.keys();
      const matching = keys.filter((req) => req.url.startsWith(IMGLY_PUBLIC_PATH));
      count = matching.length;
      for (const req of matching) {
        const res = await cache.match(req);
        if (!res) continue;
        const lenHeader = res.headers.get('Content-Length');
        if (lenHeader) {
          totalBytes += Number(lenHeader) || 0;
        } else {
          const blob = await res.clone().blob();
          totalBytes += blob.size;
        }
      }
      if (count > 0) {
        const cached = Boolean(flags[model]) && totalBytes >= minExpectedBytes;
        return { cached, sizeBytes: totalBytes, fileCount: count };
      }
    } catch {
      // Fall through to IndexedDB
    }
  }

  const stats = await idbStats();
  return {
    cached: Boolean(flags[model]) && stats.sizeBytes >= minExpectedBytes,
    sizeBytes: stats.sizeBytes,
    fileCount: stats.count,
  };
}

export async function clearBgModelCache(): Promise<void> {
  clearCachedModelFlags();
  if (canUseCacheApi()) {
    try {
      await caches.delete(CACHE_NAME);
    } catch {
      // ignore
    }
  }
  await idbClear();
}

// Reference-counted fetch interceptor strictly scoped to IMGLY_PUBLIC_PATH
let activeInterceptCount = 0;
let originalFetchRef: typeof globalThis.fetch | null = null;
let anyCacheMissInCurrentRun = false;

async function withOfflineModelCache<T>(fn: () => Promise<T>): Promise<{ result: T; cacheMiss: boolean }> {
  if (activeInterceptCount === 0) {
    originalFetchRef = globalThis.fetch.bind(globalThis);
    anyCacheMissInCurrentRun = false;
    const baseFetch = originalFetchRef;

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith(IMGLY_PUBLIC_PATH)) {
        return baseFetch(input, init);
      }

      const cached = await readCachedAsset(url);
      if (cached) {
        return cached;
      }

      anyCacheMissInCurrentRun = true;
      const networkRes = await baseFetch(input, init);
      if (networkRes.ok) {
        await writeCachedAsset(url, networkRes);
      }
      return networkRes;
    };
  }

  activeInterceptCount += 1;
  try {
    const result = await fn();
    return { result, cacheMiss: anyCacheMissInCurrentRun };
  } finally {
    activeInterceptCount -= 1;
    if (activeInterceptCount === 0 && originalFetchRef) {
      globalThis.fetch = originalFetchRef;
      originalFetchRef = null;
    }
  }
}

// ---------------------------------------------------------------------------
// Image Scaling & Decoding Helpers
// ---------------------------------------------------------------------------

function decodeFileToImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode this image.'));
    };
    img.src = url;
  });
}

function drawScaled(img: HTMLImageElement, maxSide: number): { canvas: HTMLCanvasElement; width: number; height: number } {
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType = 'image/png', quality = 0.96): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image buffer.'))),
      mimeType,
      quality
    );
  });
}

// ---------------------------------------------------------------------------
// Main AI Subject Segmentation Entry Point
// ---------------------------------------------------------------------------

export async function runAiSubjectSegmentation(
  file: File,
  options: {
    model?: BgModelTier;
    /** Max longest side sent into the AI model / working canvas (default 1024px for WebView safety) */
    maxInferenceDim?: number;
    onProgress?: (event: AiProgressEvent) => void;
  } = {}
): Promise<AiSegmentationResult> {
  const model: BgModelTier = options.model ?? 'isnet_quint8';
  const maxDim = Math.min(1280, Math.max(512, options.maxInferenceDim ?? 1024));
  const emit = options.onProgress;

  emit?.({ stage: 'checking', percent: 5, label: 'Checking offline AI model…' });
  const cacheStatus = await getCachedModelInfo(model);

  if (!cacheStatus.cached && typeof navigator !== 'undefined' && navigator.onLine === false) {
    const sizeHint = model === 'isnet_fp16' ? '~95 MB' : '~54 MB';
    throw new Error(
      `Offline AI model isn't cached yet. Connect to the internet once to download it (${sizeHint}); after that, it runs 100% offline.`
    );
  }

  emit?.({
    stage: cacheStatus.cached ? 'loading' : 'downloading',
    percent: 10,
    label: cacheStatus.cached ? 'Loading AI model from device…' : 'Preparing one-time AI download…',
  });

  // Downscale large phone screenshots/photos before inference to keep WebView memory low
  const originalImg = await decodeFileToImage(file);
  const { canvas: workCanvas, width: workWidth, height: workHeight } = drawScaled(originalImg, maxDim);
  const workCtx = workCanvas.getContext('2d');
  if (!workCtx) throw new Error('Canvas 2D context is unavailable.');
  const sourceImageData = workCtx.getImageData(0, 0, workWidth, workHeight);

  // Send a compact lossless/high-quality blob to the model (avoids multi-MB camera JPEGs)
  const inferenceInput = await canvasToBlob(workCanvas, 'image/png', 1);

  const { removeBackground } = await import('@imgly/background-removal');

  const downloadProgressByKey = new Map<string, { current: number; total: number }>();

  const { result: cutoutBlob, cacheMiss } = await withOfflineModelCache(() =>
    removeBackground(inferenceInput, {
      publicPath: IMGLY_PUBLIC_PATH,
      model,
      device: 'cpu',
      proxyToWorker: false,
      rescale: true,
      output: {
        format: 'image/png',
        quality: 1,
      },
      progress: (key: string, current: number, total: number) => {
        if (!emit) return;
        if (key.startsWith('fetch:')) {
          downloadProgressByKey.set(key, { current, total: Math.max(1, total) });
          let sumCurr = 0;
          let sumTotal = 0;
          for (const entry of downloadProgressByKey.values()) {
            sumCurr += entry.current;
            sumTotal += entry.total;
          }
          const ratio = Math.min(1, sumCurr / Math.max(1, sumTotal));
          const pct = Math.round(10 + ratio * 48);
          const mb = (sumCurr / (1024 * 1024)).toFixed(1);
          const mbTotal = (sumTotal / (1024 * 1024)).toFixed(1);
          emit({
            stage: cacheStatus.cached ? 'loading' : 'downloading',
            percent: pct,
            label: cacheStatus.cached
              ? `Loading AI model… ${pct}%`
              : `Downloading AI model… ${mb} / ${mbTotal} MB`,
          });
        } else if (key === 'compute:decode') {
          emit({ stage: 'loading', percent: 62, label: 'Loading AI model…' });
        } else if (key === 'compute:inference') {
          emit({ stage: 'isolating', percent: 72, label: 'Isolating subject…' });
        } else if (key === 'compute:mask') {
          emit({ stage: 'finalizing', percent: 88, label: 'Refining cutout edges…' });
        } else if (key === 'compute:encode') {
          emit({ stage: 'finalizing', percent: 94, label: 'Preparing preview…' });
        }
      },
    })
  );

  // Extract raw alpha mask from the returned transparent PNG
  const cutoutImg = await decodeFileToImage(cutoutBlob);
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = workWidth;
  maskCanvas.height = workHeight;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) throw new Error('Canvas 2D context is unavailable.');
  maskCtx.drawImage(cutoutImg, 0, 0, workWidth, workHeight);
  const maskRgba = maskCtx.getImageData(0, 0, workWidth, workHeight).data;

  const rawAlpha = new Uint8Array(workWidth * workHeight);
  for (let i = 0; i < rawAlpha.length; i++) {
    rawAlpha[i] = maskRgba[i * 4 + 3];
  }

  markModelCached(model);
  emit?.({ stage: 'finalizing', percent: 100, label: 'Done!' });

  return {
    workWidth,
    workHeight,
    sourceImageData,
    rawAlpha,
    naturalWidth: originalImg.naturalWidth,
    naturalHeight: originalImg.naturalHeight,
    usedOfflineCache: cacheStatus.cached && !cacheMiss,
    model,
  };
}

// ---------------------------------------------------------------------------
// Fast Alpha Mask Refinement, Feathering, Manual Brush & Auto-Crop
// ---------------------------------------------------------------------------

/**
 * Separable horizontal + vertical box blur on a Uint8Array alpha channel.
 * Fast O(W*H) independent of radius via sliding window.
 */
function blurAlpha(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const r = Math.max(0, Math.min(12, Math.round(radius)));
  if (r === 0) return src;

  const tmp = new Uint8Array(width * height);
  const dst = new Uint8Array(width * height);
  const win = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = src[row] * (r + 1);
    for (let x = 1; x <= r; x++) {
      sum += src[row + Math.min(width - 1, x)];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = (sum / win + 0.5) | 0;
      const outIdx = Math.max(0, x - r);
      const inIdx = Math.min(width - 1, x + r + 1);
      sum += src[row + inIdx] - src[row + outIdx];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = tmp[x] * (r + 1);
    for (let y = 1; y <= r; y++) {
      sum += tmp[Math.min(height - 1, y) * width + x];
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = (sum / win + 0.5) | 0;
      const outIdx = Math.max(0, y - r) * width + x;
      const inIdx = Math.min(height - 1, y + r + 1) * width + x;
      sum += tmp[inIdx] - tmp[outIdx];
    }
  }

  return dst;
}

export function buildRefinedAlpha(
  rawAlpha: Uint8Array,
  width: number,
  height: number,
  options: RefineMaskOptions
): Uint8Array {
  const len = rawAlpha.length;
  const combined = new Uint8Array(len);
  const brush = options.brushMask;
  const shift = options.edgeShift; // -50..50 (positive = tighten/erode halos, negative = expand)

  for (let i = 0; i < len; i++) {
    let a = rawAlpha[i];

    // Apply edge shift only on semi-transparent fringe or near edges for crispness
    if (shift !== 0) {
      const shifted = a - shift * 2.2;
      a = shifted < 0 ? 0 : shifted > 255 ? 255 : shifted;
      // Gently boost contrast when tightening so edges stay sharp
      if (shift > 0 && a > 0 && a < 255) {
        const gain = 1 + shift * 0.025;
        const c = (a - 128) * gain + 128;
        a = c < 0 ? 0 : c > 255 ? 255 : c;
      }
    }

    // Apply manual Erase / Restore brush overrides
    if (brush) {
      const b = brush[i];
      if (b < 0) {
        const t = -b / 127;
        a = a * (1 - t);
      } else if (b > 0) {
        const t = b / 127;
        a = a + (255 - a) * t;
      }
    }

    combined[i] = a | 0;
  }

  if (options.feather > 0) {
    // Two quick box blur passes approximate a smooth Gaussian feather
    const pass1 = blurAlpha(combined, width, height, Math.ceil(options.feather * 0.7));
    return options.feather >= 3 ? blurAlpha(pass1, width, height, Math.floor(options.feather * 0.45)) : pass1;
  }

  return combined;
}

export function composeCutoutImageData(
  sourceImageData: ImageData,
  refinedAlpha: Uint8Array
): ImageData {
  const out = new Uint8ClampedArray(sourceImageData.data);
  const len = refinedAlpha.length;
  for (let i = 0; i < len; i++) {
    out[i * 4 + 3] = refinedAlpha[i];
  }
  return new ImageData(out, sourceImageData.width, sourceImageData.height);
}

/**
 * Finds the tight bounding box around pixels whose alpha exceeds `alphaThreshold`.
 */
export function findAlphaBoundingBox(
  alpha: Uint8Array,
  width: number,
  height: number,
  alphaThreshold = 16,
  paddingPx = 6
): BoundingBox | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (alpha[row + x] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = Math.max(0, Math.round(paddingPx));
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const right = Math.min(width - 1, maxX + pad);
  const bottom = Math.min(height - 1, maxY + pad);

  return {
    x,
    y,
    width: Math.max(1, right - x + 1),
    height: Math.max(1, bottom - y + 1),
  };
}

/**
 * Renders the final transparent PNG Blob with optional tight auto-crop.
 */
export async function exportCutoutPng(
  segmentation: AiSegmentationResult,
  options: RefineMaskOptions & { autoCrop: boolean; cropPadding?: number }
): Promise<{ blob: Blob; width: number; height: number; cropped: boolean }> {
  const { workWidth, workHeight, sourceImageData, rawAlpha } = segmentation;
  const refinedAlpha = buildRefinedAlpha(rawAlpha, workWidth, workHeight, options);
  const composed = composeCutoutImageData(sourceImageData, refinedAlpha);

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = workWidth;
  fullCanvas.height = workHeight;
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) throw new Error('Canvas 2D context is unavailable.');
  fullCtx.putImageData(composed, 0, 0);

  let exportCanvas = fullCanvas;
  let cropped = false;

  if (options.autoCrop) {
    const box = findAlphaBoundingBox(
      refinedAlpha,
      workWidth,
      workHeight,
      18,
      options.cropPadding ?? Math.max(8, Math.round(Math.max(workWidth, workHeight) * 0.02))
    );
    if (box) {
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = box.width;
      cropCanvas.height = box.height;
      const cropCtx = cropCanvas.getContext('2d');
      if (cropCtx) {
        cropCtx.drawImage(fullCanvas, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
        exportCanvas = cropCanvas;
        cropped = true;
      }
    }
  }

  const blob = await canvasToBlob(exportCanvas, 'image/png', 1);
  return {
    blob,
    width: exportCanvas.width,
    height: exportCanvas.height,
    cropped,
  };
}
