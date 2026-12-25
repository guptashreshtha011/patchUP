import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { degrees, PDFDocument } from 'pdf-lib';
import type { ToolResult } from '../types/tool';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type OrganizerPageItem =
  | {
      uid: string;
      kind: 'pdf';
      sourceId: string;
      sourceName: string;
      pageIndex: number; // 0-based index in source PDF
      width: number;
      height: number;
      rotation: number;
    }
  | {
      uid: string;
      kind: 'image';
      sourceName: string;
      imageBlob: Blob;
      mimeType: 'image/png' | 'image/jpeg';
      previewUrl: string;
      width: number;
      height: number;
      rotation: number;
      scanFilter: boolean;
    };

export interface PdfSourceStore {
  bytesById: Map<string, Uint8Array>;
  proxiesById: Map<string, pdfjsLib.PDFDocumentProxy>;
  tasksById: Map<string, pdfjsLib.PDFDocumentLoadingTask>;
  /** Compressed JPEG thumbnail Data URLs cached by `${sourceId}:${pageIndex}` */
  thumbnailCache: Map<string, string>;
  /** In-flight render promises to deduplicate requests for the same page */
  inFlightThumbnails: Map<string, Promise<string>>;
  /** Priority queue limiting concurrent pdf.js renders on mobile WebView */
  renderQueue: Array<{
    key: string;
    sourceId: string;
    pageIndex: number;
    maxWidth: number;
    resolve: (url: string) => void;
    reject: (err: unknown) => void;
  }>;
  activeRenderCount: number;
  disposed: boolean;
}

const MAX_CONCURRENT_THUMB_RENDERS = 2;

export function createPdfSourceStore(): PdfSourceStore {
  return {
    bytesById: new Map(),
    proxiesById: new Map(),
    tasksById: new Map(),
    thumbnailCache: new Map(),
    inFlightThumbnails: new Map(),
    renderQueue: [],
    activeRenderCount: 0,
    disposed: false,
  };
}

export async function disposePdfSourceStore(store: PdfSourceStore): Promise<void> {
  store.disposed = true;
  // Drain queued jobs cleanly so promises don't leak
  while (store.renderQueue.length > 0) {
    const job = store.renderQueue.pop()!;
    job.reject(new Error('Organizer disposed.'));
  }
  const tasks = Array.from(store.tasksById.values()).map((task) =>
    task.destroy().catch(() => {})
  );
  await Promise.all(tasks);
  store.tasksById.clear();
  store.proxiesById.clear();
  store.bytesById.clear();
  store.thumbnailCache.clear();
  store.inFlightThumbnails.clear();
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Registers a PDF file inside the store and returns OrganizerPageItem entries for every page.
 * Keeps a separate pristine byte copy for pdf-lib because pdfjs transfers buffers to its worker.
 */
export async function importPdfIntoOrganizer(
  file: File,
  store: PdfSourceStore
): Promise<OrganizerPageItem[]> {
  const rawBuffer = await file.arrayBuffer();
  const pristineBytes = new Uint8Array(rawBuffer.slice(0));
  const workerCopy = new Uint8Array(rawBuffer.slice(0));

  const sourceId = makeUid('src');
  store.bytesById.set(sourceId, pristineBytes);

  const loadingTask = pdfjsLib.getDocument({ data: workerCopy });
  store.tasksById.set(sourceId, loadingTask);
  const proxy = await loadingTask.promise;
  store.proxiesById.set(sourceId, proxy);

  const items: OrganizerPageItem[] = [];
  for (let i = 1; i <= proxy.numPages; i++) {
    const page = await proxy.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    items.push({
      uid: makeUid('pg'),
      kind: 'pdf',
      sourceId,
      sourceName: file.name,
      pageIndex: i - 1,
      width: Math.round(vp.width),
      height: Math.round(vp.height),
      rotation: page.rotate || 0,
    });
  }

  return items;
}

/**
 * Internal low-level render for a single PDF page thumbnail.
 * Uses compact 240px JPEG (0.7 quality) to stay fast & light in Android WebView RAM.
 */
async function renderSingleThumbnail(
  store: PdfSourceStore,
  sourceId: string,
  pageIndex: number,
  maxWidth: number
): Promise<string> {
  const proxy = store.proxiesById.get(sourceId);
  if (!proxy || store.disposed) {
    throw new Error('PDF source not loaded.');
  }

  const page = await proxy.getPage(pageIndex + 1);
  const baseViewport = page.getViewport({ scale: 1, rotation: 0 });
  const scale = Math.min(1.25, Math.max(0.2, maxWidth / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale, rotation: 0 });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
  // Release GPU/RAM backing store immediately on WebView
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

function pumpThumbnailQueue(store: PdfSourceStore): void {
  if (store.disposed) return;
  while (
    store.activeRenderCount < MAX_CONCURRENT_THUMB_RENDERS &&
    store.renderQueue.length > 0
  ) {
    const job = store.renderQueue.shift()!;
    if (store.thumbnailCache.has(job.key)) {
      job.resolve(store.thumbnailCache.get(job.key)!);
      continue;
    }

    store.activeRenderCount += 1;
    void renderSingleThumbnail(store, job.sourceId, job.pageIndex, job.maxWidth)
      .then((dataUrl) => {
        if (!store.disposed) {
          store.thumbnailCache.set(job.key, dataUrl);
        }
        job.resolve(dataUrl);
      })
      .catch((err) => {
        job.reject(err);
      })
      .finally(() => {
        store.inFlightThumbnails.delete(job.key);
        store.activeRenderCount = Math.max(0, store.activeRenderCount - 1);
        pumpThumbnailQueue(store);
      });
  }
}

/**
 * Cached, deduplicated, concurrency-limited thumbnail renderer.
 * Pass `highPriority = true` for visible cards so they jump to the front of the queue.
 */
export function renderPdfPageThumbnail(
  store: PdfSourceStore,
  sourceId: string,
  pageIndex: number,
  maxWidth = 240,
  highPriority = true
): Promise<string> {
  const key = `${sourceId}:${pageIndex}`;
  const cached = store.thumbnailCache.get(key);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existing = store.inFlightThumbnails.get(key);
  if (existing) {
    // Bump queued job to the front if it just scrolled into view
    if (highPriority) {
      const idx = store.renderQueue.findIndex((j) => j.key === key);
      if (idx > 0) {
        const [job] = store.renderQueue.splice(idx, 1);
        store.renderQueue.unshift(job);
      }
    }
    return existing;
  }

  const promise = new Promise<string>((resolve, reject) => {
    const job = { key, sourceId, pageIndex, maxWidth, resolve, reject };
    if (highPriority) {
      store.renderQueue.unshift(job);
    } else {
      store.renderQueue.push(job);
    }
    pumpThumbnailQueue(store);
  });

  store.inFlightThumbnails.set(key, promise);
  return promise;
}

/**
 * Converts a camera scan or picked image into an A4-fitted PDF page item.
 * Optionally applies a crisp high-contrast B&W "Document Scan" filter offline.
 */
export async function importImageAsOrganizerPage(
  file: File,
  options?: { scanFilter?: boolean; pageSize?: 'a4' | 'letter' }
): Promise<OrganizerPageItem> {
  const scanFilter = options?.scanFilter ?? false;
  const pageSize = options?.pageSize ?? 'a4';
  const objUrl = URL.createObjectURL(file);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Unable to read image "${file.name}".`));
    el.src = objUrl;
  });
  URL.revokeObjectURL(objUrl);

  const isLandscape = img.naturalWidth > img.naturalHeight;
  const baseDims = pageSize === 'letter' ? [1224, 1584] : [1191, 1684]; // ~144 dpi A4/Letter
  const pageW = isLandscape ? baseDims[1] : baseDims[0];
  const pageH = isLandscape ? baseDims[0] : baseDims[1];
  const margin = 48;

  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);

  const scale = Math.min(
    (pageW - margin * 2) / Math.max(1, img.naturalWidth),
    (pageH - margin * 2) / Math.max(1, img.naturalHeight)
  );
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (pageW - drawW) / 2;
  const dy = (pageH - drawH) / 2;

  ctx.drawImage(img, dx, dy, drawW, drawH);

  if (scanFilter) {
    // High-contrast grayscale document enhancement
    const imageData = ctx.getImageData(0, 0, pageW, pageH);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // Push light paper backgrounds cleanly toward pure white & darken ink
      let enhanced = (lum - 128) * 1.65 + 148;
      if (enhanced > 218) enhanced = 255;
      if (enhanced < 42) enhanced = 15;
      const clamped = Math.max(0, Math.min(255, Math.round(enhanced)));
      data[i] = clamped;
      data[i + 1] = clamped;
      data[i + 2] = clamped;
    }
    ctx.putImageData(imageData, 0, 0);
  }

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode scanned page.'))),
      'image/jpeg',
      0.86
    )
  );

  return {
    uid: makeUid('scan'),
    kind: 'image',
    sourceName: file.name,
    imageBlob: blob,
    mimeType: 'image/jpeg',
    previewUrl: URL.createObjectURL(blob),
    width: Math.round(pageW / 2),
    height: Math.round(pageH / 2),
    rotation: 0,
    scanFilter,
  };
}

/**
 * Rebuilds the final PDF offline via pdf-lib in the exact visual grid order,
 * preserving per-page rotations, duplicates, deletions, and newly scanned image pages.
 */
export async function buildOrganizedPdf(
  items: OrganizerPageItem[],
  store: PdfSourceStore,
  outputFilename = 'patchup-organized.pdf'
): Promise<ToolResult> {
  if (items.length === 0) {
    throw new Error('Add at least one page before saving.');
  }

  const outDoc = await PDFDocument.create();
  const loadedDocs = new Map<string, PDFDocument>();

  for (const item of items) {
    if (item.kind === 'pdf') {
      let srcDoc = loadedDocs.get(item.sourceId);
      if (!srcDoc) {
        const bytes = store.bytesById.get(item.sourceId);
        if (!bytes) throw new Error(`Missing source PDF for ${item.sourceName}.`);
        srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        loadedDocs.set(item.sourceId, srcDoc);
      }
      const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
      copied.setRotation(degrees(((item.rotation % 360) + 360) % 360));
      outDoc.addPage(copied);
    } else {
      const imgBytes = new Uint8Array(await item.imageBlob.arrayBuffer());
      const embedded =
        item.mimeType === 'image/png'
          ? await outDoc.embedPng(imgBytes)
          : await outDoc.embedJpg(imgBytes);
      const isLandscape = item.width > item.height;
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const page = outDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
      if (item.rotation % 360 !== 0) {
        page.setRotation(degrees(((item.rotation % 360) + 360) % 360));
      }
    }
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  if (!outBytes || outBytes.byteLength === 0) {
    throw new Error('Generated PDF is empty (0 bytes).');
  }
  const safeCopy = new Uint8Array(outBytes.byteLength);
  safeCopy.set(outBytes);
  const blob = new Blob([safeCopy], { type: 'application/pdf' });

  const scannedCount = items.filter((i) => i.kind === 'image').length;

  return {
    type: 'file',
    file: { name: outputFilename, mimeType: 'application/pdf', data: blob },
    text: `${outputFilename} (${items.length} pages, ${formatBytes(blob.size)})`,
    meta: [
      { label: 'Pages', value: String(items.length) },
      { label: 'Scans', value: String(scannedCount) },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}
