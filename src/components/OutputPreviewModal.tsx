import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  File as FileIcon,
  Loader2,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { pushBackHandler } from '../lib/backButtonStack';
import { friendlyError } from '../utils/friendlyError';
import type { ToolOutputFile, ToolResult } from '../types/tool';

interface OutputPreviewModalProps {
  open: boolean;
  title: string;
  result: ToolResult | null;
  onClose: () => void;
  onCopy?: () => void;
  onSave?: () => void;
  onShare?: () => void;
  /** Optional custom label for close button (e.g. "Back to Edit" in Sign PDF) */
  closeLabel?: string;
}

type ImageBackdrop = 'checker' | 'dark' | 'light';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function PdfCanvasViewer({ file }: { file: ToolOutputFile }) {
  const [pages, setPages] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [viewAll, setViewAll] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;

    void (async () => {
      setLoading(true);
      setError(null);
      setPages([]);
      setCurrentPage(1);
      setZoom(1);
      try {
        const pdfjsLib = await import('pdfjs-dist');
        const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

        const buffer = await file.data.arrayBuffer();
        if (buffer.byteLength === 0) {
          throw new Error('This PDF file is empty (0 bytes).');
        }
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
        loadingTask = task;
        const pdf = await task.promise;
        if (cancelled) return;

        setPageCount(pdf.numPages);
        const maxPreviewPages = Math.min(pdf.numPages, 30);
        const rendered: string[] = [];

        for (let i = 1; i <= maxPreviewPages; i++) {
          const page = await pdf.getPage(i);
          const baseVp = page.getViewport({ scale: 1 });
          const scale = Math.min(2.2, Math.max(0.9, 1080 / Math.max(1, baseVp.width)));
          const vp = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2D unavailable.');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

          if (cancelled) return;
          rendered.push(canvas.toDataURL('image/jpeg', 0.88));
          setPages([...rendered]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(friendlyError(err, 'Couldn’t open this PDF preview. Try saving or sharing it instead.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [file]);

  if (error) {
    return (
      <div className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 p-6 text-center text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
        {error}
      </div>
    );
  }

  const totalLoaded = pages.length;
  const clampedPage = Math.max(1, Math.min(Math.max(1, totalLoaded), currentPage));
  const pagesToShow = viewAll ? pages.map((src, i) => ({ src, num: i + 1 })) : totalLoaded > 0 ? [{ src: pages[clampedPage - 1], num: clampedPage }] : [];

  return (
    <div className="space-y-3">
      {/* Page Switcher & Zoom Toolbar */}
      <div className="wb-card-sm sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-2.5 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={viewAll || clampedPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
            className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[82px] text-center text-xs font-extrabold tabular-nums wb-ink">
            {pageCount > 0 ? `Page ${clampedPage} / ${pageCount}` : 'Loading...'}
          </span>
          <button
            type="button"
            disabled={viewAll || clampedPage >= totalLoaded}
            onClick={() => setCurrentPage((p) => Math.min(totalLoaded, p + 1))}
            aria-label="Next page"
            className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          {pageCount > 1 && (
            <button
              type="button"
              onClick={() => setViewAll((v) => !v)}
              className={`wb-press h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-[11px] font-bold ${
                viewAll ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
              }`}
            >
              {viewAll ? 'Single' : 'All'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
            aria-label="Zoom out"
            className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="min-w-[44px] text-center text-[11px] font-extrabold tabular-nums wb-ink"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.75, Math.round((z + 0.25) * 100) / 100))}
            aria-label="Zoom in"
            className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Rendered PDF Page Canvas Container */}
      <div className="overflow-auto rounded-2xl">
        <div
          className="mx-auto space-y-3 transition-all duration-150"
          style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: zoom === 1 ? '100%' : 'none' }}
        >
          {pagesToShow.map((p) => (
            <div
              key={p.num}
              className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-white shadow-[3px_3px_0px_var(--wb-shadow)]"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-1 text-[10px] font-bold text-zinc-600">
                <span>Page {p.num} of {pageCount}</span>
              </div>
              <img src={p.src} alt={`PDF page ${p.num}`} className="block w-full object-contain" />
            </div>
          ))}
        </div>
      </div>

      {pageCount > 30 && viewAll && (
        <p className="text-center text-[11px] font-bold wb-muted">
          Showing first 30 of {pageCount} pages inline.
        </p>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2 py-8 text-xs font-bold wb-muted">
          <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
          Rendering PDF pages...
        </div>
      )}
    </div>
  );
}

export function OutputPreviewModal({
  open,
  title,
  result,
  onClose,
  onCopy,
  onSave,
  onShare,
  closeLabel,
}: OutputPreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [imgZoom, setImgZoom] = useState(1);
  const [backdrop, setBackdrop] = useState<ImageBackdrop>('checker');
  const createdUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (createdUrlRef.current) {
      URL.revokeObjectURL(createdUrlRef.current);
      createdUrlRef.current = null;
    }

    if (!open || !result?.file) {
      setObjectUrl(null);
      return;
    }

    setImgZoom(1);

    if (result.file.previewUrl) {
      setObjectUrl(result.file.previewUrl);
      return;
    }

    const url = URL.createObjectURL(result.file.data);
    createdUrlRef.current = url;
    setObjectUrl(url);

    return () => {
      if (createdUrlRef.current) {
        URL.revokeObjectURL(createdUrlRef.current);
        createdUrlRef.current = null;
      }
    };
  }, [open, result]);

  // Register on global Android Back button stack so hardware/gesture Back closes preview first
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const popBack = pushBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      popBack();
    };
  }, [open, onClose]);

  if (!open || !result) return null;

  const file = result.file;
  const isPdf = file?.mimeType === 'application/pdf' || file?.name.toLowerCase().endsWith('.pdf');
  const isImage = Boolean(file?.mimeType.startsWith('image/'));
  const isAudio = Boolean(file?.mimeType.startsWith('audio/'));

  const bgStyle: React.CSSProperties =
    backdrop === 'checker'
      ? {
          backgroundImage: 'repeating-conic-gradient(#d6d3d1 0% 25%, #f5f5f4 0% 50%)',
          backgroundSize: '20px 20px',
        }
      : { backgroundColor: backdrop === 'dark' ? '#111317' : '#ffffff' };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${title}`}
      className="animate-modal-fade wb-bg fixed inset-0 z-50 flex flex-col pt-safe pb-safe"
    >
      {/* Header */}
      <div className="safe-px flex h-16 shrink-0 items-center justify-between gap-3 border-b-[1.5px] border-[var(--wb-border)]">
        <div className="flex min-w-0 items-center gap-2.5">
          {closeLabel && (
            <button
              type="button"
              onClick={onClose}
              className="wb-card-sm wb-press inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-extrabold wb-ink"
            >
              <ArrowLeft className="h-4 w-4" />
              {closeLabel}
            </button>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-black wb-ink">{file?.name ?? title}</h2>
            <p className="truncate text-[11px] font-bold tabular-nums wb-muted">
              {file ? `${file.mimeType} · ${formatBytes(file.data.size)}` : 'Output Preview'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="wb-card-sm wb-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl wb-ink"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="safe-px flex-1 overflow-y-auto py-4">
        <div className="mx-auto max-w-2xl space-y-4">
          {isPdf && file ? (
            <PdfCanvasViewer file={file} />
          ) : isImage && objectUrl ? (
            <div className="space-y-3">
              {/* Image Zoom & Backdrop Toggle Toolbar */}
              <div className="wb-card-sm flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold wb-muted">
                  <span>BG:</span>
                  {(['checker', 'dark', 'light'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBackdrop(b)}
                      aria-label={`${b} background`}
                      className={`h-6 w-6 rounded-full border-[1.5px] ${
                        backdrop === b
                          ? 'scale-110 border-orange-500 ring-2 ring-orange-500/35'
                          : 'border-[var(--wb-border)]'
                      }`}
                      style={
                        b === 'checker'
                          ? {
                              backgroundImage: 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%)',
                              backgroundSize: '8px 8px',
                            }
                          : { backgroundColor: b === 'dark' ? '#111317' : '#ffffff' }
                      }
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setImgZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                    aria-label="Zoom out"
                    className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setImgZoom(1)}
                    className="min-w-[42px] text-center text-[11px] font-extrabold tabular-nums wb-ink"
                  >
                    {Math.round(imgZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setImgZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                    aria-label="Zoom in"
                    className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-surface wb-ink"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                className="overflow-auto rounded-2xl border-[1.5px] border-[var(--wb-border)] shadow-[3px_3px_0px_var(--wb-shadow)]"
                style={bgStyle}
              >
                <div
                  className="mx-auto flex items-center justify-center p-2 transition-all duration-150"
                  style={{ width: `${Math.round(imgZoom * 100)}%`, maxWidth: imgZoom === 1 ? '100%' : 'none' }}
                >
                  <img
                    src={objectUrl}
                    alt={file?.name ?? title}
                    onDoubleClick={() => setImgZoom((z) => (z === 1 ? 2 : 1))}
                    className="block max-h-[68dvh] w-auto object-contain"
                  />
                </div>
              </div>
            </div>
          ) : isAudio && objectUrl ? (
            <div className="wb-card space-y-3 rounded-2xl p-6 text-center">
              <div className="text-sm font-black wb-ink">{file?.name}</div>
              <audio controls src={objectUrl} className="w-full" />
            </div>
          ) : result.html ? (
            <div
              className="wb-card rounded-2xl p-4"
              dangerouslySetInnerHTML={{ __html: result.html }}
            />
          ) : result.text ? (
            <pre className="wb-card whitespace-pre-wrap break-words rounded-2xl p-4 font-mono text-xs leading-relaxed wb-ink">
              {result.text}
            </pre>
          ) : file ? (
            <div className="wb-card rounded-2xl p-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950">
                <FileIcon className="h-6 w-6" />
              </div>
              <p className="text-sm font-black wb-ink">{file.name}</p>
              <p className="mt-1 text-xs font-bold tabular-nums wb-muted">
                {file.mimeType} · {formatBytes(file.data.size)}
              </p>
              <p className="mt-2 text-xs wb-muted">
                Tap Save or Share below to open this file in another app.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {/* Action Footer */}
      <div className="safe-px shrink-0 border-t-[1.5px] border-[var(--wb-border)] py-3">
        <div className="mx-auto flex max-w-2xl gap-2">
          {onCopy && (result.text || result.file) && (
            <button
              type="button"
              onClick={onCopy}
              className="wb-card-sm wb-press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
            >
              <Copy className="h-4 w-4" /> Copy
            </button>
          )}
          {onSave && (
            <button
              type="button"
              onClick={onSave}
              className="wb-btn-accent wb-press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-black"
            >
              <Download className="h-4 w-4" /> Save
            </button>
          )}
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              className="wb-btn-dark wb-press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold"
            >
              <Share2 className="h-4 w-4" /> Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
