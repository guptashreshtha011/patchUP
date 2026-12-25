import imageCompression from 'browser-image-compression';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode this image file.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed.'))),
      mimeType,
      quality
    );
  });
}

function extensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'image';
}

export async function compressImageFile(
  file: File,
  options: { maxSizeMB?: number; maxWidthOrHeight?: number; quality?: number; mimeType?: string }
): Promise<ToolResult> {
  const targetMime = options.mimeType ?? 'image/webp';
  const compressed = await imageCompression(file, {
    maxSizeMB: options.maxSizeMB ?? 1,
    maxWidthOrHeight: options.maxWidthOrHeight ?? 1920,
    initialQuality: Math.min(1, Math.max(0.1, options.quality ?? 0.8)),
    fileType: targetMime,
    useWebWorker: false,
  });

  const outName = `${stripExt(file.name)}-compressed.${extensionForMime(targetMime)}`;
  const previewUrl = URL.createObjectURL(compressed);
  const pct = Math.round(((file.size - compressed.size) / Math.max(1, file.size)) * 100);
  const label = pct >= 0 ? `${pct}% smaller` : `${Math.abs(pct)}% larger`;

  return {
    type: 'preview',
    file: { name: outName, mimeType: targetMime, data: compressed, previewUrl },
    text: `${outName} (${formatBytes(compressed.size)}, ${label})`,
    meta: [
      { label: 'Original', value: formatBytes(file.size) },
      { label: 'Output', value: formatBytes(compressed.size) },
      { label: 'Savings', value: label },
    ],
  };
}

export async function resizeImage(
  file: File,
  targetWidth: number,
  targetHeight: number,
  keepAspect: boolean,
  mimeType = 'image/webp',
  quality = 0.9
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  let width = Math.max(1, Math.round(targetWidth || img.naturalWidth));
  let height = Math.max(1, Math.round(targetHeight || img.naturalHeight));

  if (keepAspect) {
    const ratio = img.naturalWidth / img.naturalHeight;
    if (targetWidth && !targetHeight) {
      height = Math.max(1, Math.round(width / ratio));
    } else if (!targetWidth && targetHeight) {
      width = Math.max(1, Math.round(height * ratio));
    } else {
      const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      width = Math.max(1, Math.round(img.naturalWidth * scale));
      height = Math.max(1, Math.round(img.naturalHeight * scale));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);

  const blob = await canvasToBlob(canvas, mimeType, quality);
  const outName = `${stripExt(file.name)}-${width}x${height}.${extensionForMime(mimeType)}`;

  return {
    type: 'preview',
    file: { name: outName, mimeType, data: blob, previewUrl: URL.createObjectURL(blob) },
    text: `${outName} (${width}×${height}, ${formatBytes(blob.size)})`,
    meta: [
      { label: 'Original', value: `${img.naturalWidth}×${img.naturalHeight}` },
      { label: 'New Size', value: `${width}×${height}` },
      { label: 'File Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function convertImageFormat(
  file: File,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  quality = 0.92
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const blob = await canvasToBlob(canvas, mimeType, quality);
  const outName = `${stripExt(file.name)}.${extensionForMime(mimeType)}`;

  return {
    type: 'preview',
    file: { name: outName, mimeType, data: blob, previewUrl: URL.createObjectURL(blob) },
    text: `Converted to ${extensionForMime(mimeType).toUpperCase()} (${formatBytes(blob.size)})`,
    meta: [
      { label: 'Format', value: extensionForMime(mimeType).toUpperCase() },
      { label: 'Dimensions', value: `${canvas.width}×${canvas.height}` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function transformImage(
  file: File,
  options: { rotateDeg?: number; flipH?: boolean; flipV?: boolean }
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const deg = ((options.rotateDeg ?? 0) % 360 + 360) % 360;
  const swap = deg === 90 || deg === 270;

  const canvas = document.createElement('canvas');
  canvas.width = swap ? img.naturalHeight : img.naturalWidth;
  canvas.height = swap ? img.naturalWidth : img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  const blob = await canvasToBlob(canvas, 'image/png', 0.95);
  const outName = `${stripExt(file.name)}-transformed.png`;

  return {
    type: 'preview',
    file: { name: outName, mimeType: 'image/png', data: blob, previewUrl: URL.createObjectURL(blob) },
    meta: [
      { label: 'Rotation', value: `${deg}°` },
      { label: 'Dimensions', value: `${canvas.width}×${canvas.height}` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function cropImageAspect(
  file: File,
  ratioW: number,
  ratioH: number
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const targetRatio = ratioW / ratioH;
  const srcRatio = img.naturalWidth / img.naturalHeight;

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > targetRatio) {
    sw = Math.round(img.naturalHeight * targetRatio);
    sx = Math.round((img.naturalWidth - sw) / 2);
  } else {
    sh = Math.round(img.naturalWidth / targetRatio);
    sy = Math.round((img.naturalHeight - sh) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  canvas.getContext('2d')?.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const blob = await canvasToBlob(canvas, 'image/png', 0.95);
  const outName = `${stripExt(file.name)}-${ratioW}x${ratioH}.png`;

  return {
    type: 'preview',
    file: { name: outName, mimeType: 'image/png', data: blob, previewUrl: URL.createObjectURL(blob) },
    meta: [
      { label: 'Aspect', value: `${ratioW}:${ratioH}` },
      { label: 'Dimensions', value: `${sw}×${sh}` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function applyImageFilter(
  file: File,
  cssFilter: string,
  label: string
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.filter = cssFilter;
  ctx.drawImage(img, 0, 0);

  const blob = await canvasToBlob(canvas, 'image/png', 0.95);
  const outName = `${stripExt(file.name)}-${label.toLowerCase().replace(/\s+/g, '-')}.png`;

  return {
    type: 'preview',
    file: { name: outName, mimeType: 'image/png', data: blob, previewUrl: URL.createObjectURL(blob) },
    meta: [
      { label: 'Filter', value: label },
      { label: 'Dimensions', value: `${canvas.width}×${canvas.height}` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function extractDominantColors(file: File, count = 6): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  const size = 64;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const rq = Math.round(data[i] / 24) * 24;
    const gq = Math.round(data[i + 1] / 24) * 24;
    const bq = Math.round(data[i + 2] / 24) * 24;
    const key = `${rq},${gq},${bq}`;
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    bucket.r += data[i];
    bucket.g += data[i + 1];
    bucket.b += data[i + 2];
    bucket.n += 1;
    buckets.set(key, bucket);
  }

  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const top = Array.from(buckets.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, count)
    .map((b) => {
      const r = b.r / b.n;
      const g = b.g / b.n;
      const bl = b.b / b.n;
      return {
        hex: `#${toHex(r)}${toHex(g)}${toHex(bl)}`.toUpperCase(),
        rgb: `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(bl)})`,
      };
    });

  return {
    type: 'text',
    filename: 'palette.txt',
    text: top.map((c, idx) => `${idx + 1}. ${c.hex}   ${c.rgb}`).join('\n'),
    meta: top.slice(0, 4).map((c, idx) => ({ label: `Color ${idx + 1}`, value: c.hex })),
  };
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return {
    r: parseInt(full.slice(0, 2) || 'ff', 16),
    g: parseInt(full.slice(2, 4) || 'ff', 16),
    b: parseInt(full.slice(4, 6) || 'ff', 16),
  };
}

/**
 * Pure client-side background remover on Canvas ImageData.
 * Supports:
 *  - 'floodfill': BFS from image borders removing connected background pixels
 *  - 'colorkey': removes all pixels matching keyColor within tolerance
 */
export function removeBackgroundImageData(
  source: ImageData,
  options: {
    keyColor: { r: number; g: number; b: number };
    tolerance: number;
    feather: number;
    mode: 'floodfill' | 'colorkey';
  }
): ImageData {
  const { width, height, data } = source;
  const output = new Uint8ClampedArray(data);
  const { r: kr, g: kg, b: kb } = options.keyColor;
  const tolDist = (options.tolerance / 100) * 442; // Max RGB Euclidean distance ~441.67
  const featherDist = Math.max(1, (options.feather / 100) * 140);

  const colorDistance = (idx: number) => {
    const dr = data[idx] - kr;
    const dg = data[idx + 1] - kg;
    const db = data[idx + 2] - kb;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  if (options.mode === 'colorkey') {
    for (let i = 0; i < data.length; i += 4) {
      const dist = colorDistance(i);
      if (dist <= tolDist) {
        output[i + 3] = 0;
      } else if (dist <= tolDist + featherDist) {
        const factor = (dist - tolDist) / featherDist;
        output[i + 3] = Math.round(data[i + 3] * factor);
      }
    }
    return new ImageData(output, width, height);
  }

  // Flood-fill from all 4 image edges
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const pos = y * width + x;
    if (visited[pos]) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    const dist = colorDistance(idx);

    if (dist <= tolDist) {
      output[idx + 3] = 0;
      const x = pos % width;
      const y = (pos - x) / width;
      enqueue(x + 1, y);
      enqueue(x - 1, y);
      enqueue(x, y + 1);
      enqueue(x, y - 1);
    } else if (dist <= tolDist + featherDist) {
      const factor = (dist - tolDist) / featherDist;
      output[idx + 3] = Math.min(output[idx + 3], Math.round(data[idx + 3] * factor));
    }
  }

  return new ImageData(output, width, height);
}

export async function removeBackground(
  file: File,
  options: {
    keyColorHex: string;
    tolerance: number;
    feather: number;
    mode: 'floodfill' | 'colorkey';
  }
): Promise<ToolResult> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.drawImage(img, 0, 0);

  const srcData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const processed = removeBackgroundImageData(srcData, {
    keyColor: hexToRgb(options.keyColorHex),
    tolerance: options.tolerance,
    feather: options.feather,
    mode: options.mode,
  });
  ctx.putImageData(processed, 0, 0);

  const blob = await canvasToBlob(canvas, 'image/png', 1);
  const outName = `${stripExt(file.name)}-nobg.png`;

  return {
    type: 'preview',
    file: { name: outName, mimeType: 'image/png', data: blob, previewUrl: URL.createObjectURL(blob) },
    meta: [
      { label: 'Mode', value: options.mode === 'floodfill' ? 'Edge Fill' : 'Color Key' },
      { label: 'Tolerance', value: `${options.tolerance}%` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}
