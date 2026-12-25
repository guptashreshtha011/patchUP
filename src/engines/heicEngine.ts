import heic2any from 'heic2any';
import JSZip from 'jszip';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function blobToWebp(blob: Blob, quality: number): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode intermediate image.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d')?.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('WebP encoding failed.'))),
        'image/webp',
        quality
      )
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function convertSingleHeic(
  file: File,
  format: 'image/jpeg' | 'image/png' | 'image/webp',
  quality: number
): Promise<{ name: string; blob: Blob }> {
  const targetForHeic = format === 'image/png' ? 'image/png' : 'image/jpeg';
  const result = await heic2any({
    blob: file,
    toType: targetForHeic,
    quality: format === 'image/png' ? undefined : quality,
  });

  const baseBlob = Array.isArray(result) ? result[0] : result;
  const finalBlob = format === 'image/webp' ? await blobToWebp(baseBlob, quality) : baseBlob;
  const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
  const baseName = file.name.replace(/\.(heic|heif)$/i, '').replace(/\.[^.]+$/, '') || 'photo';

  return { name: `${baseName}.${ext}`, blob: finalBlob };
}

export async function convertHeicFiles(
  files: File[],
  options: {
    format?: 'image/jpeg' | 'image/png' | 'image/webp';
    quality?: number;
  },
  onProgress?: (percent: number, message?: string) => void
): Promise<ToolResult> {
  if (files.length === 0) {
    throw new Error('Select at least one HEIC or HEIF photo.');
  }

  const format = options.format ?? 'image/jpeg';
  const quality = Math.min(1, Math.max(0.5, options.quality ?? 0.9));

  if (files.length === 1) {
    onProgress?.(35, 'Decoding HEIC...');
    const converted = await convertSingleHeic(files[0], format, quality);
    return {
      type: 'preview',
      file: {
        name: converted.name,
        mimeType: format,
        data: converted.blob,
        previewUrl: URL.createObjectURL(converted.blob),
      },
      text: `${converted.name} (${formatBytes(files[0].size)} → ${formatBytes(converted.blob.size)})`,
      meta: [
        { label: 'Original', value: formatBytes(files[0].size) },
        { label: 'Output', value: formatBytes(converted.blob.size) },
        { label: 'Format', value: format.split('/')[1].toUpperCase() },
      ],
    };
  }

  const zip = new JSZip();
  let totalIn = 0;
  let totalOut = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    totalIn += file.size;
    onProgress?.(Math.round((i / files.length) * 90), `Converting ${i + 1}/${files.length}`);
    const converted = await convertSingleHeic(file, format, quality);
    totalOut += converted.blob.size;
    zip.file(converted.name, await converted.blob.arrayBuffer());
  }

  onProgress?.(94, 'Packing ZIP...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  return {
    type: 'file',
    file: {
      name: 'patchup-heic-converted.zip',
      mimeType: 'application/zip',
      data: zipBlob,
    },
    text: `Converted ${files.length} HEIC/HEIF photos (${formatBytes(totalIn)} → ${formatBytes(totalOut)})`,
    meta: [
      { label: 'Photos', value: String(files.length) },
      { label: 'Original', value: formatBytes(totalIn) },
      { label: 'Output', value: formatBytes(totalOut) },
      { label: 'ZIP', value: formatBytes(zipBlob.size) },
    ],
  };
}
