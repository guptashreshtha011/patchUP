import { useRef, useState } from 'react';
import { Download, Trash2, Undo2 } from 'lucide-react';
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
import type { CustomToolProps } from '../../types/tool';

const INK_COLORS = ['#111827', '#1d4ed8', '#7c3aed', '#0f766e', '#ffffff'];

export default function SignaturePad({ onResult }: CustomToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<StrokePoint | null>(null);
  const historyRef = useRef(createSnapshotStack(25));

  const [inkColor, setInkColor] = useState('#111827');
  const [strokeSize, setStrokeSize] = useState(4);
  const [transparentBg, setTransparentBg] = useState(true);
  const [trimBounds, setTrimBounds] = useState(true);
  const [canUndo, setCanUndo] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    historyRef.current = pushCanvasSnapshot(historyRef.current, canvas);
    setCanUndo(true);
    drawingRef.current = true;
    const pt = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawStrokeSegment(ctx, pt, { x: pt.x + 0.1, y: pt.y + 0.1 }, {
        color: inkColor,
        size: strokeSize,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const prev = lastPointRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !prev || !ctx) return;
    const next = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    drawStrokeSegment(ctx, prev, next, { color: inkColor, size: strokeSize });
    lastPointRef.current = next;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.history.length === 0) return;
    const next = [...historyRef.current.history];
    const snapshot = next.pop()!;
    historyRef.current = { ...historyRef.current, history: next };
    setCanUndo(next.length > 0);
    await restoreCanvasSnapshot(canvas, snapshot);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    historyRef.current = pushCanvasSnapshot(historyRef.current, canvas);
    setCanUndo(true);
    clearCanvas(canvas);
  };

  const handleExport = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setExportError(null);
    try {
      const target = trimBounds ? trimTransparentBounds(canvas, 20) : canvas;
      const blob = await exportCanvasToBlob(target, {
        mimeType: 'image/png',
        backgroundColor: transparentBg ? undefined : '#ffffff',
      });
      const filename = `signature-${transparentBg ? 'transparent' : 'white'}.png`;
      onResult?.({
        type: 'preview',
        file: {
          name: filename,
          mimeType: 'image/png',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Background', value: transparentBg ? 'Transparent' : 'White' },
          { label: 'Size', value: `${target.width}×${target.height}` },
        ],
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export signature.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {INK_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setInkColor(color)}
              style={{ backgroundColor: color }}
              aria-label={`Ink color ${color}`}
              className={`h-7 w-7 rounded-full border-2 ${
                inkColor === color ? 'scale-110 border-violet-400' : 'border-zinc-600'
              }`}
            />
          ))}
          <button
            type="button"
            onClick={() => void handleUndo()}
            disabled={!canUndo}
            className="ml-auto inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold wb-ink">
          <span>Stroke</span>
          <input
            type="range"
            min={1}
            max={16}
            value={strokeSize}
            onChange={(e) => setStrokeSize(Number(e.target.value))}
            className="wb-slider flex-1"
          />
          <span className="w-10 rounded-md border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-center font-mono text-[11px] font-black text-zinc-950">{strokeSize}px</span>
        </div>

        <div className="flex flex-wrap gap-4 text-xs font-bold wb-ink">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={transparentBg}
              onChange={(e) => setTransparentBg(e.target.checked)}
              className="accent-violet-500"
            />
            Transparent PNG
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={trimBounds}
              onChange={(e) => setTrimBounds(e.target.checked)}
              className="accent-violet-500"
            />
            Auto-crop whitespace
          </label>
        </div>
      </div>

      {/* Signature surface */}
      <div
        className="overflow-hidden rounded-2xl border border-zinc-700"
        style={{
          backgroundImage:
            inkColor === '#ffffff'
              ? 'repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%)'
              : 'repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%)',
          backgroundSize: '18px 18px',
        }}
      >
        <canvas
          ref={canvasRef}
          width={900}
          height={360}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block aspect-[5/2] w-full touch-none cursor-crosshair"
        />
      </div>

      {exportError && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {exportError}
        </div>
      )}

      <button
        type="button"
        onClick={() => void handleExport()}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-black"
      >
        <Download className="h-4 w-4" /> Export Signature PNG
      </button>
    </div>
  );
}
