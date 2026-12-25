import { Clipboard } from '@capacitor/clipboard';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ToolOutputFile } from '../types/tool';

export interface SaveFileResult {
  uri: string;
  location: string;
  filename: string;
}

export function sanitizeFilename(name: string, fallback = 'patchup-output'): string {
  const cleaned = name
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export function assertValidOutputFile(file: ToolOutputFile): void {
  if (!file || !file.data) {
    throw new Error('No output file was generated.');
  }
  if (file.data.size === 0) {
    throw new Error(`Generated file "${file.name}" is empty (0 bytes).`);
  }
  if (file.mimeType === 'application/pdf' && file.data.type && file.data.type !== 'application/pdf') {
    throw new Error(`Invalid PDF MIME type: "${file.data.type}".`);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to encode file as base64.'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file data.'));
    reader.readAsDataURL(blob);
  });
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Copies text reliably on native Android (via @capacitor/clipboard)
 * with web Clipboard API and legacy execCommand fallbacks.
 */
export async function copyTextToClipboard(text: string): Promise<void> {
  if (!text) {
    throw new Error('Nothing to copy.');
  }

  if (Capacitor.isNativePlatform()) {
    await Clipboard.write({ string: text });
    return;
  }

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) {
    throw new Error('Clipboard access was denied by this device.');
  }
}

/**
 * Reads plain text from the clipboard natively on Android via @capacitor/clipboard,
 * falling back to the Web Clipboard API in desktop browsers.
 */
export async function readTextFromClipboard(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const res = await Clipboard.read();
    return res.value ?? '';
  }

  if (navigator.clipboard?.readText) {
    return navigator.clipboard.readText();
  }

  throw new Error('Clipboard read is unavailable on this device.');
}

/**
 * Saves text content locally on Android (Documents/patchUP via Capacitor Filesystem)
 * or triggers a browser download during desktop web testing.
 */
export async function saveTextFile(filename: string, content: string): Promise<SaveFileResult> {
  const safeName = sanitizeFilename(filename, 'patchup-output.txt');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  return saveOutputFile({
    name: safeName,
    mimeType: 'text/plain',
    data: blob,
  });
}

/**
 * Saves any binary Blob/File via Capacitor Filesystem on Android (never <a download> on native).
 * Tries Directory.Documents first, then Directory.External, then Directory.Data so Scoped Storage
 * restrictions never cause silent failures. Returns exact saved URI & human-readable location.
 */
export async function saveOutputFile(file: ToolOutputFile): Promise<SaveFileResult> {
  assertValidOutputFile(file);
  const safeName = sanitizeFilename(file.name);

  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(file.data);
    const relativePath = `patchUP/${safeName}`;
    const candidates: Array<{ dir: Directory; label: string }> = [
      { dir: Directory.Documents, label: `Documents/${relativePath}` },
      { dir: Directory.External, label: `Android/data/com.patchup.tools/files/${relativePath}` },
      { dir: Directory.Data, label: `App Storage/${relativePath}` },
    ];

    let lastError: unknown = null;
    for (const candidate of candidates) {
      try {
        const result = await Filesystem.writeFile({
          path: relativePath,
          data: base64,
          directory: candidate.dir,
          recursive: true,
        });
        return {
          uri: result.uri,
          location: candidate.label,
          filename: safeName,
        };
      } catch (err) {
        lastError = err;
      }
    }

    const message = lastError instanceof Error ? lastError.message : 'Storage write failed.';
    throw new Error(`Could not save "${safeName}": ${message}`);
  }

  triggerBrowserDownload(file.data, safeName);
  return {
    uri: safeName,
    location: `Downloads/${safeName}`,
    filename: safeName,
  };
}

/**
 * Writes a file to Capacitor's Directory.Cache so native Share Sheet or preview can read it cleanly.
 */
export async function writeTempCacheFile(file: ToolOutputFile): Promise<{ uri: string; path: string }> {
  assertValidOutputFile(file);
  const safeName = sanitizeFilename(file.name);
  const cachePath = `share/${Date.now()}-${safeName}`;
  const base64 = await blobToBase64(file.data);
  const result = await Filesystem.writeFile({
    path: cachePath,
    data: base64,
    directory: Directory.Cache,
    recursive: true,
  });
  return { uri: result.uri, path: cachePath };
}

/**
 * Shares text or any generated file (PDF, image, ZIP, audio, text) through the native
 * Android Share Sheet via @capacitor/filesystem (Directory.Cache) + @capacitor/share.
 * Never relies on <a download> or window.open(blobUrl) on native Android.
 */
export async function shareToolOutput(options: {
  title: string;
  text?: string;
  file?: ToolOutputFile;
}): Promise<'shared' | 'copied' | 'downloaded'> {
  const { title, text, file } = options;

  if (Capacitor.isNativePlatform()) {
    if (file) {
      const cached = await writeTempCacheFile(file);
      await Share.share({
        title,
        text: text && !file.mimeType.startsWith('image/') && file.mimeType !== 'application/pdf' ? text : undefined,
        url: cached.uri,
        dialogTitle: title,
      });
      return 'shared';
    }

    if (text) {
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    }

    throw new Error('Nothing to share.');
  }

  if (file) {
    assertValidOutputFile(file);
    const safeName = sanitizeFilename(file.name);
    if (navigator.canShare) {
      const nativeFile = new File([file.data], safeName, { type: file.mimeType });
      if (navigator.canShare({ files: [nativeFile] })) {
        await navigator.share({ title, text, files: [nativeFile] });
        return 'shared';
      }
    }
    triggerBrowserDownload(file.data, safeName);
    return 'downloaded';
  }

  if (text && navigator.share) {
    await navigator.share({ title, text });
    return 'shared';
  }

  if (text) {
    await copyTextToClipboard(text);
    return 'copied';
  }

  throw new Error('Nothing to share.');
}
