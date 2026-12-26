import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Loader2,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  buildOrganizedPdf,
  createPdfSourceStore,
  disposePdfSourceStore,
  importPdfIntoOrganizer,
  renderPdfPageThumbnail,
  type OrganizerPageItem,
  type PdfSourceStore,
} from '../../engines/pdfOrganizerEngine';
import { pushBackHandler } from '../../lib/backButtonStack';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';

interface PageThumbProps {
  item: OrganizerPageItem;
  store: PdfSourceStore;
  pageNumber: number;
  selected: boolean;
  onToggle: (uid: string) => void;
  onZoom: (item: OrganizerPageItem, pageNumber: number) => void;
}

const SelectablePageCard = memo(function SelectablePageCard({
  item,
  store,
  pageNumber,
  selected,
  onToggle,
  onZoom,
}: PageThumbProps) {
  const cacheKey = item.kind === 'pdf' ? `${item.sourceId}:${item.pageIndex}` : item.uid;
  const hostRef = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(() =>
    item.kind === 'image' ? item.previewUrl : store.thumbnailCache.get(cacheKey) ?? null
  );

  useEffect(() => {
    if (item.kind === 'image') {
      setSrc(item.previewUrl);
      return;
    }
    const cached = store.thumbnailCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      return;
    }
    const node = hostRef.current;
    if (!node) return;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        void renderPdfPageThumbnail(store, item.sourceId, item.pageIndex, 280, true)
          .then((dataUrl) => {
            if (!cancelled) setSrc(dataUrl);
          })
          .catch(() => {
            // Keep placeholder on dispose
          });
      },
      { rootMargin: '600px 0px' }
    );

    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [item, store, cacheKey]);

  return (
    <div
      ref={hostRef}
      role="checkbox"
      aria-checked={selected}
      tabIndex={0}
      onClick={() => onToggle(item.uid)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onToggle(item.uid);
        }
      }}
      className={`wb-press relative cursor-pointer overflow-hidden rounded-2xl border-[2px] transition select-none ${
        selected
          ? 'border-rose-500 bg-rose-500/15 shadow-[3px_3px_0px_#e11d48]'
          : 'border-[var(--wb-border)] wb-surface shadow-[2.5px_2.5px_0px_var(--wb-shadow)]'
      }`}
    >
      {/* Page Thumbnail Image */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-white">
        {src ? (
          <img
            src={src}
            alt={`Page ${pageNumber}`}
            draggable={false}
            className={`h-full w-full object-contain transition-opacity duration-150 ${
              selected ? 'opacity-65' : 'opacity-100'
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-zinc-100 text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}

        {/* Selected Red Tint + Trash Indicator */}
        {selected && (
          <div className="pointer-events-none absolute inset-0 bg-rose-500/15">
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-rose-700 bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white shadow-sm">
              <Trash2 className="h-3 w-3" />
              Delete
            </span>
          </div>
        )}

        {/* Top-Right Zoom / Preview Button */}
        <button
          type="button"
          aria-label={`Preview Page ${pageNumber}`}
          onClick={(e) => {
            e.stopPropagation();
            onZoom(item, pageNumber);
          }}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)]/95 wb-ink shadow-[1.5px_1.5px_0px_var(--wb-shadow)] transition active:scale-90"
        >
          <ZoomIn className="h-4 w-4" />
        </button>

        {/* Bottom-Left Page Number Badge */}
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-lg border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)]/95 px-2 py-0.5 text-[10.5px] font-black wb-ink shadow-[1.5px_1.5px_0px_var(--wb-shadow)]">
          Page {pageNumber}
        </span>

        {/* Bottom-Right Crisp Checkbox */}
        <span
          className={`pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg border-[2px] transition ${
            selected
              ? 'border-rose-700 bg-rose-600 text-white shadow-[1.5px_1.5px_0px_#881337]'
              : 'border-[var(--wb-border)] bg-[var(--wb-surface)]/95 text-transparent shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
          }`}
        >
          <Check className="h-4 w-4" strokeWidth={3} />
        </span>
      </div>
    </div>
  );
});

export default function PdfDeletePages({ initialFiles, onResult }: CustomToolProps) {
  const storeRef = useRef<PdfSourceStore>(createPdfSourceStore());
  const autoLoadedKeyRef = useRef<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<OrganizerPageItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [pickerOpen, setPickerOpen] = useState(false);

  const [loadingPdf, setLoadingPdf] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Zoom preview state
  const [zoomPage, setZoomPage] = useState<{
    item: OrganizerPageItem;
    pageNumber: number;
    src: string | null;
  } | null>(null);

  useEffect(() => {
    const store = storeRef.current;
    return () => {
      void disposePdfSourceStore(store);
    };
  }, []);

  // Lock body scroll while visual picker or zoom modal is open
  useEffect(() => {
    if (!pickerOpen && !zoomPage) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [pickerOpen, zoomPage]);

  // Android hardware/gesture Back support
  useEffect(() => {
    if (!pickerOpen && !zoomPage) return;
    return pushBackHandler(() => {
      if (zoomPage) {
        setZoomPage(null);
        return true;
      }
      if (pickerOpen && !deleting) {
        setPickerOpen(false);
        return true;
      }
      return false;
    });
  }, [pickerOpen, zoomPage, deleting]);

  const loadPdfFile = useCallback(async (picked: File) => {
    setLoadingPdf(true);
    setError(null);
    try {
      await disposePdfSourceStore(storeRef.current);
      storeRef.current = createPdfSourceStore();

      const loaded = await importPdfIntoOrganizer(picked, storeRef.current);
      if (loaded.length === 0) {
        throw new Error('This PDF has no pages.');
      }
      setFile(picked);
      setPages(loaded);
      setSelectedIds(new Set());
      setPickerOpen(true);
    } catch (err) {
      setError(
        friendlyError(
          err,
          'Couldn’t open this PDF. It might be damaged or password-protected.'
        )
      );
      setPickerOpen(false);
    } finally {
      setLoadingPdf(false);
    }
  }, []);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first) return;
    const mime = resolveFileMimeType(first.name, first.type);
    if (mime !== 'application/pdf' && !first.name.toLowerCase().endsWith('.pdf')) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoLoadedKeyRef.current === key) return;
    autoLoadedKeyRef.current = key;
    void loadPdfFile(first);
  }, [initialFiles, loadPdfFile]);

  const togglePage = useCallback((uid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }, []);

  const handleSelectAll = () => {
    setSelectedIds(new Set(pages.map((p) => p.uid)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleZoom = useCallback(async (item: OrganizerPageItem, pageNumber: number) => {
    setZoomPage({ item, pageNumber, src: null });
    if (item.kind === 'image') {
      setZoomPage({ item, pageNumber, src: item.previewUrl });
      return;
    }
    try {
      const hiRes = await renderPdfPageThumbnail(
        storeRef.current,
        item.sourceId,
        item.pageIndex,
        900,
        true
      );
      setZoomPage((cur) => (cur?.pageNumber === pageNumber ? { ...cur, src: hiRes } : cur));
    } catch {
      // Keep loading spinner or close gracefully
    }
  }, []);

  const selectedCount = selectedIds.size;
  const allSelected = pages.length > 0 && selectedCount >= pages.length;
  const remainingPages = useMemo(
    () => pages.filter((p) => !selectedIds.has(p.uid)),
    [pages, selectedIds]
  );

  const handleDeleteSelected = async () => {
    if (!file || selectedCount === 0 || allSelected || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const base = file.name.replace(/\.pdf$/i, '') || 'document';
      const result = await buildOrganizedPdf(remainingPages, storeRef.current, `${base}-trimmed.pdf`);
      setPickerOpen(false);
      onResult?.(result);
    } catch (err) {
      setError(
        friendlyError(
          err,
          'Couldn’t remove the selected pages. Try picking a different PDF.'
        )
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="space-y-4">
        {/* Upload / Pick PDF Card */}
        <label
          className={`wb-stripes wb-press flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[var(--wb-border)] px-5 py-8 text-center ${
            loadingPdf ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={loadingPdf}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) void loadPdfFile(picked);
              e.target.value = '';
            }}
          />
          {loadingPdf ? (
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-orange-500" />
          ) : (
            <div className="mb-2.5 flex h-12 w-12 -rotate-3 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-rose-200 text-rose-950 shadow-[2.5px_2.5px_0px_var(--wb-shadow)]">
              <Upload className="h-5 w-5" />
            </div>
          )}
          <span className="text-sm font-black wb-ink">
            {loadingPdf
              ? 'Loading PDF pages...'
              : file
                ? `Replace PDF (${file.name})`
                : 'Pick a PDF to remove pages'}
          </span>
          <span className="mt-1 text-xs font-medium wb-muted">
            Tap pages visually with checkboxes — no page numbers to type.
          </span>
        </label>

        {/* Re-open picker button if PDF is already loaded */}
        {file && pages.length > 0 && !pickerOpen && (
          <div className="wb-card flex items-center justify-between gap-3 rounded-2xl p-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileText className="h-5 w-5 shrink-0 text-rose-500" />
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold wb-ink">{file.name}</div>
                <div className="text-[11px] font-bold wb-muted">
                  {pages.length} {pages.length === 1 ? 'page' : 'pages'} loaded
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="wb-btn-accent wb-press shrink-0 rounded-xl px-3.5 py-2 text-xs font-black"
            >
              Choose Pages
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
          >
            {error}
          </div>
        )}
      </div>

      {/* Scrollable Visual Page Picker Sheet */}
      {pickerOpen && pages.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select PDF pages to delete"
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div className="animate-modal-sheet wb-card flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
            {/* Pinned Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b-[1.5px] border-[var(--wb-border)] px-4 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-black wb-ink">{file?.name}</h2>
                <p className="text-[11px] font-bold wb-muted">
                  {pages.length} {pages.length === 1 ? 'page' : 'pages'} · Tap pages to mark for
                  deletion
                </p>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPickerOpen(false)}
                aria-label="Close page picker"
                className="wb-card-sm wb-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Helper Bar */}
            <div className="wb-surface-alt flex shrink-0 items-center justify-between gap-2 border-b-[1.5px] border-[var(--wb-border)] px-4 py-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="wb-card-sm wb-press rounded-lg px-2.5 py-1 text-[11px] font-extrabold wb-ink"
                >
                  Select All
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={handleClearSelection}
                  className="wb-card-sm wb-press rounded-lg px-2.5 py-1 text-[11px] font-extrabold wb-muted disabled:opacity-40"
                >
                  Clear Selection
                </button>
              </div>
              <span className="text-[11px] font-black tabular-nums wb-muted">
                {selectedCount} selected
              </span>
            </div>

            {/* Scrollable 2-Column Page Grid */}
            <div
              className="flex-1 overflow-y-auto overscroll-contain p-4"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {pages.map((item, idx) => (
                  <SelectablePageCard
                    key={item.uid}
                    item={item}
                    store={storeRef.current}
                    pageNumber={idx + 1}
                    selected={selectedIds.has(item.uid)}
                    onToggle={togglePage}
                    onZoom={(it, num) => void handleZoom(it, num)}
                  />
                ))}
              </div>
            </div>

            {/* Sticky Bottom Action Bar */}
            <div className="shrink-0 space-y-2 border-t-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-4 py-3">
              {allSelected && (
                <div className="rounded-xl border-[1.5px] border-amber-600 bg-amber-100 px-3 py-1.5 text-center text-[11.5px] font-extrabold text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
                  You need to keep at least 1 page.
                </div>
              )}

              <button
                type="button"
                disabled={selectedCount === 0 || allSelected || deleting}
                onClick={() => void handleDeleteSelected()}
                className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-45"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    Removing Pages...
                  </>
                ) : selectedCount === 0 ? (
                  <>
                    <Trash2 className="h-4.5 w-4.5" />
                    Select pages to delete
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4.5 w-4.5" />
                    Delete {selectedCount} {selectedCount === 1 ? 'Page' : 'Pages'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zoom / Fine-Text Preview Modal */}
      {zoomPage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview Page ${zoomPage.pageNumber}`}
          onClick={() => setZoomPage(null)}
          className="animate-modal-fade fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="wb-card flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b-[1.5px] border-[var(--wb-border)] px-4 py-3">
              <span className="text-sm font-black wb-ink">Page {zoomPage.pageNumber}</span>
              <button
                type="button"
                onClick={() => setZoomPage(null)}
                aria-label="Close page preview"
                className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-zinc-100 p-3 dark:bg-zinc-900">
              {zoomPage.src ? (
                <img
                  src={zoomPage.src}
                  alt={`Page ${zoomPage.pageNumber} preview`}
                  className="max-h-[68dvh] w-auto rounded-lg object-contain shadow-md"
                />
              ) : (
                <div className="flex h-48 items-center justify-center gap-2 text-xs font-bold wb-muted">
                  <Loader2 className="h-5 w-5 animate-spin text-orange-500" />
                  Rendering page...
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
