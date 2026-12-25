import type { UtilityTool } from '../types/tool';

const PDF_MIME = ['application/pdf'];
const IMG_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/*'];

const loadPdfEngine = () => import('../engines/pdfEngine');

export const pdfTools: UtilityTool[] = [
  {
    id: 'pdf-sign',
    title: 'Sign PDF',
    description: 'Draw your signature and stamp it directly onto any PDF page offline.',
    category: 'pdf',
    icon: 'Signature',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['sign', 'signature', 'contract', 'form', 'editor'],
    popular: true,
    outputType: 'file',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the signature tool above.');
    },
    customComponent: () => import('../components/interactive/PdfSigner'),
  },
  {
    id: 'pdf-organizer',
    title: 'Reorder & Organize PDF',
    description: 'Visually reorder, rotate, and delete pages inside any PDF offline.',
    category: 'pdf',
    icon: 'Files',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['reorder', 'arrange', 'editor', 'pages', 'rotate', 'delete'],
    popular: true,
    outputType: 'file',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive organizer controls above.');
    },
    customComponent: () => import('../components/interactive/PdfPageOrganizer'),
  },
  {
    id: 'pdf-merge',
    title: 'Merge PDFs',
    description: 'Combine multiple PDF documents into one single file locally.',
    category: 'pdf',
    icon: 'FilePlus',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['combine', 'join', 'concat', 'append'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Merge PDFs',
    inputs: [
      { id: 'files', type: 'files', label: 'PDF files (2 or more)', accept: 'application/pdf,.pdf', required: true },
    ],
    loadProcessor: () => loadPdfEngine().then((m) => (ctx) => m.mergePdfs(ctx.getFiles('files'))),
  },
  {
    id: 'pdf-split',
    title: 'Split / Extract PDF Pages',
    description: 'Extract specific pages (e.g. 1-3, 5) into a brand new PDF file.',
    category: 'pdf',
    icon: 'Scissors',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['extract', 'split', 'range', 'separate', 'cut'],
    outputType: 'file',
    actionLabel: 'Extract Pages',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'range', type: 'text', label: 'Page range', placeholder: 'e.g. 1-3, 5', defaultValue: '1' },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.splitPdf(file, ctx.getString('range'));
      }),
  },
  {
    id: 'pdf-compress',
    title: 'Compress PDF',
    description: 'Compact PDF structure using object streams locally on your phone.',
    category: 'pdf',
    icon: 'ImageDown',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['compress', 'shrink', 'smaller', 'optimize', 'size'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Compress PDF',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.compressPdfFile(file);
      }),
  },
  {
    id: 'pdf-duplicate-pages',
    title: 'Duplicate PDF Pages',
    description: 'Copy selected pages multiple times inside the same PDF offline.',
    category: 'pdf',
    icon: 'CopyPlus',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['duplicate', 'copy', 'clone', 'repeat', 'pages'],
    outputType: 'file',
    actionLabel: 'Duplicate Pages',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'range', type: 'text', label: 'Pages to duplicate (blank = all)', placeholder: 'e.g. 1, 3-4' },
      { id: 'copies', type: 'slider', label: 'Total copies per selected page', min: 2, max: 6, defaultValue: 2 },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.duplicatePdfPages(file, ctx.getString('range'), ctx.getNumber('copies', 2));
      }),
  },
  {
    id: 'pdf-delete-pages',
    title: 'Delete PDF Pages',
    description: 'Remove unwanted pages from a PDF by page number or range.',
    category: 'pdf',
    icon: 'FileMinus',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['remove', 'drop', 'trim', 'pages'],
    outputType: 'file',
    actionLabel: 'Delete Pages',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'range', type: 'text', label: 'Pages to remove', placeholder: 'e.g. 2, 4-5', required: true },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.deletePdfPages(file, ctx.getString('range'));
      }),
  },
  {
    id: 'pdf-rotate-custom',
    title: 'Rotate PDF Pages',
    description: 'Rotate all or selected PDF pages by 90°, 180°, or 270°.',
    category: 'pdf',
    icon: 'RotateCw',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['turn', 'orientation', 'landscape', 'portrait'],
    outputType: 'file',
    actionLabel: 'Rotate PDF',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      {
        id: 'angle',
        type: 'select',
        label: 'Rotation angle',
        defaultValue: '90',
        options: [
          { label: '90° Clockwise', value: '90' },
          { label: '180° Flip', value: '180' },
          { label: '270° Left', value: '270' },
        ],
      },
      { id: 'range', type: 'text', label: 'Page range (blank = all)', placeholder: 'e.g. 1-2' },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.rotatePdfPages(file, ctx.getNumber('angle', 90), ctx.getString('range'));
      }),
  },
  {
    id: 'pdf-watermark',
    title: 'PDF Watermark',
    description: 'Stamp custom diagonal watermark text across every PDF page.',
    category: 'pdf',
    icon: 'Stamp',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['stamp', 'draft', 'confidential', 'brand'],
    outputType: 'file',
    actionLabel: 'Add Watermark',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'text', type: 'text', label: 'Watermark text', defaultValue: 'CONFIDENTIAL', required: true },
      { id: 'opacity', type: 'slider', label: 'Opacity', min: 5, max: 90, step: 5, defaultValue: 25, unit: '%' },
      { id: 'fontSize', type: 'slider', label: 'Font size', min: 16, max: 96, step: 2, defaultValue: 44, unit: ' pt' },
      { id: 'color', type: 'color', label: 'Text color', defaultValue: '#64748b' },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.addPdfWatermark(file, ctx.getString('text'), {
          opacity: ctx.getNumber('opacity', 25) / 100,
          fontSize: ctx.getNumber('fontSize', 44),
          colorHex: ctx.getString('color', '#64748b'),
        });
      }),
  },
  {
    id: 'pdf-page-numbers',
    title: 'Add PDF Page Numbers',
    description: 'Number every page automatically (1 / N) at the bottom.',
    category: 'pdf',
    icon: 'ListOrdered',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['numbers', 'footer', 'pagination'],
    outputType: 'file',
    actionLabel: 'Add Numbers',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      {
        id: 'position',
        type: 'select',
        label: 'Position',
        defaultValue: 'bottom-center',
        options: [
          { label: 'Bottom Center', value: 'bottom-center' },
          { label: 'Bottom Right', value: 'bottom-right' },
        ],
      },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        const pos = ctx.getString('position') === 'bottom-right' ? 'bottom-right' : 'bottom-center';
        return m.addPdfPageNumbers(file, pos);
      }),
  },
  {
    id: 'images-to-pdf',
    title: 'Images to PDF',
    description: 'Bundle one or more PNG, JPG, or WebP photos into a PDF document.',
    category: 'pdf',
    icon: 'ImagePlus',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['convert', 'photo', 'scan', 'document', 'jpg', 'png'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Create PDF',
    inputs: [
      { id: 'files', type: 'files', label: 'Select images', accept: 'image/*', required: true },
      {
        id: 'pageSize',
        type: 'select',
        label: 'Page size',
        defaultValue: 'a4',
        options: [
          { label: 'A4 (Standard)', value: 'a4' },
          { label: 'US Letter', value: 'letter' },
          { label: 'Fit to image size', value: 'fit' },
        ],
      },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const size = ctx.getString('pageSize', 'a4');
        const pageSize = size === 'fit' || size === 'letter' ? size : 'a4';
        return m.imagesToPdf(ctx.getFiles('files'), pageSize);
      }),
  },
  {
    id: 'pdf-lock-unlock',
    title: 'PDF Lock Check / Unlock',
    description: 'Check if a PDF is password-protected or unlock your own PDF locally.',
    category: 'pdf',
    icon: 'Unlock',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['unlock', 'password', 'lock', 'encrypted', 'decrypt', 'security'],
    outputType: 'file',
    actionLabel: 'Check / Unlock PDF',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'password', type: 'text', label: 'Password (leave blank to check status)', placeholder: 'Enter PDF password to unlock' },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.unlockOrInspectPdfSecurity(file, ctx.getString('password'));
      }),
  },
  {
    id: 'pdf-info',
    title: 'PDF Info & Page Count',
    description: 'Check page count, dimensions, and basic document properties.',
    category: 'pdf',
    icon: 'FileSearch',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['metadata', 'inspect', 'count', 'details', 'size'],
    outputType: 'text',
    actionLabel: 'Check PDF',
    inputs: [{ id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true }],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.inspectPdfInfo(file);
      }),
  },
  {
    id: 'pdf-metadata-editor',
    title: 'PDF Metadata Editor',
    description: 'Update title, author, subject, and keywords inside a PDF file.',
    category: 'pdf',
    icon: 'FileCheck',
    acceptedMimeTypes: PDF_MIME,
    keywords: ['author', 'title', 'subject', 'tags', 'properties'],
    outputType: 'file',
    actionLabel: 'Save Metadata',
    inputs: [
      { id: 'file', type: 'file', label: 'PDF file', accept: 'application/pdf,.pdf', required: true },
      { id: 'title', type: 'text', label: 'Title' },
      { id: 'author', type: 'text', label: 'Author' },
      { id: 'subject', type: 'text', label: 'Subject' },
      { id: 'keywords', type: 'text', label: 'Keywords (comma-separated)' },
    ],
    loadProcessor: () =>
      loadPdfEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a PDF file.');
        return m.editPdfMetadata(file, {
          title: ctx.getString('title'),
          author: ctx.getString('author'),
          subject: ctx.getString('subject'),
          keywords: ctx.getString('keywords'),
        });
      }),
  },
];
