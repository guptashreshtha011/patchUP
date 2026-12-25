/**
 * 100% offline parser for QR codes and 1D/2D barcodes.
 * Supports: Indian UPI payments, URLs, Wi-Fi credentials, vCard contacts,
 * Email / Phone / SMS / Geo links, product barcodes, and plain text fallback.
 */

export type ParsedQrType =
  | 'upi'
  | 'url'
  | 'wifi'
  | 'vcard'
  | 'email'
  | 'phone'
  | 'sms'
  | 'geo'
  | 'barcode'
  | 'text';

export interface ParsedField {
  label: string;
  value: string;
  monospace?: boolean;
  copyable?: boolean;
}

export interface ParsedScanResult {
  type: ParsedQrType;
  badgeLabel: string;
  title: string;
  rawValue: string;
  formatLabel: string;
  fields: ParsedField[];
  primaryAction?: {
    label: string;
    href: string;
    external?: boolean;
  };
  copyTarget?: {
    label: string;
    value: string;
  };
  warning?: string;
}

const PRODUCT_BARCODE_FORMATS = new Set([
  'EAN_13',
  'EAN_8',
  'UPC_A',
  'UPC_E',
  'CODE_128',
  'CODE_39',
  'CODE_93',
  'ITF',
  'CODABAR',
]);

function humanFormat(format?: string): string {
  if (!format) return 'QR Code';
  return format
    .replace(/^FORMAT_/, '')
    .replace(/_/g, ' ')
    .replace(/\bQR CODE\b/i, 'QR Code');
}

function unescapeWifi(val: string): string {
  return val.replace(/\\([;,:\\"])/g, '$1');
}

export function parseScannedPayload(raw: string, format?: string): ParsedScanResult {
  const value = raw.trim();
  const normFormat = (format ?? '').replace(/^FORMAT_/, '').toUpperCase();
  const fmtLabel = humanFormat(format);

  // 1. Indian UPI Payment QR (upi://pay?...)
  if (/^upi:\/\/pay/i.test(value)) {
    let url: URL | null = null;
    try {
      url = new URL(value);
    } catch {
      url = null;
    }
    const p = url?.searchParams;
    const pa = p?.get('pa') || '';
    const pn = p?.get('pn') || '';
    const am = p?.get('am') || '';
    const cu = (p?.get('cu') || 'INR').toUpperCase();
    const tn = p?.get('tn') || '';
    const mc = p?.get('mc') || '';

    const fields: ParsedField[] = [];
    if (pn) fields.push({ label: 'Payee Name', value: pn });
    if (pa) fields.push({ label: 'UPI ID', value: pa, monospace: true, copyable: true });
    if (am) fields.push({ label: 'Amount', value: `${cu} ${am}`, monospace: true });
    else fields.push({ label: 'Currency', value: cu });
    if (tn) fields.push({ label: 'Note', value: tn });
    if (mc) fields.push({ label: 'Merchant Code', value: mc, monospace: true });

    return {
      type: 'upi',
      badgeLabel: 'UPI Payment',
      title: pn || pa || 'UPI Payment Request',
      rawValue: value,
      formatLabel: fmtLabel,
      fields,
      warning: 'Payment request detected — review details carefully. patchUP never auto-pays.',
      copyTarget: pa ? { label: 'Copy UPI ID', value: pa } : undefined,
      primaryAction: pa ? { label: 'Open in UPI App', href: value, external: true } : undefined,
    };
  }

  // 2. Wi-Fi Credentials (WIFI:T:...;S:...;P:...;;)
  if (/^WIFI:/i.test(value)) {
    const body = value.slice(5);
    const readTag = (tag: string): string => {
      const m = body.match(new RegExp(`(?:^|;)${tag}:((?:\\\\.|[^;])*)`, 'i'));
      return m ? unescapeWifi(m[1]) : '';
    };
    const ssid = readTag('S');
    const password = readTag('P');
    const security = readTag('T') || 'Open';
    const hidden = /^true$/i.test(readTag('H'));

    const fields: ParsedField[] = [];
    if (ssid) fields.push({ label: 'Network (SSID)', value: ssid, copyable: true });
    fields.push({ label: 'Security', value: security.toUpperCase() });
    if (password) fields.push({ label: 'Password', value: password, monospace: true, copyable: true });
    if (hidden) fields.push({ label: 'Visibility', value: 'Hidden Network' });

    return {
      type: 'wifi',
      badgeLabel: 'Wi-Fi',
      title: ssid || 'Wi-Fi Network',
      rawValue: value,
      formatLabel: fmtLabel,
      fields,
      copyTarget: password
        ? { label: 'Copy Password', value: password }
        : ssid
          ? { label: 'Copy Network', value: ssid }
          : undefined,
    };
  }

  // 3. Website / URL (http:// or https://)
  if (/^https?:\/\//i.test(value)) {
    let domain = value;
    try {
      domain = new URL(value).hostname;
    } catch {
      // keep raw
    }
    return {
      type: 'url',
      badgeLabel: 'URL',
      title: domain,
      rawValue: value,
      formatLabel: fmtLabel,
      fields: [
        { label: 'Domain', value: domain },
        { label: 'Full URL', value, monospace: true, copyable: true },
      ],
      copyTarget: { label: 'Copy Link', value },
      primaryAction: { label: 'Open Link', href: value, external: true },
    };
  }

  // 4. Contact / vCard (BEGIN:VCARD)
  if (/^BEGIN:VCARD/i.test(value)) {
    const readLine = (re: RegExp): string => {
      const m = value.match(re);
      return m ? m[1].trim() : '';
    };
    const fn = readLine(/^FN(?:;[^:]*)?:(.*)$/im);
    const org = readLine(/^ORG(?:;[^:]*)?:(.*)$/im);
    const tel = readLine(/^TEL(?:;[^:]*)?:(.*)$/im);
    const email = readLine(/^EMAIL(?:;[^:]*)?:(.*)$/im);
    const title = readLine(/^TITLE(?:;[^:]*)?:(.*)$/im);

    const fields: ParsedField[] = [];
    if (fn) fields.push({ label: 'Name', value: fn });
    if (org) fields.push({ label: 'Organization', value: org });
    if (title) fields.push({ label: 'Role', value: title });
    if (tel) fields.push({ label: 'Phone', value: tel, monospace: true, copyable: true });
    if (email) fields.push({ label: 'Email', value: email, monospace: true, copyable: true });

    const summary = fields.map((f) => `${f.label}: ${f.value}`).join('\n');
    return {
      type: 'vcard',
      badgeLabel: 'Contact',
      title: fn || org || 'Contact Card',
      rawValue: value,
      formatLabel: fmtLabel,
      fields: fields.length > 0 ? fields : [{ label: 'vCard', value, monospace: true }],
      copyTarget: { label: 'Copy Details', value: summary || value },
      primaryAction: tel ? { label: 'Call', href: `tel:${tel.replace(/\s+/g, '')}`, external: true } : undefined,
    };
  }

  // 5. Email (mailto:)
  if (/^mailto:/i.test(value)) {
    let address = value.replace(/^mailto:/i, '').split('?')[0];
    let subject = '';
    let body = '';
    try {
      const u = new URL(value);
      address = decodeURIComponent(u.pathname || address);
      subject = u.searchParams.get('subject') || '';
      body = u.searchParams.get('body') || '';
    } catch {
      // ignore
    }
    const fields: ParsedField[] = [{ label: 'Email', value: address, monospace: true, copyable: true }];
    if (subject) fields.push({ label: 'Subject', value: subject });
    if (body) fields.push({ label: 'Message', value: body });

    return {
      type: 'email',
      badgeLabel: 'Email',
      title: address || 'Email Link',
      rawValue: value,
      formatLabel: fmtLabel,
      fields,
      copyTarget: { label: 'Copy Email', value: address },
      primaryAction: { label: 'Send Email', href: value, external: true },
    };
  }

  // 6. Phone (tel:)
  if (/^tel:/i.test(value)) {
    const phone = value.replace(/^tel:/i, '').trim();
    return {
      type: 'phone',
      badgeLabel: 'Phone',
      title: phone,
      rawValue: value,
      formatLabel: fmtLabel,
      fields: [{ label: 'Number', value: phone, monospace: true, copyable: true }],
      copyTarget: { label: 'Copy Number', value: phone },
      primaryAction: { label: 'Call Number', href: `tel:${phone.replace(/\s+/g, '')}`, external: true },
    };
  }

  // 7. SMS (smsto: / sms:)
  if (/^(smsto|sms):/i.test(value)) {
    const parts = value.replace(/^(smsto|sms):/i, '').split(':');
    const phone = parts[0] || '';
    const msg = parts.slice(1).join(':') || '';
    const fields: ParsedField[] = [];
    if (phone) fields.push({ label: 'Recipient', value: phone, monospace: true, copyable: true });
    if (msg) fields.push({ label: 'Message', value: msg });

    return {
      type: 'sms',
      badgeLabel: 'SMS',
      title: phone || 'SMS Message',
      rawValue: value,
      formatLabel: fmtLabel,
      fields,
      copyTarget: { label: 'Copy Message', value: msg || phone },
      primaryAction: phone ? { label: 'Open SMS', href: `sms:${phone}`, external: true } : undefined,
    };
  }

  // 8. Geo Coordinates (geo:lat,lng)
  if (/^geo:/i.test(value)) {
    const coords = value.replace(/^geo:/i, '').split('?')[0].trim();
    return {
      type: 'geo',
      badgeLabel: 'Location',
      title: coords || 'Map Coordinates',
      rawValue: value,
      formatLabel: fmtLabel,
      fields: [{ label: 'Coordinates', value: coords, monospace: true, copyable: true }],
      copyTarget: { label: 'Copy Coords', value: coords },
      primaryAction: { label: 'Open Maps', href: value, external: true },
    };
  }

  // 9. Retail / 1D Product Barcode
  if (
    PRODUCT_BARCODE_FORMATS.has(normFormat) ||
    (/^\d{8,14}$/.test(value) && normFormat !== 'QR_CODE')
  ) {
    return {
      type: 'barcode',
      badgeLabel: 'Product Barcode',
      title: value,
      rawValue: value,
      formatLabel: fmtLabel || 'Barcode',
      fields: [
        { label: 'Format', value: fmtLabel || 'Barcode' },
        { label: 'Code', value, monospace: true, copyable: true },
      ],
      copyTarget: { label: 'Copy Code', value },
      primaryAction: {
        label: 'Search Product',
        href: `https://www.google.com/search?q=${encodeURIComponent(value)}`,
        external: true,
      },
    };
  }

  // 10. Plain Text / Raw Fallback
  return {
    type: 'text',
    badgeLabel: 'Text',
    title: 'Decoded Content',
    rawValue: value,
    formatLabel: fmtLabel,
    fields: [{ label: 'Content', value, monospace: true, copyable: true }],
    copyTarget: { label: 'Copy Text', value },
  };
}
