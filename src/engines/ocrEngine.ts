import { createWorker } from 'tesseract.js';
import type { ToolResult } from '../types/tool';

export async function runOcrOnImage(
  file: File,
  language = 'eng',
  onProgress?: (percent: number, message?: string) => void
): Promise<ToolResult> {
  onProgress?.(5, 'Initializing OCR engine...');

  const worker = await createWorker(language, undefined, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        const pct = Math.min(98, Math.max(5, Math.round(m.progress * 100)));
        onProgress?.(pct, m.status === 'recognizing text' ? 'Reading text...' : 'Loading OCR data...');
      }
    },
  });

  try {
    const result = await worker.recognize(file);
    const extracted = (result.data.text ?? '').trim();
    const confidence = Math.round(result.data.confidence ?? 0);
    const words = extracted ? extracted.split(/\s+/).length : 0;

    return {
      type: 'text',
      filename: `${file.name.replace(/\.[^.]+$/, '') || 'scan'}-ocr.txt`,
      text: extracted || 'No readable text detected in this image.',
      meta: [
        { label: 'Words', value: String(words) },
        { label: 'Confidence', value: `${confidence}%` },
        { label: 'Language', value: language.toUpperCase() },
      ],
    };
  } finally {
    await worker.terminate();
  }
}
