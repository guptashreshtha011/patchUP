import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ImagePlus,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { loadImageElement } from '../../engines/imageEngine';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';
import {
  FONT_PRESETS,
  buildDieCutSilhouette,
  canvasToBlob,
  drawArchedText,
  drawDecorativeShape,
  getFontCss,
  getPinchMetrics,
  type DecorativeShape,
  type FontPresetId,
  type PointerTrack,
} from './creativeCanvasUtils';

type PreviewTexture = 'checker' | 'dark' | 'light' | 'denim' | 'laptop' | 'notebook';

type StickerLayer =
  | {
      id: string;
      kind: 'text';
      text: string;
      x: number;
      y: number;
      scale: number;
      rotation: number;
      font: FontPresetId;
      fontSize: number;
      fill: string;
      strokeColor: string;
      strokeWidth: number;
      curve: number;
      badgeStyle: 'none' | 'pill' | 'ribbon';
      badgeBg: string;
    }
  | {
      id: string;
      kind: 'shape';
      shape: DecorativeShape;
      x: number;
      y: number;
      scale: number;
      rotation: number;
      size: number;
      color: string;
      secondaryColor: string;
    }
  | {
      id: string;
      kind: 'emoji';
      emoji: string;
      x: number;
      y: number;
      scale: number;
      rotation: number;
      size: number;
    };

const BASE_EMOJIS = ['😎', '🔥', '🚀', '✨', '🐱', '🐶', '🍕', '☕', '⚡', '💯', '🎉', '❤️'];
const OVERLAY_EMOJIS = ['🔥', '✨', '⭐', '💥', '❤️', '😂', '👑', '💯', '⚡', '🎯', '🌈', '📌'];

const CANVAS_SIZE = 720;

const TEXTURE_STYLES: Record<PreviewTexture, React.CSSProperties> = {
  checker: {
    backgroundImage: 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%)',
    backgroundSize: '20px 20px',
  },
  dark: { backgroundColor: '#111317' },
  light: { backgroundColor: '#ffffff' },
  denim: {
    backgroundColor: '#2c425f',
    backgroundImage:
      'repeating-linear-gradient(45deg, rgba(255,255,255,0.04) 0 2px, transparent 2px 5px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.08) 0 1px, transparent 1px 4px)',
  },
  laptop: {
    backgroundColor: '#c9ced6',
    backgroundImage:
      'linear-gradient(135deg, #e5e7eb 0%, #b8c0cc 45%, #d6dbe2 70%, #9ca3af 100%)',
  },
  notebook: {
    backgroundColor: '#faf6ed',
    backgroundImage:
      'linear-gradient(90deg, transparent 36px, #ef4444 36px, #ef4444 37.5px, transparent 37.5px), repeating-linear-gradient(to bottom, transparent 0 25px, rgba(59,130,246,0.22) 25px 26px)',
  },
};

let layerSeq = 1;
const nextId = () => `stk-${layerSeq++}`;

export default function StickerStudio({ initialFiles, onResult }: CustomToolProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);
  const autoLoadKeyRef = useRef<string | null>(null);

  const pointersRef = useRef<Map<number, PointerTrack>>(new Map());
  const gestureStartRef = useRef<{
    layerId: string;
    x: number;
    y: number;
    scale: number;
    rotation: number;
    px: number;
    py: number;
    dist: number;
    angle: number;
  } | null>(null);

  const [baseEmoji, setBaseEmoji] = useState<string>('😎');
  const [hasImage, setHasImage] = useState(false);
  const [fileName, setFileName] = useState('sticker');
  const [borderWidth, setBorderWidth] = useState(18);
  const [borderColor, setBorderColor] = useState('#ffffff');
  const [shadowDistance, setShadowDistance] = useState(10);
  const [shadowBlur, setShadowBlur] = useState(16);
  const [shadowOpacity, setShadowOpacity] = useState(38);
  const [texture, setTexture] = useState<PreviewTexture>('checker');

  const [layers, setLayers] = useState<StickerLayer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'border' | 'text' | 'stickers'>('border');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedLayer = layers.find((l) => l.id === selectedId) ?? null;

  const loadBaseFile = useCallback(async (file: File) => {
    setError(null);
    try {
      const img = await loadImageElement(file);
      baseImageRef.current = img;
      setHasImage(true);
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'sticker');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    }
  }, []);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first || !resolveFileMimeType(first.name, first.type).startsWith('image/')) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoLoadKeyRef.current === key) return;
    autoLoadKeyRef.current = key;
    void loadBaseFile(first);
  }, [initialFiles, loadBaseFile]);

  const drawStickerComposition = useCallback(
    (targetCanvas: HTMLCanvasElement, sizePx: number, includeSelection: boolean) => {
      const scaleF = sizePx / CANVAS_SIZE;
      targetCanvas.width = sizePx;
      targetCanvas.height = sizePx;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, sizePx, sizePx);

      // Build un-bordered artwork canvas first so border hugs image + text + overlays together
      const art = document.createElement('canvas');
      art.width = sizePx;
      art.height = sizePx;
      const actx = art.getContext('2d');
      if (!actx) return;

      actx.save();
      const maxSubject = sizePx * 0.62;
      const img = baseImageRef.current;

      if (hasImage && img) {
        const fit = Math.min(maxSubject / img.naturalWidth, maxSubject / img.naturalHeight);
        const dw = img.naturalWidth * fit;
        const dh = img.naturalHeight * fit;
        actx.drawImage(img, (sizePx - dw) / 2, (sizePx - dh) / 2, dw, dh);
      } else {
        actx.font = `${Math.round(sizePx * 0.44)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        actx.textAlign = 'center';
        actx.textBaseline = 'middle';
        actx.fillText(baseEmoji, sizePx / 2, sizePx / 2 + sizePx * 0.02);
      }
      actx.restore();

      // Draw overlay layers onto the artwork canvas
      for (const layer of layers) {
        actx.save();
        actx.translate(layer.x * scaleF, layer.y * scaleF);
        actx.rotate((layer.rotation * Math.PI) / 180);
        actx.scale(layer.scale, layer.scale);

        if (layer.kind === 'text') {
          const fs = Math.round(layer.fontSize * scaleF);
          actx.font = `900 ${fs}px ${getFontCss(layer.font)}`;
          actx.textAlign = 'center';
          actx.textBaseline = 'middle';

          const metrics = actx.measureText(layer.text);
          const padX = fs * 0.45;
          const padY = fs * 0.25;
          if (layer.badgeStyle === 'pill') {
            actx.fillStyle = layer.badgeBg;
            actx.beginPath();
            actx.roundRect(-metrics.width / 2 - padX, -fs / 2 - padY, metrics.width + padX * 2, fs + padY * 2, fs * 0.55);
            actx.fill();
            actx.lineWidth = Math.max(2, 3 * scaleF);
            actx.strokeStyle = '#18181b';
            actx.stroke();
          } else if (layer.badgeStyle === 'ribbon') {
            drawDecorativeShape(actx, 'ribbon', Math.max(metrics.width + padX * 2.2, fs * 2.8), layer.badgeBg, '#18181b');
          }

          drawArchedText(
            actx,
            layer.text,
            fs,
            layer.curve,
            layer.fill,
            layer.strokeColor,
            layer.strokeWidth * scaleF
          );
        } else if (layer.kind === 'shape') {
          drawDecorativeShape(actx, layer.shape, layer.size * scaleF, layer.color, layer.secondaryColor);
        } else if (layer.kind === 'emoji') {
          actx.font = `${Math.round(layer.size * scaleF)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
          actx.textAlign = 'center';
          actx.textBaseline = 'middle';
          actx.fillText(layer.emoji, 0, 0);
        }

        actx.restore();
      }

      // Apply smooth die-cut border
      const scaledBorder = Math.min(48 * scaleF, borderWidth * scaleF);
      const dieCut = buildDieCutSilhouette(art, scaledBorder, borderColor);
      const offset = (sizePx - dieCut.width) / 2;

      // Apply realistic 3D peel drop shadow
      ctx.save();
      if (shadowOpacity > 0 && (shadowBlur > 0 || shadowDistance > 0)) {
        ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity / 100).toFixed(2)})`;
        ctx.shadowBlur = shadowBlur * scaleF;
        ctx.shadowOffsetX = shadowDistance * 0.45 * scaleF;
        ctx.shadowOffsetY = shadowDistance * scaleF;
      }
      ctx.drawImage(dieCut, offset, offset);
      ctx.restore();

      // Draw selection reticle only in live preview
      if (includeSelection && selectedId) {
        const sel = layers.find((l) => l.id === selectedId);
        if (sel) {
          ctx.save();
          ctx.translate(sel.x * scaleF, sel.y * scaleF);
          ctx.rotate((sel.rotation * Math.PI) / 180);
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = Math.max(2, 2.5 * scaleF);
          ctx.setLineDash([7 * scaleF, 5 * scaleF]);
          const boxSize = (sel.kind === 'text' ? Math.max(120, sel.text.length * sel.fontSize * 0.58) : sel.size) * sel.scale * scaleF;
          const boxH = (sel.kind === 'text' ? sel.fontSize * 1.45 : sel.size) * sel.scale * scaleF;
          ctx.strokeRect(-boxSize / 2 - 8, -boxH / 2 - 8, boxSize + 16, boxH + 16);
          ctx.restore();
        }
      }
    },
    [baseEmoji, borderColor, borderWidth, hasImage, layers, selectedId, shadowBlur, shadowDistance, shadowOpacity]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    drawStickerComposition(canvas, CANVAS_SIZE, true);
  }, [drawStickerComposition]);

  // Multi-touch drag, pinch-to-scale & rotate
  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_SIZE,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_SIZE,
    };
  };

  const hitTestLayer = (x: number, y: number): StickerLayer | null => {
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      const radius = (l.kind === 'text' ? Math.max(75, l.text.length * l.fontSize * 0.34) : l.size * 0.6) * l.scale;
      if (Math.hypot(x - l.x, y - l.y) <= radius + 16) {
        return l;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, { id: e.pointerId, x: pt.x, y: pt.y });

    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      const hit = hitTestLayer(pt.x, pt.y);
      if (hit) {
        setSelectedId(hit.id);
        gestureStartRef.current = {
          layerId: hit.id,
          x: hit.x,
          y: hit.y,
          scale: hit.scale,
          rotation: hit.rotation,
          px: pt.x,
          py: pt.y,
          dist: 0,
          angle: 0,
        };
      } else {
        setSelectedId(null);
        gestureStartRef.current = null;
      }
    } else if (pts.length === 2 && selectedId) {
      const target = layers.find((l) => l.id === selectedId);
      if (!target) return;
      const m = getPinchMetrics(pts[0], pts[1]);
      gestureStartRef.current = {
        layerId: target.id,
        x: target.x,
        y: target.y,
        scale: target.scale,
        rotation: target.rotation,
        px: m.midX,
        py: m.midY,
        dist: m.dist,
        angle: m.angle,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    const pt = toCanvasCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, { id: e.pointerId, x: pt.x, y: pt.y });

    const g = gestureStartRef.current;
    if (!g) return;
    const pts = Array.from(pointersRef.current.values());

    if (pts.length === 1 && g.dist === 0) {
      const nx = g.x + (pt.x - g.px);
      const ny = g.y + (pt.y - g.py);
      setLayers((prev) =>
        prev.map((l) => (l.id === g.layerId ? { ...l, x: nx, y: ny } : l))
      );
    } else if (pts.length >= 2) {
      const m = getPinchMetrics(pts[0], pts[1]);
      if (g.dist > 5) {
        const scaleFactor = m.dist / g.dist;
        const deltaDeg = ((m.angle - g.angle) * 180) / Math.PI;
        setLayers((prev) =>
          prev.map((l) =>
            l.id === g.layerId
              ? {
                  ...l,
                  x: g.x + (m.midX - g.px),
                  y: g.y + (m.midY - g.py),
                  scale: Math.max(0.35, Math.min(3.5, g.scale * scaleFactor)),
                  rotation: g.rotation + deltaDeg,
                }
              : l
          )
        );
      } else {
        gestureStartRef.current = { ...g, px: m.midX, py: m.midY, dist: m.dist, angle: m.angle };
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureStartRef.current = null;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const updateSelected = (patch: Partial<StickerLayer>) => {
    if (!selectedId) return;
    setLayers((prev) => prev.map((l) => (l.id === selectedId ? ({ ...l, ...patch } as StickerLayer) : l)));
  };

  const addTextLayer = () => {
    const id = nextId();
    const layer: StickerLayer = {
      id,
      kind: 'text',
      text: 'FRESH',
      x: CANVAS_SIZE / 2,
      y: CANVAS_SIZE * 0.22,
      scale: 1,
      rotation: -4,
      font: 'impact',
      fontSize: 64,
      fill: '#fde047',
      strokeColor: '#18181b',
      strokeWidth: 9,
      curve: 24,
      badgeStyle: 'none',
      badgeBg: '#f97316',
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(id);
    setActiveTab('text');
  };

  const addShapeLayer = (shape: DecorativeShape, color: string) => {
    const id = nextId();
    setLayers((prev) => [
      ...prev,
      {
        id,
        kind: 'shape',
        shape,
        x: CANVAS_SIZE * 0.72,
        y: CANVAS_SIZE * 0.28,
        scale: 1,
        rotation: 8,
        size: 140,
        color,
        secondaryColor: '#18181b',
      },
    ]);
    setSelectedId(id);
  };

  const addEmojiOverlay = (emoji: string) => {
    const id = nextId();
    setLayers((prev) => [
      ...prev,
      {
        id,
        kind: 'emoji',
        emoji,
        x: CANVAS_SIZE * 0.26,
        y: CANVAS_SIZE * 0.74,
        scale: 1,
        rotation: -10,
        size: 110,
      },
    ]);
    setSelectedId(id);
  };

  const bringForward = () => {
    if (!selectedId) return;
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === selectedId);
      if (idx === -1 || idx === prev.length - 1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.push(item);
      return copy;
    });
  };

  const removeSelected = () => {
    if (!selectedId) return;
    setLayers((prev) => prev.filter((l) => l.id !== selectedId));
    setSelectedId(null);
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      const out = document.createElement('canvas');
      drawStickerComposition(out, 1024, false);
      const blob = await canvasToBlob(out, 'image/png', 1);
      const outName = `${fileName}-sticker.png`;
      onResult?.({
        type: 'preview',
        file: {
          name: outName,
          mimeType: 'image/png',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Format', value: 'Die-Cut PNG' },
          { label: 'Resolution', value: '1024×1024' },
          { label: 'Border', value: `${borderWidth}px` },
        ],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sticker export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Die-Cut Canvas Stage */}
      <div className="wb-card-sm overflow-hidden rounded-2xl p-2" style={TEXTURE_STYLES[texture]}>
        <canvas
          ref={previewCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="mx-auto block aspect-square w-full max-w-[360px] touch-none select-none"
        />
      </div>

      {/* Preview Texture Strip + Quick Add */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(['checker', 'dark', 'light', 'denim', 'laptop', 'notebook'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTexture(t)}
              title={`Preview on ${t}`}
              className={`h-7 w-7 rounded-lg border-[1.5px] text-[9px] font-black capitalize transition ${
                texture === t
                  ? 'scale-105 border-orange-500 ring-2 ring-orange-500/35'
                  : 'border-[var(--wb-border)]'
              }`}
              style={TEXTURE_STYLES[t]}
            />
          ))}
        </div>
        <span className="text-[11px] font-bold wb-muted">
          Drag, pinch &amp; rotate layers
        </span>
      </div>

      {/* Upload Custom Subject OR Quick Emoji Base */}
      <div className="wb-surface-alt space-y-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="wb-press inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-extrabold wb-ink">
            <Upload className="h-3.5 w-3.5 text-orange-500" />
            {hasImage ? 'Change Photo / Cutout' : 'Upload Photo / PNG'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadBaseFile(f);
                e.target.value = '';
              }}
            />
          </label>
          {hasImage && (
            <button
              type="button"
              onClick={() => {
                baseImageRef.current = null;
                setHasImage(false);
              }}
              className="wb-press inline-flex min-h-[38px] items-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2.5 text-xs font-bold wb-muted"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Emoji
            </button>
          )}
        </div>
        {!hasImage && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {BASE_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setBaseEmoji(em)}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-[1.5px] text-lg ${
                  baseEmoji === em
                    ? 'border-orange-500 bg-orange-100 dark:bg-orange-500/20'
                    : 'border-[var(--wb-border)] bg-[var(--wb-surface)]'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Control Tabs */}
      <div className="flex gap-1.5">
        {(
          [
            { id: 'border', label: 'Die-Cut & Shadow', icon: Layers },
            { id: 'text', label: 'Text', icon: Type },
            { id: 'stickers', label: 'Overlays', icon: ImagePlus },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`wb-press inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold ${
              activeTab === id
                ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                : 'wb-surface wb-ink'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Die-Cut Border & 3D Shadow Controls */}
      {activeTab === 'border' && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold wb-ink">Outline width ({borderWidth}px)</label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold wb-muted">Color</span>
              <input
                type="color"
                value={borderColor}
                onChange={(e) => setBorderColor(e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border border-[var(--wb-border)] bg-transparent"
              />
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            value={borderWidth}
            onChange={(e) => setBorderWidth(Number(e.target.value))}
            className="w-full accent-orange-500"
          />

          <div className="grid grid-cols-3 gap-2.5 pt-1 text-[11px] font-bold wb-ink">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Lift</span>
                <span className="font-mono text-orange-500">{shadowDistance}</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={shadowDistance}
                onChange={(e) => setShadowDistance(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Blur</span>
                <span className="font-mono text-orange-500">{shadowBlur}</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={shadowBlur}
                onChange={(e) => setShadowBlur(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Shadow</span>
                <span className="font-mono text-orange-500">{shadowOpacity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={85}
                value={shadowOpacity}
                onChange={(e) => setShadowOpacity(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
            </label>
          </div>
        </div>
      )}

      {/* Text & Typography Controls */}
      {activeTab === 'text' && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <button
            type="button"
            onClick={addTextLayer}
            className="wb-press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-xs font-black wb-ink"
          >
            <Type className="h-3.5 w-3.5 text-orange-500" /> + Add Text Label
          </button>

          {selectedLayer?.kind === 'text' ? (
            <div className="space-y-2.5 pt-1">
              <input
                type="text"
                value={selectedLayer.text}
                onChange={(e) => updateSelected({ text: e.target.value })}
                placeholder="Label text..."
                className="h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-bold wb-ink"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedLayer.font}
                  onChange={(e) => updateSelected({ font: e.target.value as FontPresetId })}
                  className="h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 text-xs font-bold wb-ink"
                >
                  {FONT_PRESETS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedLayer.badgeStyle}
                  onChange={(e) =>
                    updateSelected({ badgeStyle: e.target.value as 'none' | 'pill' | 'ribbon' })
                  }
                  className="h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 text-xs font-bold wb-ink"
                >
                  <option value="none">No Backing</option>
                  <option value="pill">Pill Badge</option>
                  <option value="ribbon">Retro Ribbon</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold wb-ink">
                <label className="flex items-center gap-1.5">
                  Fill <input type="color" value={selectedLayer.fill} onChange={(e) => updateSelected({ fill: e.target.value })} className="h-6 w-8 rounded border border-[var(--wb-border)]" />
                </label>
                <label className="flex items-center gap-1.5">
                  Stroke <input type="color" value={selectedLayer.strokeColor} onChange={(e) => updateSelected({ strokeColor: e.target.value })} className="h-6 w-8 rounded border border-[var(--wb-border)]" />
                </label>
                {selectedLayer.badgeStyle !== 'none' && (
                  <label className="flex items-center gap-1.5">
                    Badge <input type="color" value={selectedLayer.badgeBg} onChange={(e) => updateSelected({ badgeBg: e.target.value })} className="h-6 w-8 rounded border border-[var(--wb-border)]" />
                  </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[11px] font-bold wb-ink">
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Arch / Curve</span>
                    <span className="font-mono text-orange-500">{selectedLayer.curve}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={selectedLayer.curve}
                    onChange={(e) => updateSelected({ curve: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Outline</span>
                    <span className="font-mono text-orange-500">{selectedLayer.strokeWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    value={selectedLayer.strokeWidth}
                    onChange={(e) => updateSelected({ strokeWidth: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </label>
              </div>
            </div>
          ) : (
            <p className="text-center text-[11px] font-medium wb-muted">
              Add a text label or tap an existing one on the canvas to edit font, curve &amp; badge.
            </p>
          )}
        </div>
      )}

      {/* Decorative Overlays */}
      {activeTab === 'stickers' && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { shape: 'speech' as const, label: 'Speech', color: '#ffffff' },
              { shape: 'thought' as const, label: 'Thought', color: '#ffffff' },
              { shape: 'starburst' as const, label: 'Starburst', color: '#fde047' },
              { shape: 'sparkle' as const, label: 'Sparkles', color: '#fbbf24' },
              { shape: 'ribbon' as const, label: 'Ribbon', color: '#f97316' },
            ].map((item) => (
              <button
                key={item.shape}
                type="button"
                onClick={() => addShapeLayer(item.shape, item.color)}
                className="wb-press min-h-[38px] rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 text-xs font-bold wb-ink"
              >
                + {item.label}
              </button>
            ))}
          </div>
          <div>
            <div className="mb-1.5 text-[11px] font-bold wb-muted">Tap to stamp emoji</div>
            <div className="flex flex-wrap gap-1.5">
              {OVERLAY_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => addEmojiOverlay(em)}
                  className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-lg"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Selected Layer Fine Controls (1-thumb friendly) */}
      {selectedLayer && (
        <div className="wb-card-sm space-y-2 rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-orange-500">
              Selected {selectedLayer.kind}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={bringForward}
                title="Bring to front"
                className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] wb-ink"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={removeSelected}
                title="Delete layer"
                className="wb-press flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-rose-500 bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-[11px] font-bold wb-ink">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Scale</span>
                <span className="font-mono text-orange-500">{selectedLayer.scale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.35}
                max={3}
                step={0.05}
                value={selectedLayer.scale}
                onChange={(e) => updateSelected({ scale: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Rotate</span>
                <span className="font-mono text-orange-500">{Math.round(selectedLayer.rotation)}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={selectedLayer.rotation}
                onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </label>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={exporting}
        onClick={() => void handleExport()}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-black disabled:opacity-50"
      >
        {exporting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Rendering Sticker…
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" /> Export Die-Cut Sticker PNG
          </>
        )}
      </button>
    </div>
  );
}
