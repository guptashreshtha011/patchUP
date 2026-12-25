import { loadImageElement } from './imageEngine';
import type { ToolResult } from '../types/tool';

export interface SocialPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  ratio: string;
}

export const SOCIAL_PRESETS: Record<string, SocialPreset> = {
  'ig-post': { id: 'ig-post', label: 'Instagram Post', width: 1080, height: 1080, ratio: '1:1' },
  'ig-portrait': { id: 'ig-portrait', label: 'Instagram Portrait', width: 1080, height: 1350, ratio: '4:5' },
  'ig-story': { id: 'ig-story', label: 'Story / Reel / TikTok', width: 1080, height: 1920, ratio: '9:16' },
  'yt-thumb': { id: 'yt-thumb', label: 'YouTube Thumbnail', width: 1280, height: 720, ratio: '16:9' },
  'linkedin-banner': { id: 'linkedin-banner', label: 'LinkedIn Banner', width: 1584, height: 396, ratio: '4:1' },
  'x-post': { id: 'x-post', label: 'X / Twitter Post', width: 1200, height: 675, ratio: '16:9' },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function resizeForSocial(
  file: File,
  presetKey: string,
  fitMode: 'cover' | 'contain' = 'cover',
  bgColor = '#18181b'
): Promise<ToolResult> {
  const preset = SOCIAL_PRESETS[presetKey] ?? SOCIAL_PRESETS['ig-post'];
  const img = await loadImageElement(file);

  const canvas = document.createElement('canvas');
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const scale =
    fitMode === 'cover'
      ? Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
      : Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (canvas.width - drawW) / 2;
  const dy = (canvas.height - drawH) / 2;

  ctx.drawImage(img, dx, dy, drawW, drawH);

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image export failed.'))),
      'image/jpeg',
      0.92
    )
  );
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const outName = `${baseName}-${preset.id}.jpg`;

  return {
    type: 'preview',
    file: {
      name: outName,
      mimeType: 'image/jpeg',
      data: blob,
      previewUrl: URL.createObjectURL(blob),
    },
    meta: [
      { label: 'Preset', value: preset.label },
      { label: 'Size', value: `${preset.width}×${preset.height}` },
      { label: 'Ratio', value: preset.ratio },
      { label: 'File', value: formatBytes(blob.size) },
    ],
  };
}

/**
 * Formats captions with Instagram-safe line breaks (using Braille blank separator)
 * and neatly grouped hashtags separated cleanly at the bottom.
 */
export function formatSocialCaption(
  caption: string,
  options?: { invisibleBreaks?: boolean; tidyHashtags?: boolean; lowercaseTags?: boolean }
): ToolResult {
  const invisibleBreaks = options?.invisibleBreaks ?? true;
  const tidyHashtags = options?.tidyHashtags ?? true;
  const lowercaseTags = options?.lowercaseTags ?? true;

  let body = caption.replace(/\r\n/g, '\n').trim();
  const hashtags: string[] = [];

  if (tidyHashtags) {
    body = body.replace(/(^|\s)(#[a-zA-Z0-9_]+)/g, (_, lead, tag: string) => {
      hashtags.push(lowercaseTags ? tag.toLowerCase() : tag);
      return lead;
    });
  }

  const lines = body
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''));

  const spacer = invisibleBreaks ? '\u2800' : '';
  let formatted = lines
    .map((line) => (line.trim() === '' ? spacer : line))
    .join('\n')
    .replace(new RegExp(`(${spacer}\\n){2,}`, 'g'), `${spacer}\n`);

  const uniqueTags = Array.from(new Set(hashtags));
  if (uniqueTags.length > 0) {
    formatted = `${formatted.trim()}\n${spacer}\n${uniqueTags.join(' ')}`;
  }

  return {
    type: 'text',
    filename: 'caption.txt',
    text: formatted,
    meta: [
      { label: 'Chars', value: String(formatted.length) },
      { label: 'Hashtags', value: String(uniqueTags.length) },
      { label: 'IG Safe', value: formatted.length <= 2200 ? 'Yes' : 'Over' },
    ],
  };
}

export function checkSocialLimits(text: string): ToolResult {
  const len = text.length;
  const limits = [
    { name: 'X / Twitter', max: 280 },
    { name: 'Instagram Caption', max: 2200 },
    { name: 'Instagram Bio', max: 150 },
    { name: 'LinkedIn Post', max: 3000 },
    { name: 'YouTube Title', max: 100 },
    { name: 'YouTube Description', max: 5000 },
    { name: 'SMS Segment', max: 160 },
  ];

  const report = limits.map((l) => {
    const remaining = l.max - len;
    const status = remaining >= 0 ? `✓ ${remaining} left` : `✗ ${Math.abs(remaining)} over`;
    return `${l.name.padEnd(20)} ${len}/${l.max}   (${status})`;
  });

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    type: 'text',
    filename: 'social-limits.txt',
    text: report.join('\n'),
    meta: [
      { label: 'Chars', value: String(len) },
      { label: 'Words', value: String(words) },
      { label: 'X (280)', value: len <= 280 ? `${280 - len} left` : `+${len - 280}` },
      { label: 'SMS (160)', value: len <= 160 ? `${160 - len} left` : `+${len - 160}` },
    ],
  };
}
