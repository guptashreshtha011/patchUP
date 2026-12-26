import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  File as FileIcon,
  Loader2,
  Play,
  Share2,
  ShieldCheck,
  Wifi,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  assertValidOutputFile,
  copyTextToClipboard,
  saveOutputFile,
  saveTextFile,
  shareToolOutput,
} from '../lib/native';
import { getToolIcon } from '../lib/toolIcons';
import { CATEGORY_MAP } from '../registry/toolRegistry';
import { friendlyError } from '../utils/friendlyError';
import { OutputPreviewModal } from './OutputPreviewModal';
import type {
  ToolContext,
  ToolInputField,
  ToolInputValue,
  ToolInputValues,
  ToolResult,
  UtilityTool,
} from '../types/tool';

class CustomToolErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 p-6 text-center text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          Failed to render interactive tool component. Please re-open it.
        </div>
      );
    }
    return this.props.children;
  }
}

interface ToolRendererProps {
  tool: UtilityTool;
  initialFiles?: File[];
  isFavorite: boolean;
  onBack: () => void;
  onToggleFavorite: (toolId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDefaultValues(inputs: ToolInputField[], initialFiles?: File[]): ToolInputValues {
  const defaults: ToolInputValues = {};
  let preloadedUsed = false;

  for (const field of inputs) {
    switch (field.type) {
      case 'file':
        if (!preloadedUsed && initialFiles && initialFiles.length > 0) {
          defaults[field.id] = initialFiles[0];
          preloadedUsed = true;
        } else {
          defaults[field.id] = null;
        }
        break;
      case 'files':
        if (!preloadedUsed && initialFiles && initialFiles.length > 0) {
          defaults[field.id] = field.maxFiles
            ? initialFiles.slice(0, field.maxFiles)
            : [...initialFiles];
          preloadedUsed = true;
        } else {
          defaults[field.id] = [];
        }
        break;
      case 'text':
      case 'textarea':
        defaults[field.id] = field.defaultValue ?? '';
        break;
      case 'number':
        defaults[field.id] = field.defaultValue ?? '';
        break;
      case 'slider':
      case 'select':
      case 'toggle':
      case 'color':
        defaults[field.id] = field.defaultValue;
        break;
    }
  }
  return defaults;
}

function buildContext(
  values: ToolInputValues,
  onProgress: (percent: number, message?: string) => void
): ToolContext {
  return {
    values,
    getString: (id, fallback = '') => {
      const value = values[id];
      return typeof value === 'string' ? value : value != null ? String(value) : fallback;
    },
    getNumber: (id, fallback = 0) => {
      const value = values[id];
      if (typeof value === 'number' && !Number.isNaN(value)) return value;
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (!Number.isNaN(parsed)) return parsed;
      }
      return fallback;
    },
    getBoolean: (id, fallback = false) => {
      const value = values[id];
      return typeof value === 'boolean' ? value : fallback;
    },
    getFile: (id) => {
      const value = values[id];
      return value instanceof File ? value : null;
    },
    getFiles: (id) => {
      const value = values[id];
      return Array.isArray(value) ? value.filter((item): item is File => item instanceof File) : [];
    },
    onProgress,
  };
}

function revokePreviewUrl(result: ToolResult | null): void {
  const url = result?.file?.previewUrl;
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function ToolRenderer({
  tool,
  initialFiles,
  isFavorite,
  onBack,
  onToggleFavorite,
}: ToolRendererProps) {
  const category = CATEGORY_MAP[tool.category];
  const Icon = getToolIcon(tool.icon);

  const [values, setValues] = useState<ToolInputValues>(() =>
    getDefaultValues(tool.inputs, initialFiles)
  );
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [actionFeedback, setActionFeedback] = useState<'copied' | 'saved' | 'shared' | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [dragFieldId, setDragFieldId] = useState<string | null>(null);

  const resultRef = useRef<ToolResult | null>(null);
  const outputRef = useRef<HTMLElement | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const LazyCustomComponent = useMemo(() => {
    return tool.customComponent ? lazy(tool.customComponent) : null;
  }, [tool.customComponent]);

  useEffect(() => {
    revokePreviewUrl(resultRef.current);
    resultRef.current = null;
    setValues(getDefaultValues(tool.inputs, initialFiles));
    setResult(null);
    setError(null);
    setProgressText(null);
    setActionFeedback(null);
    setToast(null);
    setPreviewOpen(false);
  }, [tool, initialFiles]);

  useEffect(() => {
    return () => {
      revokePreviewUrl(resultRef.current);
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), kind === 'error' ? 4200 : 3200);
  }, []);

  const showFeedback = useCallback((kind: 'copied' | 'saved' | 'shared') => {
    setActionFeedback(kind);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => setActionFeedback(null), 1800);
  }, []);

  const handleSetResult = useCallback(
    (nextResult: ToolResult) => {
      try {
        if (nextResult.file) {
          assertValidOutputFile(nextResult.file);
        }
      } catch (err) {
        const msg = friendlyError(err, 'This output couldn’t be created. Try again with a different file.');
        setError(msg);
        showToast('error', msg);
        return;
      }

      revokePreviewUrl(resultRef.current);
      resultRef.current = nextResult;
      setResult(nextResult);
      setActionFeedback(null);
      setError(null);
      window.setTimeout(() => {
        outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    },
    [showToast]
  );

  const updateValue = useCallback((id: string, nextValue: ToolInputValue) => {
    setValues((prev) => ({ ...prev, [id]: nextValue }));
    setError(null);
  }, []);

  const missingRequired = useMemo(() => {
    return tool.inputs.some((field) => {
      if (!field.required) return false;
      const val = values[field.id];
      if (field.type === 'file') return !(val instanceof File);
      if (field.type === 'files') return !Array.isArray(val) || val.length === 0;
      if (field.type === 'text' || field.type === 'textarea') {
        return typeof val !== 'string' || val.trim().length === 0;
      }
      if (field.type === 'number') {
        return val === '' || val === null || val === undefined;
      }
      return false;
    });
  }, [tool.inputs, values]);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setProgressText('Loading module...');

    try {
      const processor = await tool.loadProcessor();
      setProgressText('Working offline...');
      const ctx = buildContext(values, (percent, message) => {
        setProgressText(message ? `${message} (${Math.round(percent)}%)` : `${Math.round(percent)}%`);
      });
      const nextResult = await processor(ctx);
      handleSetResult(nextResult);
    } catch (err) {
      setError(friendlyError(err, 'Something went wrong. Please try again.'));
    } finally {
      setRunning(false);
      setProgressText(null);
    }
  };

  const handleCopy = async () => {
    const payload = result?.text ?? result?.file?.name;
    if (!payload) return;
    try {
      await copyTextToClipboard(payload);
      showFeedback('copied');
      showToast('success', 'Copied to clipboard');
    } catch (err) {
      const msg = friendlyError(err, 'Couldn’t copy to your clipboard. Try again.');
      setError(msg);
      showToast('error', msg);
    }
  };

  const handleSave = async () => {
    if (!result) return;
    try {
      if (result.file) {
        const saved = await saveOutputFile(result.file);
        showFeedback('saved');
        showToast('success', `Saved to ${saved.location}`);
      } else if (result.text) {
        const saved = await saveTextFile(result.filename ?? `${tool.id}-output.txt`, result.text);
        showFeedback('saved');
        showToast('success', `Saved to ${saved.location}`);
      }
    } catch (err) {
      const msg = friendlyError(err, 'Couldn’t save this file. Check your free storage and try again.');
      setError(msg);
      showToast('error', msg);
    }
  };

  const handleShare = async () => {
    if (!result) return;
    try {
      const outcome = await shareToolOutput({
        title: tool.title,
        text: result.text,
        file: result.file,
      });
      showFeedback(outcome === 'copied' ? 'copied' : outcome === 'downloaded' ? 'saved' : 'shared');
      showToast(
        'success',
        outcome === 'copied'
          ? 'Copied to clipboard'
          : outcome === 'downloaded'
            ? 'Downloaded file to share'
            : 'Opened share sheet'
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const msg = friendlyError(err, 'Couldn’t open the share menu right now.');
      setError(msg);
      showToast('error', msg);
    }
  };

  const handleFilesSelected = (field: ToolInputField, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (field.type === 'file') {
      updateValue(field.id, fileList[0]);
      return;
    }
    if (field.type === 'files') {
      const existing = Array.isArray(values[field.id]) ? (values[field.id] as File[]) : [];
      const merged = [...existing, ...Array.from(fileList)];
      updateValue(field.id, field.maxFiles ? merged.slice(0, field.maxFiles) : merged);
    }
  };

  return (
    <div className={`animate-view-enter space-y-4 ${LazyCustomComponent ? '' : 'pb-24'}`}>
      {/* Tool App Bar */}
      <div className="flex items-start gap-3 pt-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="wb-card-sm wb-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl wb-ink"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2.3} />
        </button>

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-[18px] font-black tracking-tight wb-ink">{tool.title}</h1>
            {tool.requiresInternet ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border-[1.5px] border-sky-500/70 bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                <Wifi className="h-3 w-3" strokeWidth={2.4} />
                Online
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border-[1.5px] border-[var(--wb-border)] bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                <ShieldCheck className="h-3 w-3" strokeWidth={2.4} />
                Offline
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] font-medium leading-relaxed wb-muted">
            {tool.description}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(tool.id)}
          aria-label={
            isFavorite ? `Remove ${tool.title} from favorites` : `Add ${tool.title} to favorites`
          }
          className={`wb-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] shadow-[2px_2px_0px_var(--wb-shadow)] ${
            isFavorite ? 'bg-amber-300 text-zinc-950' : 'wb-surface wb-muted'
          }`}
        >
          <Star className="h-4.5 w-4.5" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2.2} />
        </button>
      </div>

      {/* Custom Interactive Component OR Schema Form */}
      {LazyCustomComponent ? (
        <section className="wb-card rounded-3xl p-4 sm:p-5">
          <CustomToolErrorBoundary>
            <Suspense
              fallback={
                <div className="flex min-h-48 items-center justify-center gap-2.5 text-xs font-bold wb-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                  Loading interactive tool...
                </div>
              }
            >
              <LazyCustomComponent
                tool={tool}
                initialFiles={initialFiles}
                onResult={handleSetResult}
              />
            </Suspense>
          </CustomToolErrorBoundary>
        </section>
      ) : (
        <section className="wb-card space-y-4 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center gap-2.5 border-b-[1.5px] border-dashed border-[var(--wb-border)] pb-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${category.iconBgClass}`}
            >
              <Icon className="h-4.5 w-4.5" strokeWidth={2.2} />
            </div>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider wb-ink">
                Setup
              </span>
              <div className="flex items-center gap-1.5">
                {initialFiles && initialFiles.length > 0 && (
                  <span className="rounded-full border-[1.5px] border-[var(--wb-border)] bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                    {initialFiles.length === 1
                      ? 'File loaded'
                      : `${initialFiles.length} loaded`}
                  </span>
                )}
                <span
                  className={`rounded-full border-[1.5px] px-2 py-0.5 text-[10px] font-bold ${category.badgeClass}`}
                >
                  {category.label}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {tool.inputs.map((field) => {
              if (field.type === 'file' || field.type === 'files') {
                const selectedSingle =
                  field.type === 'file' && values[field.id] instanceof File
                    ? (values[field.id] as File)
                    : null;
                const selectedMulti =
                  field.type === 'files' && Array.isArray(values[field.id])
                    ? (values[field.id] as File[])
                    : [];
                const isDragging = dragFieldId === field.id;

                return (
                  <div key={field.id} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={`input-${field.id}`} className="text-[12.5px] font-bold wb-ink">
                        {field.label}
                        {field.required && <span className="ml-1 text-orange-500">*</span>}
                      </label>
                      {field.type === 'files' && field.maxFiles && (
                        <span className="text-[11px] font-semibold tabular-nums wb-muted">
                          {selectedMulti.length}/{field.maxFiles} files
                        </span>
                      )}
                    </div>

                    <label
                      htmlFor={`input-${field.id}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragFieldId(field.id);
                      }}
                      onDragLeave={() => setDragFieldId((cur) => (cur === field.id ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragFieldId(null);
                        handleFilesSelected(field, e.dataTransfer.files);
                      }}
                      className={`wb-stripes flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--wb-border)] px-4 py-6 text-center transition ${
                        isDragging ? 'bg-amber-200/50 dark:bg-orange-500/20' : 'wb-surface-alt'
                      }`}
                    >
                      <input
                        id={`input-${field.id}`}
                        type="file"
                        accept={field.accept}
                        multiple={field.type === 'files'}
                        className="sr-only"
                        onChange={(e) => {
                          handleFilesSelected(field, e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <div className="mb-2 flex h-11 w-11 -rotate-2 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]">
                        <Upload className="h-5 w-5" strokeWidth={2.2} />
                      </div>
                      <span className="text-[13px] font-extrabold wb-ink">
                        {field.type === 'files' ? 'Tap or drop files' : 'Tap or drop a file'}
                      </span>
                      {field.description && (
                        <span className="mt-1 max-w-xs text-[11px] font-medium wb-muted">
                          {field.description}
                        </span>
                      )}
                    </label>

                    {selectedSingle && (
                      <div className="wb-surface-alt flex min-h-[48px] items-center gap-2.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 py-2">
                        <FileIcon className="h-4 w-4 shrink-0 text-orange-500" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold wb-ink">{selectedSingle.name}</p>
                          <p className="text-[10.5px] font-medium tabular-nums wb-muted">
                            {formatBytes(selectedSingle.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateValue(field.id, null)}
                          aria-label="Remove file"
                          className="flex h-9 w-9 items-center justify-center rounded-lg wb-muted hover:wb-ink"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}

                    {selectedMulti.length > 0 && (
                      <ul className="space-y-1.5">
                        {selectedMulti.map((file, index) => (
                          <li
                            key={`${file.name}-${file.size}-${index}`}
                            className="wb-surface-alt flex min-h-[44px] items-center gap-2.5 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 py-1.5"
                          >
                            <FileIcon className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                            <span className="min-w-0 flex-1 truncate text-xs font-bold wb-ink">
                              {file.name}
                            </span>
                            <span className="shrink-0 text-[10.5px] font-medium tabular-nums wb-muted">
                              {formatBytes(file.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateValue(
                                  field.id,
                                  selectedMulti.filter((_, i) => i !== index)
                                )
                              }
                              aria-label={`Remove ${file.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg wb-muted hover:wb-ink"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              }

              if (field.type === 'text') {
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label htmlFor={`input-${field.id}`} className="block text-[12.5px] font-bold wb-ink">
                      {field.label}
                      {field.required && <span className="ml-1 text-orange-500">*</span>}
                    </label>
                    <input
                      id={`input-${field.id}`}
                      type="text"
                      value={typeof values[field.id] === 'string' ? (values[field.id] as string) : ''}
                      onChange={(e) => updateValue(field.id, e.target.value)}
                      placeholder={field.placeholder}
                      className="wb-surface-alt h-12 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3.5 text-sm font-medium wb-ink placeholder:wb-muted focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                    />
                    {field.description && (
                      <p className="text-[11px] font-medium wb-muted">{field.description}</p>
                    )}
                  </div>
                );
              }

              if (field.type === 'textarea') {
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label htmlFor={`input-${field.id}`} className="block text-[12.5px] font-bold wb-ink">
                      {field.label}
                      {field.required && <span className="ml-1 text-orange-500">*</span>}
                    </label>
                    <textarea
                      id={`input-${field.id}`}
                      rows={field.rows ?? 5}
                      value={typeof values[field.id] === 'string' ? (values[field.id] as string) : ''}
                      onChange={(e) => updateValue(field.id, e.target.value)}
                      placeholder={field.placeholder}
                      spellCheck={!field.monospace}
                      className={`wb-surface-alt w-full resize-y rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5 font-medium wb-ink placeholder:wb-muted focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 ${
                        field.monospace ? 'font-mono text-xs leading-relaxed' : 'text-sm'
                      }`}
                    />
                    {field.description && (
                      <p className="text-[11px] font-medium wb-muted">{field.description}</p>
                    )}
                  </div>
                );
              }

              if (field.type === 'number') {
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label htmlFor={`input-${field.id}`} className="block text-[12.5px] font-bold wb-ink">
                      {field.label}
                      {field.required && <span className="ml-1 text-orange-500">*</span>}
                    </label>
                    <div className="relative">
                      <input
                        id={`input-${field.id}`}
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={
                          typeof values[field.id] === 'number' || typeof values[field.id] === 'string'
                            ? (values[field.id] as number | string)
                            : ''
                        }
                        onChange={(e) =>
                          updateValue(
                            field.id,
                            e.target.value === '' ? '' : Number(e.target.value)
                          )
                        }
                        placeholder={field.placeholder}
                        className={`wb-surface-alt h-12 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3.5 text-sm font-bold tabular-nums wb-ink placeholder:wb-muted focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 ${
                          field.unit ? 'pr-14' : ''
                        }`}
                      />
                      {field.unit && (
                        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-bold wb-muted">
                          {field.unit}
                        </span>
                      )}
                    </div>
                    {field.description && (
                      <p className="text-[11px] font-medium wb-muted">{field.description}</p>
                    )}
                  </div>
                );
              }

              if (field.type === 'slider') {
                const numericValue =
                  typeof values[field.id] === 'number'
                    ? (values[field.id] as number)
                    : field.defaultValue;
                const percent =
                  field.max > field.min
                    ? ((numericValue - field.min) / (field.max - field.min)) * 100
                    : 0;

                return (
                  <div
                    key={field.id}
                    className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`input-${field.id}`} className="text-[12.5px] font-bold wb-ink">
                        {field.label}
                      </label>
                      <span className="rounded-lg border-[1.5px] border-[var(--wb-border)] bg-amber-300 px-2.5 py-0.5 font-mono text-xs font-black tabular-nums text-zinc-950">
                        {numericValue}
                        {field.unit ?? ''}
                      </span>
                    </div>
                    <input
                      id={`input-${field.id}`}
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step ?? 1}
                      value={numericValue}
                      onChange={(e) => updateValue(field.id, Number(e.target.value))}
                      style={{
                        background: `linear-gradient(to right, #f97316 0%, #f59e0b ${percent}%, var(--wb-surface) ${percent}%)`,
                        ['--slider-pct' as string]: `${percent}%`,
                      }}
                      className="wb-slider w-full cursor-pointer"
                    />
                  </div>
                );
              }

              if (field.type === 'select') {
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label htmlFor={`input-${field.id}`} className="block text-[12.5px] font-bold wb-ink">
                      {field.label}
                    </label>
                    <div className="relative">
                      <select
                        id={`input-${field.id}`}
                        value={
                          typeof values[field.id] === 'string'
                            ? (values[field.id] as string)
                            : field.defaultValue
                        }
                        onChange={(e) => updateValue(field.id, e.target.value)}
                        className="wb-surface-alt h-12 w-full appearance-none rounded-xl border-[1.5px] border-[var(--wb-border)] pl-3.5 pr-10 text-sm font-bold wb-ink focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                      >
                        {field.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 wb-ink" />
                    </div>
                  </div>
                );
              }

              if (field.type === 'color') {
                const colorVal =
                  typeof values[field.id] === 'string'
                    ? (values[field.id] as string)
                    : field.defaultValue;
                return (
                  <div
                    key={field.id}
                    className="wb-surface-alt flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2"
                  >
                    <label htmlFor={`input-${field.id}`} className="text-[12.5px] font-bold wb-ink">
                      {field.label}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold tabular-nums wb-muted">
                        {colorVal.toUpperCase()}
                      </span>
                      <input
                        id={`input-${field.id}`}
                        type="color"
                        value={colorVal}
                        onChange={(e) => updateValue(field.id, e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded-lg border-[1.5px] border-[var(--wb-border)] bg-transparent"
                      />
                    </div>
                  </div>
                );
              }

              if (field.type === 'toggle') {
                const checked = Boolean(values[field.id]);
                return (
                  <div
                    key={field.id}
                    className="wb-surface-alt flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <label
                        htmlFor={`input-${field.id}`}
                        className="block cursor-pointer text-[12.5px] font-bold wb-ink"
                      >
                        {field.label}
                      </label>
                      {field.description && (
                        <p className="mt-0.5 text-[11px] font-medium wb-muted">
                          {field.description}
                        </p>
                      )}
                    </div>
                    <button
                      id={`input-${field.id}`}
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      onClick={() => updateValue(field.id, !checked)}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-[1.5px] border-[var(--wb-border)] transition-colors ${
                        checked ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-white transition-transform ${
                          checked ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                );
              }

              return null;
            })}
          </div>

          {error && (
            <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
              {error}
            </div>
          )}
        </section>
      )}

      {/* Tactile Output Card */}
      {result && (
        <section
          ref={outputRef}
          className="animate-view-enter wb-card space-y-4 rounded-3xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex rounded-lg border-[1.5px] border-[var(--wb-border)] bg-emerald-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-950">
              Result
            </h2>
            {actionFeedback && (
              <span className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--wb-border)] bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-black text-zinc-950">
                <Check className="h-3 w-3" strokeWidth={2.6} />
                {actionFeedback === 'copied'
                  ? 'Copied!'
                  : actionFeedback === 'saved'
                    ? 'Saved!'
                    : 'Shared!'}
              </span>
            )}
          </div>

          {result.meta && result.meta.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {result.meta.map((item) => (
                <div
                  key={item.label}
                  className="wb-surface-alt rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 py-2"
                >
                  <div className="truncate text-[13.5px] font-black tabular-nums wb-ink">
                    {item.value}
                  </div>
                  <div className="text-[10px] font-bold wb-muted">{item.label}</div>
                </div>
              ))}
            </div>
          )}

          {result.html && (
            <div
              className="wb-surface-alt max-h-96 overflow-auto rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4"
              dangerouslySetInnerHTML={{ __html: result.html }}
            />
          )}

          {result.file?.previewUrl && result.file.mimeType.startsWith('image/') && (
            <div
              className="overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)]"
              style={{
                backgroundImage: 'repeating-conic-gradient(#d6d3d1 0% 25%, #f5f5f4 0% 50%)',
                backgroundSize: '18px 18px',
              }}
            >
              <img
                src={result.file.previewUrl}
                alt={result.file.name}
                className="mx-auto max-h-72 object-contain"
              />
            </div>
          )}

          {result.file && !result.file.mimeType.startsWith('image/') && (
            <div className="wb-surface-alt flex items-center gap-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950">
                <FileIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold wb-ink">{result.file.name}</p>
                <p className="text-xs font-medium tabular-nums wb-muted">
                  {result.file.mimeType} · {formatBytes(result.file.data.size)}
                </p>
              </div>
            </div>
          )}

          {result.text && !result.html && (
            <pre className="wb-surface-alt max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3.5 font-mono text-xs font-medium leading-relaxed wb-ink">
              {result.text}
            </pre>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="wb-btn-dark wb-press flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold"
            >
              <Eye className="h-4 w-4" strokeWidth={2.3} />
              View
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              className="wb-btn-accent wb-press flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-black"
            >
              <Download className="h-4 w-4" strokeWidth={2.4} />
              Save
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              className="wb-card-sm wb-press flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
            >
              <Share2 className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={2.2} />
              Share
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!result.text && !result.file}
              className="wb-card-sm wb-press flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink disabled:opacity-40"
            >
              {actionFeedback === 'copied' ? (
                <Check className="h-4 w-4 text-emerald-600" strokeWidth={2.5} />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={2.2} />
              )}
              Copy
            </button>
          </div>
        </section>
      )}

      {/* Full In-App Preview Modal (PDF via local pdf.js, Image, Audio, Text) */}
      <OutputPreviewModal
        open={previewOpen}
        title={tool.title}
        result={result}
        onClose={() => setPreviewOpen(false)}
        onCopy={() => void handleCopy()}
        onSave={() => void handleSave()}
        onShare={() => void handleShare()}
      />

      {/* Crisp Toast / Snackbar feedback with quick Open Preview button */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 top-20 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5 text-left text-xs font-extrabold shadow-[3px_3px_0px_var(--wb-shadow)] ${
            toast.kind === 'error'
              ? 'bg-rose-200 text-rose-950'
              : 'bg-emerald-200 text-emerald-950'
          }`}
        >
          <span className="min-w-0 flex-1 break-words">{toast.message}</span>
          {toast.kind === 'success' && result && toast.message.startsWith('Saved to ') && (
            <button
              type="button"
              onClick={() => {
                setToast(null);
                setPreviewOpen(true);
              }}
              className="shrink-0 rounded-lg border-[1.5px] border-emerald-900 bg-white px-2.5 py-1 text-[11px] font-black text-emerald-950"
            >
              Open Preview
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="shrink-0 p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sticky Bottom "Run it" Action Bar */}
      {!LazyCustomComponent && (
        <div className="bottom-action-offset safe-px pointer-events-none fixed inset-x-0 z-30">
          <div className="pointer-events-auto mx-auto max-w-3xl">
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running || missingRequired}
              className="wb-btn-accent wb-press flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-black tracking-tight disabled:cursor-not-allowed disabled:bg-[var(--wb-surface-alt)] disabled:text-[var(--wb-muted)] disabled:shadow-none"
            >
              {running ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{progressText ?? 'Working...'}</span>
                </>
              ) : (
                <>
                  <Play className="h-4.5 w-4.5" fill="currentColor" />
                  <span>{tool.actionLabel ?? 'Run it'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
