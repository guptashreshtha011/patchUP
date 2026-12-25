import type { UtilityTool } from '../types/tool';

const ZIP_MIME = ['application/zip', 'application/x-zip-compressed'];
const IMG_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/*'];
const loadArchiveEngine = () => import('../engines/archiveEngine');

export const archiveTools: UtilityTool[] = [
  {
    id: 'zip-create',
    title: 'ZIP Creator',
    description: 'Bundle multiple local files into a single compressed .zip archive.',
    category: 'archive',
    icon: 'FolderArchive',
    acceptedMimeTypes: ['*/*'],
    keywords: ['zip', 'compress', 'bundle', 'archive', 'pack'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Create ZIP',
    inputs: [
      { id: 'files', type: 'files', label: 'Select files to zip', required: true },
      { id: 'name', type: 'text', label: 'Archive filename', defaultValue: 'patchup-files.zip' },
    ],
    loadProcessor: () =>
      loadArchiveEngine().then((m) => (ctx) =>
        m.createZipArchive(ctx.getFiles('files'), ctx.getString('name', 'patchup-files.zip'))
      ),
  },
  {
    id: 'zip-extract-file',
    title: 'ZIP Extractor',
    description: 'Extract files from any local .zip archive and preview its contents.',
    category: 'archive',
    icon: 'PackageOpen',
    acceptedMimeTypes: ZIP_MIME,
    keywords: ['unzip', 'extract', 'open', 'zip'],
    outputType: 'file',
    actionLabel: 'Extract File',
    inputs: [
      { id: 'file', type: 'file', label: 'ZIP file', accept: '.zip,application/zip', required: true },
      { id: 'path', type: 'text', label: 'Filename filter (blank = first file)', placeholder: 'e.g. report.pdf' },
    ],
    loadProcessor: () =>
      loadArchiveEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a ZIP file.');
        return m.extractFirstFileFromZip(file, ctx.getString('path'));
      }),
  },
  {
    id: 'batch-image-zip',
    title: 'Batch Image Processor',
    description: 'Compress, resize, and convert multiple photos into one ZIP offline.',
    category: 'archive',
    icon: 'ImageDown',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['batch', 'bulk', 'images', 'compress', 'resize', 'zip'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Process & Zip Images',
    inputs: [
      { id: 'files', type: 'files', label: 'Select images', accept: 'image/*', required: true },
      { id: 'maxDim', type: 'number', label: 'Max width/height', defaultValue: 1600, unit: 'px' },
      { id: 'quality', type: 'slider', label: 'Quality', min: 20, max: 100, step: 5, defaultValue: 80, unit: '%' },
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
      loadArchiveEngine().then((m) => (ctx) => {
        const fmt = ctx.getString('format', 'image/webp');
        const format = fmt === 'image/jpeg' || fmt === 'image/png' ? fmt : 'image/webp';
        return m.batchProcessImagesToZip(
          ctx.getFiles('files'),
          {
            maxWidthOrHeight: ctx.getNumber('maxDim', 1600),
            quality: ctx.getNumber('quality', 80) / 100,
            format,
          },
          ctx.onProgress
        );
      }),
  },
];
