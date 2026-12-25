/**
 * Converts raw JavaScript, Web Crypto, Storage, Network, or Capacitor errors
 * into short, plain-English messages for everyday phone users.
 * Always logs the raw error to console for debugging.
 */
const JARGON_PATTERN =
  /\b(SyntaxError|TypeError|ReferenceError|RangeError|DOMException|OperationError|NotAllowedError|NotFoundError|AbortError|QuotaExceededError|NetworkError|JSON|Unexpected token|undefined|null|NaN|ArrayBuffer|Uint8Array|base64|MIME|codec|WASM|ONNX|WebAssembly|WebGL|WebView|Capacitor|Canvas 2D|PBKDF2|AES-256|NDEF|APDU|stack trace|exception|fetch|ERR_|TypeError)\b/i;

export function friendlyError(err: unknown, fallback: string): string {
  if (err != null) {
    console.error('[patchUP]', err);
  }

  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const name = err instanceof Error ? err.name : '';
  const combined = `${name} ${raw}`.toLowerCase();

  if (
    combined.includes('quota') ||
    combined.includes('enospc') ||
    combined.includes('storage full') ||
    combined.includes('no space')
  ) {
    return 'Your phone storage is full. Free up a little space and try again.';
  }

  if (
    combined.includes('notallowed') ||
    combined.includes('permission') && (combined.includes('denied') || combined.includes('block') || combined.includes('missing'))
  ) {
    if (combined.includes('camera')) {
      return 'Camera access is turned off. Allow it in your phone settings to use this.';
    }
    if (combined.includes('location') || combined.includes('gps') || combined.includes('geo')) {
      return 'Location access is turned off. Allow it in your phone settings and try again.';
    }
    if (combined.includes('clipboard')) {
      return 'Could not access your clipboard. Try copying or pasting again.';
    }
    return 'Permission is turned off. Allow access in your phone settings and try again.';
  }

  if (
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('network request failed') ||
    combined.includes('offline') && combined.includes('download')
  ) {
    return 'Couldn’t load that right now. Check your connection and try again.';
  }

  if (
    combined.includes('syntaxerror') ||
    combined.includes('unexpected token') ||
    combined.includes('json.parse') ||
    combined.includes('corrupt') ||
    combined.includes('unreadable')
  ) {
    return 'This file looks damaged or isn’t supported. Try picking a different file.';
  }

  if (
    combined.includes('operationerror') ||
    combined.includes('decrypt')
  ) {
    return 'Couldn’t unlock this item. Please check your PIN and try again.';
  }

  if (combined.includes('mime') || combined.includes('unsupported file')) {
    return 'This file type isn’t supported here yet.';
  }

  if (
    combined.includes('wasm') ||
    combined.includes('onnx') ||
    combined.includes('webassembly') ||
    combined.includes('session') && combined.includes('create')
  ) {
    return 'This tool couldn’t start on your phone right now. Close other heavy apps and try again.';
  }

  if (
    combined.includes('canvas 2d') ||
    combined.includes('arraybuffer') ||
    combined.includes('out of memory') ||
    combined.includes('allocation')
  ) {
    return 'Your phone ran short on memory for this file. Try a smaller photo or close other apps.';
  }

  // If the message is already clean, concise plain English (no developer jargon), keep it.
  if (raw.trim().length > 0 && raw.length <= 140 && !JARGON_PATTERN.test(raw)) {
    return raw.trim();
  }

  return fallback;
}
