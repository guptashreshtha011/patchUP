import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ClipboardPaste,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  X,
} from 'lucide-react';
import type { UiMode } from '../hooks/useUiMode';
import { readTextFromClipboard } from '../lib/native';
import { resolveFileMimeType } from '../lib/shareIntentHandler';
import { getToolIcon } from '../lib/toolIcons';
import { CATEGORY_MAP, getCompatibleTools } from '../registry/toolRegistry';
import type { UtilityTool } from '../types/tool';

interface SmartFileDetectorProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  onSelectTool: (tool: UtilityTool, files: File[]) => void;
  sourceLabel?: string | null;
  uiMode?: UiMode;
}

const FORMAT_STICKERS = [
  {
    label: 'PDF',
    cls: 'bg-rose-100 text-rose-800 border-[var(--wb-border)] dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-400/70',
  },
  {
    label: 'JPG',
    cls: 'bg-sky-100 text-sky-800 border-[var(--wb-border)] dark:bg-sky-500/25 dark:text-sky-200 dark:border-sky-400/70',
  },
  {
    label: 'ZIP',
    cls: 'bg-stone-200 text-stone-800 border-[var(--wb-border)] dark:bg-zinc-600/45 dark:text-zinc-100 dark:border-zinc-400/60',
  },
  {
    label: 'TXT',
    cls: 'bg-amber-100 text-amber-900 border-[var(--wb-border)] dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-400/70',
  },
  {
    label: 'MP3',
    cls: 'bg-orange-100 text-orange-800 border-[var(--wb-border)] dark:bg-orange-500/25 dark:text-orange-200 dark:border-orange-400/70',
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileTypeBadge(mime: string, name: string): {
  label: string;
  className: string;
  Icon: typeof FileIcon;
} {
  const lower = mime.toLowerCase();
  if (lower === 'application/pdf') {
    return {
      label: 'PDF',
      className: 'bg-rose-100 text-rose-800 border-[var(--wb-border)] dark:bg-rose-500/20 dark:text-rose-200',
      Icon: FileText,
    };
  }
  if (lower.startsWith('image/')) {
    const ext = name.split('.').pop()?.toUpperCase() || 'IMG';
    return {
      label: ext.slice(0, 4),
      className: 'bg-sky-100 text-sky-800 border-[var(--wb-border)] dark:bg-sky-500/20 dark:text-sky-200',
      Icon: ImageIcon,
    };
  }
  if (lower.includes('zip')) {
    return {
      label: 'ZIP',
      className: 'bg-stone-200 text-stone-800 border-[var(--wb-border)] dark:bg-stone-500/25 dark:text-stone-200',
      Icon: FileArchive,
    };
  }
  if (lower.startsWith('audio/')) {
    return {
      label: 'AUDIO',
      className: 'bg-orange-100 text-orange-800 border-[var(--wb-border)] dark:bg-orange-500/20 dark:text-orange-200',
      Icon: FileAudio,
    };
  }
  if (lower.startsWith('text/') || lower === 'application/json') {
    const ext = name.split('.').pop()?.toUpperCase() || 'TXT';
    return {
      label: ext.slice(0, 5),
      className: 'bg-amber-100 text-amber-900 border-[var(--wb-border)] dark:bg-amber-500/20 dark:text-amber-200',
      Icon: FileText,
    };
  }
  return {
    label: (name.split('.').pop()?.toUpperCase() || 'FILE').slice(0, 5),
    className: 'bg-[var(--wb-surface-alt)] wb-ink border-[var(--wb-border)]',
    Icon: FileIcon,
  };
}

export function SmartFileDetector({
  files,
  onFilesChange,
  onSelectTool,
  sourceLabel,
  uiMode = 'default',
}: SmartFileDetectorProps) {
  const [dragging, setDragging] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const detected = useMemo(() => {
    return files.map((file) => {
      const mimeType = resolveFileMimeType(file.name, file.type);
      const badge = getFileTypeBadge(mimeType, file.name);
      return { file, mimeType, badge };
    });
  }, [files]);

  const compatibleTools = useMemo(() => {
    if (detected.length === 0) return [];
    const hitCounts = new Map<string, { tool: UtilityTool; count: number }>();

    for (const item of detected) {
      for (const tool of getCompatibleTools(item.mimeType)) {
        const entry = hitCounts.get(tool.id);
        if (entry) entry.count += 1;
        else hitCounts.set(tool.id, { tool, count: 1 });
      }
    }

    return Array.from(hitCounts.values())
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        const aMulti = a.tool.inputs.some((i) => i.type === 'files') ? 1 : 0;
        const bMulti = b.tool.inputs.some((i) => i.type === 'files') ? 1 : 0;
        if (detected.length > 1 && bMulti !== aMulti) return bMulti - aMulti;
        return Number(Boolean(b.tool.popular)) - Number(Boolean(a.tool.popular));
      })
      .map((entry) => entry.tool);
  }, [detected]);

  const handleIncoming = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setPasteError(null);
    onFilesChange(Array.from(fileList));
  };

  const handlePaste = async () => {
    setPasteError(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        const collected: File[] = [];
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split('/')[1] || 'png';
            collected.push(new File([blob], `pasted-image.${ext}`, { type: imgType }));
            continue;
          }
          if (item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            const text = await blob.text();
            if (text.trim()) {
              collected.push(new File([text], 'pasted-note.txt', { type: 'text/plain' }));
            }
          }
        }
        if (collected.length > 0) {
          onFilesChange(collected);
          return;
        }
      }

      const text = await readTextFromClipboard();
      if (text.trim()) {
        onFilesChange([new File([text], 'pasted-note.txt', { type: 'text/plain' })]);
      } else {
        setPasteError('Clipboard is empty right now.');
      }
    } catch {
      setPasteError('Clipboard access was blocked. Use "Pick a file" instead.');
    }
  };

  const removeFile = (index: number) => {
    onFilesChange(files.filter((_, i) => i !== index));
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleIncoming(e.dataTransfer.files);
      }}
      className={`wb-card wb-card-featured home-dropzone overflow-hidden rounded-3xl transition-transform duration-150 ${
        dragging ? 'scale-[1.01] ring-4 ring-orange-400/40' : ''
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          handleIncoming(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="p-5">
        {/* Top row: rotated icon sticker + copy */}
        <div className="flex items-start gap-3.5">
          <div className="flex h-13 w-13 shrink-0 -rotate-3 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]">
            <Inbox className="h-6 w-6" strokeWidth={2.2} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-black tracking-tight wb-ink">
                {uiMode === 'professional' ? 'Import a file' : 'Toss it here'}
              </h2>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={() => onFilesChange([])}
                  className="wb-card-sm wb-press inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-bold wb-ink"
                >
                  <X className="h-3 w-3" /> Clear
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] font-medium leading-snug wb-muted">
              {uiMode === 'professional'
                ? 'Select a PDF, image, or document to get started'
                : "Toss a file in. We'll sort out the rest."}
            </p>
          </div>
        </div>

        {/* Source badge when shared from Android */}
        {sourceLabel && files.length > 0 && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-950 shadow-[1.5px_1.5px_0px_var(--wb-shadow)]">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {sourceLabel}
          </div>
        )}

        {/* Chunky file-type sticker chips (keycap feel in dark mode) */}
        {files.length === 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {FORMAT_STICKERS.map((sticker, idx) => (
              <span
                key={sticker.label}
                className={`inline-flex items-center rounded-lg border-[1.5px] px-2.5 py-0.5 text-[10.5px] font-black tracking-wide shadow-[1.5px_1.5px_0px_var(--wb-shadow)] dark:shadow-[2px_2px_0px_#060608] ${sticker.cls} ${
                  idx % 2 === 0 ? '-rotate-1' : 'rotate-1'
                }`}
              >
                {sticker.label}
              </span>
            ))}
          </div>
        )}

        {/* Detected File Cards */}
        {detected.length > 0 && (
          <div className="mt-4 space-y-2">
            {detected.map(({ file, mimeType, badge }, index) => {
              const BadgeIcon = badge.Icon;
              return (
                <div
                  key={`${file.name}-${file.size}-${index}`}
                  className="wb-surface-alt flex min-h-[54px] items-center gap-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3 py-2"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-[1.5px] ${badge.className}`}
                  >
                    <BadgeIcon className="h-4 w-4" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12.5px] font-bold wb-ink">{file.name}</span>
                      <span
                        className={`shrink-0 rounded-md border-[1.5px] px-1.5 py-0.5 text-[9px] font-black tracking-wide ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="truncate text-[11px] font-medium tabular-nums wb-muted">
                      {formatBytes(file.size)} · {mimeType}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    aria-label={`Remove ${file.name}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg wb-muted hover:wb-ink"
                  >
                    <X className="h-4 w-4" strokeWidth={2.2} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Action buttons row: solid dark Pick a file + Paste */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="wb-btn-dark wb-press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-extrabold"
          >
            <FolderOpen className="h-4 w-4" strokeWidth={2.3} />
            {files.length > 0 ? 'Add / swap file' : 'Pick a file'}
          </button>

          <button
            type="button"
            onClick={() => void handlePaste()}
            className="wb-card-sm wb-press inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-bold wb-ink"
          >
            <ClipboardPaste className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={2.3} />
            Paste
          </button>
        </div>

        {pasteError && (
          <p className="mt-2.5 text-[11.5px] font-semibold text-rose-600 dark:text-rose-400">
            {pasteError}
          </p>
        )}

        {/* Tiny green status dot */}
        <div className="mt-3.5 flex items-center gap-1.5 text-[11px] font-semibold wb-muted">
          <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/25" />
          <span>Stays on this phone</span>
        </div>
      </div>

      {/* Compatible Tools Sticker Tray */}
      {detected.length > 0 && (
        <div className="wb-stripes border-t-[1.5px] border-[var(--wb-border)] p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider wb-ink tabular-nums">
              {compatibleTools.length} Matching Tools
            </h3>
            <span className="text-[11px] font-bold text-orange-600 dark:text-orange-400">
              Pre-loaded on tap
            </span>
          </div>

          {compatibleTools.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {compatibleTools.slice(0, 14).map((tool) => {
                const category = CATEGORY_MAP[tool.category];
                const Icon = getToolIcon(tool.icon);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onSelectTool(tool, files)}
                    className="wb-card-sm wb-press inline-flex min-h-[44px] items-center gap-2 rounded-xl pl-2 pr-3 text-left"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${category.iconBgClass}`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </span>
                    <span className="text-[12px] font-bold wb-ink">{tool.title}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orange-500" strokeWidth={2.3} />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs font-medium wb-muted">
              No exact match yet — try <strong className="wb-ink">Create ZIP Archive</strong>.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
