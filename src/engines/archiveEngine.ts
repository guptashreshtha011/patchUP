import JSZip from 'jszip';
import { resolveFileMimeType } from '../lib/shareIntentHandler';
import { compressImageFile } from './imageEngine';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function createZipArchive(
  files: File[],
  archiveName = 'patchup-archive.zip'
): Promise<ToolResult> {
  if (files.length === 0) {
    throw new Error('Select at least one file to zip.');
  }
  const zip = new JSZip();
  let rawTotal = 0;

  for (const file of files) {
    rawTotal += file.size;
    zip.file(file.name, await file.arrayBuffer());
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeName = archiveName.trim().endsWith('.zip')
    ? archiveName.trim()
    : `${archiveName.trim() || 'patchup-archive'}.zip`;

  return {
    type: 'file',
    file: { name: safeName, mimeType: 'application/zip', data: blob },
    text: `${safeName} (${files.length} files, ${formatBytes(blob.size)})`,
    meta: [
      { label: 'Files', value: String(files.length) },
      { label: 'Raw', value: formatBytes(rawTotal) },
      { label: 'ZIP Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function extractFirstFileFromZip(file: File, targetPath?: string): Promise<ToolResult> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const files = Object.values(zip.files).filter((e) => !e.dir);
  if (files.length === 0) {
    throw new Error('This ZIP archive contains no files.');
  }
  const needle = (targetPath ?? '').trim().toLowerCase();
  const match = needle
    ? files.find((f) => f.name.toLowerCase().includes(needle))
    : files[0];
  if (!match) {
    throw new Error(`No file matching "${targetPath}" found inside archive.`);
  }
  const blob = await match.async('blob');
  const basename = match.name.split('/').pop() || match.name;

  return {
    type: 'file',
    file: { name: basename, mimeType: blob.type || 'application/octet-stream', data: blob },
    text: `Extracted ${match.name} (${formatBytes(blob.size)})\n\nAll files (${files.length}):\n${files.map((f) => `• ${f.name}`).join('\n')}`,
    meta: [
      { label: 'Extracted', value: basename },
      { label: 'In ZIP', value: `${files.length} files` },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function batchProcessImagesToZip(
  files: File[],
  options: {
    maxWidthOrHeight?: number;
    quality?: number;
    format?: 'image/webp' | 'image/jpeg' | 'image/png';
  },
  onProgress?: (percent: number, message?: string) => void
): Promise<ToolResult> {
  const imageFiles = files.filter((f) => resolveFileMimeType(f.name, f.type).startsWith('image/'));
  if (imageFiles.length === 0) {
    throw new Error('Select one or more image files to batch process.');
  }

  const zip = new JSZip();
  let originalTotal = 0;
  let processedTotal = 0;

  for (let i = 0; i < imageFiles.length; i++) {
    const file = imageFiles[i];
    originalTotal += file.size;
    onProgress?.(
      Math.round((i / imageFiles.length) * 90),
      `Processing ${i + 1}/${imageFiles.length}`
    );

    const processed = await compressImageFile(file, {
      maxWidthOrHeight: options.maxWidthOrHeight ?? 1600,
      quality: options.quality ?? 0.8,
      mimeType: options.format ?? 'image/webp',
    });

    if (processed.file) {
      processedTotal += processed.file.data.size;
      zip.file(processed.file.name, await processed.file.data.arrayBuffer());
    }
  }

  onProgress?.(94, 'Packing ZIP...');
  const blob = await zip.generateAsync({ type: 'blob' });
  const savedPct = Math.round(((originalTotal - processedTotal) / Math.max(1, originalTotal)) * 100);

  return {
    type: 'file',
    file: { name: 'patchup-batch-images.zip', mimeType: 'application/zip', data: blob },
    text: `Processed ${imageFiles.length} images into patchup-batch-images.zip`,
    meta: [
      { label: 'Images', value: String(imageFiles.length) },
      { label: 'Before', value: formatBytes(originalTotal) },
      { label: 'After', value: formatBytes(processedTotal) },
      { label: 'Saved', value: savedPct >= 0 ? `${savedPct}%` : `+${Math.abs(savedPct)}%` },
    ],
  };
}
