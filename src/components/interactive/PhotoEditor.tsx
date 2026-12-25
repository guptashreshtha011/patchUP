import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Crop,
  Download,
  FlipHorizontal,
  FlipVertical,
  Palette,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { loadImageElement } from '../../engines/imageEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';

type EditorTab = 'crop' | 'adjust' | 'filters' | 'markup' | 'export';
type CropPreset = 'original' | '1:1' | '4:5' | '16:9' | '9:16';
type MarkupMode = 'draw' | 'blur' | 'text';

interface MarkupItem {
  kind: 'stroke';
  color: string;
  size: number;
  points: Array<{ x: number; y: number }>;
}

interface BlurRectItem {
  kind: 'blur';
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TextItem {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  color: string;
}

type Annotation = MarkupItem | BlurRectItem | TextItem;

const FILTER_PRESETS = [
  { id: 'none', label: 'Normal', css: 'none' },
  { id: 'grayscale', label: 'B&W', css: 'grayscale(100%)' },
  { id: 'sepia', label: 'Sepia', css: 'sepia(85%)' },
  { id: 'invert', label: 'Invert', css: 'invert(100%)' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(170%) contrast(112%)' },
  { id: 'warm', label: 'Warm', css: 'sepia(28%) brightness(106%) saturate(120%)' },
];

export default function PhotoEditor({ initialFiles, onResult }: CustomToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeStrokeRef = useRef<MarkupItem | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [tab, setTab] = useState<EditorTab>('crop');

  // Crop / transform state
  const [cropPreset, setCropPreset] = useState<CropPreset>('original');
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);

  // Adjust / filters
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [filterPreset, setFilterPreset] = useState('none');

  // Markup
  const [markupMode, setMarkupMode] = useState<MarkupMode>('draw');
  const [brushColor, setBrushColor] = useState('#f97316');
  const [brushSize, setBrushSize] = useState(6);
  const [labelText, setLabelText] = useState('patchUP');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);

  // Export
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [exportQuality, setExportQuality] = useState(90);
  const [exportError, setExportError] = useState<string | null>(null);

  const renderComposite = useCallback(
    (canvas: HTMLCanvasElement, img: HTMLImageElement, fullRes: boolean) => {
      const targetRatio =
        cropPreset === '1:1'
          ? 1
          : cropPreset === '4:5'
            ? 4 / 5
            : cropPreset === '16:9'
              ? 16 / 9
              : cropPreset === '9:16'
                ? 9 / 16
                : null;

      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;

      if (targetRatio !== null) {
        const srcRatio = img.naturalWidth / img.naturalHeight;
        if (srcRatio > targetRatio) {
          sw = Math.round(img.naturalHeight * targetRatio);
          sx = Math.round((img.naturalWidth - sw) / 2);
        } else {
          sh = Math.round(img.naturalWidth / targetRatio);
          sy = Math.round((img.naturalHeight - sh) / 2);
        }
      }

      const swap = rotateDeg % 180 !== 0;
      const baseW = swap ? sh : sw;
      const baseH = swap ? sw : sh;
      const maxDim = fullRes ? 2400 : 960;
      const scale = Math.min(1, maxDim / Math.max(baseW, baseH));

      const outW = Math.max(1, Math.round(baseW * scale));
      const outH = Math.max(1, Math.round(baseH * scale));
      canvas.width = outW;
      canvas.height = outH;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const presetCss = FILTER_PRESETS.find((f) => f.id === filterPreset)?.css ?? 'none';
      const adjustCss = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
      ctx.filter = presetCss === 'none' ? adjustCss : `${adjustCss} ${presetCss}`;

      ctx.save();
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      const drawW = (swap ? outH : outW);
      const drawH = (swap ? outW : outH);
      ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      ctx.filter = 'none';

      // Render normalized annotations (coordinates stored as 0..1)
      for (const ann of annotations) {
        if (ann.kind === 'stroke' && ann.points.length > 0) {
          ctx.save();
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = Math.max(2, (ann.size / 600) * outW);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ann.points.forEach((pt, idx) => {
            const px = pt.x * outW;
            const py = pt.y * outH;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.restore();
        } else if (ann.kind === 'blur') {
          const rx = Math.round(ann.x * outW);
          const ry = Math.round(ann.y * outH);
          const rw = Math.max(4, Math.round(ann.w * outW));
          const rh = Math.max(4, Math.round(ann.h * outH));
          // Fast pixelation privacy block
          const block = Math.max(6, Math.round(Math.min(rw, rh) / 7));
          const tmp = document.createElement('canvas');
          tmp.width = Math.max(1, Math.round(rw / block));
          tmp.height = Math.max(1, Math.round(rh / block));
          const tctx = tmp.getContext('2d');
          if (tctx) {
            tctx.drawImage(canvas, rx, ry, rw, rh, 0, 0, tmp.width, tmp.height);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, rx, ry, rw, rh);
            ctx.restore();
          }
        } else if (ann.kind === 'text') {
          ctx.save();
          const fontSize = Math.max(16, Math.round(outW * 0.055));
          ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = ann.color;
          ctx.strokeStyle = 'rgba(0,0,0,0.65)';
          ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.1));
          ctx.strokeText(ann.text, ann.x * outW, ann.y * outH);
          ctx.fillText(ann.text, ann.x * outW, ann.y * outH);
          ctx.restore();
        }
      }
    },
    [cropPreset, rotateDeg, flipH, flipV, brightness, contrast, saturate, filterPreset, annotations]
  );

  const loadFile = useCallback(async (selected: File | null) => {
    if (!selected) return;
    setExportError(null);
    try {
      const img = await loadImageElement(selected);
      imgRef.current = img;
      setFile(selected);
      setAnnotations([]);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not load this photo.');
    }
  }, []);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (first && resolveFileMimeType(first.name, first.type).startsWith('image/')) {
      void loadFile(first);
    }
  }, [initialFiles, loadFile]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    renderComposite(canvas, img, false);
  }, [file, renderComposite]);

  const normalizedPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tab !== 'markup' || !file) return;
    const pt = normalizedPos(e);

    if (markupMode === 'text') {
      if (labelText.trim()) {
        setAnnotations((prev) => [...prev, { kind: 'text', x: pt.x, y: pt.y, text: labelText.trim(), color: brushColor }]);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    if (markupMode === 'draw') {
      const stroke: MarkupItem = { kind: 'stroke', color: brushColor, size: brushSize, points: [pt] };
      activeStrokeRef.current = stroke;
      setAnnotations((prev) => [...prev, stroke]);
    } else {
      dragStartRef.current = pt;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tab !== 'markup' || !activeStrokeRef.current) return;
    const pt = normalizedPos(e);
    activeStrokeRef.current.points.push(pt);
    setAnnotations((prev) => [...prev.slice(0, -1), { ...activeStrokeRef.current! }]);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (markupMode === 'blur' && dragStartRef.current) {
      const end = normalizedPos(e);
      const start = dragStartRef.current;
      const x = Math.min(start.x, end.x);
      const y = Math.min(start.y, end.y);
      const w = Math.abs(end.x - start.x);
      const h = Math.abs(end.y - start.y);
      if (w > 0.02 && h > 0.02) {
        setAnnotations((prev) => [...prev, { kind: 'blur', x, y, w, h }]);
      }
    }
    activeStrokeRef.current = null;
    dragStartRef.current = null;
  };

  const handleExport = async () => {
    const img = imgRef.current;
    if (!img || !file) return;
    setExportError(null);
    try {
      const outCanvas = document.createElement('canvas');
      renderComposite(outCanvas, img, true);

      const blob = await new Promise<Blob>((resolve, reject) =>
        outCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Export failed.'))),
          exportFormat,
          exportFormat === 'image/png' ? 1 : exportQuality / 100
        )
      );
      const ext = exportFormat === 'image/png' ? 'png' : exportFormat === 'image/webp' ? 'webp' : 'jpg';
      const outName = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-edited.${ext}`;
      onResult?.({
        type: 'preview',
        file: {
          name: outName,
          mimeType: exportFormat,
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Format', value: ext.toUpperCase() },
          { label: 'Size', value: `${outCanvas.width}×${outCanvas.height}` },
          { label: 'File', value: `${(blob.size / 1024).toFixed(0)} KB` },
        ],
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export photo.');
    }
  };

  const TABS: Array<{ id: EditorTab; label: string; Icon: typeof Crop }> = [
    { id: 'crop', label: 'Crop', Icon: Crop },
    { id: 'adjust', label: 'Adjust', Icon: SlidersHorizontal },
    { id: 'filters', label: 'Filters', Icon: Palette },
    { id: 'markup', label: 'Markup', Icon: Brush },
    { id: 'export', label: 'Export', Icon: Download },
  ];

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          void loadFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      {!file ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="wb-stripes wb-press flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--wb-border)] px-4 py-10 text-center"
          >
            <Upload className="mb-2 h-6 w-6 text-sky-600" />
            <span className="text-sm font-black wb-ink">Pick a photo to edit</span>
            <span className="mt-1 text-xs font-medium wb-muted">
              Crop, rotate, adjust, filter, draw, blur &amp; export in one workspace.
            </span>
          </button>
          {exportError && (
            <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
              {exportError}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Live Canvas */}
          <div className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`mx-auto block max-h-80 max-w-full object-contain ${
                tab === 'markup' ? 'touch-none cursor-crosshair' : ''
              }`}
            />
          </div>

          {/* 5 Workspace Tabs */}
          <div className="grid grid-cols-5 gap-1">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`wb-press flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl border-[1.5px] border-[var(--wb-border)] text-[10px] font-bold ${
                  tab === id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* Tab Panel */}
          <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
            {tab === 'crop' && (
              <>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['original', '1:1', '4:5', '16:9', '9:16'] as CropPreset[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCropPreset(c)}
                      className={`rounded-lg border-[1.5px] border-[var(--wb-border)] py-2 text-[10.5px] font-bold capitalize ${
                        cropPreset === c ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                      }`}
                    >
                      {c === 'original' ? 'Full' : c}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                    className="wb-card-sm wb-press flex h-10 items-center justify-center gap-1 rounded-xl text-xs font-bold wb-ink"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipH((f) => !f)}
                    className={`wb-press flex h-10 items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-xs font-bold ${
                      flipH ? 'bg-amber-300 text-zinc-950' : 'wb-surface wb-ink'
                    }`}
                  >
                    <FlipHorizontal className="h-3.5 w-3.5" /> Flip H
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipV((f) => !f)}
                    className={`wb-press flex h-10 items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-xs font-bold ${
                      flipV ? 'bg-amber-300 text-zinc-950' : 'wb-surface wb-ink'
                    }`}
                  >
                    <FlipVertical className="h-3.5 w-3.5" /> Flip V
                  </button>
                </div>
              </>
            )}

            {tab === 'adjust' &&
              [
                { label: 'Brightness', val: brightness, min: 30, max: 190, set: setBrightness },
                { label: 'Contrast', val: contrast, min: 30, max: 190, set: setContrast },
                { label: 'Saturation', val: saturate, min: 0, max: 220, set: setSaturate },
              ].map((s) => (
                <div key={s.label} className="flex items-center gap-3 text-xs font-bold wb-ink">
                  <span className="w-20">{s.label}</span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={s.val}
                    onChange={(e) => s.set(Number(e.target.value))}
                    className="wb-slider flex-1"
                  />
                  <span className="w-11 text-right font-mono text-[11px]">{s.val}%</span>
                </div>
              ))}

            {tab === 'filters' && (
              <div className="grid grid-cols-3 gap-2">
                {FILTER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setFilterPreset(preset.id)}
                    className={`wb-press rounded-xl border-[1.5px] border-[var(--wb-border)] py-2.5 text-xs font-bold ${
                      filterPreset === preset.id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            {tab === 'markup' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMarkupMode('draw')}
                    className={`flex h-10 items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-[11px] font-bold ${
                      markupMode === 'draw' ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                    }`}
                  >
                    <Brush className="h-3.5 w-3.5" /> Draw
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkupMode('blur')}
                    className={`flex h-10 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] text-[11px] font-bold ${
                      markupMode === 'blur' ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                    }`}
                  >
                    Blur Box
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkupMode('text')}
                    className={`flex h-10 items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-[11px] font-bold ${
                      markupMode === 'text' ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                    }`}
                  >
                    <Type className="h-3.5 w-3.5" /> Text
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnnotations([])}
                    className="wb-surface flex h-10 items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-[11px] font-bold text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear
                  </button>
                </div>

                {markupMode === 'text' && (
                  <input
                    type="text"
                    value={labelText}
                    onChange={(e) => setLabelText(e.target.value)}
                    placeholder="Label text (then tap photo)"
                    className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
                  />
                )}

                {markupMode !== 'blur' && (
                  <div className="flex items-center gap-3 text-xs font-bold wb-ink">
                    <input
                      type="color"
                      value={brushColor}
                      onChange={(e) => setBrushColor(e.target.value)}
                      className="h-9 w-11 rounded-lg border-[1.5px] border-[var(--wb-border)] bg-transparent"
                    />
                    <input
                      type="range"
                      min={2}
                      max={28}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="wb-slider flex-1"
                    />
                    <span className="w-10 text-right font-mono text-[11px]">{brushSize}px</span>
                  </div>
                )}

                <p className="text-[11px] font-medium wb-muted">
                  {markupMode === 'blur'
                    ? 'Drag a rectangle over faces, addresses, or numbers to pixelate them.'
                    : markupMode === 'text'
                      ? 'Tap anywhere on the photo to place your label.'
                      : 'Draw directly on the photo with your finger.'}
                </p>
              </div>
            )}

            {tab === 'export' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {(['image/jpeg', 'image/png', 'image/webp'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFormat(fmt)}
                      className={`rounded-xl border-[1.5px] border-[var(--wb-border)] py-2 text-xs font-bold ${
                        exportFormat === fmt ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                      }`}
                    >
                      {fmt.split('/')[1].toUpperCase()}
                    </button>
                  ))}
                </div>
                {exportFormat !== 'image/png' && (
                  <div className="flex items-center gap-3 text-xs font-bold wb-ink">
                    <span>Quality</span>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      value={exportQuality}
                      onChange={(e) => setExportQuality(Number(e.target.value))}
                      className="wb-slider flex-1"
                    />
                    <span className="w-11 text-right font-mono text-[11px]">{exportQuality}%</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {exportError && (
            <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
              {exportError}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="wb-card-sm wb-press flex h-12 items-center justify-center rounded-2xl px-4 text-xs font-bold wb-ink"
            >
              Swap
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="wb-btn-accent wb-press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-black"
            >
              <Download className="h-4 w-4" strokeWidth={2.4} />
              Export Photo
            </button>
          </div>
        </>
      )}
    </div>
  );
}
