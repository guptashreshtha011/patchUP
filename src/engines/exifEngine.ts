import exifr from 'exifr';
import JSZip from 'jszip';
import { loadImageElement } from './imageEngine';
import type { ToolResult } from '../types/tool';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatExposureTime(seconds: unknown): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds >= 1) return `${seconds.toFixed(1)}s`;
  return `1/${Math.round(1 / seconds)}s`;
}

export interface ExifQuickDetails {
  dateTaken?: Date;
  cameraModel?: string;
  latitude?: number;
  longitude?: number;
}

export async function readExifQuickDetails(file: File): Promise<ExifQuickDetails> {
  try {
    const data = (await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'latitude', 'longitude'],
      gps: true,
    })) as Record<string, unknown> | undefined;

    if (!data) return {};
    const dt = data.DateTimeOriginal ?? data.CreateDate;
    const make = typeof data.Make === 'string' ? data.Make.trim() : '';
    const model = typeof data.Model === 'string' ? data.Model.trim() : '';
    const cameraModel = model
      ? model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`.trim()
      : make || undefined;

    return {
      dateTaken: dt instanceof Date && !Number.isNaN(dt.getTime()) ? dt : undefined,
      cameraModel,
      latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
      longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
    };
  } catch {
    return {};
  }
}

export async function inspectExifMetadata(file: File): Promise<ToolResult> {
  const img = await loadImageElement(file);
  let raw: Record<string, unknown> | null = null;
  let gps: { latitude?: number; longitude?: number } | null = null;

  try {
    raw = ((await exifr.parse(file, { tiff: true, exif: true, gps: true })) ?? null) as Record<
      string,
      unknown
    > | null;
  } catch {
    raw = null;
  }

  try {
    gps = (await exifr.gps(file)) ?? null;
  } catch {
    gps = null;
  }

  const lat =
    typeof gps?.latitude === 'number'
      ? gps.latitude
      : typeof raw?.latitude === 'number'
        ? raw.latitude
        : null;
  const lon =
    typeof gps?.longitude === 'number'
      ? gps.longitude
      : typeof raw?.longitude === 'number'
        ? raw.longitude
        : null;
  const hasGps = lat !== null && lon !== null;

  const make = typeof raw?.Make === 'string' ? raw.Make : null;
  const model = typeof raw?.Model === 'string' ? raw.Model : null;
  const focal = typeof raw?.FocalLength === 'number' ? `${raw.FocalLength.toFixed(1)} mm` : null;
  const aperture = typeof raw?.FNumber === 'number' ? `f/${raw.FNumber}` : null;
  const iso = typeof raw?.ISO === 'number' ? `ISO ${raw.ISO}` : null;
  const shutter = formatExposureTime(raw?.ExposureTime);
  const lens = typeof raw?.LensModel === 'string' ? raw.LensModel : null;

  const rawDate = raw?.DateTimeOriginal ?? raw?.CreateDate ?? raw?.ModifyDate;
  const dateStr =
    rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
      ? rawDate.toLocaleString()
      : typeof rawDate === 'string'
        ? rawDate
        : null;

  const colorSpace =
    raw?.ColorSpace === 1
      ? 'sRGB'
      : raw?.ColorSpace === 2
        ? 'Adobe RGB'
        : typeof raw?.ColorSpace === 'string'
          ? raw.ColorSpace
          : 'Unknown';

  const groups: Array<{ title: string; rows: Array<[string, string]> }> = [
    {
      title: 'Camera & Lens',
      rows: [
        ...(make ? [['Make', make] as [string, string]] : []),
        ...(model ? [['Model', model] as [string, string]] : []),
        ...(lens ? [['Lens', lens] as [string, string]] : []),
        ...(focal ? [['Focal Length', focal] as [string, string]] : []),
        ...(aperture ? [['Aperture', aperture] as [string, string]] : []),
        ...(iso ? [['ISO', iso] as [string, string]] : []),
        ...(shutter ? [['Shutter Speed', shutter] as [string, string]] : []),
      ],
    },
    {
      title: 'Date & Time',
      rows: dateStr ? [['Taken', dateStr]] : [['Taken', 'Not embedded']],
    },
    {
      title: 'GPS Location',
      rows: hasGps
        ? [
            ['Latitude', lat!.toFixed(6)],
            ['Longitude', lon!.toFixed(6)],
          ]
        : [['Coordinates', 'None found']],
    },
    {
      title: 'Image Details',
      rows: [
        ['Dimensions', `${img.naturalWidth} × ${img.naturalHeight} px`],
        ['File Size', formatBytes(file.size)],
        ['Type', file.type || 'Unknown'],
        ['Color Space', colorSpace],
      ],
    },
  ];

  const badgeHtml = hasGps
    ? `<div class="mb-3 inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-100 px-3 py-1 text-xs font-extrabold text-rose-900">⚠️ Location data found (${lat!.toFixed(4)}, ${lon!.toFixed(4)})</div>`
    : `<div class="mb-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-900">✓ Clean — no GPS found</div>`;

  const cardsHtml = groups
    .map((group) => {
      const rows = group.rows.length
        ? group.rows
            .map(
              ([k, v]) =>
                `<div class="flex justify-between gap-3 py-1 text-xs border-b border-black/5 last:border-0"><span class="opacity-65 font-medium">${escapeHtml(k)}</span><span class="font-bold font-mono text-right break-all">${escapeHtml(v)}</span></div>`
            )
            .join('')
        : `<p class="text-xs opacity-60">No metadata embedded.</p>`;
      return `<div class="mb-2.5 rounded-xl border border-[var(--wb-border)] bg-[var(--wb-surface)] p-3"><div class="mb-1.5 text-[10px] font-black uppercase tracking-wider opacity-70">${escapeHtml(group.title)}</div>${rows}</div>`;
    })
    .join('');

  const textSummary = [
    hasGps ? `STATUS: Location data found (${lat!.toFixed(6)}, ${lon!.toFixed(6)})` : 'STATUS: Clean — no GPS found',
    ...groups.flatMap((g) => [`\n[${g.title}]`, ...g.rows.map(([k, v]) => `${k}: ${v}`)]),
  ].join('\n');

  return {
    type: 'preview',
    html: badgeHtml + cardsHtml,
    text: textSummary,
    filename: `${file.name.replace(/\.[^.]+$/, '')}-exif.txt`,
    meta: [
      { label: 'GPS', value: hasGps ? 'Found' : 'None' },
      { label: 'Camera', value: model ?? make ?? 'None' },
      { label: 'Dimensions', value: `${img.naturalWidth}×${img.naturalHeight}` },
      { label: 'Size', value: formatBytes(file.size) },
    ],
  };
}

export async function stripExifMetadata(
  files: File[],
  options?: { format?: 'image/jpeg' | 'image/png' | 'image/webp'; quality?: number }
): Promise<ToolResult> {
  if (files.length === 0) {
    throw new Error('Select at least one image file to clean.');
  }

  const format = options?.format ?? 'image/jpeg';
  const quality = Math.min(1, Math.max(0.4, options?.quality ?? 0.92));
  const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';

  const detectedFields = new Set<string>();
  let originalBytes = 0;
  let cleanedBytes = 0;

  const cleanOne = async (file: File): Promise<{ name: string; blob: Blob }> => {
    originalBytes += file.size;
    const details = await readExifQuickDetails(file);
    if (details.latitude !== undefined && details.longitude !== undefined) {
      detectedFields.add('GPS');
    }
    if (details.cameraModel) detectedFields.add('Camera Model');
    if (details.dateTaken) detectedFields.add('Timestamp');

    const img = await loadImageElement(file);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`Failed to clean ${file.name}.`))),
        format,
        quality
      )
    );
    cleanedBytes += blob.size;
    const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return { name: `${base}-clean.${ext}`, blob };
  };

  const removedLabel =
    detectedFields.size > 0
      ? `Removed ${Array.from(detectedFields).join(', ')} & EXIF`
      : 'Re-encoded cleanly (no EXIF tags remain)';

  if (files.length === 1) {
    const cleaned = await cleanOne(files[0]);
    return {
      type: 'preview',
      file: {
        name: cleaned.name,
        mimeType: format,
        data: cleaned.blob,
        previewUrl: URL.createObjectURL(cleaned.blob),
      },
      text: `${removedLabel} • ${formatBytes(originalBytes)} → ${formatBytes(cleanedBytes)}`,
      meta: [
        { label: 'Before', value: formatBytes(originalBytes) },
        { label: 'After', value: formatBytes(cleanedBytes) },
        { label: 'Stripped', value: detectedFields.size > 0 ? String(detectedFields.size) + ' tags' : 'All EXIF' },
      ],
    };
  }

  const zip = new JSZip();
  for (const file of files) {
    const cleaned = await cleanOne(file);
    zip.file(cleaned.name, await cleaned.blob.arrayBuffer());
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  return {
    type: 'file',
    file: {
      name: 'patchup-clean-photos.zip',
      mimeType: 'application/zip',
      data: zipBlob,
    },
    text: `${removedLabel} across ${files.length} photos • ${formatBytes(originalBytes)} → ${formatBytes(cleanedBytes)}`,
    meta: [
      { label: 'Photos', value: String(files.length) },
      { label: 'Before', value: formatBytes(originalBytes) },
      { label: 'After', value: formatBytes(cleanedBytes) },
      { label: 'ZIP Size', value: formatBytes(zipBlob.size) },
    ],
  };
}
