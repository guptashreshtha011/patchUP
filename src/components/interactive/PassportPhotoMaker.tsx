import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Download, Grid2X2, Upload } from 'lucide-react';
import { loadImageElement } from '../../engines/imageEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';

interface PassportPreset {
  id: string;
  label: string;
  sizeLabel: string;
  widthPx: number; // ~300 dpi
  heightPx: number;
}

const PRESETS: PassportPreset[] = [
  { id: 'in', label: 'India', sizeLabel: '35×45 mm', widthPx: 413, heightPx: 531 },
  { id: 'us', label: 'US', sizeLabel: '2×2 in', widthPx: 600, heightPx: 600 },
  { id: 'eu', label: 'UK / EU', sizeLabel: '35×45 mm', widthPx: 413, heightPx: 531 },
  { id: 'visa', label: 'Visa Square', sizeLabel: '50×50 mm', widthPx: 591, heightPx: 591 },
];

const BG_OPTIONS = [
  { id: 'none', label: 'Original', color: null },
  { id: 'white', label: 'White', color: '#ffffff' },
  { id: 'blue', label: 'Blue', color: '#cfe4ff' },
  { id: 'grey', label: 'Grey', color: '#e5e7eb' },
];

export default function PassportPhotoMaker({ initialFiles, onResult }: CustomToolProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [presetId, setPresetId] = useState('in');
  const [bgId, setBgId] = useState('white');
  const [zoom, setZoom] = useState(110);
  const [offsetY, setOffsetY] = useState(0);
  const [sheetMode, setSheetMode] = useState<'single' | '4x6' | 'a4'>('4x6');
  const [copies, setCopies] = useState<4 | 6 | 8>(6);
  const [exportError, setExportError] = useState<string | null>(null);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const bgOption = BG_OPTIONS.find((b) => b.id === bgId) ?? BG_OPTIONS[1];

  const drawSinglePhoto = useCallback(
    (target: HTMLCanvasElement, img: HTMLImageElement, outW: number, outH: number) => {
      target.width = outW;
      target.height = outH;
      const ctx = target.getContext('2d');
      if (!ctx) return;

      if (bgOption.color) {
        ctx.fillStyle = bgOption.color;
        ctx.fillRect(0, 0, outW, outH);
      }

      const coverScale = Math.max(outW / img.naturalWidth, outH / img.naturalHeight) * (zoom / 100);
      const dw = img.naturalWidth * coverScale;
      const dh = img.naturalHeight * coverScale;
      const dx = (outW - dw) / 2;
      const dy = (outH - dh) / 2 + (offsetY / 100) * outH * 0.4;

      ctx.drawImage(img, dx, dy, dw, dh);
    },
    [bgOption.color, zoom, offsetY]
  );

  const loadFile = useCallback(async (selected: File | null) => {
    if (!selected) return;
    setExportError(null);
    try {
      const img = await loadImageElement(selected);
      sourceImgRef.current = img;
      setFile(selected);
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
    const canvas = previewCanvasRef.current;
    const img = sourceImgRef.current;
    if (!canvas || !img) return;
    drawSinglePhoto(canvas, img, preset.widthPx, preset.heightPx);
  }, [file, preset, drawSinglePhoto]);

  const handleExport = async () => {
    const img = sourceImgRef.current;
    if (!img || !file) return;
    setExportError(null);
    try {
      const singleCanvas = document.createElement('canvas');
      drawSinglePhoto(singleCanvas, img, preset.widthPx, preset.heightPx);

      let outCanvas = singleCanvas;
      let outName = `passport-${preset.id}.jpg`;

      if (sheetMode !== 'single') {
        const sheetW = sheetMode === '4x6' ? 1800 : 2480; // 300 dpi
        const sheetH = sheetMode === '4x6' ? 1200 : 3508;
        const sheet = document.createElement('canvas');
        sheet.width = sheetW;
        sheet.height = sheetH;
        const ctx = sheet.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context is unavailable.');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sheetW, sheetH);

        const cols = copies === 4 ? 2 : copies === 6 ? 3 : 4;
        const rows = Math.ceil(copies / cols);
        const gap = 36;
        const maxCellW = (sheetW - gap * (cols + 1)) / cols;
        const maxCellH = (sheetH - gap * (rows + 1)) / rows;
        const cellScale = Math.min(1, maxCellW / preset.widthPx, maxCellH / preset.heightPx);
        const cw = preset.widthPx * cellScale;
        const ch = preset.heightPx * cellScale;

        const totalW = cols * cw + (cols - 1) * gap;
        const totalH = rows * ch + (rows - 1) * gap;
        const startX = (sheetW - totalW) / 2;
        const startY = (sheetH - totalH) / 2;

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;

        for (let i = 0; i < copies; i++) {
          const c = i % cols;
          const r = Math.floor(i / cols);
          const x = startX + c * (cw + gap);
          const y = startY + r * (ch + gap);
          ctx.drawImage(singleCanvas, x, y, cw, ch);
          ctx.strokeRect(x, y, cw, ch);
        }

        outCanvas = sheet;
        outName = `passport-${preset.id}-${sheetMode}-${copies}up.jpg`;
      }

      const blob = await new Promise<Blob>((resolve, reject) =>
        outCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Export failed.'))),
          'image/jpeg',
          0.95
        )
      );

      onResult?.({
        type: 'preview',
        file: {
          name: outName,
          mimeType: 'image/jpeg',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Preset', value: `${preset.label}` },
          { label: 'Sheet', value: sheetMode === 'single' ? 'Single' : `${sheetMode.toUpperCase()} (${copies})` },
          { label: 'Size', value: `${outCanvas.width}×${outCanvas.height}` },
        ],
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export passport photo.');
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="user"
        className="sr-only"
        onChange={(e) => {
          void loadFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void loadFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-200 text-xs font-extrabold text-zinc-950"
        >
          <Camera className="h-4 w-4" /> Take Selfie
        </button>
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-xs font-bold wb-ink"
        >
          <Upload className="h-4 w-4 text-sky-600" /> {file ? 'Swap Photo' : 'Pick Photo'}
        </button>
      </div>

      {/* Live Preview with subtle head/eye framing guide */}
      {file && (
        <div className="relative mx-auto w-fit overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-white shadow-[3px_3px_0px_var(--wb-shadow)]">
          <canvas ref={previewCanvasRef} className="block max-h-64 w-auto object-contain" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[12%] h-[62%] w-[56%] -translate-x-1/2 rounded-full border-2 border-dashed border-orange-500/60"
          />
        </div>
      )}

      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
        <div className="space-y-1.5">
          <span className="text-xs font-bold wb-ink">Country / Size Preset</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPresetId(p.id)}
                className={`wb-press rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 py-2 text-center text-[11px] font-bold ${
                  presetId === p.id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                <div>{p.label}</div>
                <div className="text-[9.5px] opacity-80">{p.sizeLabel}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold wb-ink">Background Fill (for transparent PNGs)</span>
          <div className="flex gap-1.5">
            {BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBgId(opt.id)}
                className={`wb-press flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] py-1.5 text-[11px] font-bold ${
                  bgId === opt.id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold wb-ink">
          <span className="w-12">Zoom</span>
          <input
            type="range"
            min={80}
            max={220}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="wb-slider flex-1"
          />
          <span className="w-11 text-right font-mono text-[11px]">{zoom}%</span>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold wb-ink">
          <span className="w-12">Shift Y</span>
          <input
            type="range"
            min={-50}
            max={50}
            value={offsetY}
            onChange={(e) => setOffsetY(Number(e.target.value))}
            className="wb-slider flex-1"
          />
          <span className="w-11 text-right font-mono text-[11px]">{offsetY}%</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1 text-xs font-bold wb-ink">
            <span>Export Layout</span>
            <select
              value={sheetMode}
              onChange={(e) => setSheetMode(e.target.value as typeof sheetMode)}
              className="wb-surface h-11 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            >
              <option value="single">Single Photo</option>
              <option value="4x6">4×6 Print Sheet</option>
              <option value="a4">A4 Print Sheet</option>
            </select>
          </label>
          {sheetMode !== 'single' && (
            <label className="space-y-1 text-xs font-bold wb-ink">
              <span>Copies on Sheet</span>
              <select
                value={copies}
                onChange={(e) => setCopies(Number(e.target.value) as 4 | 6 | 8)}
                className="wb-surface h-11 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
              >
                <option value={4}>4 copies</option>
                <option value={6}>6 copies</option>
                <option value={8}>8 copies</option>
              </select>
            </label>
          )}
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
        {sheetMode === 'single' ? <Download className="h-4 w-4" /> : <Grid2X2 className="h-4 w-4" />}
        {sheetMode === 'single' ? 'Export Passport Photo' : `Export ${sheetMode.toUpperCase()} Sheet (${copies}×)`}
      </button>
    </div>
  );
}
