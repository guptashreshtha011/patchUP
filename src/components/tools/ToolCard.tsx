import { Star, Wifi } from 'lucide-react';
import {
  getToolCapabilityBadge,
  useDeviceCapabilities,
} from '../../hooks/useDeviceCapabilities';
import { CATEGORY_MAP } from '../../registry/toolRegistry';
import type { UtilityTool } from '../../types/tool';
import { ToolIconBadge } from './ToolIconBadge';

interface ToolCardProps {
  tool: UtilityTool;
  isFavorite: boolean;
  variant?: 'row' | 'compact';
  /** Show category pill inside card (hidden when already filtered to a single category) */
  showCategoryBadge?: boolean;
  onOpen: (tool: UtilityTool) => void;
  onToggleFavorite: (toolId: string) => void;
}

export function ToolCard({
  tool,
  isFavorite,
  variant = 'row',
  showCategoryBadge = true,
  onOpen,
  onToggleFavorite,
}: ToolCardProps) {
  const category = CATEGORY_MAP[tool.category];
  const { capabilities } = useDeviceCapabilities();
  const capBadge = getToolCapabilityBadge(tool.id, capabilities);

  const capBadgeCls =
    capBadge?.kind === 'off'
      ? 'border-amber-600 bg-amber-300 text-zinc-950'
      : capBadge?.kind === 'warn'
        ? 'border-orange-500 bg-orange-200 text-orange-950'
        : 'border-[var(--wb-border)] bg-[var(--wb-surface-alt)] wb-muted';

  if (variant === 'compact') {
    return (
      <div className="wb-card wb-press relative flex h-full flex-col rounded-2xl p-3">
        <button
          type="button"
          onClick={() => onToggleFavorite(tool.id)}
          aria-label={
            isFavorite ? `Remove ${tool.title} from favorites` : `Add ${tool.title} to favorites`
          }
          className={`absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-xl transition active:scale-90 ${
            isFavorite ? 'text-orange-500' : 'wb-muted hover:wb-ink'
          }`}
        >
          <Star className="h-4 w-4" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2.2} />
        </button>

        <button
          type="button"
          onClick={() => onOpen(tool)}
          className="flex flex-1 flex-col items-start text-left"
        >
          <ToolIconBadge icon={tool.icon} category={tool.category} size="md" />

          <h3 className="mt-3 line-clamp-2 pr-4 text-[13px] font-bold leading-tight tracking-tight wb-ink">
            {tool.title}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug wb-muted">
            {tool.description}
          </p>

          {(showCategoryBadge || capBadge || tool.requiresInternet) && (
            <div className="mt-auto flex flex-wrap gap-1 pt-2">
              {showCategoryBadge && (
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${category.badgeClass}`}
                >
                  {category.label}
                </span>
              )}
              {tool.requiresInternet && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/70 bg-sky-100 px-2 py-0.5 text-[9.5px] font-black text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                  <Wifi className="h-2.5 w-2.5" strokeWidth={2.5} />
                  Online
                </span>
              )}
              {capBadge && (
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[9.5px] font-black ${capBadgeCls}`}
                >
                  {capBadge.label}
                </span>
              )}
            </div>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="wb-card-sm wb-press flex min-h-[64px] items-center gap-2 rounded-2xl p-2.5 pl-3">
      <button
        type="button"
        onClick={() => onOpen(tool)}
        className="flex min-w-0 flex-1 items-center gap-3 py-0.5 text-left"
      >
        <ToolIconBadge icon={tool.icon} category={tool.category} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13.5px] font-bold tracking-tight wb-ink">
              {tool.title}
            </h3>
            {tool.requiresInternet && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-500/70 bg-sky-100 px-1.5 py-0.5 text-[9px] font-black text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                <Wifi className="h-2.5 w-2.5" strokeWidth={2.5} />
                Online
              </span>
            )}
            {showCategoryBadge && (
              <span
                className={`hidden shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold sm:inline-flex ${category.badgeClass}`}
              >
                {category.label}
              </span>
            )}
          </div>
          <p className="mt-0.5 line-clamp-1 text-[11.5px] font-medium wb-muted">
            {tool.description}
          </p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onToggleFavorite(tool.id)}
        aria-label={
          isFavorite ? `Remove ${tool.title} from favorites` : `Add ${tool.title} to favorites`
        }
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition active:scale-90 ${
          isFavorite ? 'text-orange-500' : 'wb-muted hover:wb-ink'
        }`}
      >
        <Star className="h-4.5 w-4.5" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2.2} />
      </button>
    </div>
  );
}
