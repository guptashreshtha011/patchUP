import { useState } from 'react';
import { Clock, Paperclip, Star, Trash2 } from 'lucide-react';
import type { UiMode } from '../hooks/useUiMode';
import { TOOL_MAP } from '../registry/toolRegistry';
import type { UtilityTool } from '../types/tool';
import { ToolCard } from '../components/tools/ToolCard';

interface RecentsViewProps {
  recentIds: string[];
  favoriteIds: string[];
  initialSubTab?: 'recent' | 'favorites';
  uiMode?: UiMode;
  onClearRecents: () => void;
  onOpenTool: (tool: UtilityTool) => void;
  onToggleFavorite: (toolId: string) => void;
  isFavorite: (toolId: string) => boolean;
}

export function RecentsView({
  recentIds,
  favoriteIds,
  initialSubTab = 'recent',
  uiMode = 'default',
  onClearRecents,
  onOpenTool,
  onToggleFavorite,
  isFavorite,
}: RecentsViewProps) {
  const [subTab, setSubTab] = useState<'recent' | 'favorites'>(initialSubTab);

  const recentTools = recentIds
    .map((id) => TOOL_MAP.get(id))
    .filter((tool): tool is UtilityTool => Boolean(tool));

  const favoriteTools = favoriteIds
    .map((id) => TOOL_MAP.get(id))
    .filter((tool): tool is UtilityTool => Boolean(tool));

  return (
    <div className="animate-view-enter space-y-4">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-2xl font-black tracking-tight wb-ink">
            {subTab === 'recent' ? 'Recent' : 'Favorites'}
          </h1>
          <p className="text-[12px] font-medium wb-muted">
            {subTab === 'recent' ? 'Tools you opened recently' : 'Your starred go-to tools'}
          </p>
        </div>
        {subTab === 'recent' && recentTools.length > 0 && (
          <button
            type="button"
            onClick={onClearRecents}
            className="wb-card-sm wb-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-rose-600 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={2.2} />
            Clear
          </button>
        )}
      </div>

      {/* Sub-tabs: Recent | Favorites */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1 shadow-[2px_2px_0px_var(--wb-shadow)]">
        <button
          type="button"
          onClick={() => setSubTab('recent')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
            subTab === 'recent'
              ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
              : 'wb-muted'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Recent</span>
          <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums">
            {recentTools.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('favorites')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
            subTab === 'favorites'
              ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
              : 'wb-muted'
          }`}
        >
          <Star className="h-3.5 w-3.5" />
          <span>Favorites</span>
          <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums">
            {favoriteTools.length}
          </span>
        </button>
      </div>

      {subTab === 'recent' ? (
        recentTools.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {recentTools.map((tool) => (
              <ToolCard
                key={tool.id}
                tool={tool}
                isFavorite={isFavorite(tool.id)}
                onOpen={onOpenTool}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        ) : (
          <div className="wb-card wb-stripes rounded-3xl px-6 py-14 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 -rotate-6 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
              <Paperclip className="h-6 w-6" strokeWidth={2.3} />
            </div>
            <h2 className="text-[16px] font-black wb-ink">
              {uiMode === 'professional' ? 'No recent files' : 'Nothing on the bench yet.'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-xs text-[12.5px] font-medium leading-relaxed wb-muted">
              {uiMode === 'professional'
                ? 'Files you open or edit will appear here.'
                : 'Tools you open will park right here so you can jump back in.'}
            </p>
          </div>
        )
      ) : favoriteTools.length > 0 ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {favoriteTools.map((tool) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              isFavorite={isFavorite(tool.id)}
              onOpen={onOpenTool}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      ) : (
        <div className="wb-card rounded-3xl px-6 py-14 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 rotate-6 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
            <Star className="h-6 w-6" strokeWidth={2.3} />
          </div>
          <h2 className="text-[16px] font-black wb-ink">Pin your go-tos.</h2>
          <p className="mx-auto mt-1.5 max-w-xs text-[12.5px] font-medium leading-relaxed wb-muted">
            Tap the star on any tool to stick it right here.
          </p>
        </div>
      )}
    </div>
  );
}
