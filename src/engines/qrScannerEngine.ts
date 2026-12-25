import jsQR from 'jsqr';
import { loadImageElement } from './imageEngine';

export interface QrScanOutput {
  raw: string;
  wifi?: { ssid: string; password: string; security: string };
  isUrl: boolean;
}

export function parseScannedQrPayload(raw: string): QrScanOutput {
  const trimmed = raw.trim();
  const isUrl = /^https?:\/\/\S+$/i.test(trimmed);

  if (trimmed.toUpperCase().startsWith('WIFI:')) {
    const ssid = trimmed.match(/S:([^;]*);/i)?.[1] ?? '';
    const password = trimmed.match(/P:([^;]*);/i)?.[1] ?? '';
    const security = trimmed.match(/T:([^;]*);/i)?.[1] ?? 'WPA';
    return { raw: trimmed, wifi: { ssid, password, security }, isUrl: false };
  }

  return { raw: trimmed, isUrl };
}

export function decodeQrFromCanvas(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(imgData.data, imgData.width, imgData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return code?.data ?? null;
}

export async function scanQrFromImageFile(file: File): Promise<QrScanOutput | null> {
  const img = await loadImageElement(file);
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const decoded = decodeQrFromCanvas(canvas);
  return decoded ? parseScannedQrPayload(decoded) : null;
}
