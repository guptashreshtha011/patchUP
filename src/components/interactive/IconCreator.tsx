import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Grid3x3,
  ImagePlus,
  Loader2,
  Search,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import { loadImageElement } from '../../engines/imageEngine';
import type { CustomToolProps } from '../../types/tool';
import { canvasToBlob } from './creativeCanvasUtils';
import {
  EMOJI_LIBRARY,
  GLYPH_CATEGORIES,
  GLYPH_LIBRARY,
  type GlyphCategory,
} from './iconGlyphLibrary';

type IconShape = 'squircle' | 'rounded' | 'circle' | 'shield' | 'diamond' | 'hexagon' | 'full';
type SubjectMode = 'monogram' | 'glyph' | 'emoji' | 'upload';
type IconFontStyle = 'sans' | 'serif' | 'display' | 'mono';
type ExportSizePreset = 1024 | 512 | 192 | 32;

const BG_GRADIENTS = [
  { id: 'sunset', label: 'Sunset', from: '#f97316', to: '#ec4899' },
  { id: 'cyber', label: 'Cyber', from: '#8b5cf6', to: '#06b6d4' },
  { id: 'emerald', label: 'Emerald', from: '#10b981', to: '#0ea5e9' },
  { id: 'midnight', label: 'Midnight', from: '#27272a', to: '#09090b' },
  { id: 'amber', label: 'Workshop', from: '#fbbf24', to: '#ea580c' },
  { id: 'ocean', label: 'Ocean', from: '#3b82f6', to: '#4338ca' },
  { id: 'berry', label: 'Berry', from: '#e11d48', to: '#7e22ce' },
  { id: 'slate', label: 'Slate', from: '#64748b', to: '#1e293b' },
];

const FONT_CSS_MAP: Record<IconFontStyle, string> = {
  sans: '"Inter", system-ui, -apple-system, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  display: 'Impact, "Arial Black", system-ui, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
};

function traceIconShape(ctx: CanvasRenderingContext2D, shape: IconShape, size: number, pad: number): void {
  const s = size - pad * 2;
  const cx = size / 2;
  const cy = size / 2;
  ctx.beginPath();

  switch (shape) {
    case 'full':
      ctx.rect(pad, pad, s, s);
      break;
    case 'rounded':
      ctx.roundRect(pad, pad, s, s, s * 0.22);
      break;
    case 'squircle': {
      // Smooth superellipse approximation (iOS / Android adaptive feel)
      const r = s / 2;
      const steps = 96;
      const exp = 2 / 4.2;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        const ct = Math.cos(t);
        const st = Math.sin(t);
        const x = cx + Math.sign(ct) * Math.pow(Math.abs(ct), exp) * r;
        const y = cy + Math.sign(st) * Math.pow(Math.abs(st), exp) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
    case 'circle':
      ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
      break;
    case 'shield': {
      const top = pad + s * 0.03;
      const bottom = pad + s * 0.97;
      const left = pad + s * 0.1;
      const right = pad + s * 0.9;
      ctx.moveTo(cx, top);
      ctx.lineTo(right, top + s * 0.14);
      ctx.quadraticCurveTo(right, cy + s * 0.22, cx, bottom);
      ctx.quadraticCurveTo(left, cy + s * 0.22, left, top + s * 0.14);
      ctx.closePath();
      break;
    }
    case 'diamond': {
      const r = s * 0.49;
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      break;
    }
    case 'hexagon': {
      const r = s * 0.49;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
  }
}

function svgMarkupToImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not rasterize glyph icon.'));
    };
    img.src = url;
  });
}

export default function IconCreator({ onResult }: CustomToolProps) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);

  const [shape, setShape] = useState<IconShape>('squircle');
  const [useGradient, setUseGradient] = useState(true);
  const [gradientId, setGradientId] = useState('sunset');
  const [solidColor, setSolidColor] = useState('#18181b');
  const [borderWidth, setBorderWidth] = useState(14);
  const [borderColor, setBorderColor] = useState('#ffffff');

  // Visual enhancements
  const [gloss, setGloss] = useState(true);
  const [innerBevel, setInnerBevel] = useState(true);
  const [innerGlow, setInnerGlow] = useState(true);
  const [noiseAmount, setNoiseAmount] = useState(14);
  const [dropShadow, setDropShadow] = useState(true);
  const [showGrid, setShowGrid] = useState(false);

  // Subject centerpiece
  const [subjectMode, setSubjectMode] = useState<SubjectMode>('monogram');
  const [monogram, setMonogram] = useState('UP');
  const [fontStyle, setFontStyle] = useState<IconFontStyle>('sans');
  const [fgColor, setFgColor] = useState('#ffffff');
  const [gradientText, setGradientText] = useState(false);
  const [extrudeDepth, setExtrudeDepth] = useState(10);
  const [subjectScale, setSubjectScale] = useState(1);
  const [subjectTilt, setSubjectTilt] = useState(0);

  // Glyph & Emoji pickers
  const [glyphCategory, setGlyphCategory] = useState<GlyphCategory>('All');
  const [glyphQuery, setGlyphQuery] = useState('');
  const [selectedGlyphId, setSelectedGlyphId] = useState('wrench');
  const [emojiQuery, setEmojiQuery] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState('🚀');
  const [hasUpload, setHasUpload] = useState(false);

  const [exportSize, setExportSize] = useState<ExportSizePreset>(1024);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredGlyphs = useMemo(() => {
    const q = glyphQuery.trim().toLowerCase();
    return GLYPH_LIBRARY.filter((g) => {
      if (glyphCategory !== 'All' && g.category !== glyphCategory) return false;
      if (!q) return true;
      return `${g.label} ${g.category}`.toLowerCase().includes(q);
    });
  }, [glyphCategory, glyphQuery]);

  const filteredEmojis = useMemo(() => {
    const q = emojiQuery.trim().toLowerCase();
    if (!q) return EMOJI_LIBRARY;
    return EMOJI_LIBRARY.filter((e) => e.keywords.includes(q));
  }, [emojiQuery]);

  const selectedGlyph = useMemo(
    () => GLYPH_LIBRARY.find((g) => g.id === selectedGlyphId) ?? GLYPH_LIBRARY[0],
    [selectedGlyphId]
  );

  const drawIcon = useCallback(
    async (canvas: HTMLCanvasElement, size: number, includeGuides: boolean) => {
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, size, size);
      const scaleF = size / 512;
      const pad = shape === 'full' ? 0 : Math.round(28 * scaleF);

      // Outer shape + optional drop shadow
      ctx.save();
      if (dropShadow && shape !== 'full') {
        ctx.shadowColor = 'rgba(0,0,0,0.34)';
        ctx.shadowBlur = 28 * scaleF;
        ctx.shadowOffsetY = 12 * scaleF;
      }
      traceIconShape(ctx, shape, size, pad);
      if (useGradient) {
        const gPreset = BG_GRADIENTS.find((g) => g.id === gradientId) ?? BG_GRADIENTS[0];
        const grad = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
        grad.addColorStop(0, gPreset.from);
        grad.addColorStop(1, gPreset.to);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = solidColor;
      }
      ctx.fill();
      ctx.restore();

      // Clip interior effects inside shape
      ctx.save();
      traceIconShape(ctx, shape, size, pad);
      ctx.clip();

      // Subtle inner glow
      if (innerGlow) {
        const glow = ctx.createRadialGradient(
          size * 0.5,
          size * 0.35,
          size * 0.04,
          size * 0.5,
          size * 0.5,
          size * 0.55
        );
        glow.addColorStop(0, 'rgba(255,255,255,0.28)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, size, size);
      }

      // Noise / grain texture overlay
      if (noiseAmount > 0) {
        const tileSize = 96;
        const nCanvas = document.createElement('canvas');
        nCanvas.width = tileSize;
        nCanvas.height = tileSize;
        const nCtx = nCanvas.getContext('2d');
        if (nCtx) {
          const imgData = nCtx.createImageData(tileSize, tileSize);
          const alpha = Math.round((noiseAmount / 100) * 55);
          for (let i = 0; i < imgData.data.length; i += 4) {
            const v = Math.random() > 0.5 ? 255 : 0;
            imgData.data[i] = v;
            imgData.data[i + 1] = v;
            imgData.data[i + 2] = v;
            imgData.data[i + 3] = Math.round(Math.random() * alpha);
          }
          nCtx.putImageData(imgData, 0, 0);
          const pat = ctx.createPattern(nCanvas, 'repeat');
          if (pat) {
            ctx.fillStyle = pat;
            ctx.fillRect(0, 0, size, size);
          }
        }
      }

      // Centerpiece Subject
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.rotate((subjectTilt * Math.PI) / 180);
      ctx.scale(subjectScale, subjectScale);

      if (subjectMode === 'monogram') {
        const text = monogram.trim().slice(0, 3) || 'UP';
        const fs = Math.round((text.length === 1 ? 260 : text.length === 2 ? 195 : 140) * scaleF);
        ctx.font = `900 ${fs}px ${FONT_CSS_MAP[fontStyle]}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 3D extrude shadow stack
        const steps = Math.round(extrudeDepth * scaleF);
        if (steps > 0) {
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          for (let i = steps; i >= 1; i--) {
            ctx.fillText(text, i * 0.7, i * 0.9);
          }
        }

        if (gradientText) {
          const tg = ctx.createLinearGradient(0, -fs * 0.55, 0, fs * 0.55);
          tg.addColorStop(0, '#ffffff');
          tg.addColorStop(1, '#fde68a');
          ctx.fillStyle = tg;
        } else {
          ctx.fillStyle = fgColor;
        }
        ctx.fillText(text, 0, size * 0.015);
      } else if (subjectMode === 'glyph') {
        const IconComp = selectedGlyph.Icon;
        const markup = renderToStaticMarkup(
          <IconComp
            size={256}
            color={fgColor}
            strokeWidth={2}
            xmlns="http://www.w3.org/2000/svg"
          />
        );
        const img = await svgMarkupToImage(markup);
        const drawS = size * 0.52;
        if (extrudeDepth > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.32)';
          ctx.shadowBlur = Math.max(4, extrudeDepth * 1.4 * scaleF);
          ctx.shadowOffsetY = extrudeDepth * 0.65 * scaleF;
        }
        ctx.drawImage(img, -drawS / 2, -drawS / 2, drawS, drawS);
      } else if (subjectMode === 'emoji') {
        const es = Math.round(240 * scaleF);
        ctx.font = `${es}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (extrudeDepth > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.3)';
          ctx.shadowBlur = Math.max(4, extrudeDepth * 1.4 * scaleF);
          ctx.shadowOffsetY = extrudeDepth * 0.6 * scaleF;
        }
        ctx.fillText(selectedEmoji, 0, size * 0.02);
      } else if (subjectMode === 'upload' && uploadedImgRef.current) {
        const uImg = uploadedImgRef.current;
        const maxS = size * 0.6;
        const fit = Math.min(maxS / uImg.naturalWidth, maxS / uImg.naturalHeight);
        const dw = uImg.naturalWidth * fit;
        const dh = uImg.naturalHeight * fit;
        if (extrudeDepth > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.32)';
          ctx.shadowBlur = Math.max(4, extrudeDepth * 1.4 * scaleF);
          ctx.shadowOffsetY = extrudeDepth * 0.6 * scaleF;
        }
        ctx.drawImage(uImg, -dw / 2, -dh / 2, dw, dh);
      }
      ctx.restore();

      // Gloss / specular reflection overlay
      if (gloss) {
        const sheen = ctx.createLinearGradient(0, pad, 0, size * 0.56);
        sheen.addColorStop(0, 'rgba(255,255,255,0.32)');
        sheen.addColorStop(0.55, 'rgba(255,255,255,0.08)');
        sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.beginPath();
        ctx.ellipse(size / 2, pad + size * 0.04, size * 0.58, size * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Inner bevel highlight/shadow
      if (innerBevel) {
        traceIconShape(ctx, shape, size, pad + Math.max(1, 2 * scaleF));
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = Math.max(2, 6 * scaleF);
        ctx.stroke();
      }

      // Preview-only alignment grid guides
      if (includeGuides) {
        ctx.strokeStyle = 'rgba(255,255,255,0.38)';
        ctx.lineWidth = Math.max(1, 1.5 * scaleF);
        ctx.setLineDash([6 * scaleF, 6 * scaleF]);
        ctx.beginPath();
        ctx.moveTo(size / 2, 0);
        ctx.lineTo(size / 2, size);
        ctx.moveTo(0, size / 2);
        ctx.lineTo(size, size / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size * 0.33, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Outer rim border
      if (borderWidth > 0 && shape !== 'full') {
        ctx.save();
        traceIconShape(ctx, shape, size, pad);
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = borderWidth * scaleF;
        ctx.stroke();
        ctx.restore();
      }
    },
    [
      borderColor,
      borderWidth,
      dropShadow,
      extrudeDepth,
      fgColor,
      fontStyle,
      gloss,
      gradientId,
      gradientText,
      innerBevel,
      innerGlow,
      monogram,
      noiseAmount,
      selectedEmoji,
      selectedGlyph,
      shape,
      solidColor,
      subjectMode,
      subjectScale,
      subjectTilt,
      useGradient,
    ]
  );

  useEffect(() => {
    const c = previewRef.current;
    if (!c) return;
    void drawIcon(c, 512, showGrid);
  }, [drawIcon, showGrid]);

  const handleUploadCenter = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const img = await loadImageElement(file);
      uploadedImgRef.current = img;
      setHasUpload(true);
      setSubjectMode('upload');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load uploaded graphic.');
    }
  };

  const handleExport = async (size: ExportSizePreset = exportSize) => {
    setExporting(true);
    setError(null);
    try {
      const out = document.createElement('canvas');
      await drawIcon(out, size, false);
      const blob = await canvasToBlob(out, 'image/png', 1);
      const slug = (subjectMode === 'monogram' ? monogram : subjectMode === 'glyph' ? selectedGlyph.id : 'icon')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-') || 'icon';
      onResult?.({
        type: 'preview',
        file: {
          name: `${slug}-${size}x${size}.png`,
          mimeType: 'image/png',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Shape', value: shape },
          { label: 'Size', value: `${size}×${size}` },
          { label: 'Format', value: 'PNG' },
        ],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export app icon.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Icon Preview Stage */}
      <div
        className="wb-card-sm relative overflow-hidden rounded-2xl p-5"
        style={{
          backgroundImage: 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%)',
          backgroundSize: '20px 20px',
        }}
      >
        <canvas
          ref={previewRef}
          className="mx-auto block h-56 w-56 sm:h-64 sm:w-64"
        />
        <button
          type="button"
          onClick={() => setShowGrid((g) => !g)}
          title="Toggle safe-zone guides"
          className={`wb-press absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] ${
            showGrid ? 'bg-orange-500 text-white' : 'bg-white/90 text-zinc-900'
          }`}
        >
          <Grid3x3 className="h-4 w-4" />
        </button>
      </div>

      {/* Shape Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'squircle', label: 'Squircle' },
            { id: 'rounded', label: 'Rounded' },
            { id: 'circle', label: 'Circle' },
            { id: 'shield', label: 'Shield' },
            { id: 'diamond', label: 'Diamond' },
            { id: 'hexagon', label: 'Hexagon' },
            { id: 'full', label: 'Full Bleed' },
          ] as const
        ).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setShape(s.id)}
            className={`wb-press min-h-[36px] shrink-0 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
              shape === s.id
                ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                : 'wb-surface wb-ink'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Subject Centerpiece Mode Tabs */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            { id: 'monogram', label: 'Letters', icon: Type },
            { id: 'glyph', label: 'Glyphs', icon: Sparkles },
            { id: 'emoji', label: 'Emoji', icon: ImagePlus },
            { id: 'upload', label: 'Upload', icon: Upload },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubjectMode(id)}
            className={`wb-press inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border-[1.5px] border-[var(--wb-border)] text-[11px] font-bold ${
              subjectMode === id
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'wb-surface-alt wb-muted'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Centerpiece Panel */}
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
        {subjectMode === 'monogram' && (
          <>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={3}
                value={monogram}
                onChange={(e) => setMonogram(e.target.value)}
                placeholder="UP"
                className="h-10 w-24 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 text-center text-sm font-black wb-ink"
              />
              <select
                value={fontStyle}
                onChange={(e) => setFontStyle(e.target.value as IconFontStyle)}
                className="h-10 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 text-xs font-bold wb-ink"
              >
                <option value="sans">Bold Sans</option>
                <option value="serif">Serif</option>
                <option value="display">Display / Impact</option>
                <option value="mono">Geometric Mono</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold wb-ink">
              <label className="flex items-center gap-1.5">
                Text <input type="color" value={fgColor} onChange={(e) => setFgColor(e.target.value)} className="h-7 w-9 rounded border border-[var(--wb-border)]" />
              </label>
              <button
                type="button"
                onClick={() => setGradientText((g) => !g)}
                className={`rounded-lg border-[1.5px] border-[var(--wb-border)] px-2.5 py-1 text-[11px] font-bold ${
                  gradientText ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                Gradient Text
              </button>
            </div>
          </>
        )}

        {subjectMode === 'glyph' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 wb-muted" />
                <input
                  type="text"
                  value={glyphQuery}
                  onChange={(e) => setGlyphQuery(e.target.value)}
                  placeholder={`Search ${GLYPH_LIBRARY.length} vector icons...`}
                  className="h-9 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] pl-8 pr-2 text-xs font-bold wb-ink"
                />
              </div>
              <input
                type="color"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                title="Glyph color"
                className="h-9 w-10 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-transparent"
              />
            </div>
            <div className="flex gap-1 overflow-x-auto pb-1">
              {GLYPH_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGlyphCategory(cat)}
                  className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                    glyphCategory === cat
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-[var(--wb-border)] bg-[var(--wb-surface)] wb-muted'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="grid max-h-44 grid-cols-6 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-8">
              {filteredGlyphs.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  title={g.label}
                  onClick={() => setSelectedGlyphId(g.id)}
                  className={`flex h-10 items-center justify-center rounded-xl border-[1.5px] transition ${
                    selectedGlyphId === g.id
                      ? 'border-orange-500 bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-200'
                      : 'border-[var(--wb-border)] bg-[var(--wb-surface)] wb-ink'
                  }`}
                >
                  <g.Icon className="h-4.5 w-4.5" />
                </button>
              ))}
            </div>
          </div>
        )}

        {subjectMode === 'emoji' && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 wb-muted" />
              <input
                type="text"
                value={emojiQuery}
                onChange={(e) => setEmojiQuery(e.target.value)}
                placeholder="Search emojis (rocket, fire, cat)..."
                className="h-9 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] pl-8 pr-2 text-xs font-bold wb-ink"
              />
            </div>
            <div className="grid max-h-44 grid-cols-7 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-9">
              {filteredEmojis.map((item) => (
                <button
                  key={item.emoji}
                  type="button"
                  onClick={() => setSelectedEmoji(item.emoji)}
                  className={`flex h-9 items-center justify-center rounded-xl border-[1.5px] text-lg ${
                    selectedEmoji === item.emoji
                      ? 'border-orange-500 bg-orange-100 dark:bg-orange-500/20'
                      : 'border-[var(--wb-border)] bg-[var(--wb-surface)]'
                  }`}
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          </div>
        )}

        {subjectMode === 'upload' && (
          <label className="wb-press flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--wb-border)] bg-[var(--wb-surface)] px-4 py-5 text-center">
            <Upload className="mb-1.5 h-5 w-5 text-orange-500" />
            <span className="text-xs font-bold wb-ink">
              {hasUpload ? 'Replace centered graphic / logo' : 'Upload logo or cutout PNG'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                void handleUploadCenter(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>
        )}

        {/* Shared Centerpiece Scale, Tilt & 3D Extrude */}
        <div className="grid grid-cols-3 gap-2.5 pt-1 text-[11px] font-bold wb-ink">
          <label className="space-y-1">
            <div className="flex justify-between">
              <span>Scale</span>
              <span className="font-mono text-orange-500">{subjectScale.toFixed(2)}×</span>
            </div>
            <input type="range" min={0.45} max={1.65} step={0.05} value={subjectScale} onChange={(e) => setSubjectScale(Number(e.target.value))} className="w-full accent-orange-500" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span>Tilt</span>
              <span className="font-mono text-orange-500">{subjectTilt}°</span>
            </div>
            <input type="range" min={-45} max={45} value={subjectTilt} onChange={(e) => setSubjectTilt(Number(e.target.value))} className="w-full accent-orange-500" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span>3D Depth</span>
              <span className="font-mono text-orange-500">{extrudeDepth}</span>
            </div>
            <input type="range" min={0} max={28} value={extrudeDepth} onChange={(e) => setExtrudeDepth(Number(e.target.value))} className="w-full accent-orange-500" />
          </label>
        </div>
      </div>

      {/* Background & Visual Enhancements */}
      <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold wb-ink">Background</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setUseGradient(true)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${useGradient ? 'bg-orange-500 text-white' : 'wb-surface wb-muted border border-[var(--wb-border)]'}`}
            >
              Gradient
            </button>
            <button
              type="button"
              onClick={() => setUseGradient(false)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${!useGradient ? 'bg-orange-500 text-white' : 'wb-surface wb-muted border border-[var(--wb-border)]'}`}
            >
              Solid
            </button>
          </div>
        </div>

        {useGradient ? (
          <div className="flex flex-wrap gap-2">
            {BG_GRADIENTS.map((g) => (
              <button
                key={g.id}
                type="button"
                title={g.label}
                onClick={() => setGradientId(g.id)}
                className={`h-8 w-8 rounded-full border-2 transition ${
                  gradientId === g.id ? 'scale-110 border-orange-500 ring-2 ring-orange-500/35' : 'border-[var(--wb-border)]'
                }`}
                style={{ background: `linear-gradient(135deg, ${g.from}, ${g.to})` }}
              />
            ))}
          </div>
        ) : (
          <label className="flex items-center gap-2 text-xs font-bold wb-ink">
            Pick solid color
            <input type="color" value={solidColor} onChange={(e) => setSolidColor(e.target.value)} className="h-8 w-12 rounded border border-[var(--wb-border)]" />
          </label>
        )}

        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { label: 'Gloss', active: gloss, toggle: () => setGloss((v) => !v) },
            { label: 'Bevel', active: innerBevel, toggle: () => setInnerBevel((v) => !v) },
            { label: 'Inner Glow', active: innerGlow, toggle: () => setInnerGlow((v) => !v) },
            { label: 'Drop Shadow', active: dropShadow, toggle: () => setDropShadow((v) => !v) },
          ].map((fx) => (
            <button
              key={fx.label}
              type="button"
              onClick={fx.toggle}
              className={`rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 py-1.5 text-[11px] font-bold ${
                fx.active ? 'bg-orange-500 text-white' : 'wb-surface wb-muted'
              }`}
            >
              {fx.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-[11px] font-bold wb-ink">
          <label className="space-y-1">
            <div className="flex justify-between">
              <span>Border ({borderWidth}px)</span>
              <input type="color" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} className="h-4 w-6 rounded border border-[var(--wb-border)]" />
            </div>
            <input type="range" min={0} max={34} value={borderWidth} onChange={(e) => setBorderWidth(Number(e.target.value))} className="w-full accent-orange-500" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span>Grain / Noise</span>
              <span className="font-mono text-orange-500">{noiseAmount}%</span>
            </div>
            <input type="range" min={0} max={60} value={noiseAmount} onChange={(e) => setNoiseAmount(Number(e.target.value))} className="w-full accent-orange-500" />
          </label>
        </div>
      </div>

      {/* Multi-Size Export Presets */}
      <div className="grid grid-cols-4 gap-1.5">
        {([
          { size: 1024 as const, label: '1024px', sub: 'Master' },
          { size: 512 as const, label: '512px', sub: 'Android' },
          { size: 192 as const, label: '192px', sub: 'Web' },
          { size: 32 as const, label: '32px', sub: 'Favicon' },
        ]).map((p) => (
          <button
            key={p.size}
            type="button"
            onClick={() => setExportSize(p.size)}
            className={`wb-press rounded-xl border-[1.5px] border-[var(--wb-border)] py-2 text-center ${
              exportSize === p.size
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'wb-surface-alt wb-ink'
            }`}
          >
            <div className="text-xs font-black tabular-nums">{p.label}</div>
            <div className="text-[10px] font-bold opacity-70">{p.sub}</div>
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={exporting}
        onClick={() => void handleExport(exportSize)}
        className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-black disabled:opacity-50"
      >
        {exporting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Generating {exportSize}px PNG…
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" /> Export {exportSize}×{exportSize} Icon PNG
          </>
        )}
      </button>
    </div>
  );
}
