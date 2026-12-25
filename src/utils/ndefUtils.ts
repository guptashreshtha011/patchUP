import type { NdefRecord } from '@capgo/capacitor-nfc';
import { parseScannedPayload, type ParsedScanResult } from './qrParser';

const URI_PREFIXES: Array<{ code: number; prefix: string }> = [
  { code: 0x01, prefix: 'http://www.' },
  { code: 0x02, prefix: 'https://www.' },
  { code: 0x03, prefix: 'http://' },
  { code: 0x04, prefix: 'https://' },
  { code: 0x05, prefix: 'tel:' },
  { code: 0x06, prefix: 'mailto:' },
];

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: false });

function toByteArray(str: string): number[] {
  return Array.from(encoder.encode(str));
}

export function formatTagUid(id?: number[]): string {
  if (!id || id.length === 0) return 'Unknown UID';
  return id
    .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
    .join(':');
}

export function buildUriRecord(uri: string): NdefRecord {
  const trimmed = uri.trim();
  let prefixCode = 0x00;
  let rest = trimmed;

  for (const entry of URI_PREFIXES) {
    if (trimmed.toLowerCase().startsWith(entry.prefix)) {
      prefixCode = entry.code;
      rest = trimmed.slice(entry.prefix.length);
      break;
    }
  }

  return {
    tnf: 0x01, // Well-known
    type: [0x55], // 'U'
    id: [],
    payload: [prefixCode, ...toByteArray(rest)],
  };
}

export function buildTextRecord(text: string, lang = 'en'): NdefRecord {
  const langBytes = encoder.encode(lang.slice(0, 2) || 'en');
  const textBytes = encoder.encode(text);
  return {
    tnf: 0x01, // Well-known
    type: [0x54], // 'T'
    id: [],
    payload: [langBytes.length & 0x3f, ...Array.from(langBytes), ...Array.from(textBytes)],
  };
}

export function buildMimeRecord(mimeType: string, content: string): NdefRecord {
  return {
    tnf: 0x02, // MIME media-type
    type: toByteArray(mimeType),
    id: [],
    payload: toByteArray(content),
  };
}

export function estimateNdefBytes(records: NdefRecord[]): number {
  let total = 2; // TLV wrapper bytes (0x03 + length) + terminator (0xFE)
  for (const r of records) {
    const header = 1 + 1 + (r.payload.length > 255 ? 4 : 1) + (r.id.length > 0 ? 1 : 0);
    total += header + r.type.length + r.id.length + r.payload.length;
  }
  return total;
}

export function getNtagFitLabel(bytes: number): { label: string; ok213: boolean; ok215: boolean; ok216: boolean } {
  const ok213 = bytes <= 137;
  const ok215 = bytes <= 496;
  const ok216 = bytes <= 868;
  const label = ok213
    ? 'Fits NTAG213 / 215 / 216'
    : ok215
      ? 'Fits NTAG215 / 216'
      : ok216
        ? 'Fits NTAG216 only'
        : 'Exceeds standard NTAG216';
  return { label, ok213, ok215, ok216 };
}

export interface DecodedNdefRecord {
  rawType: string;
  text: string;
  parsed: ParsedScanResult;
}

const FULL_URI_PREFIX_MAP: Record<number, string> = {
  0x00: '',
  0x01: 'http://www.',
  0x02: 'https://www.',
  0x03: 'http://',
  0x04: 'https://',
  0x05: 'tel:',
  0x06: 'mailto:',
  0x07: 'ftp://anonymous:anonymous@',
  0x08: 'ftp://ftp.',
  0x09: 'ftps://',
  0x0a: 'sftp://',
  0x0b: 'smb://',
  0x0c: 'nfs://',
  0x0d: 'ftp://',
  0x0e: 'dav://',
  0x0f: 'news:',
  0x10: 'telnet://',
  0x11: 'imap:',
  0x12: 'rtsp://',
  0x13: 'urn:',
  0x14: 'pop:',
  0x15: 'sip:',
  0x16: 'sips:',
  0x17: 'tftp:',
  0x18: 'btspp://',
  0x19: 'btl2cap://',
  0x1a: 'btgoep://',
  0x1b: 'tcpobex://',
  0x1c: 'irdaobex://',
  0x1d: 'file://',
};

export function decodeNdefRecord(record: NdefRecord): DecodedNdefRecord {
  const typeBytes = new Uint8Array(record.type ?? []);
  const payloadBytes = new Uint8Array(record.payload ?? []);
  const typeStr = decoder.decode(typeBytes);

  // Well-known URI ('U')
  if (record.tnf === 0x01 && typeStr === 'U' && payloadBytes.length > 0) {
    const prefix = FULL_URI_PREFIX_MAP[payloadBytes[0]] ?? '';
    const value = prefix + decoder.decode(payloadBytes.slice(1));
    return {
      rawType: 'URI',
      text: value,
      parsed: parseScannedPayload(value, 'NFC_NDEF_URI'),
    };
  }

  // Well-known Text ('T')
  if (record.tnf === 0x01 && typeStr === 'T' && payloadBytes.length > 0) {
    const langLen = payloadBytes[0] & 0x3f;
    const textBytes = payloadBytes.slice(1 + langLen);
    const value = decoder.decode(textBytes);
    return {
      rawType: 'Text',
      text: value,
      parsed: parseScannedPayload(value, 'NFC_NDEF_TEXT'),
    };
  }

  // MIME Media record (e.g. text/vcard)
  if (record.tnf === 0x02) {
    const value = decoder.decode(payloadBytes);
    return {
      rawType: typeStr || 'MIME',
      text: value,
      parsed: parseScannedPayload(value, typeStr.toUpperCase() || 'NFC_MIME'),
    };
  }

  // Generic fallback
  const fallback = decoder.decode(payloadBytes).replace(/\0/g, '').trim() || '(binary payload)';
  return {
    rawType: typeStr || `TNF ${record.tnf}`,
    text: fallback,
    parsed: parseScannedPayload(fallback, 'NFC_RECORD'),
  };
}
