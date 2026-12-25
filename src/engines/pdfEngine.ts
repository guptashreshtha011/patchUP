import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pdfBytesToResult(bytes: Uint8Array, filename: string, meta?: Array<{ label: string; value: string }>): ToolResult {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Generated PDF is empty (0 bytes).');
  }
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: 'application/pdf' });
  if (blob.size === 0 || blob.type !== 'application/pdf') {
    throw new Error('Failed to create a valid PDF file.');
  }
  return {
    type: 'file',
    file: {
      name: filename,
      mimeType: 'application/pdf',
      data: blob,
    },
    text: `${filename} (${formatBytes(blob.size)})`,
    meta: meta ?? [{ label: 'Size', value: formatBytes(blob.size) }],
  };
}

/** Parses 1-indexed page ranges like "1-3, 5, 7-9" into sorted unique 0-based indices. */
export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const trimmed = rangeStr.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const match = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) {
      throw new Error(`Invalid page range token: "${token}". Use format like "1-3, 5".`);
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
      throw new Error(`Page range "${token}" is out of bounds (1–${totalPages}).`);
    }
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let p = lo; p <= hi; p++) {
      indices.add(p - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export async function mergePdfs(files: File[]): Promise<ToolResult> {
  if (files.length < 2) {
    throw new Error('Select at least 2 PDF files to merge.');
  }
  const merged = await PDFDocument.create();
  for (const file of files) {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of copied) merged.addPage(page);
  }
  const outBytes = await merged.save();
  return pdfBytesToResult(outBytes, 'merged-patchup.pdf', [
    { label: 'Files', value: String(files.length) },
    { label: 'Pages', value: String(merged.getPageCount()) },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function splitPdf(file: File, rangeStr: string): Promise<ToolResult> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = src.getPageCount();
  const indices = parsePageRange(rangeStr, total);
  if (indices.length === 0) {
    throw new Error('No pages matched that range.');
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  for (const page of copied) out.addPage(page);
  const outBytes = await out.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-split.pdf`, [
    { label: 'Original', value: `${total} pg` },
    { label: 'Extracted', value: `${indices.length} pg` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function deletePdfPages(file: File, rangeStr: string): Promise<ToolResult> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = src.getPageCount();
  const toDelete = new Set(parsePageRange(rangeStr, total));
  const keepIndices = src.getPageIndices().filter((i) => !toDelete.has(i));
  if (keepIndices.length === 0) {
    throw new Error('Cannot delete every page in the PDF.');
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  for (const page of copied) out.addPage(page);
  const outBytes = await out.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-trimmed.pdf`, [
    { label: 'Removed', value: `${toDelete.size} pg` },
    { label: 'Remaining', value: `${keepIndices.length} pg` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function rotatePdfPages(
  file: File,
  angleDeg: number,
  rangeStr?: string
): Promise<ToolResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const indices = parsePageRange(rangeStr ?? '', doc.getPageCount());
  for (const idx of indices) {
    const page = doc.getPage(idx);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDeg) % 360));
  }
  const outBytes = await doc.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-rotated.pdf`, [
    { label: 'Rotated', value: `${indices.length} pg` },
    { label: 'Angle', value: `${angleDeg}°` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function addPdfWatermark(
  file: File,
  text: string,
  options?: { opacity?: number; fontSize?: number; angle?: number; colorHex?: string }
): Promise<ToolResult> {
  if (!text.trim()) {
    throw new Error('Enter watermark text.');
  }
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const opacity = Math.min(1, Math.max(0.05, options?.opacity ?? 0.25));
  const fontSize = Math.min(120, Math.max(12, options?.fontSize ?? 42));
  const angle = options?.angle ?? 35;

  const hex = (options?.colorHex ?? '#64748b').replace('#', '');
  const r = parseInt(hex.slice(0, 2) || '64', 16) / 255;
  const g = parseInt(hex.slice(2, 4) || '74', 16) / 255;
  const b = parseInt(hex.slice(4, 6) || '8b', 16) / 255;

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    page.drawText(text, {
      x: Math.max(20, (width - textWidth * Math.cos((angle * Math.PI) / 180)) / 2),
      y: height / 2,
      size: fontSize,
      font,
      color: rgb(r, g, b),
      opacity,
      rotate: degrees(angle),
    });
  }

  const outBytes = await doc.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-watermarked.pdf`, [
    { label: 'Pages', value: String(doc.getPageCount()) },
    { label: 'Opacity', value: `${Math.round(opacity * 100)}%` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function addPdfPageNumbers(file: File, position: 'bottom-center' | 'bottom-right' = 'bottom-center'): Promise<ToolResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  pages.forEach((page, i) => {
    const { width } = page.getSize();
    const label = `${i + 1} / ${pages.length}`;
    const labelWidth = font.widthOfTextAtSize(label, 10);
    page.drawText(label, {
      x: position === 'bottom-right' ? width - labelWidth - 28 : (width - labelWidth) / 2,
      y: 20,
      size: 10,
      font,
      color: rgb(0.35, 0.35, 0.4),
    });
  });

  const outBytes = await doc.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-numbered.pdf`, [
    { label: 'Pages', value: String(pages.length) },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function imagesToPdf(
  files: File[],
  pageSize: 'fit' | 'a4' | 'letter' = 'a4'
): Promise<ToolResult> {
  if (files.length === 0) {
    throw new Error('Select at least one image file.');
  }
  const doc = await PDFDocument.create();

  const convertViaCanvasPng = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Unable to decode image "${file.name}". Convert HEIC/HEIF first if needed.`));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const pngBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`PNG conversion failed for "${file.name}".`))), 'image/png')
      );
      return doc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = file.type.toLowerCase();
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let embedded;

    try {
      if (mime === 'image/png' || (!mime && ext === 'png')) {
        embedded = await doc.embedPng(bytes);
      } else if (mime === 'image/jpeg' || mime === 'image/jpg' || (!mime && (ext === 'jpg' || ext === 'jpeg'))) {
        embedded = await doc.embedJpg(bytes);
      } else {
        embedded = await convertViaCanvasPng(file);
      }
    } catch {
      // Mismatched extension or empty Android MIME type — decode & re-encode cleanly via Canvas
      embedded = await convertViaCanvasPng(file);
    }

    if (pageSize === 'fit') {
      const page = doc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
    } else {
      const [pw, ph] = pageSize === 'a4' ? [595.28, 841.89] : [612, 792];
      const margin = 28;
      const scale = Math.min((pw - margin * 2) / embedded.width, (ph - margin * 2) / embedded.height);
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;
      const page = doc.addPage([pw, ph]);
      page.drawImage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
  }

  const outBytes = await doc.save();
  return pdfBytesToResult(outBytes, 'images-patchup.pdf', [
    { label: 'Images', value: String(files.length) },
    { label: 'Pages', value: String(doc.getPageCount()) },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function inspectPdfInfo(file: File): Promise<ToolResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const pages = doc.getPages();
  const first = pages[0]?.getSize();
  const lines = [
    `File: ${file.name}`,
    `Size: ${formatBytes(file.size)}`,
    `Pages: ${pages.length}`,
    first ? `First page: ${Math.round(first.width)} × ${Math.round(first.height)} pt` : '',
    `Title: ${doc.getTitle() || '(none)'}`,
    `Author: ${doc.getAuthor() || '(none)'}`,
    `Subject: ${doc.getSubject() || '(none)'}`,
    `Creator: ${doc.getCreator() || '(none)'}`,
    `Producer: ${doc.getProducer() || '(none)'}`,
    `Keywords: ${doc.getKeywords() || '(none)'}`,
  ].filter(Boolean);

  return {
    type: 'text',
    filename: `${file.name.replace(/\.pdf$/i, '')}-info.txt`,
    text: lines.join('\n'),
    meta: [
      { label: 'Pages', value: String(pages.length) },
      { label: 'Size', value: formatBytes(file.size) },
      { label: 'Encrypted', value: doc.isEncrypted ? 'Yes' : 'No' },
    ],
  };
}

export async function editPdfMetadata(
  file: File,
  meta: { title?: string; author?: string; subject?: string; keywords?: string }
): Promise<ToolResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  if (meta.title !== undefined && meta.title.trim()) doc.setTitle(meta.title.trim());
  if (meta.author !== undefined && meta.author.trim()) doc.setAuthor(meta.author.trim());
  if (meta.subject !== undefined && meta.subject.trim()) doc.setSubject(meta.subject.trim());
  if (meta.keywords !== undefined && meta.keywords.trim()) {
    doc.setKeywords(
      meta.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    );
  }
  doc.setModificationDate(new Date());
  const outBytes = await doc.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-meta.pdf`, [
    { label: 'Pages', value: String(doc.getPageCount()) },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export interface PdfPageSummary {
  originalIndex: number;
  width: number;
  height: number;
  rotation: number;
  deleted: boolean;
}

export async function loadPdfPageSummaries(file: File): Promise<PdfPageSummary[]> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  return doc.getPages().map((page, index) => {
    const { width, height } = page.getSize();
    return {
      originalIndex: index,
      width: Math.round(width),
      height: Math.round(height),
      rotation: page.getRotation().angle,
      deleted: false,
    };
  });
}

export async function exportReorderedPdf(
  file: File,
  pages: PdfPageSummary[]
): Promise<ToolResult> {
  const active = pages.filter((p) => !p.deleted);
  if (active.length === 0) {
    throw new Error('Keep at least one page before exporting.');
  }
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(
    src,
    active.map((p) => p.originalIndex)
  );
  copied.forEach((page, i) => {
    page.setRotation(degrees(active[i].rotation % 360));
    out.addPage(page);
  });
  const outBytes = await out.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-edited.pdf`, [
    { label: 'Pages', value: String(active.length) },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function duplicatePdfPages(
  file: File,
  rangeStr: string,
  copies = 2
): Promise<ToolResult> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = src.getPageCount();
  const toDuplicate = new Set(parsePageRange(rangeStr, total));
  const repeatCount = Math.min(10, Math.max(2, Math.round(copies)));

  const out = await PDFDocument.create();
  for (let i = 0; i < total; i++) {
    const times = toDuplicate.has(i) ? repeatCount : 1;
    for (let c = 0; c < times; c++) {
      const [copied] = await out.copyPages(src, [i]);
      out.addPage(copied);
    }
  }

  const outBytes = await out.save();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-duplicated.pdf`, [
    { label: 'Before', value: `${total} pg` },
    { label: 'After', value: `${out.getPageCount()} pg` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

export async function compressPdfFile(file: File): Promise<ToolResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });
  const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
  const delta = Math.round(((file.size - outBytes.byteLength) / Math.max(1, file.size)) * 100);
  return pdfBytesToResult(outBytes, `${baseName}-compact.pdf`, [
    { label: 'Original', value: formatBytes(file.size) },
    { label: 'Compact', value: formatBytes(outBytes.byteLength) },
    { label: 'Change', value: delta >= 0 ? `${delta}% smaller` : `${Math.abs(delta)}% larger` },
  ]);
}

export async function signPdfWithSignature(
  pdfFile: File,
  signatureBlob: Blob,
  options?: {
    pageNumber?: number;
    placement?: 'bottom-right' | 'bottom-left' | 'bottom-center';
    widthPt?: number;
    /** Optional exact center X as fraction of page width (0..1) */
    xCenterFrac?: number;
    /** Optional exact center Y measured from TOP of page as fraction of page height (0..1) */
    yCenterFrac?: number;
    /** Optional signature width as fraction of page width (0.08..0.85) */
    widthFrac?: number;
  }
): Promise<ToolResult> {
  const doc = await PDFDocument.load(await pdfFile.arrayBuffer(), { ignoreEncryption: true });
  const pageCount = doc.getPageCount();
  const pageIdx = Math.min(pageCount - 1, Math.max(0, (options?.pageNumber ?? pageCount) - 1));
  const page = doc.getPage(pageIdx);
  const { width, height } = page.getSize();

  const sigBytes = new Uint8Array(await signatureBlob.arrayBuffer());
  const embedded = await doc.embedPng(sigBytes);

  const hasExactCoords =
    typeof options?.xCenterFrac === 'number' && typeof options?.yCenterFrac === 'number';

  const targetW =
    typeof options?.widthFrac === 'number'
      ? Math.min(width * 0.88, Math.max(40, width * options.widthFrac))
      : Math.min(width - 60, Math.max(60, options?.widthPt ?? 150));
  const targetH = (embedded.height / embedded.width) * targetW;

  let x: number;
  let y: number;

  if (hasExactCoords) {
    const cx = Math.max(0, Math.min(1, options!.xCenterFrac!)) * width;
    const cyFromTop = Math.max(0, Math.min(1, options!.yCenterFrac!)) * height;
    x = Math.max(0, Math.min(width - targetW, cx - targetW / 2));
    // PDF origin is bottom-left
    const cyFromBottom = height - cyFromTop;
    y = Math.max(0, Math.min(height - targetH, cyFromBottom - targetH / 2));
  } else {
    const placement = options?.placement ?? 'bottom-right';
    x =
      placement === 'bottom-left'
        ? 36
        : placement === 'bottom-center'
          ? (width - targetW) / 2
          : width - targetW - 36;
    y = 42;
  }

  page.drawImage(embedded, {
    x,
    y,
    width: targetW,
    height: targetH,
  });

  const outBytes = await doc.save();
  const baseName = pdfFile.name.replace(/\.pdf$/i, '') || 'document';
  return pdfBytesToResult(outBytes, `${baseName}-signed.pdf`, [
    { label: 'Signed Page', value: `${pageIdx + 1} / ${pageCount}` },
    { label: 'Size', value: formatBytes(outBytes.byteLength) },
  ]);
}

/**
 * Checks encryption status offline; if a password is supplied for a protected PDF,
 * decrypts and rebuilds a clean unlocked PDF locally using pdfjs-dist + pdf-lib.
 */
export async function unlockOrInspectPdfSecurity(
  file: File,
  password?: string
): Promise<ToolResult> {
  const rawBuffer = await file.arrayBuffer();
  const probeBytes = new Uint8Array(rawBuffer.slice(0));

  let isEncrypted = false;
  try {
    const probe = await PDFDocument.load(probeBytes, { ignoreEncryption: false });
    isEncrypted = probe.isEncrypted;
  } catch {
    isEncrypted = true;
  }

  if (!isEncrypted) {
    return {
      type: 'text',
      text: `"${file.name}" is NOT password-protected or encrypted.\nYou can edit, merge, split, or sign it freely.`,
      meta: [
        { label: 'Status', value: 'Unlocked' },
        { label: 'Size', value: formatBytes(file.size) },
      ],
    };
  }

  if (!password || !password.trim()) {
    return {
      type: 'text',
      text: `"${file.name}" IS password-protected / encrypted.\nEnter your document password below and run again to export an unlocked copy locally.`,
      meta: [
        { label: 'Status', value: 'Locked' },
        { label: 'Size', value: formatBytes(file.size) },
      ],
    };
  }

  const pdfjsLib = await import('pdfjs-dist');
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(rawBuffer.slice(0)),
    password: password.trim(),
  });

  try {
    const proxy = await loadingTask.promise;
    const outDoc = await PDFDocument.create();

    for (let i = 1; i <= proxy.numPages; i++) {
      const page = await proxy.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Page export failed.'))), 'image/jpeg', 0.9)
      );
      const embedded = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
      const pdfPage = outDoc.addPage([baseVp.width, baseVp.height]);
      pdfPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }

    const outBytes = await outDoc.save({ useObjectStreams: true });
    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
    return pdfBytesToResult(outBytes, `${baseName}-unlocked.pdf`, [
      { label: 'Status', value: 'Unlocked' },
      { label: 'Pages', value: String(proxy.numPages) },
      { label: 'Size', value: formatBytes(outBytes.byteLength) },
    ]);
  } catch {
    throw new Error('Incorrect password or unsupported PDF encryption.');
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}
