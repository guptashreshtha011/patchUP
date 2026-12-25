import { loadImageElement } from './imageEngine';
import type { ToolResult } from '../types/tool';

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/webp',
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image compression failed.'))),
      mimeType,
      quality
    );
  });
}

/**
 * Binary-searches quality (and scales down resolution only if needed)
 * to land cleanly just UNDER the exact target KB size for exam/visa/job forms.
 */
export async function compressToExactKb(
  file: File,
  targetKb: number,
  format: 'image/jpeg' | 'image/webp' = 'image/jpeg'
): Promise<ToolResult> {
  const targetBytes = Math.max(5, targetKb) * 1024;
  const img = await loadImageElement(file);

  let scale = 1;
  let bestBlob: Blob | null = null;
  let bestW = img.naturalWidth;
  let bestH = img.naturalHeight;
  let usedQuality = 0.9;

  for (let pass = 0; pass < 7; pass++) {
    const w = Math.max(64, Math.round(img.naturalWidth * scale));
    const h = Math.max(64, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    // Quick binary search on quality [0.12 .. 0.96]
    let lo = 0.12;
    let hi = 0.96;
    let passBest: Blob | null = null;
    let passQ = lo;

    for (let iter = 0; iter < 8; iter++) {
      const mid = (lo + hi) / 2;
      const candidate = await encodeCanvas(canvas, format, mid);
      if (candidate.size <= targetBytes) {
        passBest = candidate;
        passQ = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    if (passBest) {
      bestBlob = passBest;
      bestW = w;
      bestH = h;
      usedQuality = passQ;
      break;
    }

    // Even min quality exceeded targetBytes: scale down and try again
    const minCandidate = await encodeCanvas(canvas, format, 0.12);
    bestBlob = minCandidate;
    bestW = w;
    bestH = h;
    usedQuality = 0.12;
    scale *= 0.78;
  }

  if (!bestBlob) {
    throw new Error('Could not compress image to requested size.');
  }

  const ext = format === 'image/webp' ? 'webp' : 'jpg';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const outName = `${baseName}-${Math.round(targetKb)}kb.${ext}`;

  return {
    type: 'preview',
    file: {
      name: outName,
      mimeType: format,
      data: bestBlob,
      previewUrl: URL.createObjectURL(bestBlob),
    },
    text: `${outName} • ${formatKb(bestBlob.size)} (target ≤ ${targetKb} KB) • ${bestW}×${bestH}px`,
    meta: [
      { label: 'Target', value: `≤ ${targetKb} KB` },
      { label: 'Result', value: formatKb(bestBlob.size) },
      { label: 'Quality', value: `${Math.round(usedQuality * 100)}%` },
      { label: 'Size', value: `${bestW}×${bestH}` },
    ],
  };
}
