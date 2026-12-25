import type { UtilityTool } from '../types/tool';

export const drawingTools: UtilityTool[] = [
  {
    id: 'quick-sketchpad',
    title: 'Quick Drawing / Sketchpad',
    description: 'Touch-friendly canvas with custom brush colors, size, eraser, undo & PNG export.',
    category: 'drawing',
    icon: 'Brush',
    acceptedMimeTypes: [],
    keywords: ['draw', 'sketch', 'paint', 'doodle', 'canvas', 'whiteboard'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive sketchpad above.');
    },
    customComponent: () => import('../components/interactive/QuickDrawingCanvas'),
  },
  {
    id: 'signature-pad',
    title: 'Signature Pad',
    description: 'Sign on screen and export a crisp auto-cropped transparent or white PNG.',
    category: 'drawing',
    icon: 'Signature',
    acceptedMimeTypes: [],
    keywords: ['sign', 'signature', 'autograph', 'transparent', 'pdf'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive signature pad above.');
    },
    customComponent: () => import('../components/interactive/SignaturePad'),
  },
  {
    id: 'blank-canvas-generator',
    title: 'Solid Color Canvas PNG',
    description: 'Generate a solid-color placeholder PNG of any size for mockups or wallpapers.',
    category: 'drawing',
    icon: 'PenTool',
    acceptedMimeTypes: [],
    keywords: ['solid', 'background', 'placeholder', 'wallpaper', 'png'],
    outputType: 'preview',
    actionLabel: 'Generate PNG',
    inputs: [
      { id: 'width', type: 'number', label: 'Width', defaultValue: 1080, unit: 'px' },
      { id: 'height', type: 'number', label: 'Height', defaultValue: 1920, unit: 'px' },
      { id: 'color', type: 'color', label: 'Fill color', defaultValue: '#18181b' },
    ],
    loadProcessor: () =>
      import('../engines/canvasTools').then((m) => async (ctx) => {
        const w = Math.min(4096, Math.max(16, Math.round(ctx.getNumber('width', 1080))));
        const h = Math.min(4096, Math.max(16, Math.round(ctx.getNumber('height', 1920))));
        const color = ctx.getString('color', '#18181b');
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        m.fillCanvasBackground(canvas, color);
        const blob = await m.exportCanvasToBlob(canvas, { mimeType: 'image/png' });
        return {
          type: 'preview',
          file: {
            name: `canvas-${w}x${h}.png`,
            mimeType: 'image/png',
            data: blob,
            previewUrl: URL.createObjectURL(blob),
          },
          meta: [
            { label: 'Dimensions', value: `${w}×${h}` },
            { label: 'Color', value: color.toUpperCase() },
          ],
        };
      }),
  },
];
