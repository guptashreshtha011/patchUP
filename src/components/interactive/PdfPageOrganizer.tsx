import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Camera,
  CopyPlus,
  Download,
  FilePlus,
  GripVertical,
  ImagePlus,
  Loader2,
  Plus,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  buildOrganizedPdf,
  createPdfSourceStore,
  disposePdfSourceStore,
  importImageAsOrganizerPage,
  importPdfIntoOrganizer,
  renderPdfPageThumbnail,
  type OrganizerPageItem,
  type PdfSourceStore,
} from '../../engines/pdfOrganizerEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';

function getCacheKey(item: OrganizerPageItem): string {
  return item.kind === 'pdf' ? `${item.sourceId}:${item.pageIndex}` : item.uid;
}

function triggerLightHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(14);
    }
  } catch {
    // Ignore on platforms where vibrate is unavailable
  }
}

interface ThumbnailViewProps {
  item: OrganizerPageItem;
  store: PdfSourceStore;
}

const PageThumbnail = memo(function PageThumbnail({ item, store }: ThumbnailViewProps) {
  const cacheKey = getCacheKey(item);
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

    const requestThumb = (highPriority: boolean) => {
      void renderPdfPageThumbnail(store, item.sourceId, item.pageIndex, 240, highPriority)
        .then((dataUrl) => {
          if (!cancelled) setSrc(dataUrl);
        })
        .catch(() => {
          // Keep soft placeholder on failure / dispose
        });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        requestThumb(true);
      },
      // Generous overscan so fast scrolling fills ahead before cards appear
      { rootMargin: '900px 0px' }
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
      className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl border-[1.5px] border-[var(--wb-border)] bg-white"
    >
      {src ? (
        <img
          src={src}
          alt="Page preview"
          decoding="async"
          draggable={false}
          style={{
            transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
          }}
          className="h-full w-full select-none object-contain"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-zinc-50">
          <div className="h-2.5 w-3/5 rounded bg-zinc-200" />
          <div className="h-2 w-2/3 rounded bg-zinc-200/80" />
          <div className="h-2 w-1/2 rounded bg-zinc-200/70" />
        </div>
      )}
    </div>
  );
});

interface SortablePageCardProps {
  item: OrganizerPageItem;
  position: number;
  store: PdfSourceStore;
  isAnyDragging: boolean;
  onRotate: (uid: string) => void;
  onDuplicate: (uid: string) => void;
  onDelete: (uid: string) => void;
}

const SortablePageCard = memo(function SortablePageCard({
  item,
  position,
  store,
  isAnyDragging,
  onRotate,
  onDuplicate,
  onDelete,
}: SortablePageCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.uid,
  });

  // GPU-composited translate3d — avoids expensive layout/scale recalculations on all 39 cards
  const translateCss = transform ? CSS.Translate.toString(transform) : undefined;
  const style: React.CSSProperties = {
    transform: translateCss,
    transition: isDragging ? undefined : transition,
    willChange: transform || isDragging ? 'transform' : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex flex-col rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] p-2 ${
        isAnyDragging
          ? ''
          : 'shadow-[2px_2px_0px_var(--wb-shadow)]'
      } ${isDragging ? 'opacity-25' : ''}`}
    >
      {/* Drag Handle Area */}
      <div
        {...attributes}
        {...listeners}
        className="relative cursor-grab touch-none select-none active:cursor-grabbing"
      >
        <PageThumbnail item={item} store={store} />

        {/* Page Number Badge */}
        <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex min-w-6 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] bg-amber-300 px-1.5 py-0.5 text-[11px] font-black tabular-nums text-zinc-950">
          {position}
        </span>

        {/* Source sticker */}
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 rounded-md border-[1.5px] border-[var(--wb-border)] px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wide ${
            item.kind === 'image'
              ? 'bg-emerald-200 text-emerald-950'
              : 'bg-rose-100 text-rose-900'
          }`}
        >
          {item.kind === 'image' ? (item.scanFilter ? 'SCAN' : 'IMG') : 'PDF'}
        </span>

        {/* Grip handle indicator */}
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--wb-border)] bg-white/90 text-zinc-800">
          <GripVertical className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Per-page quick actions */}
      <div className="mt-2 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => onRotate(item.uid)}
          aria-label={`Rotate page ${position}`}
          className="wb-surface-alt flex h-9 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-ink active:scale-95"
        >
          <RotateCw className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
        <button
          type="button"
          onClick={() => onDuplicate(item.uid)}
          aria-label={`Duplicate page ${position}`}
          className="wb-surface-alt flex h-9 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] wb-ink active:scale-95"
        >
          <CopyPlus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
        <button
          type="button"
          onClick={() => onDelete(item.uid)}
          aria-label={`Delete page ${position}`}
          className="flex h-9 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] bg-rose-100 text-rose-800 active:scale-95 dark:bg-rose-500/20 dark:text-rose-200"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
});

const DragPreviewCard = memo(function DragPreviewCard({
  item,
  store,
  badgeRef,
  initialPosition,
}: {
  item: OrganizerPageItem;
  store: PdfSourceStore;
  badgeRef: React.RefObject<HTMLDivElement | null>;
  initialPosition: number;
}) {
  const cachedSrc =
    item.kind === 'image' ? item.previewUrl : store.thumbnailCache.get(getCacheKey(item)) ?? null;

  return (
    <div
      className="relative w-36 rounded-2xl border-2 border-orange-500 bg-white p-1.5"
      style={{
        willChange: 'transform',
        transform: 'translate3d(0, 0, 0) scale(1.04)',
      }}
    >
      <div className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl border border-zinc-300 bg-white">
        {cachedSrc ? (
          <img
            src={cachedSrc}
            alt="Dragging page"
            decoding="async"
            draggable={false}
            style={{
              transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
            }}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-xs font-black text-zinc-400">Page {initialPosition}</span>
        )}
      </div>
      <div
        ref={badgeRef}
        className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-[1.5px] border-[#1E1E24] bg-orange-500 px-2.5 py-0.5 text-[10px] font-black text-white"
      >
        New position: Page {initialPosition}
      </div>
    </div>
  );
});

export default function PdfPageOrganizer({ initialFiles, onResult }: CustomToolProps) {
  const storeRef = useRef<PdfSourceStore>(createPdfSourceStore());
  const createdUrlsRef = useRef<Set<string>>(new Set());
  const overlayBadgeRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingOverPosRef = useRef<number | null>(null);
  const pagesRef = useRef<OrganizerPageItem[]>([]);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [pages, setPages] = useState<OrganizerPageItem[]>([]);
  const [history, setHistory] = useState<OrganizerPageItem[][]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scanFilter, setScanFilter] = useState(true);
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [primaryName, setPrimaryName] = useState<string>('patchup-organized.pdf');

  pagesRef.current = pages;

  // Snappy Android touch activation (~120ms) + fast desktop pointer drag
  const sensors = useSensors(
    useSensor(TouchSensor, {
      activationConstraint: { delay: 120, tolerance: 8 },
    }),
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  // Stable ID list for SortableContext so unrelated state changes don't churn dnd-kit
  const pageIds = useMemo(() => pages.map((p) => p.uid), [pages]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      void disposePdfSourceStore(storeRef.current);
      createdUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      createdUrlsRef.current.clear();
    };
  }, []);

  const pushHistory = useCallback((snapshot: OrganizerPageItem[]) => {
    setHistory((prev) => [...prev.slice(-19), snapshot]);
  }, []);

  const appendPdfFiles = useCallback(
    async (fileList: File[]) => {
      if (fileList.length === 0) return;
      setError(null);
      setBusyText('Reading PDF pages...');
      try {
        const added: OrganizerPageItem[] = [];
        for (const file of fileList) {
          const items = await importPdfIntoOrganizer(file, storeRef.current);
          added.push(...items);
        }
        setPages((prev) => {
          if (prev.length === 0 && fileList[0]) {
            const base = fileList[0].name.replace(/\.pdf$/i, '') || 'document';
            setPrimaryName(`${base}-organized.pdf`);
          }
          if (prev.length > 0) pushHistory(prev);
          return [...prev, ...added];
        });

        // Gently pre-warm thumbnails in background with low priority (max 2 concurrent)
        // Visible cards jump ahead automatically via IntersectionObserver.
        window.setTimeout(() => {
          for (const item of added) {
            if (item.kind === 'pdf' && !storeRef.current.disposed) {
              void renderPdfPageThumbnail(
                storeRef.current,
                item.sourceId,
                item.pageIndex,
                240,
                false
              ).catch(() => {});
            }
          }
        }, 180);
      } catch (err) {
        setError(friendlyError(err, 'Couldn’t open this PDF. It may be damaged or locked.'));
      } finally {
        setBusyText(null);
        setShowAddSheet(false);
      }
    },
    [pushHistory]
  );

  const appendImageFiles = useCallback(
    async (fileList: File[], applyScanFilter: boolean) => {
      if (fileList.length === 0) return;
      setError(null);
      setBusyText(applyScanFilter ? 'Scanning document...' : 'Adding images...');
      try {
        const added: OrganizerPageItem[] = [];
        for (const file of fileList) {
          const item = await importImageAsOrganizerPage(file, {
            scanFilter: applyScanFilter,
            pageSize: 'a4',
          });
          if (item.kind === 'image') {
            createdUrlsRef.current.add(item.previewUrl);
          }
          added.push(item);
        }
        setPages((prev) => {
          if (prev.length > 0) pushHistory(prev);
          return [...prev, ...added];
        });
      } catch (err) {
        setError(friendlyError(err, 'Couldn’t add this photo. Try a different image.'));
      } finally {
        setBusyText(null);
        setShowAddSheet(false);
      }
    },
    [pushHistory]
  );

  // Preload files coming from Smart File Detector / Android Share Sheet
  const preloadedRef = useRef(false);
  useEffect(() => {
    if (preloadedRef.current || !initialFiles || initialFiles.length === 0) return;
    preloadedRef.current = true;
    const pdfs = initialFiles.filter(
      (f) => resolveFileMimeType(f.name, f.type) === 'application/pdf'
    );
    const imgs = initialFiles.filter((f) =>
      resolveFileMimeType(f.name, f.type).startsWith('image/')
    );
    void (async () => {
      if (pdfs.length > 0) await appendPdfFiles(pdfs);
      if (imgs.length > 0) await appendImageFiles(imgs, false);
    })();
  }, [initialFiles, appendPdfFiles, appendImageFiles]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    triggerLightHaptic();
    const id = String(event.active.id);
    setActiveId(id);
  }, []);

  // Zero React re-renders during drag: update overlay badge DOM node via rAF
  const handleDragOver = useCallback((event: DragOverEvent) => {
    if (!event.over) return;
    const overId = String(event.over.id);
    const idx = pagesRef.current.findIndex((p) => p.uid === overId);
    if (idx === -1) return;

    pendingOverPosRef.current = idx + 1;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (overlayBadgeRef.current && pendingOverPosRef.current !== null) {
        overlayBadgeRef.current.textContent = `New position: Page ${pendingOverPosRef.current}`;
      }
    });
  }, []);

  // Commit array reorder ONCE on drop
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingOverPosRef.current = null;
      const { active, over } = event;
      setActiveId(null);
      if (!over || active.id === over.id) return;

      setPages((prev) => {
        const oldIdx = prev.findIndex((p) => p.uid === String(active.id));
        const newIdx = prev.findIndex((p) => p.uid === String(over.id));
        if (oldIdx === -1 || newIdx === -1) return prev;
        pushHistory(prev);
        return arrayMove(prev, oldIdx, newIdx);
      });
    },
    [pushHistory]
  );

  const handleDragCancel = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingOverPosRef.current = null;
    setActiveId(null);
  }, []);

  const handleRotate = useCallback(
    (uid: string) => {
      setPages((prev) => {
        pushHistory(prev);
        return prev.map((p) => (p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p));
      });
    },
    [pushHistory]
  );

  const handleDuplicate = useCallback(
    (uid: string) => {
      setPages((prev) => {
        const idx = prev.findIndex((p) => p.uid === uid);
        if (idx === -1) return prev;
        pushHistory(prev);
        const clone: OrganizerPageItem = {
          ...prev[idx],
          uid: `dup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        };
        const copy = [...prev];
        copy.splice(idx + 1, 0, clone);
        return copy;
      });
    },
    [pushHistory]
  );

  const handleDelete = useCallback(
    (uid: string) => {
      setPages((prev) => {
        pushHistory(prev);
        return prev.filter((p) => p.uid !== uid);
      });
    },
    [pushHistory]
  );

  const handleUndo = useCallback(() => {
    setHistory((prevHistory) => {
      if (prevHistory.length === 0) return prevHistory;
      const nextHistory = [...prevHistory];
      const previous = nextHistory.pop()!;
      setPages(previous);
      return nextHistory;
    });
  }, []);

  const handleSavePdf = async () => {
    if (pages.length === 0) return;
    setBusyText('Building PDF...');
    setError(null);
    try {
      const result = await buildOrganizedPdf(pages, storeRef.current, primaryName);
      onResult?.(result);
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t save your PDF. Check free space and try again.'));
    } finally {
      setBusyText(null);
    }
  };

  const activeIndex = activeId ? pages.findIndex((p) => p.uid === activeId) : -1;
  const activeItem = activeIndex >= 0 ? pages[activeIndex] : null;
  const isAnyDragging = activeId !== null;

  return (
    <div className="space-y-4">
      {/* Hidden file pickers */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="sr-only"
        onChange={(e) => {
          void appendPdfFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          void appendImageFiles(Array.from(e.target.files ?? []), scanFilter);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          void appendImageFiles(Array.from(e.target.files ?? []), scanFilter);
          e.target.value = '';
        }}
      />

      {/* Toolbar */}
      <div className="wb-surface-alt flex flex-wrap items-center gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3">
        <button
          type="button"
          onClick={() => setShowAddSheet((s) => !s)}
          className="wb-btn-dark wb-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add / Scan
        </button>

        <button
          type="button"
          onClick={handleUndo}
          disabled={history.length === 0}
          className="wb-card-sm wb-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold wb-ink disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" strokeWidth={2.3} />
          Undo
        </button>

        <span className="ml-auto text-[11.5px] font-extrabold tabular-nums wb-muted">
          {pages.length} {pages.length === 1 ? 'page' : 'pages'}
        </span>
      </div>

      {/* Add / Scan Picker Panel */}
      {(showAddSheet || pages.length === 0) && (
        <div className="wb-card space-y-3 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider wb-ink">
              {pages.length === 0 ? 'Start with a PDF or scan' : 'Insert more pages'}
            </span>
            {pages.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddSheet(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg wb-muted hover:wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="wb-card-sm wb-press flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-amber-200 px-3 text-xs font-extrabold text-zinc-950"
            >
              <Camera className="h-4 w-4" strokeWidth={2.3} />
              Scan Camera
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="wb-card-sm wb-press flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-sky-100 px-3 text-xs font-extrabold text-sky-950"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={2.3} />
              Add Images
            </button>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="wb-card-sm wb-press flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-rose-100 px-3 text-xs font-extrabold text-rose-950"
            >
              <FilePlus className="h-4 w-4" strokeWidth={2.3} />
              Add PDF
            </button>
          </div>

          <label className="wb-surface-alt flex cursor-pointer items-center justify-between gap-3 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 py-2 text-xs font-bold wb-ink">
            <span>High-contrast B&amp;W Document Scan filter</span>
            <input
              type="checkbox"
              checked={scanFilter}
              onChange={(e) => setScanFilter(e.target.checked)}
              className="h-4 w-4 accent-orange-500"
            />
          </label>
        </div>
      )}

      {busyText && (
        <div className="wb-card-sm flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold wb-ink">
          <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
          <span>{busyText}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Draggable Hint */}
      {pages.length > 1 && (
        <p className="text-center text-[11px] font-bold wb-muted">
          Press &amp; hold any page briefly to drag and reorder
        </p>
      )}

      {/* 2-col Mobile / 3-col sm+ Sortable Thumbnail Grid */}
      {pages.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext items={pageIds} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {pages.map((item, idx) => (
                <SortablePageCard
                  key={item.uid}
                  item={item}
                  position={idx + 1}
                  store={storeRef.current}
                  isAnyDragging={isAnyDragging}
                  onRotate={handleRotate}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDelete}
                />
              ))}

              {/* + Add / Scan Page Grid Tile */}
              <button
                type="button"
                onClick={() => setShowAddSheet(true)}
                className="wb-stripes wb-press flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--wb-border)] p-3 text-center"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]">
                  <Plus className="h-5 w-5" strokeWidth={2.5} />
                </div>
                <span className="text-xs font-black wb-ink">Add / Scan Page</span>
              </button>
            </div>
          </SortableContext>

          <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
            {activeItem ? (
              <DragPreviewCard
                item={activeItem}
                store={storeRef.current}
                badgeRef={overlayBadgeRef}
                initialPosition={activeIndex + 1}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Save Export Button */}
      {pages.length > 0 && (
        <button
          type="button"
          disabled={Boolean(busyText)}
          onClick={() => void handleSavePdf()}
          className="wb-btn-accent wb-press flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-black disabled:opacity-50"
        >
          <Download className="h-5 w-5" strokeWidth={2.4} />
          {busyText === 'Building PDF...' ? 'Saving PDF...' : `Save PDF (${pages.length} pages)`}
        </button>
      )}
    </div>
  );
}
