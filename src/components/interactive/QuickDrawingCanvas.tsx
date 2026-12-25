import { useEffect, useRef, useState } from 'react';
import { Download, Eraser, Paintbrush, Trash2, Undo2 } from 'lucide-react';
import {
  clearCanvas,
  createSnapshotStack,
  drawStrokeSegment,
  exportCanvasToBlob,
  fillCanvasBackground,
  getRelativePointerPosition,
  pushCanvasSnapshot,
  restoreCanvasSnapshot,
  type StrokePoint,
} from '../../engines/canvasTools';
import type { CustomToolProps } from '../../types/tool';

const PALETTE = ['#ffffff', '#a78bfa', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#111827'];

export default function QuickDrawingCanvas({ onResult }: CustomToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<StrokePoint | null>(null);
  const historyRef = useRef(createSnapshotStack(30));

  const [color, setColor] = useState('#a78bfa');
  const [size, setSize] = useState(6);
  const [eraser, setEraser] = useState(false);
  const [bgColor, setBgColor] = useState('#0f172a');
  const [canUndo, setCanUndo] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    fillCanvasBackground(canvas, bgColor);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    historyRef.current = pushCanvasSnapshot(historyRef.current, canvas);
    setCanUndo(historyRef.current.history.length > 0);
    drawingRef.current = true;
    const pt = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawStrokeSegment(ctx, pt, { x: pt.x + 0.1, y: pt.y + 0.1 }, {
        color,
        size,
        eraser,
        backgroundColor: bgColor,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const prev = lastPointRef.current;
    if (!ctx || !prev) return;
    const next = getRelativePointerPosition(canvas, e.clientX, e.clientY);
    drawStrokeSegment(ctx, prev, next, {
      color,
      size,
      eraser,
      backgroundColor: bgColor,
    });
    lastPointRef.current = next;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.history.length === 0) return;
    const nextHistory = [...historyRef.current.history];
    const last = nextHistory.pop()!;
    historyRef.current = { ...historyRef.current, history: nextHistory };
    setCanUndo(nextHistory.length > 0);
    await restoreCanvasSnapshot(canvas, last);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    historyRef.current = pushCanvasSnapshot(historyRef.current, canvas);
    setCanUndo(true);
    clearCanvas(canvas, bgColor);
  };

  const handleBgChange = (nextBg: string) => {
    const canvas = canvasRef.current;
    setBgColor(nextBg);
    if (canvas) clearCanvas(canvas, nextBg);
  };

  const handleExport = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setStatus(null);
    try {
      const blob = await exportCanvasToBlob(canvas, { mimeType: 'image/png' });
      const filename = `sketch-${Date.now()}.png`;
      setStatus('Ready below — tap View, Save, or Share.');
      onResult?.({
        type: 'preview',
        file: {
          name: filename,
          mimeType: 'image/png',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Canvas', value: `${canvas.width}×${canvas.height}` },
          { label: 'Format', value: 'PNG' },
        ],
      });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to export sketch.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEraser(false)}
            className={`wb-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
              !eraser ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]' : 'wb-surface wb-ink'
            }`}
          >
            <Paintbrush className="h-3.5 w-3.5" /> Brush
          </button>
          <button
            type="button"
            onClick={() => setEraser(true)}
            className={`wb-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
              eraser ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]' : 'wb-surface wb-ink'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" /> Eraser
          </button>
          <button
            type="button"
            onClick={() => void handleUndo()}
            disabled={!canUndo}
            className="wb-card-sm wb-press inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold wb-ink disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="wb-card-sm wb-press inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold wb-ink"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => {
                setColor(swatch);
                setEraser(false);
              }}
              aria-label={`Select color ${swatch}`}
              style={{ backgroundColor: swatch }}
              className={`h-7 w-7 rounded-full border-2 transition ${
                !eraser && color === swatch ? 'scale-110 border-white' : 'border-zinc-700'
              }`}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={(e) => {
              setColor(e.target.value);
              setEraser(false);
            }}
            className="h-7 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
          />
          <select
            value={bgColor}
            onChange={(e) => handleBgChange(e.target.value)}
            className="ml-auto rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
          >
            <option value="#0f172a">Dark Slate</option>
            <option value="#000000">Pure Black</option>
            <option value="#ffffff">White Board</option>
          </select>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold wb-ink">
          <span>Size</span>
          <input
            type="range"
            min={1}
            max={40}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="wb-slider flex-1"
          />
          <span className="w-10 rounded-md border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-center font-mono text-[11px] font-black text-zinc-950">{size}px</span>
        </div>
      </div>

      {/* Canvas */}
      <div className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] shadow-[3px_3px_0px_var(--wb-shadow)]">
        <canvas
          ref={canvasRef}
          width={960}
          height={640}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block aspect-[3/2] w-full touch-none cursor-crosshair"
        />
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void handleExport()}
          className="wb-btn-accent wb-press flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-black"
        >
          <Download className="h-4 w-4" /> Export PNG
        </button>
        {status && <span className="text-xs text-emerald-300">{status}</span>}
      </div>
    </div>
  );
}
