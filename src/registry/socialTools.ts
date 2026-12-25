import type { UtilityTool } from '../types/tool';

const IMG_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/*'];
const TEXT_MIME = ['text/plain', 'text/*'];
const loadSocialEngine = () => import('../engines/socialEngine');

export const socialTools: UtilityTool[] = [
  {
    id: 'sticker-studio',
    title: 'Sticker Studio',
    description: 'Turn photos and graphics into die-cut stickers with borders and text',
    category: 'social',
    icon: 'Stamp',
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    keywords: ['sticker', 'die-cut', 'border', 'cutout', 'whatsapp', 'emoji', 'outline', 'png'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive Sticker Studio above.');
    },
    customComponent: () => import('../components/interactive/StickerStudio'),
  },
  {
    id: 'meme-maker',
    title: 'Meme Maker',
    description: 'Create classic Impact & modern caption memes with reaction stickers',
    category: 'social',
    icon: 'MessageSquare',
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    keywords: ['meme', 'impact', 'caption', 'funny', 'laser eyes', 'template', 'bubble', 'breaking'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive Meme Maker above.');
    },
    customComponent: () => import('../components/interactive/MemeMaker'),
  },
  {
    id: 'icon-creator',
    title: 'App Icon Creator',
    description: 'Design squircles, monograms, glyphs, and adaptive app icons',
    category: 'social',
    icon: 'Palette',
    acceptedMimeTypes: [],
    keywords: ['icon', 'logo', 'favicon', 'squircle', 'monogram', 'glyph', 'app', 'android'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive App Icon Creator above.');
    },
    customComponent: () => import('../components/interactive/IconCreator'),
  },
  {
    id: 'social-screenshot-studio',
    title: 'Screenshot Studio',
    description: 'Wrap screenshots in gradients, rounded corners, drop shadows & phone frames.',
    category: 'social',
    icon: 'Sparkles',
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    keywords: ['screenshot', 'mockup', 'beautify', 'frame', 'phone', 'gradient', 'shadow'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive Screenshot Studio above.');
    },
    customComponent: () => import('../components/interactive/ScreenshotStudio'),
  },
  {
    id: 'social-image-resizer',
    title: 'Social Image Resizer',
    description: 'Resize photos for Instagram, Stories/Reels, YouTube, LinkedIn & X.',
    category: 'social',
    icon: 'Share2',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['instagram', 'story', 'reel', 'youtube', 'thumbnail', 'linkedin', 'banner', 'resize'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Resize Photo',
    inputs: [
      { id: 'file', type: 'file', label: 'Photo', accept: 'image/*', required: true },
      {
        id: 'preset',
        type: 'select',
        label: 'Platform preset',
        defaultValue: 'ig-post',
        options: [
          { label: 'Instagram Post (1080×1080 · 1:1)', value: 'ig-post' },
          { label: 'Instagram Portrait (1080×1350 · 4:5)', value: 'ig-portrait' },
          { label: 'Story / Reel / TikTok (1080×1920 · 9:16)', value: 'ig-story' },
          { label: 'YouTube Thumbnail (1280×720 · 16:9)', value: 'yt-thumb' },
          { label: 'LinkedIn Banner (1584×396)', value: 'linkedin-banner' },
          { label: 'X / Twitter Post (1200×675)', value: 'x-post' },
        ],
      },
      {
        id: 'fit',
        type: 'select',
        label: 'Fit mode',
        defaultValue: 'cover',
        options: [
          { label: 'Fill & crop (Cover)', value: 'cover' },
          { label: 'Fit whole image (Contain)', value: 'contain' },
        ],
      },
      { id: 'bg', type: 'color', label: 'Background fill (for Fit mode)', defaultValue: '#18181b' },
    ],
    loadProcessor: () =>
      loadSocialEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a photo first.');
        const fit = ctx.getString('fit', 'cover') === 'contain' ? 'contain' : 'cover';
        return m.resizeForSocial(file, ctx.getString('preset', 'ig-post'), fit, ctx.getString('bg', '#18181b'));
      }),
  },
  ...([
    { id: 'social-ig-post', title: 'Instagram Post (1:1)', preset: 'ig-post', dims: '1080×1080' },
    { id: 'social-ig-story', title: 'Story / Reel (9:16)', preset: 'ig-story', dims: '1080×1920' },
    { id: 'social-yt-thumb', title: 'YouTube Thumbnail (16:9)', preset: 'yt-thumb', dims: '1280×720' },
    { id: 'social-linkedin-banner', title: 'LinkedIn Banner', preset: 'linkedin-banner', dims: '1584×396' },
  ]).map((p): UtilityTool => ({
    id: p.id,
    title: p.title,
    description: `One-tap resize & crop straight to ${p.dims} JPG offline.`,
    category: 'social',
    icon: 'Crop',
    acceptedMimeTypes: IMG_MIME,
    keywords: ['social', 'resize', p.preset, p.title.toLowerCase()],
    outputType: 'preview',
    actionLabel: `Make ${p.dims}`,
    inputs: [{ id: 'file', type: 'file', label: 'Photo', accept: 'image/*', required: true }],
    loadProcessor: () =>
      loadSocialEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a photo first.');
        return m.resizeForSocial(file, p.preset, 'cover');
      }),
  })),
  {
    id: 'social-caption-formatter',
    title: 'Caption Formatter',
    description: 'Preserve Instagram line breaks and neatly tidy hashtags at the bottom.',
    category: 'social',
    icon: 'MessageSquare',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['caption', 'instagram', 'hashtag', 'line break', 'post'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Format Caption',
    inputs: [
      { id: 'caption', type: 'textarea', label: 'Draft caption', rows: 6, placeholder: 'Write your caption with #hashtags...', required: true },
      { id: 'invisibleBreaks', type: 'toggle', label: 'Instagram-safe blank lines', defaultValue: true },
      { id: 'tidyHashtags', type: 'toggle', label: 'Move hashtags to bottom', defaultValue: true },
      { id: 'lowercaseTags', type: 'toggle', label: 'Lowercase hashtags', defaultValue: true },
    ],
    loadProcessor: () =>
      loadSocialEngine().then((m) => async (ctx) =>
        m.formatSocialCaption(ctx.getString('caption'), {
          invisibleBreaks: ctx.getBoolean('invisibleBreaks', true),
          tidyHashtags: ctx.getBoolean('tidyHashtags', true),
          lowercaseTags: ctx.getBoolean('lowercaseTags', true),
        })
      ),
  },
  {
    id: 'social-char-counter',
    title: 'Social Character Counter',
    description: 'Check live post limits for X, Instagram, LinkedIn, YouTube & SMS.',
    category: 'social',
    icon: 'AlignLeft',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['limit', 'twitter', 'x', 'instagram', 'linkedin', 'sms', 'characters'],
    outputType: 'text',
    actionLabel: 'Check Limits',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Post / message text', rows: 6, required: true },
    ],
    loadProcessor: () =>
      loadSocialEngine().then((m) => async (ctx) => m.checkSocialLimits(ctx.getString('text'))),
  },
];
