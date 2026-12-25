import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ToolResult } from '../types/tool';

export type InvoiceCurrency = 'INR' | 'USD' | 'EUR' | 'GBP';
export type InvoiceTemplate = 'classic' | 'modern' | 'minimal';
export type InvoiceStatus = 'Unpaid' | 'Paid' | 'Draft';
export type TaxMode = 'single' | 'cgst_sgst' | 'igst';

export interface InvoiceLineItem {
  id: string;
  name: string;
  description?: string;
  qty: number;
  unitPrice: number;
  discountPercent: number;
}

export interface InvoiceSellerInfo {
  businessName: string;
  logoDataUrl?: string;
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankName?: string;
  upiId?: string;
  defaultNotes?: string;
}

export interface InvoiceClientInfo {
  name: string;
  company?: string;
  address?: string;
  contact?: string;
  gstin?: string;
}

export interface InvoicePayload {
  template: InvoiceTemplate;
  accentHex: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  currency: InvoiceCurrency;
  status: InvoiceStatus;
  seller: InvoiceSellerInfo;
  client: InvoiceClientInfo;
  items: InvoiceLineItem[];
  overallDiscountValue: number;
  overallDiscountType: 'percent' | 'flat';
  taxMode: TaxMode;
  taxPercent: number;
  shippingFee: number;
  amountPaid: number;
  includeAmountInWords: boolean;
  signatureDataUrl?: string;
  notes?: string;
}

export interface InvoiceTotals {
  subtotal: number;
  overallDiscount: number;
  taxable: number;
  taxTotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  shipping: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
}

// WinAnsi PDF StandardFonts cannot encode the '₹' glyph, so use 'Rs. ' inside PDF text
export function pdfCurrencyPrefix(currency: InvoiceCurrency): string {
  switch (currency) {
    case 'INR':
      return 'Rs. ';
    case 'EUR':
      return 'EUR ';
    case 'GBP':
      return 'GBP ';
    case 'USD':
    default:
      return '$';
  }
}

export function uiCurrencySymbol(currency: InvoiceCurrency): string {
  switch (currency) {
    case 'INR':
      return '₹';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'USD':
    default:
      return '$';
  }
}

export function calculateInvoiceTotals(data: Pick<
  InvoicePayload,
  'items' | 'overallDiscountValue' | 'overallDiscountType' | 'taxMode' | 'taxPercent' | 'shippingFee' | 'amountPaid'
>): InvoiceTotals {
  const subtotal = data.items.reduce((sum, item) => {
    const gross = Math.max(0, item.qty) * Math.max(0, item.unitPrice);
    const disc = gross * (Math.max(0, Math.min(100, item.discountPercent)) / 100);
    return sum + (gross - disc);
  }, 0);

  const overallDiscount =
    data.overallDiscountType === 'percent'
      ? subtotal * (Math.max(0, Math.min(100, data.overallDiscountValue)) / 100)
      : Math.min(subtotal, Math.max(0, data.overallDiscountValue));

  const taxable = Math.max(0, subtotal - overallDiscount);
  const rate = Math.max(0, data.taxPercent) / 100;
  const taxTotal = taxable * rate;
  const cgst = data.taxMode === 'cgst_sgst' ? taxTotal / 2 : 0;
  const sgst = data.taxMode === 'cgst_sgst' ? taxTotal / 2 : 0;
  const igst = data.taxMode === 'igst' ? taxTotal : 0;
  const shipping = Math.max(0, data.shippingFee);
  const grandTotal = taxable + taxTotal + shipping;
  const amountPaid = Math.max(0, data.amountPaid);
  const balanceDue = Math.max(0, grandTotal - amountPaid);

  return {
    subtotal,
    overallDiscount,
    taxable,
    taxTotal,
    cgst,
    sgst,
    igst,
    shipping,
    grandTotal,
    amountPaid,
    balanceDue,
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seven' + 'ty', 'Eighty', 'Ninety'];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 100) return twoDigitWords(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigitWords(n % 100)}` : ''}`;
}

export function amountToWords(amount: number, currency: InvoiceCurrency): string {
  const rounded = Math.round(Math.max(0, amount));
  if (rounded === 0) return 'Zero Only';

  let words = '';
  if (currency === 'INR') {
    let n = rounded;
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const parts: string[] = [];
    if (crore) parts.push(`${threeDigitWords(crore)} Crore`);
    if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
    if (n) parts.push(threeDigitWords(n));
    words = `${parts.join(' ')} Rupees Only`;
  } else {
    let n = rounded;
    const million = Math.floor(n / 1000000);
    n %= 1000000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const parts: string[] = [];
    if (million) parts.push(`${threeDigitWords(million)} Million`);
    if (thousand) parts.push(`${threeDigitWords(thousand)} Thousand`);
    if (n) parts.push(threeDigitWords(n));
    const unit = currency === 'EUR' ? 'Euros' : currency === 'GBP' ? 'Pounds' : 'Dollars';
    words = `${parts.join(' ')} ${unit} Only`;
  }
  return words;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2) || 'f9', 16) / 255;
  const g = parseInt(full.slice(2, 4) || '73', 16) / 255;
  const b = parseInt(full.slice(4, 6) || '16', 16) / 255;
  return [r, g, b];
}

function sanitizePdfText(text: string): string {
  // Strip characters outside WinAnsi basic range to avoid pdf-lib encoding errors
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizePdfText(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const cand = `${cur} ${words[i]}`;
    if (font.widthOfTextAtSize(cand, size) <= maxWidth) {
      cur = cand;
    } else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines;
}

async function embedDataUrlImage(doc: PDFDocument, dataUrl?: string) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  try {
    const res = await fetch(dataUrl);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (dataUrl.startsWith('data:image/png')) {
      return await doc.embedPng(bytes);
    }
    return await doc.embedJpg(bytes);
  } catch {
    return null;
  }
}

export async function generateRichInvoicePdf(payload: InvoicePayload): Promise<ToolResult> {
  if (payload.items.length === 0) {
    throw new Error('Add at least one line item before creating the invoice.');
  }

  const totals = calculateInvoiceTotals(payload);
  const cur = pdfCurrencyPrefix(payload.currency);
  const fmt = (v: number) => `${cur}${v.toFixed(2)}`;

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const [ar, ag, ab] = hexToRgbTuple(payload.accentHex || '#f97316');
  const accent = rgb(ar, ag, ab);
  const darkInk = rgb(0.1, 0.1, 0.13);
  const mutedInk = rgb(0.42, 0.42, 0.46);
  const lightBg = rgb(0.96, 0.95, 0.93);

  const logoImg = await embedDataUrlImage(doc, payload.seller.logoDataUrl);
  const sigImg = await embedDataUrlImage(doc, payload.signatureDataUrl);

  let upiQrImg = null;
  if (payload.seller.upiId?.trim()) {
    try {
      const QRCode = (await import('qrcode')).default;
      const u = new URL('upi://pay');
      u.searchParams.set('pa', payload.seller.upiId.trim());
      if (payload.seller.businessName.trim()) u.searchParams.set('pn', payload.seller.businessName.trim());
      if (totals.balanceDue > 0) u.searchParams.set('am', totals.balanceDue.toFixed(2));
      u.searchParams.set('cu', 'INR');
      if (payload.invoiceNumber.trim()) u.searchParams.set('tn', `Invoice ${payload.invoiceNumber.trim()}`);
      const qrPng = await QRCode.toDataURL(u.toString(), { width: 240, margin: 1 });
      upiQrImg = await embedDataUrlImage(doc, qrPng);
    } catch {
      upiQrImg = null;
    }
  }

  let page: PDFPage = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const margin = 40;
  let y = height - 40;

  // Header by template
  if (payload.template === 'modern') {
    page.drawRectangle({ x: 0, y: height - 116, width, height: 116, color: accent });
    let titleX = margin;
    if (logoImg) {
      const lh = 48;
      const lw = (logoImg.width / logoImg.height) * lh;
      page.drawImage(logoImg, { x: margin, y: height - 82, width: Math.min(90, lw), height: lh });
      titleX = margin + Math.min(90, lw) + 14;
    }
    page.drawText('INVOICE', { x: titleX, y: height - 56, size: 26, font: bold, color: rgb(1, 1, 1) });
    page.drawText(`#${sanitizePdfText(payload.invoiceNumber || 'INV-001')}`, {
      x: titleX,
      y: height - 78,
      size: 11,
      font: bold,
      color: rgb(1, 1, 1),
    });

    const statusColor =
      payload.status === 'Paid' ? rgb(0.1, 0.72, 0.45) : payload.status === 'Draft' ? rgb(0.45, 0.45, 0.5) : rgb(0.12, 0.12, 0.15);
    page.drawRectangle({ x: width - 120, y: height - 58, width: 80, height: 22, color: statusColor });
    page.drawText(payload.status.toUpperCase(), { x: width - 104, y: height - 51, size: 9.5, font: bold, color: rgb(1, 1, 1) });
    y = height - 142;
  } else if (payload.template === 'classic') {
    page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: accent });
    let titleX = margin;
    if (logoImg) {
      const lh = 46;
      const lw = (logoImg.width / logoImg.height) * lh;
      page.drawImage(logoImg, { x: margin, y: height - 74, width: Math.min(90, lw), height: lh });
      titleX = margin + Math.min(90, lw) + 14;
    }
    page.drawText('INVOICE', { x: titleX, y: height - 52, size: 24, font: bold, color: darkInk });
    page.drawText(`#${sanitizePdfText(payload.invoiceNumber || 'INV-001')}  ·  ${payload.status.toUpperCase()}`, {
      x: titleX,
      y: height - 72,
      size: 10.5,
      font: bold,
      color: accent,
    });
    y = height - 106;
  } else {
    // minimal
    page.drawText('INVOICE', { x: margin, y: height - 48, size: 20, font: bold, color: darkInk });
    page.drawText(`#${sanitizePdfText(payload.invoiceNumber || 'INV-001')} (${payload.status})`, {
      x: margin,
      y: height - 66,
      size: 10,
      font,
      color: mutedInk,
    });
    y = height - 92;
  }

  // Metadata right block
  const metaRightY = payload.template === 'modern' ? height - 82 : height - 50;
  page.drawText(`Issued: ${payload.issueDate || '-'}`, { x: width - 160, y: metaRightY, size: 9.5, font, color: payload.template === 'modern' ? rgb(1, 1, 1) : mutedInk });
  if (payload.dueDate) {
    page.drawText(`Due: ${payload.dueDate}`, { x: width - 160, y: metaRightY - 14, size: 9.5, font, color: payload.template === 'modern' ? rgb(1, 1, 1) : mutedInk });
  }
  if (payload.paymentTerms) {
    page.drawText(sanitizePdfText(payload.paymentTerms), { x: width - 160, y: metaRightY - 28, size: 9, font, color: payload.template === 'modern' ? rgb(1, 1, 1) : mutedInk });
  }

  // From & Bill To columns
  const drawParty = (heading: string, x: number, startY: number, lines: string[]): number => {
    let py = startY;
    page.drawText(heading, { x, y: py, size: 8.5, font: bold, color: accent });
    py -= 15;
    lines.forEach((ln, idx) => {
      for (const wrapped of wrapText(ln, idx === 0 ? bold : font, idx === 0 ? 11.5 : 9.2, 220)) {
        page.drawText(wrapped, { x, y: py, size: idx === 0 ? 11.5 : 9.2, font: idx === 0 ? bold : font, color: idx === 0 ? darkInk : mutedInk });
        py -= idx === 0 ? 14 : 12;
      }
    });
    return py;
  };

  const sellerLines = [
    payload.seller.businessName || 'My Business',
    ...(payload.seller.address ? [payload.seller.address] : []),
    ...[payload.seller.phone, payload.seller.email].filter(Boolean) as string[],
    ...(payload.seller.gstin ? [`GSTIN/Tax ID: ${payload.seller.gstin}`] : []),
  ];
  const clientLines = [
    payload.client.name || 'Client',
    ...(payload.client.company ? [payload.client.company] : []),
    ...(payload.client.address ? [payload.client.address] : []),
    ...(payload.client.contact ? [payload.client.contact] : []),
    ...(payload.client.gstin ? [`GSTIN: ${payload.client.gstin}`] : []),
  ];

  const yLeftEnd = drawParty('FROM', margin, y, sellerLines);
  const yRightEnd = drawParty('BILL TO', 325, y, clientLines);
  y = Math.min(yLeftEnd, yRightEnd) - 18;

  // Table header
  const drawTableHeader = () => {
    page.drawRectangle({ x: margin, y: y - 8, width: width - margin * 2, height: 24, color: lightBg });
    page.drawText('Item / Description', { x: margin + 8, y, size: 9.5, font: bold, color: darkInk });
    page.drawText('Qty', { x: 330, y, size: 9.5, font: bold, color: darkInk });
    page.drawText('Rate', { x: 382, y, size: 9.5, font: bold, color: darkInk });
    page.drawText('Disc', { x: 448, y, size: 9.5, font: bold, color: darkInk });
    page.drawText('Amount', { x: 498, y, size: 9.5, font: bold, color: darkInk });
    y -= 26;
  };

  drawTableHeader();

  for (const item of payload.items) {
    if (y < 140) {
      page = doc.addPage([595.28, 841.89]);
      y = height - 56;
      drawTableHeader();
    }
    const gross = Math.max(0, item.qty) * Math.max(0, item.unitPrice);
    const lineDisc = gross * (Math.max(0, Math.min(100, item.discountPercent)) / 100);
    const lineTotal = gross - lineDisc;

    page.drawText(sanitizePdfText(item.name || 'Item').slice(0, 42), { x: margin + 8, y, size: 10, font: bold, color: darkInk });
    page.drawText(String(item.qty), { x: 330, y, size: 9.5, font, color: darkInk });
    page.drawText(fmt(item.unitPrice), { x: 382, y, size: 9.5, font, color: darkInk });
    page.drawText(item.discountPercent > 0 ? `${item.discountPercent}%` : '-', { x: 448, y, size: 9.5, font, color: mutedInk });
    page.drawText(fmt(lineTotal), { x: 498, y, size: 10, font: bold, color: darkInk });

    if (item.description?.trim()) {
      y -= 13;
      page.drawText(sanitizePdfText(item.description.trim()).slice(0, 56), { x: margin + 8, y, size: 8.5, font, color: mutedInk });
    }
    y -= 18;
    page.drawLine({ start: { x: margin, y: y + 6 }, end: { x: width - margin, y: y + 6 }, thickness: 0.5, color: rgb(0.9, 0.9, 0.92) });
  }

  // Ensure enough room for totals + payment footer
  if (y < 230) {
    page = doc.addPage([595.28, 841.89]);
    y = height - 56;
  }

  // Totals block (right side)
  y -= 12;
  const drawTotal = (label: string, value: string, strong = false) => {
    page.drawText(label, { x: 345, y, size: strong ? 11.5 : 9.5, font: strong ? bold : font, color: strong ? darkInk : mutedInk });
    page.drawText(value, { x: 478, y, size: strong ? 11.5 : 9.5, font: bold, color: strong ? accent : darkInk });
    y -= strong ? 20 : 16;
  };

  drawTotal('Subtotal', fmt(totals.subtotal));
  if (totals.overallDiscount > 0) drawTotal('Discount', `-${fmt(totals.overallDiscount)}`);
  if (payload.taxMode === 'cgst_sgst' && totals.taxTotal > 0) {
    drawTotal(`CGST (${(payload.taxPercent / 2).toFixed(1)}%)`, fmt(totals.cgst));
    drawTotal(`SGST (${(payload.taxPercent / 2).toFixed(1)}%)`, fmt(totals.sgst));
  } else if (payload.taxMode === 'igst' && totals.taxTotal > 0) {
    drawTotal(`IGST (${payload.taxPercent}%)`, fmt(totals.igst));
  } else if (totals.taxTotal > 0) {
    drawTotal(`Tax (${payload.taxPercent}%)`, fmt(totals.taxTotal));
  }
  if (totals.shipping > 0) drawTotal('Shipping / Fee', fmt(totals.shipping));
  if (totals.amountPaid > 0) {
    drawTotal('Total', fmt(totals.grandTotal));
    drawTotal('Amount Paid', `-${fmt(totals.amountPaid)}`);
  }
  drawTotal('BALANCE DUE', fmt(totals.balanceDue), true);

  if (payload.includeAmountInWords) {
    const inWords = amountToWords(totals.balanceDue, payload.currency);
    page.drawText(`In Words: ${sanitizePdfText(inWords).slice(0, 74)}`, { x: margin, y: y + 4, size: 8.5, font: bold, color: mutedInk });
    y -= 16;
  }

  // Payment, UPI QR & Signature Footer
  let footY = Math.min(y - 16, 190);
  if (upiQrImg) {
    page.drawImage(upiQrImg, { x: margin, y: footY - 82, width: 82, height: 82 });
    page.drawText('Scan to Pay via UPI', { x: margin, y: footY - 94, size: 8, font: bold, color: darkInk });
    if (payload.seller.upiId) {
      page.drawText(sanitizePdfText(payload.seller.upiId), { x: margin, y: footY - 105, size: 8, font, color: mutedInk });
    }
  }

  const bankX = upiQrImg ? margin + 102 : margin;
  let bankY = footY - 10;
  if (payload.seller.bankName || payload.seller.bankAccountNumber) {
    page.drawText('BANK DETAILS', { x: bankX, y: bankY, size: 8.5, font: bold, color: accent });
    bankY -= 13;
    const bankLines = [
      payload.seller.bankName,
      payload.seller.bankAccountName ? `A/C Name: ${payload.seller.bankAccountName}` : '',
      payload.seller.bankAccountNumber ? `A/C No: ${payload.seller.bankAccountNumber}` : '',
      payload.seller.bankIfsc ? `IFSC / Routing: ${payload.seller.bankIfsc}` : '',
    ].filter(Boolean) as string[];
    for (const ln of bankLines) {
      page.drawText(sanitizePdfText(ln).slice(0, 48), { x: bankX, y: bankY, size: 8.5, font, color: darkInk });
      bankY -= 11;
    }
  }

  if (sigImg) {
    const sh = 42;
    const sw = Math.min(130, (sigImg.width / sigImg.height) * sh);
    page.drawImage(sigImg, { x: width - margin - sw, y: footY - 56, width: sw, height: sh });
    page.drawText('Authorized Signature', { x: width - margin - 105, y: footY - 70, size: 8, font: bold, color: mutedInk });
  }

  if (payload.notes?.trim()) {
    const noteY = 48;
    page.drawText('Notes & Terms:', { x: margin, y: noteY + 14, size: 8.5, font: bold, color: darkInk });
    const noteLines = wrapText(payload.notes.trim(), font, 8.5, width - margin * 2).slice(0, 2);
    noteLines.forEach((ln, i) => {
      page.drawText(ln, { x: margin, y: noteY - i * 11, size: 8.5, font, color: mutedInk });
    });
  }

  const outBytes = await doc.save();
  const safeNum = (payload.invoiceNumber || 'INV-001').replace(/[^a-zA-Z0-9_-]/g, '');
  const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
  const sym = uiCurrencySymbol(payload.currency);

  return {
    type: 'preview',
    file: {
      name: `invoice-${safeNum}.pdf`,
      mimeType: 'application/pdf',
      data: blob,
      previewUrl: URL.createObjectURL(blob),
    },
    meta: [
      { label: 'Invoice', value: `#${payload.invoiceNumber || 'INV-001'}` },
      { label: 'Items', value: String(payload.items.length) },
      { label: 'Balance Due', value: `${sym}${totals.balanceDue.toFixed(2)}` },
    ],
  };
}
