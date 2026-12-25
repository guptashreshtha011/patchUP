import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Search,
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
  canvasToBlob,
  drawDecorativeShape,
  drawWrappedText,
  getFontCss,
  getPinchMetrics,
  type DecorativeShape,
  type FontPresetId,
  type PointerTrack,
} from './creativeCanvasUtils';

type MemeStylePreset = 'classic' | 'modern' | 'bubble' | 'breaking';

interface MemeTemplate {
  id: string;
  title: string;
  tags: string;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

const OFFLINE_TEMPLATES: MemeTemplate[] = [
  {
    id: 'sunset-vibe',
    title: 'Dramatic Sunset',
    tags: 'reaction vibe warm aesthetic',
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#f97316');
      g.addColorStop(0.55, '#db2777');
      g.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(253,224,71,0.9)';
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.56, w * 0.22, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: 'two-buttons',
    title: 'Two Buttons',
    tags: 'choice decision dilemma red',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#334155';
      ctx.fillRect(w * 0.08, h * 0.14, w * 0.84, h * 0.42);
      // Left & right red buttons
      for (const bx of [w * 0.3, w * 0.7]) {
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(bx, h * 0.39, w * 0.14, h * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.ellipse(bx, h * 0.36, w * 0.13, h * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1f2937';
      ctx.font = `900 ${Math.round(w * 0.07)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText('😰', w / 2, h * 0.78);
    },
  },
  {
    id: 'drake-split',
    title: 'Nah / Yeah Split',
    tags: 'compare drake yes no reject approve',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#fee2e2';
      ctx.fillRect(0, 0, w, h / 2);
      ctx.fillStyle = '#dcfce7';
      ctx.fillRect(0, h / 2, w, h / 2);
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.moveTo(w * 0.38, 0);
      ctx.lineTo(w * 0.38, h);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(w * 0.18)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      ctx.fillText('🙅', w * 0.19, h * 0.25);
      ctx.fillText('👉', w * 0.19, h * 0.75);
    },
  },
  {
    id: 'brain-tiers',
    title: '3-Tier Brain',
    tags: 'expanding brain smart genius levels',
    draw: (ctx, w, h) => {
      const colors = ['#1e293b', '#312e81', '#581c87'];
      const icons = ['🧠', '⚡', '🌌'];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(0, (h / 3) * i, w, h / 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(w * 0.62, (h / 3) * i, w * 0.38, h / 3);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(w * 0.14)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
        ctx.fillText(icons[i], w * 0.81, (h / 3) * i + h / 6);
        if (i > 0) {
          ctx.fillStyle = '#18181b';
          ctx.fillRect(0, (h / 3) * i - 3, w, 6);
        }
      }
    },
  },
  {
    id: 'breaking-desk',
    title: 'Newsroom Desk',
    tags: 'breaking news tv report urgent alert',
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0f172a');
      g.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w * 0.06, h * 0.08, w * 0.32, h * 0.075);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(w * 0.038)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('● LIVE NOW', w * 0.22, h * 0.117);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, h * 0.66, w, h * 0.34);
    },
  },
  {
    id: 'dark-minimal',
    title: 'Dark Blank',
    tags: 'blank black dark minimal quote',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#121216';
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'light-minimal',
    title: 'White Blank',
    tags: 'blank white clean post caption',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
    },
  },
];

type MemeElement =
  | {
      id: string;
      kind: 'text';
      text: string;
      x: number;
      y: number;
      scale: number;
      rotation: number;
      color: string;
      strokeColor: string;
      size: number;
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

const REACTION_EMOJIS = ['😂', '💀', '😭', '🤡', '🔥', '💯', '👀', '🚩', '👑', '🤯', '😤', '🫠'];

let mSeq = 1;
const nextMemeId = () => `mm-${mSeq++}`;

export default function MemeMaker({ initialFiles, onResult }: CustomToolProps) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const autoKeyRef = useRef<string | null>(null);
  const pointersRef = useRef<Map<number, PointerTrack>>(new Map());
  const gestureRef = useRef<{
    id: string;
    x: number;
    y: number;
    scale: number;
    rotation: number;
    px: number;
    py: number;
    dist: number;
    angle: number;
  } | null>(null);

  const [hasImage, setHasImage] = useState(false);
  const [templateId, setTemplateId] = useState('sunset-vibe');
  const [templateQuery, setTemplateQuery] = useState('');
  const [fileName, setFileName] = useState('meme');

  const [stylePreset, setStylePreset] = useState<MemeStylePreset>('classic');
  const [topText, setTopText] = useState('WHEN THE CODE COMPILES');
  const [bottomText, setBottomText] = useState('ON THE FIRST TRY');
  const [fontId, setFontId] = useState<FontPresetId>('impact');
  const [fontSize, setFontSize] = useState(56);
  const [lineHeight, setLineHeight] = useState(1.15);
  const [textColor, setTextColor] = useState('#ffffff');
  const [strokeWidth, setStrokeWidth] = useState(7);
  const [uppercase, setUppercase] = useState(true);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png'>('image/jpeg');

  const [elements, setElements] = useState<MemeElement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'text' | 'templates' | 'stickers'>('text');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    if (!q) return OFFLINE_TEMPLATES;
    return OFFLINE_TEMPLATES.filter((t) => `${t.title} ${t.tags}`.toLowerCase().includes(q));
  }, [templateQuery]);

  const loadBaseFile = useCallback(async (file: File) => {
    setError(null);
    try {
      const img = await loadImageElement(file);
      imgRef.current = img;
      setHasImage(true);
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'meme');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    }
  }, []);

  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first || !resolveFileMimeType(first.name, first.type).startsWith('image/')) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoKeyRef.current === key) return;
    autoKeyRef.current = key;
    void loadBaseFile(first);
  }, [initialFiles, loadBaseFile]);

  const renderMeme = useCallback(
    (canvas: HTMLCanvasElement, targetWidth: number, showSelection: boolean) => {
      const img = imgRef.current;
      const baseW = targetWidth;
      const aspect =
        hasImage && img ? img.naturalHeight / Math.max(1, img.naturalWidth) : 1;
      const clampedAspect = Math.max(0.55, Math.min(1.6, aspect));
      const mediaH = Math.round(baseW * clampedAspect);

      const scaleF = baseW / 720;
      const topBarH = stylePreset === 'modern' ? Math.round(Math.max(110, fontSize * 2.5) * scaleF) : 0;
      const framePad = stylePreset === 'breaking' ? Math.round(48 * scaleF) : 0;
      const bottomFrameH = stylePreset === 'breaking' ? Math.round(160 * scaleF) : 0;

      const outW = baseW + framePad * 2;
      const outH = topBarH + mediaH + framePad + bottomFrameH;
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Outer frame fill
      if (stylePreset === 'modern') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      } else if (stylePreset === 'breaking') {
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, outW, outH);
      } else {
        ctx.fillStyle = '#111317';
        ctx.fillRect(0, 0, outW, outH);
      }

      // Draw photo or offline vector template
      const imgX = framePad;
      const imgY = stylePreset === 'modern' ? topBarH : framePad;
      ctx.save();
      if (hasImage && img) {
        ctx.drawImage(img, imgX, imgY, baseW, mediaH);
      } else {
        ctx.translate(imgX, imgY);
        const tpl = OFFLINE_TEMPLATES.find((t) => t.id === templateId) ?? OFFLINE_TEMPLATES[0];
        tpl.draw(ctx, baseW, mediaH);
      }
      ctx.restore();

      if (stylePreset === 'breaking') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, 3 * scaleF);
        ctx.strokeRect(imgX - 4 * scaleF, imgY - 4 * scaleF, baseW + 8 * scaleF, mediaH + 8 * scaleF);
      }

      // Format preset captions
      const fmt = (s: string) => (uppercase ? s.toUpperCase() : s);
      const tTop = fmt(topText.trim());
      const tBottom = fmt(bottomText.trim());
      const fs = Math.round(fontSize * scaleF);

      if (stylePreset === 'classic') {
        ctx.font = `900 ${fs}px ${getFontCss(fontId)}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;

        const maxW = baseW * 0.92;
        if (tTop) {
          const lines = drawWrappedText(ctx, tTop, maxW);
          lines.forEach((line, i) => {
            const y = imgY + 20 * scaleF + i * fs * lineHeight;
            if (strokeWidth > 0) {
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = strokeWidth * 2 * scaleF;
              ctx.strokeText(line, outW / 2, y);
            }
            ctx.fillStyle = textColor;
            ctx.fillText(line, outW / 2, y);
          });
        }
        if (tBottom) {
          const lines = drawWrappedText(ctx, tBottom, maxW);
          ctx.textBaseline = 'bottom';
          lines.forEach((line, i) => {
            const fromBottom = lines.length - 1 - i;
            const y = imgY + mediaH - 20 * scaleF - fromBottom * fs * lineHeight;
            if (strokeWidth > 0) {
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = strokeWidth * 2 * scaleF;
              ctx.strokeText(line, outW / 2, y);
            }
            ctx.fillStyle = textColor;
            ctx.fillText(line, outW / 2, y);
          });
        }
      } else if (stylePreset === 'modern') {
        const capFs = Math.round(fontSize * 0.66 * scaleF);
        ctx.font = `700 ${capFs}px ${getFontCss(fontId === 'impact' ? 'sans' : fontId)}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#09090b';
        const caption = [tTop, tBottom].filter(Boolean).join('\n');
        const lines = drawWrappedText(ctx, caption, outW - 48 * scaleF);
        lines.forEach((line, i) => {
          ctx.fillText(line, 24 * scaleF, 22 * scaleF + i * capFs * lineHeight);
        });
      } else if (stylePreset === 'bubble') {
        const bText = tTop || tBottom;
        if (bText) {
          const bw = baseW * 0.82;
          const bh = Math.max(130 * scaleF, mediaH * 0.28);
          const bx = outW / 2;
          const by = imgY + bh * 0.62;
          ctx.save();
          ctx.translate(bx, by);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#18181b';
          ctx.lineWidth = Math.max(3, 5 * scaleF);
          ctx.beginPath();
          ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 32 * scaleF);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-bw * 0.08, bh / 2 - 2);
          ctx.lineTo(-bw * 0.16, bh / 2 + 34 * scaleF);
          ctx.lineTo(bw * 0.06, bh / 2 - 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          const bfs = Math.round(fontSize * 0.62 * scaleF);
          ctx.font = `800 ${bfs}px ${getFontCss(fontId)}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#18181b';
          const lines = drawWrappedText(ctx, bText, bw - 36 * scaleF);
          const totalH = lines.length * bfs * lineHeight;
          lines.forEach((line, i) => {
            ctx.fillText(line, 0, -totalH / 2 + (i + 0.5) * bfs * lineHeight);
          });
          ctx.restore();
        }
      } else if (stylePreset === 'breaking') {
        const hFs = Math.round(fontSize * 0.88 * scaleF);
        ctx.font = `900 ${hFs}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#facc15';
        ctx.fillText(tTop || 'BREAKING NEWS', outW / 2, imgY + mediaH + 54 * scaleF);

        const sFs = Math.round(fontSize * 0.48 * scaleF);
        ctx.font = `600 ${sFs}px Georgia, serif`;
        ctx.fillStyle = '#f4f4f5';
        const subLines = drawWrappedText(ctx, tBottom, baseW * 0.92);
        subLines.slice(0, 2).forEach((line, i) => {
          ctx.fillText(line, outW / 2, imgY + mediaH + 108 * scaleF + i * sFs * 1.2);
        });
      }

      // Draw interactive movable overlays
      for (const el of elements) {
        ctx.save();
        ctx.translate(el.x * scaleF, el.y * scaleF);
        ctx.rotate((el.rotation * Math.PI) / 180);
        ctx.scale(el.scale, el.scale);

        if (el.kind === 'text') {
          const efs = Math.round(el.size * scaleF);
          ctx.font = `900 ${efs}px ${getFontCss(fontId)}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = el.strokeColor;
          ctx.lineWidth = Math.max(2, strokeWidth * 1.4 * scaleF);
          ctx.strokeText(el.text, 0, 0);
          ctx.fillStyle = el.color;
          ctx.fillText(el.text, 0, 0);
        } else if (el.kind === 'shape') {
          drawDecorativeShape(ctx, el.shape, el.size * scaleF, el.color, '#18181b');
        } else if (el.kind === 'emoji') {
          ctx.font = `${Math.round(el.size * scaleF)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.emoji, 0, 0);
        }

        if (showSelection && el.id === selectedId) {
          const box = (el.kind === 'text' ? Math.max(100, el.text.length * el.size * 0.55) : el.size) * scaleF;
          const bh = (el.kind === 'text' ? el.size * 1.4 : el.size * 0.9) * scaleF;
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 2.5 * scaleF;
          ctx.setLineDash([6 * scaleF, 4 * scaleF]);
          ctx.strokeRect(-box / 2 - 8, -bh / 2 - 8, box + 16, bh + 16);
        }

        ctx.restore();
      }
    },
    [bottomText, elements, fontId, fontSize, hasImage, lineHeight, selectedId, strokeWidth, stylePreset, templateId, textColor, topText, uppercase]
  );

  useEffect(() => {
    const c = previewRef.current;
    if (!c) return;
    renderMeme(c, 720, true);
  }, [renderMeme]);

  const toCoords = (clientX: number, clientY: number) => {
    const c = previewRef.current;
    if (!c) return { x: 360, y: 360 };
    const r = c.getBoundingClientRect();
    const scale = 720 / Math.max(1, r.width);
    return { x: (clientX - r.left) * scale, y: (clientY - r.top) * scale };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, { id: e.pointerId, x: pt.x, y: pt.y });

    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      let found: MemeElement | null = null;
      for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        const r = (el.kind === 'text' ? Math.max(70, el.text.length * el.size * 0.35) : el.size * 0.65) * el.scale;
        if (Math.hypot(pt.x - el.x, pt.y - el.y) <= r + 14) {
          found = el;
          break;
        }
      }
      if (found) {
        setSelectedId(found.id);
        gestureRef.current = {
          id: found.id,
          x: found.x,
          y: found.y,
          scale: found.scale,
          rotation: found.rotation,
          px: pt.x,
          py: pt.y,
          dist: 0,
          angle: 0,
        };
      } else {
        setSelectedId(null);
        gestureRef.current = null;
      }
    } else if (pts.length >= 2 && selectedId) {
      const target = elements.find((el) => el.id === selectedId);
      if (!target) return;
      const m = getPinchMetrics(pts[0], pts[1]);
      gestureRef.current = {
        id: target.id,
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
    const pt = toCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, { id: e.pointerId, x: pt.x, y: pt.y });
    const g = gestureRef.current;
    if (!g) return;
    const pts = Array.from(pointersRef.current.values());

    if (pts.length === 1 && g.dist === 0) {
      setElements((prev) =>
        prev.map((el) => (el.id === g.id ? { ...el, x: g.x + (pt.x - g.px), y: g.y + (pt.y - g.py) } : el))
      );
    } else if (pts.length >= 2) {
      const m = getPinchMetrics(pts[0], pts[1]);
      if (g.dist > 5) {
        const factor = m.dist / g.dist;
        const deg = ((m.angle - g.angle) * 180) / Math.PI;
        setElements((prev) =>
          prev.map((el) =>
            el.id === g.id
              ? {
                  ...el,
                  x: g.x + (m.midX - g.px),
                  y: g.y + (m.midY - g.py),
                  scale: Math.max(0.35, Math.min(3.5, g.scale * factor)),
                  rotation: g.rotation + deg,
                }
              : el
          )
        );
      } else {
        gestureRef.current = { ...g, px: m.midX, py: m.midY, dist: m.dist, angle: m.angle };
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) gestureRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const addOverlayShape = (shape: DecorativeShape, color: string, size = 150) => {
    const id = nextMemeId();
    setElements((prev) => [
      ...prev,
      { id, kind: 'shape', shape, x: 360, y: 340, scale: 1, rotation: 0, size, color },
    ]);
    setSelectedId(id);
  };

  const addEmoji = (emoji: string) => {
    const id = nextMemeId();
    setElements((prev) => [
      ...prev,
      { id, kind: 'emoji', emoji, x: 360, y: 360, scale: 1, rotation: 0, size: 110 },
    ]);
    setSelectedId(id);
  };

  const addTextBox = () => {
    const id = nextMemeId();
    setElements((prev) => [
      ...prev,
      { id, kind: 'text', text: 'REAL.', x: 360, y: 360, scale: 1, rotation: 0, color: '#fde047', strokeColor: '#000000', size: 52 },
    ]);
    setSelectedId(id);
  };

  const selectedEl = elements.find((el) => el.id === selectedId) ?? null;

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      const out = document.createElement('canvas');
      renderMeme(out, 1080, false);
      const blob = await canvasToBlob(out, exportFormat, 0.94);
      const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
      onResult?.({
        type: 'preview',
        file: {
          name: `${fileName}-meme.${ext}`,
          mimeType: exportFormat,
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Preset', value: stylePreset },
          { label: 'Output', value: `${out.width}×${out.height}` },
          { label: 'Format', value: ext.toUpperCase() },
        ],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export meme.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Meme Canvas */}
      <div className="wb-card-sm overflow-hidden rounded-2xl bg-zinc-950 p-1.5">
        <canvas
          ref={previewRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="mx-auto block w-full max-w-[400px] touch-none select-none rounded-xl"
        />
      </div>

      {/* Source Upload / Camera Row */}
      <div className="grid grid-cols-2 gap-2">
        <label className="wb-press flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-extrabold wb-ink">
          <Upload className="h-3.5 w-3.5 text-orange-500" /> Upload Image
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
        <label className="wb-press flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-extrabold wb-ink">
          <Camera className="h-3.5 w-3.5 text-orange-500" /> Take Photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadBaseFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Style Presets */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {(
          [
            { id: 'classic', label: 'Classic' },
            { id: 'modern', label: 'Caption Bar' },
            { id: 'bubble', label: 'Bubble' },
            { id: 'breaking', label: 'Breaking' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setStylePreset(p.id)}
            className={`wb-press min-h-[38px] rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold ${
              stylePreset === p.id
                ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                : 'wb-surface wb-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Mode Tabs */}
      <div className="flex gap-1.5">
        {(
          [
            { id: 'text', label: 'Captions' },
            { id: 'templates', label: 'Templates' },
            { id: 'stickers', label: 'Effects & Stamps' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`wb-press min-h-[36px] flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-xs font-bold ${
              activeTab === t.id ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950' : 'wb-surface-alt wb-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Captions Tab */}
      {activeTab === 'text' && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <input
            type="text"
            value={topText}
            onChange={(e) => setTopText(e.target.value)}
            placeholder="Top caption / headline"
            className="h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-bold wb-ink"
          />
          <input
            type="text"
            value={bottomText}
            onChange={(e) => setBottomText(e.target.value)}
            placeholder="Bottom caption / punchline"
            className="h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-bold wb-ink"
          />

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={fontId}
              onChange={(e) => setFontId(e.target.value as FontPresetId)}
              className="h-9 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 text-xs font-bold wb-ink"
            >
              {FONT_PRESETS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setUppercase((v) => !v)}
              className={`h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-black ${
                uppercase ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
              }`}
            >
              AA
            </button>
            <input
              type="color"
              value={textColor}
              onChange={(e) => setTextColor(e.target.value)}
              className="h-9 w-10 cursor-pointer rounded-xl border-[1.5px] border-[var(--wb-border)] bg-transparent"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px] font-bold wb-ink">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Size</span>
                <span className="font-mono text-orange-500">{fontSize}</span>
              </div>
              <input type="range" min={28} max={92} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-full accent-orange-500" />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Outline</span>
                <span className="font-mono text-orange-500">{strokeWidth}</span>
              </div>
              <input type="range" min={0} max={14} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="w-full accent-orange-500" />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Line</span>
                <span className="font-mono text-orange-500">{lineHeight.toFixed(2)}</span>
              </div>
              <input type="range" min={0.9} max={1.6} step={0.05} value={lineHeight} onChange={(e) => setLineHeight(Number(e.target.value))} className="w-full accent-orange-500" />
            </label>
          </div>
        </div>
      )}

      {/* Offline Reaction Templates Tab */}
      {activeTab === 'templates' && (
        <div className="wb-surface-alt space-y-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 wb-muted" />
            <input
              type="text"
              value={templateQuery}
              onChange={(e) => setTemplateQuery(e.target.value)}
              placeholder="Search offline templates..."
              className="h-9 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] pl-9 pr-3 text-xs font-bold wb-ink"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  imgRef.current = null;
                  setHasImage(false);
                  setTemplateId(tpl.id);
                }}
                className={`wb-press rounded-xl border-[1.5px] px-3 py-2.5 text-left text-xs font-extrabold ${
                  !hasImage && templateId === tpl.id
                    ? 'border-orange-500 bg-orange-100 text-orange-950 dark:bg-orange-500/20 dark:text-orange-100'
                    : 'border-[var(--wb-border)] bg-[var(--wb-surface)] wb-ink'
                }`}
              >
                {tpl.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Elements Tab */}
      {activeTab === 'stickers' && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={addTextBox}
              className="wb-press flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-xs font-bold wb-ink"
            >
              <Type className="h-3.5 w-3.5 text-orange-500" /> + Text Box
            </button>
            <button
              type="button"
              onClick={() => addOverlayShape('laser-eyes', '#ef4444', 200)}
              className="wb-press min-h-[38px] rounded-xl border-[1.5px] border-[var(--wb-border)] bg-rose-50 text-xs font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
            >
              + Laser Eyes
            </button>
            <button
              type="button"
              onClick={() => addOverlayShape('arrow', '#ef4444', 160)}
              className="wb-press min-h-[38px] rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-xs font-bold wb-ink"
            >
              + Red Arrow
            </button>
            <button
              type="button"
              onClick={() => addOverlayShape('circle', '#ef4444', 160)}
              className="wb-press min-h-[38px] rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-xs font-bold wb-ink"
            >
              + Red Circle
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REACTION_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => addEmoji(em)}
                className="wb-press flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] text-lg"
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected Overlay Controls */}
      {selectedEl && (
        <div className="wb-card-sm space-y-2 rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-orange-500">
              Edit {selectedEl.kind}
            </span>
            <button
              type="button"
              onClick={() => {
                setElements((prev) => prev.filter((x) => x.id !== selectedId));
                setSelectedId(null);
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-rose-500 bg-rose-50 text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {selectedEl.kind === 'text' && (
            <input
              type="text"
              value={selectedEl.text}
              onChange={(e) =>
                setElements((prev) =>
                  prev.map((x) => (x.id === selectedEl.id ? { ...x, text: e.target.value } : x))
                )
              }
              className="h-9 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-xs font-bold wb-ink"
            />
          )}
          <div className="grid grid-cols-2 gap-2.5 text-[11px] font-bold wb-ink">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Scale</span>
                <span className="font-mono text-orange-500">{selectedEl.scale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.35}
                max={3.5}
                step={0.05}
                value={selectedEl.scale}
                onChange={(e) =>
                  setElements((prev) =>
                    prev.map((x) => (x.id === selectedEl.id ? { ...x, scale: Number(e.target.value) } : x))
                  )
                }
                className="w-full accent-orange-500"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Rotate</span>
                <span className="font-mono text-orange-500">{Math.round(selectedEl.rotation)}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={selectedEl.rotation}
                onChange={(e) =>
                  setElements((prev) =>
                    prev.map((x) => (x.id === selectedEl.id ? { ...x, rotation: Number(e.target.value) } : x))
                  )
                }
                className="w-full accent-orange-500"
              />
            </label>
          </div>
        </div>
      )}

      {/* Format & Export */}
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1">
          {(['image/jpeg', 'image/png'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setExportFormat(fmt)}
              className={`rounded-lg px-3 py-1.5 text-xs font-black ${
                exportFormat === fmt ? 'bg-orange-500 text-white' : 'wb-muted'
              }`}
            >
              {fmt === 'image/jpeg' ? 'JPG' : 'PNG'}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExport()}
          className="wb-btn-accent wb-press flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-black disabled:opacity-50"
        >
          {exporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Exporting…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" /> Export Meme
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}
