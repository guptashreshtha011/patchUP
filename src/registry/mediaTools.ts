import type { UtilityTool } from '../types/tool';

const AUDIO_MIME = ['audio/*', 'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg'];
const VIDEO_MIME = ['video/*', 'video/mp4', 'video/webm', 'video/quicktime'];
const loadMediaEngine = () => import('../engines/mediaEngine');

export const mediaTools: UtilityTool[] = [
  {
    id: 'audio-trimmer',
    title: 'Audio Trimmer (WAV)',
    description: 'Trim MP3, M4A, or WAV clips offline and save as a clean WAV file.',
    category: 'media',
    icon: 'Music',
    acceptedMimeTypes: AUDIO_MIME,
    keywords: ['audio', 'trim', 'cut', 'mp3', 'wav', 'ringtone', 'clip'],
    popular: true,
    outputType: 'file',
    actionLabel: 'Trim Audio',
    inputs: [
      { id: 'file', type: 'file', label: 'Audio file', accept: 'audio/*', required: true },
      { id: 'start', type: 'number', label: 'Start time', defaultValue: 0, min: 0, step: 0.5, unit: 'sec', required: true },
      { id: 'end', type: 'number', label: 'End time (0 = end of track)', defaultValue: 15, min: 0, step: 0.5, unit: 'sec' },
    ],
    loadProcessor: () =>
      loadMediaEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an audio file.');
        return m.trimAudioToWav(file, ctx.getNumber('start', 0), ctx.getNumber('end', 0));
      }),
  },
  {
    id: 'audio-waveform',
    title: 'Waveform Viewer PNG',
    description: 'Turn any audio clip into a clean downloadable waveform graphic.',
    category: 'media',
    icon: 'AudioWaveform',
    acceptedMimeTypes: AUDIO_MIME,
    keywords: ['waveform', 'audio', 'visualize', 'image', 'png', 'podcast'],
    outputType: 'preview',
    actionLabel: 'Render Waveform',
    inputs: [
      { id: 'file', type: 'file', label: 'Audio file', accept: 'audio/*', required: true },
      { id: 'barColor', type: 'color', label: 'Wave color', defaultValue: '#f97316' },
      { id: 'bgColor', type: 'color', label: 'Background color', defaultValue: '#18181b' },
    ],
    loadProcessor: () =>
      loadMediaEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select an audio file.');
        return m.renderAudioWaveformPng(file, ctx.getString('barColor', '#f97316'), ctx.getString('bgColor', '#18181b'));
      }),
  },
  {
    id: 'video-frame-extractor',
    title: 'Video Frame Extractor',
    description: 'Capture a crisp high-res PNG or JPG frame at any video timestamp.',
    category: 'media',
    icon: 'Video',
    acceptedMimeTypes: VIDEO_MIME,
    keywords: ['video', 'frame', 'screenshot', 'thumbnail', 'snapshot', 'mp4'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Extract Frame',
    inputs: [
      { id: 'file', type: 'file', label: 'Video file', accept: 'video/*', required: true },
      { id: 'timestamp', type: 'number', label: 'Timestamp', defaultValue: 1, min: 0, step: 0.1, unit: 'sec', required: true },
      {
        id: 'format',
        type: 'select',
        label: 'Image format',
        defaultValue: 'image/png',
        options: [
          { label: 'PNG (Lossless)', value: 'image/png' },
          { label: 'JPEG', value: 'image/jpeg' },
        ],
      },
    ],
    loadProcessor: () =>
      loadMediaEngine().then((m) => (ctx) => {
        const file = ctx.getFile('file');
        if (!file) throw new Error('Select a video file.');
        const fmt = ctx.getString('format', 'image/png') === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        return m.extractVideoFrame(file, ctx.getNumber('timestamp', 1), fmt);
      }),
  },
];
