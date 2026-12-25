import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Download, Loader2, MapPin, Upload } from 'lucide-react';
import { readExifQuickDetails } from '../../engines/exifEngine';
import { loadImageElement } from '../../engines/imageEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';

type StampPosition = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'footer';
type DateFormatPreset = 'full' | 'short' | 'iso' | 'date';

function formatStampDate(date: Date, preset: DateFormatPreset): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());

  switch (preset) {
    case 'iso':
      return `${y}-${m}-${d} ${hh}:${mm}`;
    case 'date':
      return `${y}-${m}-${d}`;
    case 'short':
      return date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    default:
      return date.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  }
}

export default function PhotoStampTool({ initialFiles, onResult }: CustomToolProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [datePreset, setDatePreset] = useState<DateFormatPreset>('full');
  const [dateText, setDateText] = useState(() => formatStampDate(new Date(), 'full'));
  const [locationText, setLocationText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [position, setPosition] = useState<StampPosition>('bottom-left');
  const [textScale, setTextScale] = useState(100);
  const [frostedBackdrop, setFrostedBackdrop] = useState(true);
  const [accentColor, setAccentColor] = useState('#fbbf24');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const drawStampOntoCanvas = useCallback(
    (canvas: HTMLCanvasElement, img: HTMLImageElement, fullRes: boolean) => {
      const maxDim = fullRes ? Infinity : 1080;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const imgW = Math.max(1, Math.round(img.naturalWidth * scale));
      const imgH = Math.max(1, Math.round(img.naturalHeight * scale));

      const lines = [dateText.trim(), locationText.trim(), noteText.trim()].filter(Boolean);
      const baseFontSize = Math.max(12, Math.round((imgW / 34) * (textScale / 100)));
      const lineGap = Math.round(baseFontSize * 1.4);
      const footerH =
        position === 'footer' && lines.length > 0
          ? Math.round(lines.length * lineGap + baseFontSize * 1.4)
          : 0;

      canvas.width = imgW;
      canvas.height = imgH + footerH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, imgW, imgH);
      if (lines.length === 0) return;

      ctx.textBaseline = 'top';
      const padX = Math.round(baseFontSize * 0.9);
      const padY = Math.round(baseFontSize * 0.6);

      if (position === 'footer') {
        ctx.fillStyle = frostedBackdrop ? 'rgba(18, 18, 22, 0.96)' : '#121215';
        ctx.fillRect(0, imgH, imgW, footerH);

        // Accent bar
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, imgH, imgW, Math.max(3, Math.round(baseFontSize * 0.14)));

        lines.forEach((line, idx) => {
          ctx.font =
            idx === 0
              ? `700 ${baseFontSize}px system-ui, -apple-system, sans-serif`
              : `500 ${Math.round(baseFontSize * 0.88)}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = idx === 0 ? accentColor : '#f4f4f5';
          ctx.fillText(line, Math.round(baseFontSize * 1.1), imgH + padY + idx * lineGap);
        });
        return;
      }

      // Compute block dimensions for corner overlay
      let maxLineW = 0;
      lines.forEach((line, idx) => {
        ctx.font =
          idx === 0
            ? `700 ${baseFontSize}px system-ui, -apple-system, sans-serif`
            : `500 ${Math.round(baseFontSize * 0.88)}px system-ui, -apple-system, sans-serif`;
        maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
      });

      const boxW = maxLineW + padX * 2;
      const boxH = lines.length * lineGap + padY * 2 - Math.round(lineGap - baseFontSize * 1.1);
      const edge = Math.round(imgW * 0.035);

      const boxX = position.endsWith('right') ? imgW - boxW - edge : edge;
      const boxY = position.startsWith('top') ? edge : imgH - boxH - edge;

      if (frostedBackdrop) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 17, 22, 0.72)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(baseFontSize * 0.65));
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = Math.max(1, Math.round(baseFontSize * 0.06));
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = Math.round(baseFontSize * 0.35);
      }

      lines.forEach((line, idx) => {
        ctx.font =
          idx === 0
            ? `700 ${baseFontSize}px system-ui, -apple-system, sans-serif`
            : `500 ${Math.round(baseFontSize * 0.88)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = idx === 0 ? accentColor : '#ffffff';
        ctx.fillText(line, boxX + padX, boxY + padY + idx * lineGap);
      });
      ctx.shadowBlur = 0;
    },
    [dateText, locationText, noteText, position, textScale, frostedBackdrop, accentColor]
  );

  const loadSelectedFile = useCallback(async (selected: File | null) => {
    if (!selected) return;
    setError(null);
    try {
      const img = await loadImageElement(selected);
      sourceImgRef.current = img;
      setFile(selected);

      const exif = await readExifQuickDetails(selected);
      setDateText(formatStampDate(exif.dateTaken ?? new Date(), datePreset));
      if (exif.latitude !== undefined && exif.longitude !== undefined) {
        setLocationText(`${exif.latitude.toFixed(5)}, ${exif.longitude.toFixed(5)}`);
      }
      if (exif.cameraModel) {
        setNoteText(exif.cameraModel);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load image.');
    }
  }, [datePreset]);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (first && resolveFileMimeType(first.name, first.type).startsWith('image/')) {
      void loadSelectedFile(first);
    }
  }, [initialFiles, loadSelectedFile]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const img = sourceImgRef.current;
    if (!canvas || !img) return;
    drawStampOntoCanvas(canvas, img, false);
  }, [file, drawStampOntoCanvas]);

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is unavailable on this device.');
      return;
    }
    setGpsBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationText(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
        setGpsBusy(false);
      },
      (err) => {
        setError(err.message || 'Location permission denied.');
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleExport = async () => {
    const img = sourceImgRef.current;
    if (!img || !file) return;
    setError(null);
    try {
      const fullCanvas = document.createElement('canvas');
      drawStampOntoCanvas(fullCanvas, img, true);

      const blob = await new Promise<Blob>((resolve, reject) =>
        fullCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to export stamped photo.'))),
          'image/jpeg',
          0.94
        )
      );
      const outName = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-stamped.jpg`;
      onResult?.({
        type: 'preview',
        file: {
          name: outName,
          mimeType: 'image/jpeg',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        text: [dateText, locationText, noteText].filter(Boolean).join(' • '),
        meta: [
          { label: 'Resolution', value: `${fullCanvas.width}×${fullCanvas.height}` },
          { label: 'Position', value: position },
        ],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export stamped photo.');
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          void loadSelectedFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void loadSelectedFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      {/* Capture / Pick Row */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-200 text-xs font-extrabold text-zinc-950"
        >
          <Camera className="h-4 w-4" strokeWidth={2.3} />
          Snap Photo
        </button>
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-xs font-bold wb-ink"
        >
          <Upload className="h-4 w-4 text-sky-600" strokeWidth={2.3} />
          {file ? 'Swap Image' : 'Pick Photo'}
        </button>
      </div>

      {/* Live Preview Canvas */}
      {file && (
        <div className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
          <canvas ref={previewCanvasRef} className="mx-auto block max-h-80 max-w-full object-contain" />
        </div>
      )}

      {/* Overlay Controls */}
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <label className="space-y-1 text-xs font-bold wb-ink">
            <span>Date &amp; Time</span>
            <input
              type="text"
              value={dateText}
              onChange={(e) => setDateText(e.target.value)}
              className="wb-surface h-11 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
            />
          </label>
          <label className="space-y-1 text-xs font-bold wb-ink">
            <span>Format</span>
            <select
              value={datePreset}
              onChange={(e) => {
                const next = e.target.value as DateFormatPreset;
                setDatePreset(next);
                setDateText(formatStampDate(new Date(), next));
              }}
              className="wb-surface h-11 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            >
              <option value="full">Full</option>
              <option value="short">Short</option>
              <option value="iso">ISO</option>
              <option value="date">Date</option>
            </select>
          </label>
        </div>

        <div className="space-y-1">
          <span className="text-xs font-bold wb-ink">Location / Place Name</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="e.g. Mumbai, India or GPS coords"
              className="wb-surface h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
            />
            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={gpsBusy}
              className="wb-card-sm wb-press inline-flex h-11 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold wb-ink"
            >
              {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5 text-rose-500" />}
              GPS
            </button>
          </div>
        </div>

        <label className="block space-y-1 text-xs font-bold wb-ink">
          <span>Custom Note / Tag / Camera</span>
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="e.g. Site visit, photographer, or camera model"
            className="wb-surface h-11 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1 text-xs font-bold wb-ink">
            <span>Position</span>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as StampPosition)}
              className="wb-surface h-11 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            >
              <option value="bottom-left">Bottom-Left</option>
              <option value="bottom-right">Bottom-Right</option>
              <option value="top-left">Top-Left</option>
              <option value="top-right">Top-Right</option>
              <option value="footer">Footer Bar</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-bold wb-ink">
            <span>Accent Color</span>
            <div className="wb-surface flex h-11 items-center justify-between rounded-xl border-[1.5px] border-[var(--wb-border)] px-3">
              <span className="font-mono text-[11px] wb-muted">{accentColor.toUpperCase()}</span>
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border border-[var(--wb-border)] bg-transparent"
              />
            </div>
          </label>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold wb-ink">
          <span>Size</span>
          <input
            type="range"
            min={60}
            max={170}
            value={textScale}
            onChange={(e) => setTextScale(Number(e.target.value))}
            className="wb-slider flex-1"
          />
          <span className="w-11 text-right font-mono text-[11px]">{textScale}%</span>
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs font-bold wb-ink">
          <span>Dark frosted-pill backdrop</span>
          <input
            type="checkbox"
            checked={frostedBackdrop}
            onChange={(e) => setFrostedBackdrop(e.target.checked)}
            className="h-4 w-4 accent-orange-500"
          />
        </label>
      </div>

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={!file}
        onClick={() => void handleExport()}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-50"
      >
        <Download className="h-4 w-4" strokeWidth={2.4} />
        Export Stamped Photo
      </button>
    </div>
  );
}
