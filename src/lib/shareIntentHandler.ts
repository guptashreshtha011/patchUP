import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';

export interface SharedIntentItem {
  uri?: string;
  name?: string;
  mimeType?: string;
  text?: string;
}

declare global {
  interface Window {
    __PATCHUP_SHARED_INTENTS__?: SharedIntentItem[];
  }
}

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  zip: 'application/zip',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  html: 'text/html',
  xml: 'text/xml',
  js: 'text/javascript',
  ts: 'text/typescript',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

/**
 * Resolves a reliable MIME type from a File or fallback extension mapping.
 * Useful on Android where content:// URIs often report generic octet-stream types.
 */
export function resolveFileMimeType(name: string, rawMime?: string): string {
  const mime = (rawMime ?? '').trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream' && mime !== '*/*') {
    return mime;
  }
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_MIME_MAP[ext] ?? (mime || 'application/octet-stream');
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.includes(',') ? base64.split(',').pop() ?? '' : base64;
  const binary = atob(clean);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function guessNameFromUri(uri: string, mimeType: string): string {
  const raw = decodeURIComponent(uri.split('/').pop() ?? '').split('?')[0];
  if (raw && raw.includes('.')) {
    return raw;
  }
  const ext = Object.entries(EXTENSION_MIME_MAP).find(([, m]) => m === mimeType)?.[0];
  return `shared-file${ext ? `.${ext}` : ''}`;
}

/**
 * Converts a single native Android shared intent item into a standard Web File object.
 */
export async function sharedItemToFile(item: SharedIntentItem): Promise<File | null> {
  if (typeof item.text === 'string' && item.text.length > 0 && !item.uri) {
    const name = item.name || 'shared-text.txt';
    const mimeType = resolveFileMimeType(name, item.mimeType || 'text/plain');
    return new File([item.text], name, { type: mimeType });
  }

  if (!item.uri) {
    return null;
  }

  const mimeHint = resolveFileMimeType(item.name ?? item.uri, item.mimeType);
  const fileName = item.name || guessNameFromUri(item.uri, mimeHint);

  try {
    if (Capacitor.isNativePlatform()) {
      const readResult = await Filesystem.readFile({ path: item.uri });
      if (typeof readResult.data === 'string') {
        const bytes = base64ToUint8Array(readResult.data);
        return new File([bytes], fileName, { type: mimeHint });
      }
      if (readResult.data instanceof Blob) {
        return new File([readResult.data], fileName, { type: mimeHint });
      }
    }

    // Web / dev fallback for object or HTTP URLs
    const response = await fetch(item.uri);
    const blob = await response.blob();
    return new File([blob], fileName, { type: resolveFileMimeType(fileName, blob.type || mimeHint) });
  } catch {
    return null;
  }
}

/**
 * Subscribes to incoming Android Share Sheet files (cold start queue,
 * MainActivity warm-start custom events, and Capacitor appUrlOpen fallback).
 * Safely no-ops on desktop browsers while still honoring simulated custom events.
 */
export function subscribeToShareIntents(onFilesReceived: (files: File[]) => void): () => void {
  let active = true;

  const processItems = async (items: SharedIntentItem[]) => {
    if (!active || items.length === 0) return;
    const resolved = await Promise.all(items.map((item) => sharedItemToFile(item)));
    const validFiles = resolved.filter((f): f is File => f !== null);
    if (active && validFiles.length > 0) {
      onFilesReceived(validFiles);
    }
  };

  // 1. Drain cold-start queue populated by MainActivity before React mounted
  const queued = window.__PATCHUP_SHARED_INTENTS__;
  if (Array.isArray(queued) && queued.length > 0) {
    window.__PATCHUP_SHARED_INTENTS__ = [];
    void processItems(queued);
  }

  // 2. Listen for warm-start intents (also useful for local dev testing)
  const onCustomIntent = (event: Event) => {
    const customEvent = event as CustomEvent<SharedIntentItem[] | SharedIntentItem>;
    const detail = customEvent.detail;
    if (!detail) return;
    const items = Array.isArray(detail) ? detail : [detail];
    // Drain queue if MainActivity appended there too
    if (Array.isArray(window.__PATCHUP_SHARED_INTENTS__)) {
      window.__PATCHUP_SHARED_INTENTS__ = [];
    }
    void processItems(items);
  };
  window.addEventListener('patchup:share-intent', onCustomIntent);

  // 3. Capacitor App URL open listener (handles file:// / content:// opens on Android)
  let removeAppListener: (() => void) | null = null;
  if (Capacitor.isNativePlatform()) {
    void CapacitorApp.addListener('appUrlOpen', (event) => {
      if (event.url && (event.url.startsWith('content://') || event.url.startsWith('file://'))) {
        void processItems([{ uri: event.url }]);
      }
    }).then((handle) => {
      if (active) {
        removeAppListener = () => void handle.remove();
      } else {
        void handle.remove();
      }
    });
  }

  return () => {
    active = false;
    window.removeEventListener('patchup:share-intent', onCustomIntent);
    removeAppListener?.();
  };
}
