import { Star } from 'lucide-react';
import { TOOL_MAP } from '../registry/toolRegistry';
import type { UtilityTool } from '../types/tool';
import { ToolCard } from '../components/tools/ToolCard';

interface FavoritesViewProps {
  favoriteIds: string[];
  onOpenTool: (tool: UtilityTool) => void;
  onToggleFavorite: (toolId: string) => void;
  isFavorite: (toolId: string) => boolean;
}

export function FavoritesView({
  favoriteIds,
  onOpenTool,
  onToggleFavorite,
  isFavorite,
}: FavoritesViewProps) {
  const favoriteTools = favoriteIds
    .map((id) => TOOL_MAP.get(id))
    .filter((tool): tool is UtilityTool => Boolean(tool));

  return (
    <div className="animate-view-enter space-y-4">
      <div className="pt-1">
        <h1 className="text-2xl font-black tracking-tight wb-ink">Favorites</h1>
        <p className="text-[12px] font-medium wb-muted">Your everyday go-to tools</p>
      </div>

      {favoriteTools.length > 0 ? (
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
