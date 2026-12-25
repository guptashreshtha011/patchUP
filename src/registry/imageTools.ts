import type { UtilityTool } from '../types/tool';

const IMG_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/*'];
const STRICT_IMG_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const HEIC_MIME = ['image/heic', 'image/heif', '.heic', '.heif'];
const loadImageEngine = () => import('../engines/imageEngine');
const loadExifEngine = () => import('../engines/exifEngine');
const loadHeicEngine = () => import('../engines/heicEngine');
const loadExactKbEngine = () => import('../engines/exactKbCompressor');
const loadOcrEngine = () => import('../engines/ocrEngine');

export const imageTools: UtilityTool[] = [
  {
    id: 'image-photo-editor',
    title: 'Photo Editor',
    description: 'Crop, rotate, adjust, filter, draw & blur photos in one place.',
    category: 'image',
    icon: 'SlidersHorizontal',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['editor', 'crop', 'rotate', 'filter', 'adjust', 'draw', 'blur', 'markup'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive Photo Editor above.');
    },
    customComponent: () => import('../components/interactive/PhotoEditor'),
  },
  {
    id: 'image-heic-converter',
    title: 'HEIC / HEIF Converter',
    description: 'Convert single or batch iPhone .heic/.heif photos to JPEG, PNG, or WebP offline.',
    category: 'image',
    icon: 'ImagePlus',
    acceptedMimeTypes: HEIC_MIME,
    keywords: ['heic', 'heif', 'iphone', 'apple', 'jpg', 'png', 'webp', 'convert'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Convert HEIC',
    inputs: [
      { id: 'files', type: 'files', label: 'HEIC / HEIF photo(s)', accept: 'image/heic,image/heif,.heic,.heif', required: true },
      {
        id: 'format',
        type: 'select',
        label: 'Output format',
        defaultValue: 'image/jpeg',
        options: [
          { label: 'JPEG', value: 'image/jpeg' },
          { label: 'PNG (Lossless)', value: 'image/png' },
          { label: 'WebP (Smallest)', value: 'image/webp' },
        ],
      },
      { id: 'quality', type: 'slider', label: 'Quality (JPEG/WebP)', min: 50, max: 100, step: 5, defaultValue: 90, unit: '%' },
    ],
    loadProcessor: () =>
      loadHeicEngine().then((m) => (ctx) => {
        const fmt = ctx.getString('format', 'image/jpeg');
        const format = fmt === 'image/png' || fmt === 'image/webp' ? fmt : 'image/jpeg';
        return m.convertHeicFiles(
          ctx.getFiles('files'),
          { format, quality: ctx.getNumber('quality', 90) / 100 },
          ctx.onProgress
        );
      }),
  },
  {
    id: 'image-passport-maker',
    title: 'Passport / ID Photo Maker',
    description: 'Crop for India/US/UK/Visa presets and export a printable 4×6 or A4 sheet.',
    category: 'image',
    icon: 'Contact',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['passport', 'id', 'visa', 'photo', 'print', 'sheet', 'india', 'us'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive passport photo maker above.');
    },
    customComponent: () => import('../components/interactive/PassportPhotoMaker'),
  },
  {
    id: 'image-exact-kb',
    title: 'Exact KB Photo Compressor',
    description: 'Hit an exact file size limit (20 KB, 50 KB, 100 KB, custom) for exam/visa forms.',
    category: 'image',
    icon: 'Gauge',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['kb', 'exact', 'form', 'portal', 'exam', 'visa', 'size', 'compress', '50kb', '20kb'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Compress to KB',
    inputs: [
      { id: 'file', type: 'file', label: 'Photo', accept: 'image/*', required: true },
      { id: 'targetKb', type: 'number', label: 'Target max size', defaultValue: 50, min: 5, max: 5000, unit: 'KB', required: true },
      {
        id: 'format',
        type: 'select',
        label: 'Output format',
        defaultValue: 'image/jpeg',
        options: [
          { label: 'JPEG (Most portals)', value: 'image/jpeg' },
          { label: 'WebP', value: 'image/webp' },
        ],
      },
    ],
    loadProcessor: () =>
      loadExactKbEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a photo first.');
        const format = ctx.getString('format', 'image/jpeg') === 'image/webp' ? 'image/webp' : 'image/jpeg';
        return m.compressToExactKb(file, ctx.getNumber('targetKb', 50), format);
      }),
  },
  {
    id: 'image-ocr-text',
    title: 'OCR: Image to Text',
    description: 'Extract editable text from photos of notes, receipts, books & screenshots offline.',
    category: 'image',
    icon: 'AlignLeft',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['ocr', 'scan', 'text', 'extract', 'receipt', 'notes', 'tesseract'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Extract Text',
    inputs: [
      { id: 'file', type: 'file', label: 'Photo or screenshot', accept: 'image/*', required: true },
      {
        id: 'lang',
        type: 'select',
        label: 'Language',
        defaultValue: 'eng',
        options: [{ label: 'English (eng)', value: 'eng' }],
      },
    ],
    loadProcessor: () =>
      loadOcrEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image first.');
        return m.runOcrOnImage(file, ctx.getString('lang', 'eng'), ctx.onProgress);
      }),
  },
  {
    id: 'image-photo-stamp',
    title: 'Photo Stamp (Date & Location)',
    description: 'Stamp date, GPS location, camera model, or custom note onto any photo offline.',
    category: 'image',
    icon: 'Calendar',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['stamp', 'watermark', 'date', 'location', 'gps', 'timestamp', 'camera'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive photo stamp tool above.');
    },
    customComponent: () => import('../components/interactive/PhotoStampTool'),
  },
  {
    id: 'image-exif-viewer',
    title: 'EXIF Metadata Viewer',
    description: 'Inspect camera, lens, date taken, dimensions, and hidden GPS coordinates.',
    category: 'image',
    icon: 'FileSearch',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['exif', 'metadata', 'gps', 'camera', 'privacy', 'inspect', 'location'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Inspect Metadata',
    inputs: [
      { id: 'file', type: 'file', label: 'Photo', accept: 'image/jpeg,image/png,image/webp', required: true },
    ],
    loadProcessor: () =>
      loadExifEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a photo first.');
        return m.inspectExifMetadata(file);
      }),
  },
  {
    id: 'image-exif-remover',
    title: 'EXIF Remover (Privacy Cleaner)',
    description: 'Strip GPS, camera model & timestamp metadata from one or more photos.',
    category: 'image',
    icon: 'ShieldCheck',
    acceptedMimeTypes: STRICT_IMG_MIME,
    keywords: ['exif', 'strip', 'remove', 'gps', 'privacy', 'clean', 'metadata'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Strip Metadata',
    inputs: [
      { id: 'files', type: 'files', label: 'Select photo(s)', accept: 'image/jpeg,image/png,image/webp', required: true },
      { id: 'quality', type: 'slider', label: 'Output quality', min: 50, max: 100, step: 5, defaultValue: 92, unit: '%' },
      {
        id: 'format',
        type: 'select',
        label: 'Output format',
        defaultValue: 'image/jpeg',
        options: [
          { label: 'JPEG', value: 'image/jpeg' },
          { label: 'PNG (Lossless)', value: 'image/png' },
          { label: 'WebP', value: 'image/webp' },
        ],
      },
    ],
    loadProcessor: () =>
      loadExifEngine().then((m) => (ctx) => {
        const fmt = ctx.getString('format', 'image/jpeg');
        const format = fmt === 'image/png' || fmt === 'image/webp' ? fmt : 'image/jpeg';
        return m.stripExifMetadata(ctx.getFiles('files'), {
          format,
          quality: ctx.getNumber('quality', 92) / 100,
        });
      }),
  },
  {
    id: 'image-background-remover',
    title: 'Background Remover',
    description: 'Cut out backgrounds from photos. Needs an internet connection the first time to load.',
    category: 'image',
    icon: 'Eraser',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['remove bg', 'ai', 'cutout', 'subject', 'transparent', 'product', 'png', 'background'],
    popular: true,
    requiresInternet: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive AI background remover controls above.');
    },
    customComponent: () => import('../components/interactive/BackgroundRemover'),
  },
  {
    id: 'image-bg-white-quick',
    title: 'Remove White Background',
    description: 'One-tap offline white background removal into a transparent PNG.',
    category: 'image',
    icon: 'Sparkles',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['white', 'transparent', 'logo', 'cutout'],
    outputType: 'preview',
    actionLabel: 'Remove White BG',
    inputs: [
      { id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true },
      { id: 'tolerance', type: 'slider', label: 'Tolerance', min: 5, max: 60, defaultValue: 20, unit: '%' },
      { id: 'feather', type: 'slider', label: 'Feather', min: 0, max: 30, defaultValue: 8, unit: '%' },
    ],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.removeBackground(file, {
          keyColorHex: '#ffffff',
          tolerance: ctx.getNumber('tolerance', 20),
          feather: ctx.getNumber('feather', 8),
          mode: 'floodfill',
        });
      }),
  },
  {
    id: 'image-compressor',
    title: 'Image Compressor',
    description: 'Shrink JPG, PNG, and WebP photos client-side with zero uploads.',
    category: 'image',
    icon: 'ImageDown',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['compress', 'shrink', 'size', 'optimize', 'reduce'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Compress Image',
    inputs: [
      { id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true },
      { id: 'quality', type: 'slider', label: 'Quality', min: 15, max: 100, step: 5, defaultValue: 80, unit: '%' },
      { id: 'maxDim', type: 'number', label: 'Max width/height', defaultValue: 1920, unit: 'px' },
      {
        id: 'format',
        type: 'select',
        label: 'Output format',
        defaultValue: 'image/webp',
        options: [
          { label: 'WebP (Smallest)', value: 'image/webp' },
          { label: 'JPEG', value: 'image/jpeg' },
          { label: 'PNG', value: 'image/png' },
        ],
      },
    ],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.compressImageFile(file, {
          quality: ctx.getNumber('quality', 80) / 100,
          maxWidthOrHeight: ctx.getNumber('maxDim', 1920),
          mimeType: ctx.getString('format', 'image/webp'),
        });
      }),
  },
  {
    id: 'image-resizer',
    title: 'Resize Image',
    description: 'Resize photos to exact pixel dimensions with optional aspect lock.',
    category: 'image',
    icon: 'Image',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['scale', 'dimensions', 'width', 'height'],
    outputType: 'preview',
    actionLabel: 'Resize Image',
    inputs: [
      { id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true },
      { id: 'width', type: 'number', label: 'Target width', placeholder: 'e.g. 1080', unit: 'px' },
      { id: 'height', type: 'number', label: 'Target height', placeholder: 'Auto if blank', unit: 'px' },
      { id: 'keepAspect', type: 'toggle', label: 'Preserve aspect ratio', defaultValue: true },
      {
        id: 'format',
        type: 'select',
        label: 'Output format',
        defaultValue: 'image/webp',
        options: [
          { label: 'WebP', value: 'image/webp' },
          { label: 'PNG', value: 'image/png' },
          { label: 'JPEG', value: 'image/jpeg' },
        ],
      },
    ],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.resizeImage(
          file,
          ctx.getNumber('width', 0),
          ctx.getNumber('height', 0),
          ctx.getBoolean('keepAspect', true),
          ctx.getString('format', 'image/webp')
        );
      }),
  },
  ...([
    { id: 'image-to-png', title: 'Convert Image to PNG', mime: 'image/png' as const, ext: 'PNG' },
    { id: 'image-to-jpeg', title: 'Convert Image to JPEG', mime: 'image/jpeg' as const, ext: 'JPEG' },
    { id: 'image-to-webp', title: 'Convert Image to WebP', mime: 'image/webp' as const, ext: 'WebP' },
  ]).map((fmt): UtilityTool => ({
    id: fmt.id,
    title: fmt.title,
    description: `Convert any local image cleanly to ${fmt.ext} format offline.`,
    category: 'image',
    icon: 'ImagePlus',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['convert', fmt.ext.toLowerCase(), 'export', 'format'],
    outputType: 'preview',
    actionLabel: `Export ${fmt.ext}`,
    inputs: [{ id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true }],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.convertImageFormat(file, fmt.mime);
      }),
  })),
  ...([
    { id: 'image-rotate-90', title: 'Rotate Image 90° Right', opts: { rotateDeg: 90 }, icon: 'RotateCw' as const },
    { id: 'image-rotate-270', title: 'Rotate Image 90° Left', opts: { rotateDeg: 270 }, icon: 'RotateCcw' as const },
    { id: 'image-flip-h', title: 'Flip Image Horizontally', opts: { flipH: true }, icon: 'SlidersHorizontal' as const },
    { id: 'image-flip-v', title: 'Flip Image Vertically', opts: { flipV: true }, icon: 'SlidersHorizontal' as const },
  ]).map((t): UtilityTool => ({
    id: t.id,
    title: t.title,
    description: `Quickly ${t.title.toLowerCase()} with lossless PNG export.`,
    category: 'image',
    icon: t.icon,
    acceptedMimeTypes: IMG_MIME,
    keywords: ['rotate', 'flip', 'mirror', 'orientation'],
    outputType: 'preview',
    actionLabel: 'Apply Transform',
    inputs: [{ id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true }],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.transformImage(file, t.opts);
      }),
  })),
  ...([
    { id: 'image-crop-1-1', title: 'Crop 1:1 Square', w: 1, h: 1 },
    { id: 'image-crop-16-9', title: 'Crop 16:9 Widescreen', w: 16, h: 9 },
    { id: 'image-crop-9-16', title: 'Crop 9:16 Story / Reel', w: 9, h: 16 },
    { id: 'image-crop-4-3', title: 'Crop 4:3 Classic', w: 4, h: 3 },
  ]).map((c): UtilityTool => ({
    id: c.id,
    title: c.title,
    description: `Center-crop any photo to an exact ${c.w}:${c.h} aspect ratio.`,
    category: 'image',
    icon: 'Crop',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['crop', `${c.w}:${c.h}`, 'aspect', 'ratio', 'avatar'],
    outputType: 'preview',
    actionLabel: `Crop ${c.w}:${c.h}`,
    inputs: [{ id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true }],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.cropImageAspect(file, c.w, c.h);
      }),
  })),
  ...([
    { id: 'image-filter-grayscale', title: 'Grayscale Filter', filter: 'grayscale(100%)', icon: 'Contrast' as const },
    { id: 'image-filter-sepia', title: 'Sepia Filter', filter: 'sepia(100%)', icon: 'Sun' as const },
    { id: 'image-filter-invert', title: 'Invert Colors', filter: 'invert(100%)', icon: 'Contrast' as const },
    { id: 'image-filter-bright', title: 'Brightness Boost', filter: 'brightness(130%)', icon: 'Sun' as const },
    { id: 'image-filter-contrast', title: 'High Contrast', filter: 'contrast(150%)', icon: 'Contrast' as const },
    { id: 'image-filter-blur', title: 'Soft Blur Filter', filter: 'blur(4px)', icon: 'Sparkles' as const },
    { id: 'image-filter-vintage', title: 'Vintage Warm Preset', filter: 'sepia(35%) contrast(110%) brightness(105%)', icon: 'Palette' as const },
    { id: 'image-filter-saturate', title: 'Vivid Saturation', filter: 'saturate(175%)', icon: 'Palette' as const },
  ]).map((f): UtilityTool => ({
    id: f.id,
    title: f.title,
    description: `Apply the ${f.title.toLowerCase()} right on your phone.`,
    category: 'image',
    icon: f.icon,
    acceptedMimeTypes: IMG_MIME,
    keywords: ['filter', 'effect', 'photo', f.title.toLowerCase()],
    outputType: 'preview',
    actionLabel: 'Apply Filter',
    inputs: [{ id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true }],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.applyImageFilter(file, f.filter, f.title);
      }),
  })),
  {
    id: 'image-color-adjust',
    title: 'Brightness & Contrast Adjust',
    description: 'Fine-tune brightness, contrast, and saturation with live sliders.',
    category: 'image',
    icon: 'SlidersHorizontal',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['adjust', 'brightness', 'contrast', 'saturation', 'enhance'],
    outputType: 'preview',
    actionLabel: 'Apply Adjustments',
    inputs: [
      { id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true },
      { id: 'brightness', type: 'slider', label: 'Brightness', min: 20, max: 200, defaultValue: 100, unit: '%' },
      { id: 'contrast', type: 'slider', label: 'Contrast', min: 20, max: 200, defaultValue: 100, unit: '%' },
      { id: 'saturate', type: 'slider', label: 'Saturation', min: 0, max: 250, defaultValue: 100, unit: '%' },
    ],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        const filter = `brightness(${ctx.getNumber('brightness', 100)}%) contrast(${ctx.getNumber('contrast', 100)}%) saturate(${ctx.getNumber('saturate', 100)}%)`;
        return m.applyImageFilter(file, filter, 'Adjusted');
      }),
  },
  {
    id: 'image-color-picker',
    title: 'Image Color Palette Picker',
    description: 'Extract dominant HEX & RGB colors from any photo completely offline.',
    category: 'image',
    icon: 'Pipette',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['palette', 'eyedropper', 'colors', 'hex', 'rgb'],
    outputType: 'text',
    actionLabel: 'Extract Palette',
    inputs: [
      { id: 'file', type: 'file', label: 'Image file', accept: 'image/*', required: true },
      { id: 'count', type: 'slider', label: 'Color count', min: 3, max: 12, defaultValue: 6 },
    ],
    loadProcessor: () =>
      loadImageEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an image.');
        return m.extractDominantColors(file, ctx.getNumber('count', 6));
      }),
  },
];
