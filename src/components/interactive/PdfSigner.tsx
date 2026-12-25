import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Move,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  clearCanvas,
  createSnapshotStack,
  drawStrokeSegment,
  exportCanvasToBlob,
  getRelativePointerPosition,
  pushCanvasSnapshot,
  restoreCanvasSnapshot,
  trimTransparentBounds,
  type StrokePoint,
} from '../../engines/canvasTools';
import { signPdfWithSignature } from '../../engines/pdfEngine';
import { saveOutputFile, shareToolOutput } from '../../lib/native';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps, ToolResult } from '../../types/tool';
import { OutputPreviewModal } from '../OutputPreviewModal';

const INK_COLORS = [
  { id: 'black', hex: '#111827', label: 'Black' },
  { id: 'navy', hex: '#1e3a8a', label: 'Navy' },
  { id: 'blue', hex: '#2563eb', label: 'Blue' },
];

export default function PdfSigner({ initialFiles, onResult }: CustomToolProps) {
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const pageContainerRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<StrokePoint | null>(null);
  const historyRef = useRef(createSnapshotStack(20));
  const pdfTaskRef = useRef<{ destroy: () => Promise<void> } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [targetPage, setTargetPage] = useState(1);
  const [pageImageUrl, setPageImageUrl] = useState<string | null>(null);
  const [renderingPage, setRenderingPage] = useState(false);

  // Interactive signature state (position normalized to 0..1 on the rendered page)
  const [inkColor, setInkColor] = useState('#111827');
  const [hasStroke, setHasStroke] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [sigPreviewUrl, setSigPreviewUrl] = useState<string | null>(null);
  const [xCenterFrac, setXCenterFrac] = useState(0.74);
  const [yCenterFrac, setYCenterFrac] = useState(0.86);
  const [widthFrac, setWidthFrac] = useState(0.28);

  // Preview Signed PDF modal state (BEFORE final save)
  const [signedPreview, setSignedPreview] = useState<ToolResult | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshTrimmedSigUrl = useCallback(() => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    try {
      const trimmed = trimTransparentBounds(canvas, 12);
      setSigPreviewUrl(trimmed.toDataURL('image/png'));
    } catch {
      setSigPreviewUrl(null);
    }
  }, []);

  const renderPdfPage = useCallback(async (file: File, pageNum: number) => {
    setRenderingPage(true);
    setError(null);
    try {
      const pdfjsLib = await import('pdfjs-dist');
      const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

      if (pdfTaskRef.current) {
        await pdfTaskRef.current.destroy().catch(() => {});
        pdfTaskRef.current = null;
      }

      const buf = await file.arrayBuffer();
      const task = pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) });
      pdfTaskRef.current = task;
      const pdf = await task.promise;

      setPageCount(pdf.numPages);
      const clamped = Math.max(1, Math.min(pdf.numPages, pageNum));
      const page = await pdf.getPage(clamped);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.max(0.85, 960 / Math.max(1, baseVp.width)));
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

      setPageImageUrl(canvas.toDataURL('image/jpeg', 0.88));
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t show this PDF page. Try a different PDF.'));
    } finally {
      setRenderingPage(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pdfTaskRef.current) {
        void pdfTaskRef.current.destroy().catch(() => {});
      }
    };
  }, []);

  const handleLoadPdf = useCallback(
    async (selected: File | null) => {
      if (!selected) return;
      setError(null);
      setPdfFile(selected);
      setSignedPreview(null);
      setPreviewOpen(false);
      // Load page count quickly then default to page 1 (or keep within range)
      try {
        const pdfjsLib = await import('pdfjs-dist');
        const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
        const buf = await selected.arrayBuffer();
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) });
        const pdf = await task.promise;
        const lastPage = pdf.numPages;
        setPageCount(lastPage);
        setTargetPage(lastPage);
        await task.destroy().catch(() => {});
        await renderPdfPage(selected, lastPage);
      } catch (err) {
        setError(friendlyError(err, 'Couldn’t open this PDF. It may be damaged or locked.'));
      }
    },
    [renderPdfPage]
  );

  useEffect(() => {
    const first = initialFiles?.[0];
    if (first && (first.type === 'application/pdf' || first.name.toLowerCase().endsWith('.pdf'))) {
      void handleLoadPdf(first);
    }
  }, [initialFiles, handleLoadPdf]);

  const handlePageChange = (nextPage: number) => {
    if (!pdfFile || nextPage < 1 || nextPage > pageCount) return;
    setTargetPage(nextPage);
    void renderPdfPage(pdfFile, nextPage);
  };

  // Signature pad drawing handlers
  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    historyRef.current = pushCanvasSnapshot(historyRef.current, canvas);
    setCanUndo(true);
    setHasStroke(true);
    drawingRef.current = true;
    const pt = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawStrokeSegment(ctx, pt, { x: pt.x + 0.1, y: pt.y + 0.1 }, { color: inkColor, size: 4.5 });
    }
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    const prev = lastPointRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !prev || !ctx) return;
    const next = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    drawStrokeSegment(ctx, prev, next, { color: inkColor, size: 4.5 });
    lastPointRef.current = next;
  };

  const handleSigPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    refreshTrimmedSigUrl();
  };

  const handleUndo = async () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || historyRef.current.history.length === 0) return;
    const next = [...historyRef.current.history];
    const snap = next.pop()!;
    historyRef.current = { ...historyRef.current, history: next };
    setCanUndo(next.length > 0);
    await restoreCanvasSnapshot(canvas, snap);
    refreshTrimmedSigUrl();
  };

  const handleClear = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    clearCanvas(canvas);
    setHasStroke(false);
    setCanUndo(false);
    setSigPreviewUrl(null);
    historyRef.current = createSnapshotStack(20);
  };

  // Drag signature directly on live PDF page preview
  const handleDragSigDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: xCenterFrac,
      origY: yCenterFrac,
    };
  };

  const handleDragSigMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const container = pageContainerRef.current;
    if (!d || !container) return;
    e.preventDefault();
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = (e.clientX - d.startX) / rect.width;
    const dy = (e.clientY - d.startY) / rect.height;
    setXCenterFrac(Math.max(0.08, Math.min(0.92, d.origX + dx)));
    setYCenterFrac(Math.max(0.05, Math.min(0.95, d.origY + dy)));
  };

  const handleDragSigUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const buildSignedPdf = async (): Promise<ToolResult> => {
    const canvas = sigCanvasRef.current;
    if (!pdfFile || !canvas || !hasStroke) {
      throw new Error('Pick a PDF and draw your signature first.');
    }
    const trimmed = trimTransparentBounds(canvas, 14);
    const sigBlob = await exportCanvasToBlob(trimmed, { mimeType: 'image/png' });
    return signPdfWithSignature(pdfFile, sigBlob, {
      pageNumber: targetPage,
      xCenterFrac,
      yCenterFrac,
      widthFrac,
    });
  };

  const handlePreviewSignedPdf = async () => {
    setBusy(true);
    setError(null);
    try {
      const signed = await buildSignedPdf();
      setSignedPreview(signed);
      setPreviewOpen(true);
      onResult?.(signed);
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t preview the signed PDF. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleModalSave = async () => {
    if (!signedPreview?.file) return;
    try {
      const saved = await saveOutputFile(signedPreview.file);
      setToast(`Saved to ${saved.location}`);
      window.setTimeout(() => setToast(null), 3200);
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t save the signed PDF. Check free space and try again.'));
    }
  };

  const handleModalShare = async () => {
    if (!signedPreview) return;
    try {
      await shareToolOutput({ title: 'Signed PDF', file: signedPreview.file });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(friendlyError(err, 'Couldn’t share the signed PDF right now.'));
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Pick PDF */}
      <label className="wb-stripes wb-press flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--wb-border)] px-4 py-5 text-center">
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => {
            void handleLoadPdf(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
        <Upload className="mb-1.5 h-5 w-5 text-rose-600 dark:text-rose-300" />
        <span className="text-xs font-bold wb-ink">
          {pdfFile ? `${pdfFile.name} (${pageCount} pages)` : '1. Pick a PDF to sign'}
        </span>
      </label>

      {/* 2. Draw Signature Pad */}
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold wb-ink">2. Draw signature</span>
          <div className="flex items-center gap-1.5">
            {INK_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() => setInkColor(c.hex)}
                className={`h-6 w-6 rounded-full border-[1.5px] ${
                  inkColor === c.hex ? 'scale-110 border-orange-500 ring-2 ring-orange-500/35' : 'border-[var(--wb-border)]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
            <button
              type="button"
              onClick={() => void handleUndo()}
              disabled={!canUndo}
              className="wb-card-sm wb-press ml-1 inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[11px] font-bold wb-ink disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="wb-card-sm wb-press inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[11px] font-bold wb-ink"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border-[1.5px] border-[var(--wb-border)] bg-white">
          <canvas
            ref={sigCanvasRef}
            width={780}
            height={220}
            onPointerDown={handleSigPointerDown}
            onPointerMove={handleSigPointerMove}
            onPointerUp={handleSigPointerUp}
            onPointerCancel={handleSigPointerUp}
            className="block aspect-[13/3.6] w-full touch-none cursor-crosshair"
          />
        </div>
      </div>

      {/* 3. Live Interactive PDF Page Placement Preview */}
      {pdfFile && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold wb-ink">
              <Move className="h-3.5 w-3.5 text-orange-500" />
              3. Drag signature onto page
            </span>

            {pageCount > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={targetPage <= 1 || renderingPage}
                  onClick={() => handlePageChange(targetPage - 1)}
                  className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[66px] text-center text-[11px] font-extrabold tabular-nums wb-ink">
                  {targetPage} / {pageCount}
                </span>
                <button
                  type="button"
                  disabled={targetPage >= pageCount || renderingPage}
                  onClick={() => handlePageChange(targetPage + 1)}
                  className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={pageContainerRef}
            className="relative mx-auto overflow-hidden rounded-xl border-[1.5px] border-[var(--wb-border)] bg-white shadow-[2px_2px_0px_var(--wb-shadow)]"
          >
            {pageImageUrl ? (
              <img
                src={pageImageUrl}
                alt={`PDF page ${targetPage}`}
                className="block w-full select-none"
                draggable={false}
              />
            ) : (
              <div className="flex h-64 items-center justify-center gap-2 text-xs font-bold wb-muted">
                <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                Rendering page {targetPage}...
              </div>
            )}

            {renderingPage && pageImageUrl && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60">
                <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
              </div>
            )}

            {/* Draggable Live Signature Overlay */}
            {sigPreviewUrl && pageImageUrl && (
              <div
                onPointerDown={handleDragSigDown}
                onPointerMove={handleDragSigMove}
                onPointerUp={handleDragSigUp}
                onPointerCancel={handleDragSigUp}
                style={{
                  left: `${xCenterFrac * 100}%`,
                  top: `${yCenterFrac * 100}%`,
                  width: `${widthFrac * 100}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="absolute cursor-grab touch-none select-none rounded-lg border-2 border-dashed border-orange-500 bg-orange-500/10 p-1 active:cursor-grabbing"
              >
                <img
                  src={sigPreviewUrl}
                  alt="Signature placement"
                  className="pointer-events-none block w-full object-contain"
                  draggable={false}
                />
              </div>
            )}
          </div>

          {/* Quick Snap Presets + Width Slider */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Bottom Left', x: 0.22, y: 0.87 },
              { label: 'Bottom Center', x: 0.5, y: 0.87 },
              { label: 'Bottom Right', x: 0.78, y: 0.87 },
            ].map((snap) => (
              <button
                key={snap.label}
                type="button"
                onClick={() => {
                  setXCenterFrac(snap.x);
                  setYCenterFrac(snap.y);
                }}
                className="wb-press rounded-lg border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2.5 py-1 text-[11px] font-bold wb-ink"
              >
                {snap.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs font-bold wb-ink">
            <span>Size</span>
            <input
              type="range"
              min={12}
              max={60}
              value={Math.round(widthFrac * 100)}
              onChange={(e) => setWidthFrac(Number(e.target.value) / 100)}
              className="w-full flex-1 accent-orange-500"
            />
            <span className="w-10 text-right font-mono text-[11px]">
              {Math.round(widthFrac * 100)}%
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      {toast && (
        <div className="rounded-xl border-[1.5px] border-emerald-600 bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900">
          {toast}
        </div>
      )}

      <button
        type="button"
        disabled={!pdfFile || !hasStroke || busy}
        onClick={() => void handlePreviewSignedPdf()}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-black disabled:bg-[var(--wb-surface-alt)] disabled:text-[var(--wb-muted)] disabled:shadow-none"
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Building Preview...
          </>
        ) : (
          <>
            <Eye className="h-4 w-4" /> Preview Signed PDF
          </>
        )}
      </button>

      {/* Dedicated Full-Screen Signed PDF Preview BEFORE Saving */}
      <OutputPreviewModal
        open={previewOpen}
        title="Preview Signed PDF"
        result={signedPreview}
        closeLabel="Back to Edit"
        onClose={() => setPreviewOpen(false)}
        onSave={() => void handleModalSave()}
        onShare={() => void handleModalShare()}
      />
    </div>
  );
}
