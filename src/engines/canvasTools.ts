export interface StrokePoint {
  x: number;
  y: number;
}

export interface CanvasSnapshotStack {
  history: string[];
  maxDepth: number;
}

export function createSnapshotStack(maxDepth = 25): CanvasSnapshotStack {
  return { history: [], maxDepth };
}

export function pushCanvasSnapshot(
  stack: CanvasSnapshotStack,
  canvas: HTMLCanvasElement
): CanvasSnapshotStack {
  const next = [...stack.history, canvas.toDataURL('image/png')];
  if (next.length > stack.maxDepth) {
    next.shift();
  }
  return { ...stack, history: next };
}

export function restoreCanvasSnapshot(
  canvas: HTMLCanvasElement,
  dataUrl: string
): Promise<void> {
  return new Promise((resolve) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve();
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      resolve();
    };
    img.onerror = () => resolve();
    img.src = dataUrl;
  });
}

export function fillCanvasBackground(
  canvas: HTMLCanvasElement,
  color: string
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

export function clearCanvas(canvas: HTMLCanvasElement, backgroundColor?: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
}

export function getRelativePointerPosition(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): StrokePoint {
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function drawStrokeSegment(
  ctx: CanvasRenderingContext2D,
  from: StrokePoint,
  to: StrokePoint,
  options: {
    color: string;
    size: number;
    eraser?: boolean;
    backgroundColor?: string;
  }
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = options.size;

  if (options.eraser) {
    if (options.backgroundColor) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = options.backgroundColor;
    } else {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    }
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = options.color;
  }

  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.restore();
}

export function exportCanvasToBlob(
  canvas: HTMLCanvasElement,
  options?: {
    mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
    quality?: number;
    backgroundColor?: string;
  }
): Promise<Blob> {
  const mimeType = options?.mimeType ?? 'image/png';
  const quality = options?.quality ?? 0.95;

  let targetCanvas = canvas;
  if (options?.backgroundColor) {
    targetCanvas = document.createElement('canvas');
    targetCanvas.width = canvas.width;
    targetCanvas.height = canvas.height;
    const ctx = targetCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = options.backgroundColor;
      ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
      ctx.drawImage(canvas, 0, 0);
    }
  }

  return new Promise((resolve, reject) => {
    targetCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to export canvas image.'));
      },
      mimeType,
      quality
    );
  });
}

export function trimTransparentBounds(canvas: HTMLCanvasElement, padding = 16): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX === -1 || maxY === -1) return canvas;

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  out.getContext('2d')?.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}
