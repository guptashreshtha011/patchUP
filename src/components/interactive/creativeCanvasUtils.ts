// Shared offline Canvas drawing, typography, die-cut border, and touch-gesture helpers
// for StickerStudio, MemeMaker, and IconCreator.

export type FontPresetId = 'impact' | 'sans' | 'comic' | 'serif' | 'mono';

export const FONT_PRESETS: Array<{ id: FontPresetId; label: string; css: string }> = [
  { id: 'impact', label: 'Impact', css: 'Impact, "Arial Black", "Helvetica Neue", sans-serif' },
  { id: 'sans', label: 'Inter / Sans', css: '"Inter", system-ui, -apple-system, sans-serif' },
  { id: 'comic', label: 'Comic', css: '"Comic Sans MS", "Trebuchet MS", "Marker Felt", cursive' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Mono', css: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
];

export function getFontCss(id: FontPresetId): string {
  return FONT_PRESETS.find((f) => f.id === id)?.css ?? FONT_PRESETS[1].css;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to export image canvas.'))),
      mimeType,
      quality
    );
  });
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Draws text curved along a circular arc centered at (0, 0).
 * Positive `curve` arches upward like a rainbow; negative curves downward like a smile.
 */
export function drawArchedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  curve: number,
  fill: string,
  strokeColor: string,
  strokeWidth: number
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;

  const totalWidth = ctx.measureText(text).width;
  if (Math.abs(curve) < 4 || totalWidth < 4) {
    if (strokeWidth > 0) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    return;
  }

  // Radius inversely proportional to curvature magnitude
  const sign = curve >= 0 ? 1 : -1;
  const normalized = Math.min(100, Math.abs(curve)) / 100;
  const minR = Math.max(fontSize * 1.4, totalWidth / (Math.PI * 1.65));
  const maxR = Math.max(minR * 1.1, totalWidth * 3.4);
  const radius = maxR - (maxR - minR) * normalized;

  const totalAngle = totalWidth / radius;
  let currentAngle = -totalAngle / 2;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const ch of chars) {
    const w = ctx.measureText(ch).width;
    const stepAngle = w / radius;
    const midAngle = currentAngle + stepAngle / 2;

    ctx.save();
    if (sign > 0) {
      ctx.translate(Math.sin(midAngle) * radius, radius - Math.cos(midAngle) * radius - radius * 0.25);
      ctx.rotate(midAngle);
    } else {
      ctx.translate(Math.sin(midAngle) * radius, -(radius - Math.cos(midAngle) * radius) + radius * 0.25);
      ctx.rotate(-midAngle);
    }

    if (strokeWidth > 0) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(ch, 0, 0);
    }
    ctx.fillStyle = fill;
    ctx.fillText(ch, 0, 0);
    ctx.restore();

    currentAngle += stepAngle;
  }

  ctx.restore();
}

/**
 * Generates a smooth rounded die-cut silhouette around any alpha-bearing canvas
 * using multi-angle circular stamping, then paints it with `borderColor`.
 */
export function buildDieCutSilhouette(
  sourceCanvas: HTMLCanvasElement,
  borderPx: number,
  borderColor: string
): HTMLCanvasElement {
  const pad = Math.ceil(borderPx) + 2;
  const out = document.createElement('canvas');
  out.width = sourceCanvas.width + pad * 2;
  out.height = sourceCanvas.height + pad * 2;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  if (borderPx <= 0) {
    ctx.drawImage(sourceCanvas, pad, pad);
    return out;
  }

  // Paint a solid-colored mask copy of the source alpha once
  const tinted = document.createElement('canvas');
  tinted.width = sourceCanvas.width;
  tinted.height = sourceCanvas.height;
  const tctx = tinted.getContext('2d');
  if (!tctx) return out;
  tctx.drawImage(sourceCanvas, 0, 0);
  tctx.globalCompositeOperation = 'source-in';
  tctx.fillStyle = borderColor;
  tctx.fillRect(0, 0, tinted.width, tinted.height);

  // Stamp around concentric rings so borders up to 40px stay buttery smooth
  const r = borderPx;
  const rings = r > 18 ? 2 : 1;
  for (let ring = rings; ring >= 1; ring--) {
    const rr = (r * ring) / rings;
    const steps = Math.max(24, Math.min(64, Math.ceil((2 * Math.PI * rr) / 3)));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ctx.drawImage(tinted, pad + Math.cos(a) * rr, pad + Math.sin(a) * rr);
    }
  }
  ctx.drawImage(tinted, pad, pad);

  // Layer the crisp original image on top of the die-cut outline
  ctx.drawImage(sourceCanvas, pad, pad);
  return out;
}

export type DecorativeShape =
  | 'speech'
  | 'thought'
  | 'starburst'
  | 'sparkle'
  | 'ribbon'
  | 'laser-eyes'
  | 'arrow'
  | 'circle';

export function drawDecorativeShape(
  ctx: CanvasRenderingContext2D,
  kind: DecorativeShape,
  size: number,
  color: string,
  secondaryColor = '#18181b'
): void {
  const half = size / 2;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kind) {
    case 'speech': {
      ctx.beginPath();
      ctx.roundRect(-half, -half * 0.65, size, size * 0.92, half * 0.36);
      ctx.fillStyle = color;
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = Math.max(3, size * 0.04);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-half * 0.32, half * 0.2);
      ctx.lineTo(-half * 0.56, half * 0.66);
      ctx.lineTo(half * 0.04, half * 0.24);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-half * 0.32, half * 0.24);
      ctx.lineTo(-half * 0.56, half * 0.66);
      ctx.lineTo(half * 0.02, half * 0.26);
      ctx.stroke();
      break;
    }
    case 'thought': {
      ctx.fillStyle = color;
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = Math.max(3, size * 0.038);
      const puffs = [
        { x: -half * 0.38, y: -half * 0.1, r: half * 0.34 },
        { x: 0, y: -half * 0.26, r: half * 0.42 },
        { x: half * 0.38, y: -half * 0.08, r: half * 0.34 },
        { x: half * 0.2, y: half * 0.16, r: half * 0.32 },
        { x: -half * 0.2, y: half * 0.16, r: half * 0.32 },
      ];
      for (const p of puffs) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const p of puffs) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r - 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Thought trail bubbles
      ctx.beginPath();
      ctx.arc(-half * 0.32, half * 0.58, half * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-half * 0.48, half * 0.78, half * 0.065, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'starburst': {
      const spikes = 14;
      const outer = half;
      const inner = half * 0.68;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = Math.max(3, size * 0.035);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'sparkle': {
      const draw4Star = (cx: number, cy: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.quadraticCurveTo(cx + r * 0.15, cy - r * 0.15, cx + r, cy);
        ctx.quadraticCurveTo(cx + r * 0.15, cy + r * 0.15, cx, cy + r);
        ctx.quadraticCurveTo(cx - r * 0.15, cy + r * 0.15, cx - r, cy);
        ctx.quadraticCurveTo(cx - r * 0.15, cy - r * 0.15, cx, cy - r);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      draw4Star(0, 0, half * 0.72);
      draw4Star(half * 0.56, -half * 0.5, half * 0.3);
      draw4Star(-half * 0.52, half * 0.48, half * 0.22);
      break;
    }
    case 'ribbon': {
      const rw = size * 1.3;
      const rh = size * 0.44;
      ctx.fillStyle = color;
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = Math.max(2.5, size * 0.03);
      // Left & right ribbon notches
      ctx.beginPath();
      ctx.moveTo(-rw / 2, -rh / 2);
      ctx.lineTo(rw / 2, -rh / 2);
      ctx.lineTo(rw / 2 - rh * 0.28, 0);
      ctx.lineTo(rw / 2, rh / 2);
      ctx.lineTo(-rw / 2, rh / 2);
      ctx.lineTo(-rw / 2 + rh * 0.28, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'laser-eyes': {
      const drawFlare = (cx: number) => {
        const grad = ctx.createRadialGradient(cx, 0, 1, cx, 0, half * 0.55);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, '#ff1f1f');
        grad.addColorStop(0.65, 'rgba(239,68,68,0.45)');
        grad.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, 0, half * 0.55, 0, Math.PI * 2);
        ctx.fill();
        // Horizontal laser streak
        ctx.fillStyle = 'rgba(255, 45, 45, 0.85)';
        ctx.fillRect(cx - half * 0.8, -size * 0.03, half * 1.6, size * 0.06);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - half * 0.55, -size * 0.012, half * 1.1, size * 0.024);
      };
      drawFlare(-half * 0.42);
      drawFlare(half * 0.42);
      break;
    }
    case 'arrow': {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(5, size * 0.09);
      ctx.beginPath();
      ctx.moveTo(-half * 0.85, 0);
      ctx.lineTo(half * 0.52, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(half * 0.88, 0);
      ctx.lineTo(half * 0.25, -half * 0.42);
      ctx.lineTo(half * 0.25, half * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'circle': {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(5, size * 0.085);
      ctx.beginPath();
      ctx.arc(0, 0, half * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export interface PointerTrack {
  id: number;
  x: number;
  y: number;
}

export function getPinchMetrics(a: PointerTrack, b: PointerTrack): { dist: number; angle: number; midX: number; midY: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    dist: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}
