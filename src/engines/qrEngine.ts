import QRCode from 'qrcode';
import type { ToolResult } from '../types/tool';

export interface QrOptions {
  payload: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
  margin?: number;
  filename?: string;
}

export function buildWifiQrPayload(
  ssid: string,
  password: string,
  encryption: 'WPA' | 'WEP' | 'nopass',
  hidden = false
): string {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, '\\$1');
  return `WIFI:T:${encryption};S:${esc(ssid)};P:${esc(password)};H:${hidden ? 'true' : 'false'};;`;
}

export function buildEmailQrPayload(to: string, subject = '', body = ''): string {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const qs = params.toString();
  return `mailto:${to.trim()}${qs ? `?${qs}` : ''}`;
}

export function buildVCardPayload(fields: {
  name: string;
  phone?: string;
  email?: string;
  org?: string;
  url?: string;
}): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${fields.name.trim()}`,
    fields.org ? `ORG:${fields.org.trim()}` : '',
    fields.phone ? `TEL:${fields.phone.trim()}` : '',
    fields.email ? `EMAIL:${fields.email.trim()}` : '',
    fields.url ? `URL:${fields.url.trim()}` : '',
    'END:VCARD',
  ].filter(Boolean);
  return lines.join('\n');
}

export async function generateQrCode(options: QrOptions): Promise<ToolResult> {
  const payload = options.payload.trim();
  if (!payload) {
    throw new Error('Enter content to encode into a QR code.');
  }
  const size = Math.min(1024, Math.max(128, Math.round(options.size ?? 384)));
  const darkColor = options.darkColor || '#000000';
  const lightColor = options.lightColor || '#ffffff';
  const margin = options.margin ?? 2;

  const dataUrl = await QRCode.toDataURL(payload, {
    width: size,
    margin,
    color: { dark: darkColor, light: lightColor },
    errorCorrectionLevel: 'M',
  });

  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const filename = options.filename ?? 'patchup-qr.png';

  return {
    type: 'preview',
    file: {
      name: filename,
      mimeType: 'image/png',
      data: blob,
      previewUrl: dataUrl,
    },
    text: payload,
    meta: [
      { label: 'Size', value: `${size}×${size}` },
      { label: 'Bytes', value: `${payload.length} ch` },
    ],
  };
}
