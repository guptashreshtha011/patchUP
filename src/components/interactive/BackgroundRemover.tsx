import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Crop,
  Eraser,
  Loader2,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  buildRefinedAlpha,
  clearBgModelCache,
  composeCutoutImageData,
  exportCutoutPng,
  findAlphaBoundingBox,
  getCachedModelInfo,
  runAiSubjectSegmentation,
  type AiProgressEvent,
  type AiSegmentationResult,
  type BgModelTier,
  type CachedModelInfo,
} from '../../engines/aiBgRemovalEngine';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';

type ViewMode = 'after' | 'compare' | 'before' | 'brush';
type BrushAction = 'erase' | 'restore';
type PreviewBg = 'checker' | 'dark' | 'light';

interface BrushSnapshot {
  mask: Int8Array;
}

const MAX_UNDO_STEPS = 12;

export default function BackgroundRemover({ initialFiles, onResult }: CustomToolProps) {
  const cutoutCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const segRef = useRef<AiSegmentationResult | null>(null);
  const brushMaskRef = useRef<Int8Array | null>(null);
  const undoStackRef = useRef<BrushSnapshot[]>([]);
  const lastBrushPtRef = useRef<{ x: number; y: number } | null>(null);
  const isDrawingRef = useRef(false);
  const isComparingRef = useRef(false);
  const autoLoadedFileKeyRef = useRef<string | null>(null);
  const runSeqRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const { capabilities } = useDeviceCapabilities();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [modelTier, setModelTier] = useState<BgModelTier>('isnet_quint8');
  const [cacheInfo, setCacheInfo] = useState<CachedModelInfo | null>(null);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<AiProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasCutout, setHasCutout] = useState(false);
  const [usedCache, setUsedCache] = useState<boolean | null>(null);
  const [usedModel, setUsedModel] = useState<BgModelTier | null>(null);
  const [displaySize, setDisplaySize] = useState<{ width: number; height: number } | null>(null);

  // Interactive controls
  const [viewMode, setViewMode] = useState<ViewMode>('after');
  const [compareSplit, setCompareSplit] = useState(50);
  const [previewBg, setPreviewBg] = useState<PreviewBg>('checker');
  const [autoCrop, setAutoCrop] = useState(true);
  const [feather, setFeather] = useState(1);
  const [edgeShift, setEdgeShift] = useState(6);

  // Manual touch-up brush controls
  const [brushAction, setBrushAction] = useState<BrushAction>('erase');
  const [brushSize, setBrushSize] = useState(32);
  const [undoCount, setUndoCount] = useState(0);
  const [hasBrushEdits, setHasBrushEdits] = useState(false);
  const [exporting, setExporting] = useState(false);

  const refreshCacheInfo = useCallback(async (tier: BgModelTier) => {
    try {
      const info = await getCachedModelInfo(tier);
      setCacheInfo(info);
    } catch {
      setCacheInfo({ cached: false, sizeBytes: 0, fileCount: 0 });
    }
  }, []);

  useEffect(() => {
    void refreshCacheInfo(modelTier);
  }, [modelTier, refreshCacheInfo]);

  useEffect(() => {
    const syncOnline = () => setIsOnline(navigator.onLine);
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  const paintPreviewCanvases = useCallback(() => {
    const seg = segRef.current;
    const cutoutCanvas = cutoutCanvasRef.current;
    const origCanvas = originalCanvasRef.current;
    if (!seg || !cutoutCanvas || !origCanvas) return;

    const refined = buildRefinedAlpha(seg.rawAlpha, seg.workWidth, seg.workHeight, {
      feather,
      edgeShift,
      brushMask: brushMaskRef.current,
    });

    const composed = composeCutoutImageData(seg.sourceImageData, refined);

    // Draw full-size offscreen buffers first
    const fullCutout = document.createElement('canvas');
    fullCutout.width = seg.workWidth;
    fullCutout.height = seg.workHeight;
    fullCutout.getContext('2d')?.putImageData(composed, 0, 0);

    const fullOrig = document.createElement('canvas');
    fullOrig.width = seg.workWidth;
    fullOrig.height = seg.workHeight;
    fullOrig.getContext('2d')?.putImageData(seg.sourceImageData, 0, 0);

    // In brush or compare mode we keep full working canvas so coordinates never jump
    const showCropped = autoCrop && viewMode === 'after';
    const box = showCropped
      ? findAlphaBoundingBox(
          refined,
          seg.workWidth,
          seg.workHeight,
          18,
          Math.max(8, Math.round(Math.max(seg.workWidth, seg.workHeight) * 0.02))
        )
      : null;

    if (box) {
      cutoutCanvas.width = box.width;
      cutoutCanvas.height = box.height;
      cutoutCanvas
        .getContext('2d')
        ?.drawImage(fullCutout, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);

      origCanvas.width = box.width;
      origCanvas.height = box.height;
      origCanvas
        .getContext('2d')
        ?.drawImage(fullOrig, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
      setDisplaySize({ width: box.width, height: box.height });
    } else {
      cutoutCanvas.width = seg.workWidth;
      cutoutCanvas.height = seg.workHeight;
      cutoutCanvas.getContext('2d')?.drawImage(fullCutout, 0, 0);

      origCanvas.width = seg.workWidth;
      origCanvas.height = seg.workHeight;
      origCanvas.getContext('2d')?.drawImage(fullOrig, 0, 0);
      setDisplaySize({ width: seg.workWidth, height: seg.workHeight });
    }
  }, [autoCrop, edgeShift, feather, viewMode]);

  useEffect(() => {
    if (!hasCutout) return;
    const timer = window.setTimeout(paintPreviewCanvases, 25);
    return () => window.clearTimeout(timer);
  }, [hasCutout, feather, edgeShift, autoCrop, viewMode, paintPreviewCanvases]);

  const runSegmentation = useCallback(
    async (targetFile: File, tier: BgModelTier) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        setFile(targetFile);
        setError(null);
        return;
      }

      const seq = ++runSeqRef.current;
      setFile(targetFile);
      setError(null);
      setProcessing(true);
      setProgress({ stage: 'checking', percent: 4, label: 'Getting ready…' });
      setHasCutout(false);
      setUsedModel(null);
      segRef.current = null;
      brushMaskRef.current = null;
      undoStackRef.current = [];
      setUndoCount(0);
      setHasBrushEdits(false);
      setDisplaySize(null);

      try {
        const result = await runAiSubjectSegmentation(targetFile, {
          model: tier,
          maxInferenceDim: 1024,
          onProgress: (ev) => {
            if (runSeqRef.current === seq) {
              setProgress(ev);
            }
          },
        });
        if (runSeqRef.current !== seq) return;

        segRef.current = result;
        brushMaskRef.current = new Int8Array(result.workWidth * result.workHeight);
        setUsedCache(result.usedOfflineCache);
        setUsedModel(result.model);
        setViewMode('after');
        setHasCutout(true);
        void refreshCacheInfo(tier);
      } catch (err) {
        if (runSeqRef.current !== seq) return;
        setError(
          friendlyError(
            err,
            'Couldn’t remove the background from this photo. Try a smaller image and try again.'
          )
        );
      } finally {
        if (runSeqRef.current === seq) {
          setProcessing(false);
          setProgress(null);
        }
      }
    },
    [refreshCacheInfo]
  );

  // Auto-load file from Smart File Detector / Android Share Sheet
  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first) return;
    if (!resolveFileMimeType(first.name, first.type).startsWith('image/')) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoLoadedFileKeyRef.current === key) return;
    autoLoadedFileKeyRef.current = key;
    void runSegmentation(first, modelTier);
  }, [initialFiles, modelTier, runSegmentation]);

  const handleFilePick = (selected: File | null) => {
    if (!selected) return;
    void runSegmentation(selected, modelTier);
  };

  const handleClearCache = async () => {
    await clearBgModelCache();
    setUsedCache(null);
    void refreshCacheInfo(modelTier);
  };

  // Manual Erase / Restore brush coordinate mapping
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = cutoutCanvasRef.current;
    const seg = segRef.current;
    if (!canvas || !seg) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y, scaleToWork: canvas.width / rect.width };
  };

  const stampBrushSegment = useCallback(
    (x0: number, y0: number, x1: number, y1: number, radiusPx: number) => {
      const mask = brushMaskRef.current;
      const seg = segRef.current;
      if (!mask || !seg) return;

      const w = seg.workWidth;
      const h = seg.workHeight;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const step = Math.max(1, radiusPx * 0.28);
      const steps = Math.max(1, Math.ceil(dist / step));
      const rSq = radiusPx * radiusPx;
      const rCeil = Math.ceil(radiusPx);
      const sign = brushAction === 'erase' ? -1 : 1;

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const cx = x0 + (x1 - x0) * t;
        const cy = y0 + (y1 - y0) * t;
        const minX = Math.max(0, Math.floor(cx - rCeil));
        const maxX = Math.min(w - 1, Math.ceil(cx + rCeil));
        const minY = Math.max(0, Math.floor(cy - rCeil));
        const maxY = Math.min(h - 1, Math.ceil(cy + rCeil));

        for (let py = minY; py <= maxY; py++) {
          const dy = py - cy;
          const dySq = dy * dy;
          const row = py * w;
          for (let px = minX; px <= maxX; px++) {
            const dx = px - cx;
            const dSq = dx * dx + dySq;
            if (dSq > rSq) continue;
            const falloff = Math.min(1, (1 - Math.sqrt(dSq) / radiusPx) * 2.2);
            const strength = Math.round(falloff * 127);
            const idx = row + px;
            if (sign < 0) {
              mask[idx] = Math.min(mask[idx], -strength);
            } else {
              mask[idx] = Math.max(mask[idx], strength);
            }
          }
        }
      }
    },
    [brushAction]
  );

  const handleBrushPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (viewMode !== 'brush' || !brushMaskRef.current || !segRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const pt = getCanvasPoint(e);
    if (!pt) return;

    // Save undo snapshot before mutating
    const copy = new Int8Array(brushMaskRef.current);
    undoStackRef.current.push({ mask: copy });
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setUndoCount(undoStackRef.current.length);

    isDrawingRef.current = true;
    lastBrushPtRef.current = { x: pt.x, y: pt.y };
    const effectiveRadius = Math.max(4, (brushSize / 2) * pt.scaleToWork);
    stampBrushSegment(pt.x, pt.y, pt.x, pt.y, effectiveRadius);
    setHasBrushEdits(true);
    paintPreviewCanvases();
  };

  const handleBrushPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || viewMode !== 'brush') return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const prev = lastBrushPtRef.current;
    if (!pt || !prev) return;
    const effectiveRadius = Math.max(4, (brushSize / 2) * pt.scaleToWork);
    stampBrushSegment(prev.x, prev.y, pt.x, pt.y, effectiveRadius);
    lastBrushPtRef.current = { x: pt.x, y: pt.y };
    paintPreviewCanvases();
  };

  const handleBrushPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastBrushPtRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleUndoBrush = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    brushMaskRef.current = prev.mask;
    setUndoCount(undoStackRef.current.length);
    setHasBrushEdits(prev.mask.some((v) => v !== 0));
    paintPreviewCanvases();
  };

  const handleResetBrush = () => {
    const seg = segRef.current;
    if (!seg) return;
    if (brushMaskRef.current) {
      undoStackRef.current.push({ mask: new Int8Array(brushMaskRef.current) });
      if (undoStackRef.current.length > MAX_UNDO_STEPS) undoStackRef.current.shift();
      setUndoCount(undoStackRef.current.length);
    }
    brushMaskRef.current = new Int8Array(seg.workWidth * seg.workHeight);
    setHasBrushEdits(false);
    paintPreviewCanvases();
  };

  // Before / After compare slider pointer tracking
  const updateSplitFromClientX = (clientX: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setCompareSplit(pct);
  };

  const handleComparePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'compare') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isComparingRef.current = true;
    updateSplitFromClientX(e.clientX);
  };

  const handleComparePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isComparingRef.current || viewMode !== 'compare') return;
    e.preventDefault();
    updateSplitFromClientX(e.clientX);
  };

  const handleComparePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isComparingRef.current) return;
    isComparingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleExport = async () => {
    const seg = segRef.current;
    if (!seg || !file || exporting) return;
    setExporting(true);
    setError(null);

    try {
      const { blob, width, height, cropped } = await exportCutoutPng(seg, {
        feather,
        edgeShift,
        brushMask: brushMaskRef.current,
        autoCrop,
      });
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      const filename = `${baseName}-cutout.png`;
      onResult?.({
        type: 'preview',
        file: {
          name: filename,
          mimeType: 'image/png',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Quality', value: seg.model === 'isnet_fp16' ? 'Smart Cutout (HD)' : 'Smart Cutout (Fast)' },
          { label: 'Output', value: `${width}×${height}${cropped ? ' (Cropped)' : ''}` },
          { label: 'Format', value: 'Transparent PNG' },
        ],
      });
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t save your cutout. Try again.'));
    } finally {
      setExporting(false);
    }
  };

  const previewBgStyle =
    previewBg === 'checker'
      ? {
          backgroundImage:
            'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%)',
          backgroundSize: '20px 20px',
        }
      : previewBg === 'dark'
        ? { backgroundColor: '#111317' }
        : { backgroundColor: '#ffffff' };

  const cachedMb = cacheInfo ? (cacheInfo.sizeBytes / (1024 * 1024)).toFixed(0) : null;

  return (
    <div className="space-y-4">
      {/* Offline Notice Banner */}
      {!isOnline && (
        <div
          role="status"
          className="wb-card flex items-start gap-3 rounded-2xl border-[2px] border-amber-600 bg-amber-100 p-4 text-amber-950 dark:border-amber-400 dark:bg-amber-500/15 dark:text-amber-100"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]">
            <WifiOff className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black">No internet connection</h3>
            <p className="mt-0.5 text-xs font-medium leading-relaxed opacity-90">
              Background Remover needs internet right now. Connect to Wi-Fi or mobile data and try
              again.
            </p>
          </div>
        </div>
      )}

      {/* Low RAM Compatibility Notice */}
      {capabilities.checked && capabilities.wasmMl.tier !== 'ready' && (
        <div className="rounded-2xl border-[1.5px] border-amber-600 bg-amber-100 px-3.5 py-2.5 text-xs font-bold text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
          {capabilities.wasmMl.tier === 'unsupported'
            ? 'Smart cutout isn’t supported on this device right now. Try updating your phone browser or using another photo tool.'
            : `This phone is low on memory${capabilities.wasmMl.deviceMemoryGb ? ` (${capabilities.wasmMl.deviceMemoryGb} GB)` : ''}. Stick to the "Fast" option for smoother cutouts.`}
        </div>
      )}

      {/* Offline AI Status + Model Picker */}
      <div className="wb-surface-alt flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {cacheInfo?.cached ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              AI Ready Offline{cachedMb && Number(cachedMb) > 0 ? ` (${cachedMb} MB)` : ''}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
              <Wifi className="h-3.5 w-3.5 shrink-0" />
              Needs internet
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] p-0.5">
            <button
              type="button"
              disabled={processing}
              onClick={() => setModelTier('isnet_quint8')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                modelTier === 'isnet_quint8'
                  ? 'bg-orange-500 text-white'
                  : 'wb-muted hover:wb-ink'
              }`}
            >
              Fast
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => setModelTier('isnet_fp16')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                modelTier === 'isnet_fp16'
                  ? 'bg-orange-500 text-white'
                  : 'wb-muted hover:wb-ink'
              }`}
            >
              HD
            </button>
          </div>

          {cacheInfo?.cached && (
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleClearCache()}
              title="Clear cached AI model"
              aria-label="Clear cached AI model"
              className="wb-press flex h-8 w-8 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] wb-muted hover:text-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Upload / Replace Image */}
      <label
        className={`wb-stripes flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--wb-border)] px-4 py-5 text-center ${
          !isOnline || processing ? 'cursor-not-allowed opacity-55' : 'wb-press cursor-pointer'
        }`}
      >
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={processing || !isOnline}
          onChange={(e) => {
            handleFilePick(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
        <Upload className="mb-1.5 h-5 w-5 text-orange-500" />
        <span className="text-xs font-extrabold wb-ink">
          {!isOnline
            ? 'Connect to internet to remove backgrounds'
            : file
              ? `Replace image (${file.name})`
              : 'Upload any photo or screenshot'}
        </span>
        <span className="mt-0.5 text-[11px] font-medium wb-muted">
          Isolates shoes, products, people &amp; pets — ignores text, UI &amp; busy backgrounds.
        </span>
      </label>

      {/* Processing Progress Banner */}
      {processing && progress && (
        <div className="wb-card-sm space-y-2.5 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-extrabold wb-ink">
              <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
              <span>{progress.label}</span>
            </div>
            <span className="font-mono text-xs font-bold text-orange-500 tabular-nums">
              {progress.percent}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)]">
            <div
              className="h-full bg-orange-500 transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
            />
          </div>
          <p className="text-[11px] font-medium wb-muted">
            Everything stays on your phone — nothing is uploaded anywhere.
          </p>
        </div>
      )}

      {/* Error State with Retry */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          <span className="min-w-0 flex-1">{error}</span>
          {file && !processing && (
            <button
              type="button"
              onClick={() => void runSegmentation(file, modelTier)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-500 bg-white px-2.5 py-1 text-[11px] font-black text-rose-700"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      )}

      {/* Main Cutout Workspace (always mounted invisibly once processing finishes) */}
      <div className={hasCutout ? 'space-y-3' : 'hidden'}>
        {/* View Mode Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'after', label: 'After', icon: Sparkles },
              { id: 'compare', label: 'Compare', icon: SlidersHorizontal },
              { id: 'before', label: 'Before', icon: RefreshCw },
              { id: 'brush', label: 'Brush', icon: Brush },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              className={`wb-press inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-bold transition ${
                viewMode === id
                  ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                  : 'wb-surface wb-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Preview Stage */}
        <div className="wb-card-sm overflow-hidden rounded-2xl p-2" style={previewBgStyle}>
          <div
            ref={stageRef}
            onPointerDown={handleComparePointerDown}
            onPointerMove={handleComparePointerMove}
            onPointerUp={handleComparePointerUp}
            onPointerCancel={handleComparePointerUp}
            className={`relative mx-auto flex max-h-[380px] w-fit max-w-full select-none items-center justify-center overflow-hidden rounded-xl ${
              viewMode === 'compare' ? 'cursor-ew-resize touch-none' : ''
            }`}
          >
            {/* Cutout canvas (base layer) */}
            <canvas
              ref={cutoutCanvasRef}
              onPointerDown={handleBrushPointerDown}
              onPointerMove={handleBrushPointerMove}
              onPointerUp={handleBrushPointerUp}
              onPointerCancel={handleBrushPointerUp}
              className={`block max-h-[380px] max-w-full object-contain ${
                viewMode === 'before' ? 'opacity-0' : 'opacity-100'
              } ${viewMode === 'brush' ? 'cursor-crosshair touch-none' : ''}`}
            />

            {/* Original canvas overlay for Before & Compare */}
            <canvas
              ref={originalCanvasRef}
              className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
                viewMode === 'before'
                  ? 'opacity-100'
                  : viewMode === 'compare'
                    ? 'opacity-100'
                    : 'opacity-0'
              }`}
              style={
                viewMode === 'compare'
                  ? { clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }
                  : undefined
              }
            />

            {/* Compare drag divider */}
            {viewMode === 'compare' && (
              <>
                <div
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.65)]"
                  style={{ left: `${compareSplit}%` }}
                />
                <div
                  className="pointer-events-none absolute top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-zinc-900 bg-orange-500 text-xs font-black text-white shadow-lg"
                  style={{ left: `${compareSplit}%` }}
                >
                  ↔
                </div>
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-zinc-900/75 px-2 py-0.5 text-[10px] font-bold text-white">
                  Before
                </span>
                <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-orange-500/90 px-2 py-0.5 text-[10px] font-bold text-white">
                  After
                </span>
              </>
            )}
          </div>
        </div>

        {/* Backdrop Swatch & Resolution Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold wb-muted">
            <span>Preview bg:</span>
            {(['checker', 'dark', 'light'] as const).map((bg) => (
              <button
                key={bg}
                type="button"
                aria-label={`${bg} backdrop`}
                onClick={() => setPreviewBg(bg)}
                className={`h-6 w-6 rounded-full border-[1.5px] ${
                  previewBg === bg
                    ? 'scale-110 border-orange-500 ring-2 ring-orange-500/30'
                    : 'border-[var(--wb-border)]'
                }`}
                style={
                  bg === 'checker'
                    ? {
                        backgroundImage:
                          'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%)',
                        backgroundSize: '8px 8px',
                      }
                    : { backgroundColor: bg === 'dark' ? '#111317' : '#ffffff' }
                }
              />
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-bold wb-muted tabular-nums">
            {usedCache === true && (
              <span className="text-emerald-600 dark:text-emerald-400">Offline cache</span>
            )}
            {displaySize && (
              <span>
                {displaySize.width}×{displaySize.height} px
              </span>
            )}
          </div>
        </div>

        {/* Manual Touch-Up Brush Controls (shown in Brush mode) */}
        {viewMode === 'brush' && (
          <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBrushAction('erase')}
                className={`wb-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
                  brushAction === 'erase'
                    ? 'bg-rose-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                    : 'wb-surface wb-ink'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" /> Erase
              </button>
              <button
                type="button"
                onClick={() => setBrushAction('restore')}
                className={`wb-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
                  brushAction === 'restore'
                    ? 'bg-emerald-600 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                    : 'wb-surface wb-ink'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" /> Restore
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={handleUndoBrush}
                  className="wb-press inline-flex min-h-[38px] items-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2.5 text-xs font-bold wb-ink disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </button>
                <button
                  type="button"
                  disabled={!hasBrushEdits}
                  onClick={handleResetBrush}
                  className="wb-press inline-flex min-h-[38px] items-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2.5 text-xs font-bold wb-ink disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs font-bold wb-ink">
              <div className="flex justify-between">
                <span>Brush size</span>
                <span className="font-mono text-orange-500">{brushSize} px</span>
              </div>
              <input
                type="range"
                min={10}
                max={88}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>
            <p className="text-[11px] font-medium wb-muted">
              Drag directly on the image to erase stray shadows/text or restore missed edges.
            </p>
          </div>
        )}

        {/* Auto-Crop & Edge Refine Controls */}
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Crop className="h-4 w-4 text-orange-500" />
              <div>
                <div className="text-xs font-extrabold wb-ink">Auto-Crop to Subject</div>
                <div className="text-[11px] font-medium wb-muted">
                  Trims empty transparent padding around the cutout.
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoCrop}
              onClick={() => setAutoCrop((prev) => !prev)}
              className={`relative h-7 w-12 shrink-0 rounded-full border-[1.5px] border-[var(--wb-border)] transition ${
                autoCrop ? 'bg-orange-500' : 'bg-[var(--wb-surface)]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full border border-[var(--wb-border)] bg-white transition-all ${
                  autoCrop ? 'left-6' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-bold wb-ink">
              <div className="flex justify-between">
                <span>Feather / Smooth edge</span>
                <span className="font-mono text-orange-500">{feather} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={feather}
                onChange={(e) => setFeather(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>

            <label className="block space-y-1 text-xs font-bold wb-ink">
              <div className="flex justify-between">
                <span>Clean edge halo</span>
                <span className="font-mono text-orange-500">
                  {edgeShift > 0 ? `+${edgeShift}` : edgeShift}
                </span>
              </div>
              <input
                type="range"
                min={-20}
                max={30}
                step={1}
                value={edgeShift}
                onChange={(e) => setEdgeShift(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>
          </div>

          {usedModel && usedModel !== modelTier && (
            <button
              type="button"
              onClick={() => file && void runSegmentation(file, modelTier)}
              className="wb-press inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-extrabold wb-ink"
            >
              <RefreshCw className="h-3.5 w-3.5 text-orange-500" />
              Re-run with {modelTier === 'isnet_fp16' ? 'HD' : 'Fast'} AI model
            </button>
          )}
        </div>

        {/* Export Button -> Shared Capacitor View / Save / Share Output Card */}
        <button
          type="button"
          disabled={exporting || processing}
          onClick={() => void handleExport()}
          className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-black disabled:opacity-50"
        >
          {exporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Building PNG…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" /> Export Transparent PNG
            </>
          )}
        </button>
      </div>
    </div>
  );
}
