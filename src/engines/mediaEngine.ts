import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numSamples = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable on this device.');
  }
  const ctx = new AudioCtx();
  try {
    const raw = await file.arrayBuffer();
    return await ctx.decodeAudioData(raw);
  } finally {
    void ctx.close();
  }
}

export async function trimAudioToWav(
  file: File,
  startSec: number,
  endSec: number
): Promise<ToolResult> {
  const decoded = await decodeAudioFile(file);
  const safeStart = Math.max(0, Math.min(startSec, decoded.duration - 0.1));
  const safeEnd = endSec > safeStart ? Math.min(endSec, decoded.duration) : decoded.duration;
  const startFrame = Math.floor(safeStart * decoded.sampleRate);
  const endFrame = Math.max(startFrame + 1, Math.floor(safeEnd * decoded.sampleRate));
  const frameCount = endFrame - startFrame;

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const trimmed = ctx.createBuffer(decoded.numberOfChannels, frameCount, decoded.sampleRate);
  for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
    const src = decoded.getChannelData(ch);
    trimmed.copyToChannel(src.subarray(startFrame, endFrame), ch);
  }
  void ctx.close();

  const wavBlob = encodeAudioBufferToWav(trimmed);
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'audio';
  const outName = `${baseName}-trimmed.wav`;

  return {
    type: 'file',
    file: {
      name: outName,
      mimeType: 'audio/wav',
      data: wavBlob,
    },
    text: `${outName} (${(safeEnd - safeStart).toFixed(2)}s, ${formatBytes(wavBlob.size)})`,
    meta: [
      { label: 'Duration', value: `${(safeEnd - safeStart).toFixed(1)}s` },
      { label: 'Rate', value: `${Math.round(decoded.sampleRate / 1000)} kHz` },
      { label: 'Size', value: formatBytes(wavBlob.size) },
    ],
  };
}

export async function renderAudioWaveformPng(
  file: File,
  barColor = '#f97316',
  bgColor = '#18181b'
): Promise<ToolResult> {
  const decoded = await decodeAudioFile(file);
  const width = 1200;
  const height = 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  const channel = decoded.getChannelData(0);
  const barCount = 180;
  const step = Math.max(1, Math.floor(channel.length / barCount));
  const barW = (width - 60) / barCount;
  const midY = height / 2;

  ctx.fillStyle = barColor;
  for (let i = 0; i < barCount; i++) {
    let peak = 0;
    const start = i * step;
    for (let j = 0; j < step && start + j < channel.length; j++) {
      const val = Math.abs(channel[start + j]);
      if (val > peak) peak = val;
    }
    const barH = Math.max(6, peak * (height - 72));
    const x = 30 + i * barW;
    ctx.beginPath();
    ctx.roundRect(x + 1, midY - barH / 2, Math.max(2, barW - 2), barH, 3);
    ctx.fill();
  }

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Waveform export failed.'))), 'image/png')
  );
  const outName = `${file.name.replace(/\.[^.]+$/, '') || 'audio'}-waveform.png`;

  return {
    type: 'preview',
    file: {
      name: outName,
      mimeType: 'image/png',
      data: blob,
      previewUrl: URL.createObjectURL(blob),
    },
    meta: [
      { label: 'Duration', value: `${decoded.duration.toFixed(1)}s` },
      { label: 'Channels', value: String(decoded.numberOfChannels) },
      { label: 'Size', value: formatBytes(blob.size) },
    ],
  };
}

export async function extractVideoFrame(
  file: File,
  timestampSec: number,
  format: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<ToolResult> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Could not decode this video file.'));
      video.src = url;
    });

    const target = Math.max(0, Math.min(timestampSec, Math.max(0, video.duration - 0.05)));
    await new Promise<void>((resolve, reject) => {
      const onSeeked = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Failed to seek to that timestamp.'));
      };
      const cleanup = () => {
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onErr);
      };
      video.addEventListener('seeked', onSeeked);
      video.addEventListener('error', onErr);
      video.currentTime = target;
    });

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Frame capture failed.'))),
        format,
        0.94
      )
    );
    const ext = format === 'image/jpeg' ? 'jpg' : 'png';
    const outName = `${file.name.replace(/\.[^.]+$/, '') || 'video'}-frame-${target.toFixed(1)}s.${ext}`;

    return {
      type: 'preview',
      file: {
        name: outName,
        mimeType: format,
        data: blob,
        previewUrl: URL.createObjectURL(blob),
      },
      meta: [
        { label: 'Time', value: `${target.toFixed(2)}s` },
        { label: 'Frame', value: `${canvas.width}×${canvas.height}` },
        { label: 'Size', value: formatBytes(blob.size) },
      ],
    };
  } finally {
    video.src = '';
    URL.revokeObjectURL(url);
  }
}
