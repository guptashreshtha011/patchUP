import { useState } from 'react';
import {
  Check,
  CopyPlus,
  FilePlus2,
  Pencil,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

export interface DraftListItem {
  id: string;
  title: string;
  updatedAt: number;
  summary: string;
}

export interface TemplateOption {
  id: string;
  label: string;
  description: string;
}

interface OfficeDraftsScreenProps {
  toolLabel: string;
  accentIcon: 'doc' | 'sheet';
  accept: string;
  templates: TemplateOption[];
  drafts: DraftListItem[];
  onCreateBlank: () => void;
  onSelectTemplate: (templateId: string) => void;
  onImportFile: (file: File) => void;
  onOpenDraft: (id: string) => void;
  onRenameDraft: (id: string, newTitle: string) => void;
  onDuplicateDraft: (id: string) => void;
  onShareDraft: (id: string) => void;
  onDeleteDraft: (id: string) => void;
  busy?: boolean;
  error?: string | null;
}

export function OfficeDraftsScreen({
  toolLabel,
  accept,
  templates,
  drafts,
  onCreateBlank,
  onSelectTemplate,
  onImportFile,
  onOpenDraft,
  onRenameDraft,
  onDuplicateDraft,
  onShareDraft,
  onDeleteDraft,
  busy = false,
  error = null,
}: OfficeDraftsScreenProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="space-y-4 pb-6">
      {error && (
        <div
          role="alert"
          className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Primary Actions: New Blank + Import from Phone */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={onCreateBlank}
          className="wb-btn-accent wb-press flex h-12 items-center justify-center gap-2 rounded-2xl text-xs font-black disabled:opacity-50"
        >
          <FilePlus2 className="h-4.5 w-4.5" />
          New Blank {toolLabel}
        </button>

        <label className="wb-card-sm wb-press flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl text-xs font-extrabold wb-ink">
          <Upload className="h-4 w-4 text-orange-500" />
          Import from Phone
          <input
            type="file"
            accept={accept}
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Starter Templates */}
      <div className="space-y-2">
        <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
          Quick Templates
        </h2>
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={busy}
              onClick={() => onSelectTemplate(tpl.id)}
              className="wb-card-sm wb-press min-w-[140px] shrink-0 rounded-2xl p-3 text-left"
            >
              <div className="text-xs font-black wb-ink">{tpl.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[10.5px] font-medium wb-muted">
                {tpl.description}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Recent Files / Drafts */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
            Saved on Phone ({drafts.length})
          </h2>
          <span className="text-[10.5px] font-bold wb-muted">Auto-saved locally</span>
        </div>

        {drafts.length === 0 ? (
          <div className="wb-card wb-stripes rounded-3xl px-5 py-10 text-center">
            <p className="text-sm font-black wb-ink">No saved files yet</p>
            <p className="mt-1 text-xs font-medium wb-muted">
              Start a blank file, pick a template, or import one from your phone.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {drafts.map((d) => {
              const isRenaming = renamingId === d.id;
              const isConfirmingDel = confirmDeleteId === d.id;

              return (
                <div
                  key={d.id}
                  className="wb-card-sm rounded-2xl p-3"
                >
                  {isRenaming ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        autoFocus
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && renameValue.trim()) {
                            onRenameDraft(d.id, renameValue.trim());
                            setRenamingId(null);
                          }
                        }}
                        className="wb-surface-alt h-9 min-w-0 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-bold wb-ink outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (renameValue.trim()) {
                            onRenameDraft(d.id, renameValue.trim());
                          }
                          setRenamingId(null);
                        }}
                        className="wb-btn-accent flex h-9 w-9 items-center justify-center rounded-xl"
                        aria-label="Save name"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="wb-surface-alt flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--wb-border)] wb-ink"
                        aria-label="Cancel rename"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenDraft(d.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-[13.5px] font-black wb-ink">
                          {d.title}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium wb-muted">
                          {d.summary} · {new Date(d.updatedAt).toLocaleDateString()}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(d.id);
                            setRenameValue(d.title);
                            setConfirmDeleteId(null);
                          }}
                          aria-label="Rename"
                          className="wb-surface-alt flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--wb-border)] wb-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateDraft(d.id)}
                          aria-label="Duplicate"
                          className="wb-surface-alt flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--wb-border)] wb-ink"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onShareDraft(d.id)}
                          aria-label="Share"
                          className="wb-surface-alt flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--wb-border)] text-blue-500"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                        {isConfirmingDel ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteDraft(d.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg border border-rose-700 bg-rose-600 px-2 py-1 text-[10px] font-black text-white"
                          >
                            Delete?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(d.id)}
                            aria-label="Delete"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/60 bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
