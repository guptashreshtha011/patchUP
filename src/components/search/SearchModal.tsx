import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { pushBackHandler } from '../../lib/backButtonStack';
import {
  getToolsByCategory,
  searchTools,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
} from '../../registry/toolRegistry';
import type { ToolCategoryId, UtilityTool } from '../../types/tool';
import { ToolCard } from '../tools/ToolCard';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTool: (tool: UtilityTool) => void;
  isFavorite: (toolId: string) => boolean;
  onToggleFavorite: (toolId: string) => void;
}

export function SearchModal({
  open,
  onClose,
  onSelectTool,
  isFavorite,
  onToggleFavorite,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ToolCategoryId | 'all'>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const popBack = pushBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      popBack();
    };
  }, [open, onClose]);

  const results = useMemo(() => searchTools(query, category), [query, category]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global tool search"
      className="animate-modal-fade wb-bg fixed inset-0 z-50 flex flex-col pt-safe pb-safe"
    >
      <div className="animate-modal-sheet flex min-h-0 flex-1 flex-col">
        <div className="safe-px border-b-[1.5px] border-[var(--wb-border)] py-3.5">
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="wb-card-sm wb-press flex h-12 w-11 shrink-0 items-center justify-center rounded-full wb-ink"
            >
              <ArrowLeft className="h-4.5 w-4.5" strokeWidth={2.4} />
            </button>
            <div className="wb-card-sm flex h-12 flex-1 items-center gap-2.5 rounded-full px-4">
              <Search className="h-4.5 w-4.5 shrink-0 text-orange-500" strokeWidth={2.4} />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Find any of ${TOOL_REGISTRY.length} tools...`}
                className="w-full bg-transparent text-sm font-medium wb-ink placeholder:wb-muted focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="flex h-8 w-8 items-center justify-center rounded-full wb-muted hover:wb-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="wb-card-sm wb-press flex h-12 shrink-0 items-center justify-center rounded-full px-4 text-sm font-bold wb-ink"
            >
              Done
            </button>
          </div>

          <div className="no-scrollbar mx-auto mt-3 flex max-w-2xl gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`min-h-[38px] shrink-0 rounded-full border-[1.5px] px-3.5 text-xs font-bold tabular-nums transition active:scale-95 ${
                category === 'all'
                  ? 'border-[var(--wb-border)] bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                  : 'border-[var(--wb-border)] wb-surface wb-ink'
              }`}
            >
              All ({TOOL_REGISTRY.length})
            </button>
            {TOOL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`min-h-[38px] shrink-0 rounded-full border-[1.5px] px-3.5 text-xs font-bold tabular-nums transition active:scale-95 ${
                  category === cat.id
                    ? `${cat.badgeClass} shadow-[2px_2px_0px_var(--wb-shadow)]`
                    : 'border-[var(--wb-border)] wb-surface wb-ink'
                }`}
              >
                {cat.label} ({getToolsByCategory(cat.id).length})
              </button>
            ))}
          </div>
        </div>

        <div className="safe-px flex-1 overflow-y-auto py-4">
          <div className="mx-auto max-w-2xl space-y-2.5">
            {results.length > 0 ? (
              results.map((tool) => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  isFavorite={isFavorite(tool.id)}
                  onToggleFavorite={onToggleFavorite}
                  onOpen={(selected) => {
                    onSelectTool(selected);
                    onClose();
                  }}
                />
              ))
            ) : (
              <div className="wb-card wb-stripes rounded-2xl p-10 text-center">
                <p className="text-sm font-bold wb-ink">
                  Nothing matched &ldquo;{query}&rdquo;
                </p>
                <p className="mt-1 text-xs font-medium wb-muted">
                  Try &ldquo;pdf&rdquo;, &ldquo;qr&rdquo;, &ldquo;invoice&rdquo;, or &ldquo;resize&rdquo;.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
