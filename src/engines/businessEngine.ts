import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pdfResult(bytes: Uint8Array, name: string, meta: Array<{ label: string; value: string }>): ToolResult {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Generated PDF is empty (0 bytes).');
  }
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const blob = new Blob([safe], { type: 'application/pdf' });
  return {
    type: 'file',
    file: { name, mimeType: 'application/pdf', data: blob },
    text: `${name} (${formatBytes(blob.size)})`,
    meta,
  };
}

interface LineItem {
  desc: string;
  qty: number;
  price: number;
}

function parseLineItems(raw: string): LineItem[] {
  return raw
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      if (parts.length >= 3) {
        return {
          desc: parts[0],
          qty: Number(parts[1]) || 1,
          price: Number(parts[2]) || 0,
        };
      }
      if (parts.length === 2) {
        return { desc: parts[0], qty: 1, price: Number(parts[1]) || 0 };
      }
      return { desc: parts[0], qty: 1, price: 0 };
    });
}

export async function generateInvoicePdf(options: {
  businessName: string;
  clientName: string;
  invoiceNumber: string;
  itemsRaw: string;
  taxPercent: number;
  discountPercent: number;
  currency: string;
  notes?: string;
}): Promise<ToolResult> {
  const items = parseLineItems(options.itemsRaw);
  if (items.length === 0) {
    throw new Error('Add at least one line item (format: Item, Qty, Unit Price).');
  }

  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const discountAmt = subtotal * (Math.max(0, options.discountPercent) / 100);
  const taxable = subtotal - discountAmt;
  const taxAmt = taxable * (Math.max(0, options.taxPercent) / 100);
  const total = taxable + taxAmt;
  const cur = options.currency || '$';

  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();

  // Header bar
  page.drawRectangle({ x: 0, y: height - 108, width, height: 108, color: rgb(0.11, 0.11, 0.13) });
  page.drawText('INVOICE', { x: 42, y: height - 56, size: 26, font: bold, color: rgb(0.98, 0.75, 0.14) });
  page.drawText(`#${options.invoiceNumber || 'INV-001'}`, { x: 42, y: height - 80, size: 11, font, color: rgb(0.88, 0.88, 0.9) });
  page.drawText(`Date: ${new Date().toISOString().slice(0, 10)}`, { x: width - 165, y: height - 60, size: 10.5, font, color: rgb(0.88, 0.88, 0.9) });

  // From / Bill To
  let y = height - 150;
  page.drawText('FROM', { x: 42, y, size: 8.5, font: bold, color: rgb(0.45, 0.45, 0.48) });
  page.drawText('BILL TO', { x: 320, y, size: 8.5, font: bold, color: rgb(0.45, 0.45, 0.48) });
  y -= 18;
  page.drawText(options.businessName || 'My Business', { x: 42, y, size: 12.5, font: bold, color: rgb(0.1, 0.1, 0.12) });
  page.drawText(options.clientName || 'Client', { x: 320, y, size: 12.5, font: bold, color: rgb(0.1, 0.1, 0.12) });

  // Table header
  y -= 44;
  page.drawRectangle({ x: 42, y: y - 8, width: width - 84, height: 26, color: rgb(0.95, 0.94, 0.91) });
  page.drawText('Description', { x: 52, y, size: 10, font: bold, color: rgb(0.15, 0.15, 0.18) });
  page.drawText('Qty', { x: 345, y, size: 10, font: bold, color: rgb(0.15, 0.15, 0.18) });
  page.drawText('Price', { x: 405, y, size: 10, font: bold, color: rgb(0.15, 0.15, 0.18) });
  page.drawText('Amount', { x: 485, y, size: 10, font: bold, color: rgb(0.15, 0.15, 0.18) });

  y -= 28;
  for (const item of items) {
    if (y < 140) break;
    const lineTotal = item.qty * item.price;
    page.drawText(item.desc.slice(0, 42), { x: 52, y, size: 10, font, color: rgb(0.18, 0.18, 0.2) });
    page.drawText(String(item.qty), { x: 345, y, size: 10, font, color: rgb(0.18, 0.18, 0.2) });
    page.drawText(`${cur}${item.price.toFixed(2)}`, { x: 405, y, size: 10, font, color: rgb(0.18, 0.18, 0.2) });
    page.drawText(`${cur}${lineTotal.toFixed(2)}`, { x: 485, y, size: 10, font: bold, color: rgb(0.1, 0.1, 0.12) });
    y -= 24;
  }

  // Totals
  y -= 16;
  page.drawLine({ start: { x: 340, y: y + 12 }, end: { x: width - 42, y: y + 12 }, thickness: 1, color: rgb(0.8, 0.8, 0.82) });
  const drawTotalRow = (label: string, val: string, isGrand = false) => {
    page.drawText(label, { x: 360, y, size: isGrand ? 12 : 10, font: isGrand ? bold : font, color: rgb(0.15, 0.15, 0.18) });
    page.drawText(val, { x: 475, y, size: isGrand ? 12 : 10, font: bold, color: isGrand ? rgb(0.92, 0.35, 0.05) : rgb(0.15, 0.15, 0.18) });
    y -= isGrand ? 24 : 18;
  };

  drawTotalRow('Subtotal', `${cur}${subtotal.toFixed(2)}`);
  if (discountAmt > 0) drawTotalRow(`Discount (${options.discountPercent}%)`, `-${cur}${discountAmt.toFixed(2)}`);
  if (taxAmt > 0) drawTotalRow(`Tax (${options.taxPercent}%)`, `${cur}${taxAmt.toFixed(2)}`);
  drawTotalRow('TOTAL', `${cur}${total.toFixed(2)}`, true);

  if (options.notes?.trim()) {
    page.drawText('Notes:', { x: 42, y: 92, size: 9, font: bold, color: rgb(0.4, 0.4, 0.45) });
    page.drawText(options.notes.trim().slice(0, 95), { x: 42, y: 76, size: 9.5, font, color: rgb(0.3, 0.3, 0.35) });
  }

  page.drawText('Generated offline with patchUP', { x: 42, y: 34, size: 8, font, color: rgb(0.55, 0.55, 0.58) });

  const outBytes = await doc.save();
  const safeNum = (options.invoiceNumber || 'INV-001').replace(/[^a-zA-Z0-9_-]/g, '');
  return pdfResult(outBytes, `invoice-${safeNum}.pdf`, [
    { label: 'Items', value: String(items.length) },
    { label: 'Subtotal', value: `${cur}${subtotal.toFixed(2)}` },
    { label: 'Total', value: `${cur}${total.toFixed(2)}` },
  ]);
}

export async function generateReceiptPdf(options: {
  merchant: string;
  payer: string;
  amount: number;
  currency: string;
  method: string;
  purpose: string;
}): Promise<ToolResult> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 560]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const cur = options.currency || '$';
  const ref = `RCPT-${Date.now().toString().slice(-6)}`;

  page.drawRectangle({ x: 0, y: height - 92, width, height: 92, color: rgb(0.06, 0.5, 0.35) });
  page.drawText('PAYMENT RECEIPT', { x: 32, y: height - 48, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText(ref, { x: 32, y: height - 70, size: 10.5, font, color: rgb(0.85, 0.98, 0.92) });

  let y = height - 135;
  const row = (label: string, value: string) => {
    page.drawText(label, { x: 32, y, size: 10, font, color: rgb(0.45, 0.45, 0.48) });
    page.drawText(value, { x: 160, y, size: 11, font: bold, color: rgb(0.1, 0.1, 0.12) });
    y -= 28;
  };

  row('Date', new Date().toISOString().slice(0, 10));
  row('Received By', options.merchant || 'Merchant');
  row('Received From', options.payer || 'Customer');
  row('Payment Method', options.method || 'Cash');
  row('For / Purpose', (options.purpose || 'Payment').slice(0, 32));

  y -= 16;
  page.drawRectangle({ x: 32, y: y - 16, width: width - 64, height: 52, color: rgb(0.95, 0.96, 0.95) });
  page.drawText('AMOUNT PAID', { x: 48, y: y + 4, size: 10, font: bold, color: rgb(0.3, 0.35, 0.32) });
  page.drawText(`${cur}${options.amount.toFixed(2)}`, { x: width - 165, y: y + 2, size: 18, font: bold, color: rgb(0.06, 0.5, 0.35) });

  page.drawText('Generated offline with patchUP', { x: 32, y: 34, size: 8, font, color: rgb(0.55, 0.55, 0.58) });

  const outBytes = await doc.save();
  return pdfResult(outBytes, `receipt-${ref}.pdf`, [
    { label: 'Amount', value: `${cur}${options.amount.toFixed(2)}` },
    { label: 'Method', value: options.method || 'Cash' },
    { label: 'Ref', value: ref },
  ]);
}

export function calculateProfitMargin(cost: number, revenue: number): ToolResult {
  if (revenue <= 0) throw new Error('Selling price / revenue must be greater than 0.');
  const profit = revenue - cost;
  const margin = (profit / revenue) * 100;
  const markup = cost > 0 ? (profit / cost) * 100 : 0;

  return {
    type: 'text',
    text: [
      `Profit: ${profit.toFixed(2)}`,
      `Profit Margin: ${margin.toFixed(2)}%`,
      `Equivalent Markup: ${markup.toFixed(2)}%`,
    ].join('\n'),
    meta: [
      { label: 'Profit', value: profit.toFixed(2) },
      { label: 'Margin', value: `${margin.toFixed(1)}%` },
      { label: 'Markup', value: `${markup.toFixed(1)}%` },
    ],
  };
}

export function calculateMarkupPrice(cost: number, markupPercent: number): ToolResult {
  if (cost < 0) throw new Error('Cost cannot be negative.');
  const profit = cost * (markupPercent / 100);
  const price = cost + profit;
  const margin = price > 0 ? (profit / price) * 100 : 0;

  return {
    type: 'text',
    text: [
      `Cost: ${cost.toFixed(2)}`,
      `Markup (${markupPercent}%): +${profit.toFixed(2)}`,
      `Selling Price: ${price.toFixed(2)}`,
      `Resulting Margin: ${margin.toFixed(2)}%`,
    ].join('\n'),
    meta: [
      { label: 'Sell Price', value: price.toFixed(2) },
      { label: 'Profit', value: profit.toFixed(2) },
      { label: 'Margin', value: `${margin.toFixed(1)}%` },
    ],
  };
}

export function calculateBreakEven(
  fixedCosts: number,
  pricePerUnit: number,
  variableCostPerUnit: number
): ToolResult {
  const contribution = pricePerUnit - variableCostPerUnit;
  if (contribution <= 0) {
    throw new Error('Price per unit must be higher than variable cost per unit.');
  }
  const units = Math.ceil(fixedCosts / contribution);
  const revenue = units * pricePerUnit;

  return {
    type: 'text',
    text: [
      `Break-Even Units: ${units.toLocaleString()} units`,
      `Break-Even Revenue: ${revenue.toFixed(2)}`,
      `Contribution per Unit: ${contribution.toFixed(2)}`,
    ].join('\n'),
    meta: [
      { label: 'Units', value: units.toLocaleString() },
      { label: 'Revenue', value: revenue.toFixed(0) },
      { label: 'Margin/Unit', value: contribution.toFixed(2) },
    ],
  };
}

export function splitBusinessExpense(total: number, people: number, taxPercent = 0): ToolResult {
  if (people <= 0) throw new Error('Number of people must be at least 1.');
  const tax = total * (Math.max(0, taxPercent) / 100);
  const grandTotal = total + tax;
  const each = grandTotal / people;

  return {
    type: 'text',
    text: [
      `Subtotal: ${total.toFixed(2)}`,
      `Tax (${taxPercent}%): ${tax.toFixed(2)}`,
      `Grand Total: ${grandTotal.toFixed(2)}`,
      `Each Person (${people}): ${each.toFixed(2)}`,
    ].join('\n'),
    meta: [
      { label: 'Total', value: grandTotal.toFixed(2) },
      { label: 'Each', value: each.toFixed(2) },
      { label: 'People', value: String(people) },
    ],
  };
}
