import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { loadImageElement } from '../../engines/imageEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';

type AspectPreset = 'auto' | '1:1' | '9:16' | '16:9';
type FrameStyle = 'none' | 'border' | 'phone';

interface BgPreset {
  id: string;
  label: string;
  kind: 'gradient' | 'solid' | 'transparent';
  colors: string[];
}

const BG_PRESETS: BgPreset[] = [
  { id: 'sunset', label: 'Sunset', kind: 'gradient', colors: ['#fb923c', '#ec4899'] },
  { id: 'ocean', label: 'Ocean', kind: 'gradient', colors: ['#38bdf8', '#4f46e5'] },
  { id: 'mint', label: 'Mint', kind: 'gradient', colors: ['#34d399', '#0ea5e9'] },
  { id: 'paper', label: 'Paper', kind: 'solid', colors: ['#f7f4ee'] },
  { id: 'charcoal', label: 'Dark', kind: 'solid', colors: ['#18181b'] },
  { id: 'clear', label: 'Clear', kind: 'transparent', colors: [] },
];

export default function ScreenshotStudio({ initialFiles, onResult }: CustomToolProps) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [bgId, setBgId] = useState('sunset');
  const [customColor, setCustomColor] = useState('#fbbf24');
  const [useCustomColor, setUseCustomColor] = useState(false);
  const [padding, setPadding] = useState(64);
  const [radius, setRadius] = useState(24);
  const [shadow, setShadow] = useState(38);
  const [frameStyle, setFrameStyle] = useState<FrameStyle>('border');
  const [aspect, setAspect] = useState<AspectPreset>('auto');
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [exportError, setExportError] = useState<string | null>(null);

  const renderCanvas = useCallback(
    (canvas: HTMLCanvasElement, img: HTMLImageElement, fullRes: boolean) => {
      const maxEdge = fullRes ? 2400 : 1080;
      const baseScale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
      const rawW = Math.round(img.naturalWidth * baseScale);
      const rawH = Math.round(img.naturalHeight * baseScale);

      const scaleFactor = fullRes ? Math.max(1, rawW / 720) : rawW / 720;
      const padPx = Math.round(padding * scaleFactor);
      const bezelSide = frameStyle === 'phone' ? Math.round(18 * scaleFactor) : 0;
      const bezelTop = frameStyle === 'phone' ? Math.round(34 * scaleFactor) : 0;
      const bezelBottom = frameStyle === 'phone' ? Math.round(28 * scaleFactor) : 0;

      const cardW = rawW + bezelSide * 2;
      const cardH = rawH + bezelTop + bezelBottom;

      let outW = cardW + padPx * 2;
      let outH = cardH + padPx * 2;

      if (aspect !== 'auto') {
        const [aw, ah] = aspect === '1:1' ? [1, 1] : aspect === '9:16' ? [9, 16] : [16, 9];
        const targetRatio = aw / ah;
        const currentRatio = outW / outH;
        if (currentRatio > targetRatio) {
          outH = Math.round(outW / targetRatio);
        } else {
          outW = Math.round(outH * targetRatio);
        }
      }

      // Compute final draw box inside output canvas (handles aspect letterboxing cleanly)
      const availW = Math.max(40, outW - padPx * 2);
      const availH = Math.max(40, outH - padPx * 2);
      const fit = Math.min(1, availW / cardW, availH / cardH);
      const drawCardW = cardW * fit;
      const drawCardH = cardH * fit;
      const drawX = (outW - drawCardW) / 2;
      const drawY = (outH - drawCardH) / 2;
      const r = Math.min(radius * scaleFactor * fit, drawCardW / 4, drawCardH / 4);

      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      const bg = BG_PRESETS.find((b) => b.id === bgId) ?? BG_PRESETS[0];
      if (useCustomColor) {
        ctx.fillStyle = customColor;
        ctx.fillRect(0, 0, outW, outH);
      } else if (bg.kind === 'gradient') {
        const grad = ctx.createLinearGradient(0, 0, outW, outH);
        grad.addColorStop(0, bg.colors[0]);
        grad.addColorStop(1, bg.colors[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, outW, outH);
      } else if (bg.kind === 'solid') {
        ctx.fillStyle = bg.colors[0];
        ctx.fillRect(0, 0, outW, outH);
      } else if (format === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      }

      // Drop Shadow
      ctx.save();
      if (shadow > 0) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
        ctx.shadowBlur = shadow * scaleFactor;
        ctx.shadowOffsetY = Math.round(shadow * 0.35 * scaleFactor);
      }

      if (frameStyle === 'phone') {
        // Sleek dark phone bezel frame
        ctx.fillStyle = '#141418';
        ctx.beginPath();
        ctx.roundRect(drawX, drawY, drawCardW, drawCardH, r + bezelSide * fit);
        ctx.fill();
        ctx.restore();

        // Speaker pill notch
        ctx.save();
        ctx.fillStyle = '#2b2b33';
        const pillW = drawCardW * 0.2;
        const pillH = Math.max(4, bezelTop * fit * 0.22);
        ctx.beginPath();
        ctx.roundRect(drawX + (drawCardW - pillW) / 2, drawY + bezelTop * fit * 0.4, pillW, pillH, pillH);
        ctx.fill();
        ctx.restore();

        // Screen image clipped inside bezel
        const ix = drawX + bezelSide * fit;
        const iy = drawY + bezelTop * fit;
        const iw = rawW * fit;
        const ih = rawH * fit;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(ix, iy, iw, ih, Math.max(4, r * 0.85));
        ctx.clip();
        ctx.drawImage(img, ix, iy, iw, ih);
        ctx.restore();
      } else {
        // Rounded card silhouette for shadow
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(drawX, drawY, drawCardW, drawCardH, r);
        ctx.fill();
        ctx.restore();

        // Screenshot clipped inside rounded rect
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(drawX, drawY, drawCardW, drawCardH, r);
        ctx.clip();
        ctx.drawImage(img, drawX, drawY, drawCardW, drawCardH);
        ctx.restore();

        if (frameStyle === 'border') {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = Math.max(2, Math.round(3 * scaleFactor));
          ctx.beginPath();
          ctx.roundRect(drawX, drawY, drawCardW, drawCardH, r);
          ctx.stroke();
          ctx.restore();
        }
      }
    },
    [bgId, customColor, useCustomColor, padding, radius, shadow, frameStyle, aspect, format]
  );

  const loadFile = useCallback(async (selected: File | null) => {
    if (!selected) return;
    setExportError(null);
    try {
      const img = await loadImageElement(selected);
      sourceImgRef.current = img;
      setFile(selected);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not load this image.');
    }
  }, []);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (first && resolveFileMimeType(first.name, first.type).startsWith('image/')) {
      void loadFile(first);
    }
  }, [initialFiles, loadFile]);

  useEffect(() => {
    const canvas = previewRef.current;
    const img = sourceImgRef.current;
    if (!canvas || !img) return;
    renderCanvas(canvas, img, false);
  }, [file, renderCanvas]);

  const handleExport = async () => {
    const img = sourceImgRef.current;
    if (!img || !file) return;
    setExportError(null);
    try {
      const outCanvas = document.createElement('canvas');
      renderCanvas(outCanvas, img, true);

      const blob = await new Promise<Blob>((resolve, reject) =>
        outCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Export failed.'))),
          format,
          format === 'image/jpeg' ? 0.94 : 1
        )
      );
      const ext = format === 'image/jpeg' ? 'jpg' : 'png';
      const base = file.name.replace(/\.[^.]+$/, '') || 'screenshot';
      const outName = `${base}-studio.${ext}`;

      onResult?.({
        type: 'preview',
        file: {
          name: outName,
          mimeType: format,
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Frame', value: frameStyle === 'phone' ? 'Phone' : frameStyle === 'border' ? 'Border' : 'None' },
          { label: 'Ratio', value: aspect },
          { label: 'Size', value: `${outCanvas.width}×${outCanvas.height}` },
        ],
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export mockup.');
    }
  };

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

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="wb-stripes wb-press flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--wb-border)] px-4 py-5 text-center"
      >
        <Upload className="mb-1.5 h-5 w-5 text-orange-500" />
        <span className="text-xs font-extrabold wb-ink">
          {file ? file.name : 'Pick a screenshot or photo to beautify'}
        </span>
      </button>

      {file && (
        <div
          className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] shadow-[3px_3px_0px_var(--wb-shadow)]"
          style={{
            backgroundImage: 'repeating-conic-gradient(#d6d3d1 0% 25%, #f5f5f4 0% 50%)',
            backgroundSize: '18px 18px',
          }}
        >
          <canvas ref={previewRef} className="mx-auto block max-h-80 max-w-full object-contain" />
        </div>
      )}

      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
        {/* Background Swatches */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold wb-ink">Background</span>
          <div className="flex flex-wrap items-center gap-2">
            {BG_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setBgId(preset.id);
                  setUseCustomColor(false);
                }}
                style={
                  preset.kind === 'gradient'
                    ? { backgroundImage: `linear-gradient(135deg, ${preset.colors[0]}, ${preset.colors[1]})` }
                    : preset.kind === 'solid'
                      ? { backgroundColor: preset.colors[0] }
                      : {
                          backgroundImage: 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%)',
                          backgroundSize: '10px 10px',
                        }
                }
                aria-label={preset.label}
                className={`h-9 w-9 rounded-xl border-2 transition ${
                  !useCustomColor && bgId === preset.id
                    ? 'scale-110 border-orange-500 shadow-[2px_2px_0px_var(--wb-shadow)]'
                    : 'border-[var(--wb-border)]'
                }`}
              />
            ))}
            <input
              type="color"
              value={customColor}
              onChange={(e) => {
                setCustomColor(e.target.value);
                setUseCustomColor(true);
              }}
              aria-label="Custom solid background color"
              className="h-9 w-11 cursor-pointer rounded-xl border-[1.5px] border-[var(--wb-border)] bg-transparent"
            />
          </div>
        </div>

        {/* Aspect Ratio */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold wb-ink">Aspect Ratio</span>
          <div className="grid grid-cols-4 gap-1.5">
            {(['auto', '1:1', '9:16', '16:9'] as AspectPreset[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAspect(a)}
                className={`wb-press rounded-xl border-[1.5px] border-[var(--wb-border)] py-2 text-xs font-bold uppercase ${
                  aspect === a ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        {/* Frame Style */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold wb-ink">Frame Style</span>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'none', label: 'None' },
              { id: 'border', label: 'Border' },
              { id: 'phone', label: 'Phone' },
            ] as Array<{ id: FrameStyle; label: string }>).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFrameStyle(f.id)}
                className={`wb-press rounded-xl border-[1.5px] border-[var(--wb-border)] py-2 text-xs font-bold ${
                  frameStyle === f.id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sliders */}
        {[
          { label: 'Padding', value: padding, min: 0, max: 140, unit: 'px', onChange: setPadding },
          { label: 'Radius', value: radius, min: 0, max: 64, unit: 'px', onChange: setRadius },
          { label: 'Shadow', value: shadow, min: 0, max: 80, unit: 'px', onChange: setShadow },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3 text-xs font-bold wb-ink">
            <span className="w-16">{s.label}</span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              value={s.value}
              onChange={(e) => s.onChange(Number(e.target.value))}
              className="wb-slider flex-1"
            />
            <span className="w-11 text-right font-mono text-[11px]">{s.value}{s.unit}</span>
          </div>
        ))}

        {/* Export format */}
        <div className="flex items-center justify-between text-xs font-bold wb-ink">
          <span>Export format</span>
          <div className="flex gap-1.5">
            {(['image/png', 'image/jpeg'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={`rounded-lg border-[1.5px] border-[var(--wb-border)] px-3 py-1 text-[11px] font-bold ${
                  format === fmt ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                {fmt === 'image/png' ? 'PNG' : 'JPEG'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {exportError && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {exportError}
        </div>
      )}

      <button
        type="button"
        disabled={!file}
        onClick={() => void handleExport()}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-50"
      >
        <Download className="h-4 w-4" strokeWidth={2.4} />
        Export Mockup
      </button>
    </div>
  );
}
