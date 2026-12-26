import { useMemo } from 'react';
import { ArrowRight, Search, Star } from 'lucide-react';
import {
  CATEGORY_MAP,
  getToolsByCategory,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
} from '../registry/toolRegistry';
import type { ToolCategoryId, UtilityTool } from '../types/tool';
import { HeroIllustration } from '../components/tools/HeroIllustrations';
import { ToolCard } from '../components/tools/ToolCard';
import { CATEGORY_DUOTONE, ToolIconBadge } from '../components/tools/ToolIconBadge';
import {
  getToolCapabilityBadge,
  useDeviceCapabilities,
} from '../hooks/useDeviceCapabilities';

interface ToolsViewProps {
  selectedCategory: ToolCategoryId | 'all';
  onSelectCategory: (category: ToolCategoryId | 'all') => void;
  onOpenTool: (tool: UtilityTool) => void;
  onToggleFavorite: (toolId: string) => void;
  isFavorite: (toolId: string) => boolean;
  onOpenSearch?: () => void;
}

const FEATURED_BY_CATEGORY: Partial<Record<ToolCategoryId | 'all', string[]>> = {
  all: ['image-photo-editor', 'pdf-sign', 'sticker-studio'],
  pdf: ['pdf-sign', 'pdf-organizer', 'pdf-merge'],
  image: ['image-photo-editor', 'image-background-remover', 'image-passport-maker'],
  social: ['sticker-studio', 'meme-maker', 'icon-creator'],
  business: ['business-invoice-pdf'],
  security: ['password-generator'],
  media: ['audio-trimmer'],
  archive: ['zip-create'],
  drawing: ['quick-sketchpad'],
  calculators: ['nfc-studio', 'qr-scanner', 'qr-url'],
};

export function ToolsView({
  selectedCategory,
  onSelectCategory,
  onOpenTool,
  onToggleFavorite,
  isFavorite,
  onOpenSearch,
}: ToolsViewProps) {
  const tools = useMemo(() => getToolsByCategory(selectedCategory), [selectedCategory]);
  const showCategoryBadge = selectedCategory === 'all';
  const { capabilities } = useDeviceCapabilities();

  // Pick Hero tool + optional Featured Pair (2 cards) + remaining list
  const { heroTool, featuredPair, remainingTools } = useMemo(() => {
    if (tools.length === 0) {
      return { heroTool: null, featuredPair: [], remainingTools: [] };
    }

    const preferredIds = FEATURED_BY_CATEGORY[selectedCategory] ?? [];
    const picked: UtilityTool[] = [];

    for (const id of preferredIds) {
      const match = tools.find((t) => t.id === id);
      if (match && !picked.some((p) => p.id === match.id)) {
        picked.push(match);
      }
    }

    // Fill up to 3 featured items from popular tools or first tools in category
    if (picked.length < Math.min(3, tools.length)) {
      for (const t of tools) {
        if (picked.length >= 3) break;
        if (t.popular && !picked.some((p) => p.id === t.id)) {
          picked.push(t);
        }
      }
    }
    if (picked.length < Math.min(3, tools.length)) {
      for (const t of tools) {
        if (picked.length >= 3) break;
        if (!picked.some((p) => p.id === t.id)) {
          picked.push(t);
        }
      }
    }

    const hero = picked[0] ?? null;
    const pair = tools.length >= 4 ? picked.slice(1, 3) : [];
    const excludedIds = new Set<string>([...(hero ? [hero.id] : []), ...pair.map((p) => p.id)]);
    const rest = tools.filter((t) => !excludedIds.has(t.id));

    return { heroTool: hero, featuredPair: pair, remainingTools: rest };
  }, [tools, selectedCategory]);

  const heroPalette = heroTool ? CATEGORY_DUOTONE[heroTool.category] : null;
  const heroCapBadge = heroTool ? getToolCapabilityBadge(heroTool.id, capabilities) : null;

  return (
    <div className="animate-view-enter space-y-4">
      <div className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl font-black tracking-tight wb-ink">All Tools</h1>
          <p className="text-[12px] font-medium tabular-nums wb-muted">
            {tools.length} ready on this phone
          </p>
        </div>

        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search tools"
            className="wb-card-sm wb-press flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-bold wb-muted"
          >
            <Search className="h-3.5 w-3.5 text-[#FF5500]" strokeWidth={2.4} />
            <span>Search</span>
          </button>
        )}
      </div>

      {/* Sticky Horizontal Category Sticker Tabs */}
      <div
        style={{ backgroundColor: 'var(--wb-header-bg)' }}
        className="header-sticky-top sticky z-30 -mx-4 border-b-[1.5px] border-[var(--wb-border)] px-4 py-2.5 backdrop-blur-md"
      >
        <div className="no-scrollbar flex touch-pan-x gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`wb-press min-h-[40px] shrink-0 rounded-full border-[1.5px] border-[var(--wb-border)] px-3.5 text-[12px] font-bold tabular-nums ${
              selectedCategory === 'all'
                ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                : 'wb-surface wb-ink shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
            }`}
          >
            All ({TOOL_REGISTRY.length})
          </button>
          {TOOL_CATEGORIES.map((category) => {
            const count = getToolsByCategory(category.id).length;
            const active = selectedCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                data-active={active ? 'true' : undefined}
                onClick={() => onSelectCategory(category.id)}
                className={`wb-press min-h-[40px] shrink-0 rounded-full border-[1.5px] px-3.5 text-[12px] font-bold tabular-nums ${
                  active
                    ? `${category.badgeClass} shadow-[2px_2px_0px_var(--wb-shadow)]`
                    : 'border-[var(--wb-border)] wb-surface wb-ink shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                }`}
              >
                {category.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Featured Hero Card */}
      {heroTool && heroPalette && (
        <div className="wb-card relative overflow-hidden rounded-3xl">
          <button
            type="button"
            onClick={() => onToggleFavorite(heroTool.id)}
            aria-label={
              isFavorite(heroTool.id)
                ? `Remove ${heroTool.title} from favorites`
                : `Add ${heroTool.title} to favorites`
            }
            className={`absolute right-2.5 top-2.5 z-10 flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)]/90 backdrop-blur-sm transition active:scale-90 ${
              isFavorite(heroTool.id) ? 'text-orange-500' : 'wb-muted'
            }`}
          >
            <Star
              className="h-4 w-4"
              fill={isFavorite(heroTool.id) ? 'currentColor' : 'none'}
              strokeWidth={2.2}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenTool(heroTool)}
            className="wb-press block w-full text-left"
          >
            {/* Top half: Lightweight Inline SVG Miniature Preview */}
            <div
              style={{
                backgroundColor: 'var(--wb-surface-alt)',
                borderBottomColor: 'var(--wb-border)',
              }}
              className="wb-hero-illustration h-36 w-full overflow-hidden border-b-[1.5px] wb-ink sm:h-40"
            >
              <HeroIllustration toolId={heroTool.id} category={heroTool.category} />
            </div>

            {/* Bottom half: Duotone badge + Title + Description + Open cue */}
            <div className="flex items-start gap-3 p-4">
              <ToolIconBadge icon={heroTool.icon} category={heroTool.category} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    style={{
                      backgroundColor: heroPalette.accentHex,
                    }}
                    className="tools-featured-badge inline-flex rounded-full border-[1.5px] border-[#1E1E24] px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-zinc-950"
                  >
                    Featured
                  </span>
                  {showCategoryBadge && (
                    <span className="text-[10.5px] font-bold wb-muted">
                      {CATEGORY_MAP[heroTool.category].label}
                    </span>
                  )}
                  {heroTool.requiresInternet && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/70 bg-sky-100 px-2 py-0.5 text-[9.5px] font-black text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                      Online
                    </span>
                  )}
                  {heroCapBadge && (
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[9.5px] font-black ${
                        heroCapBadge.kind === 'off'
                          ? 'border-amber-600 bg-amber-300 text-zinc-950'
                          : heroCapBadge.kind === 'warn'
                            ? 'border-orange-500 bg-orange-200 text-orange-950'
                            : 'border-[var(--wb-border)] bg-[var(--wb-surface-alt)] wb-muted'
                      }`}
                    >
                      {heroCapBadge.label}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-[17px] font-black tracking-tight wb-ink">
                  {heroTool.title}
                </h2>
                <p className="mt-0.5 line-clamp-2 text-[12px] font-medium leading-snug wb-muted">
                  {heroTool.description}
                </p>
                <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-black text-orange-500">
                  Open <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
                </div>
              </div>
            </div>
          </button>
        </div>
      )}

      {/* Featured Pair (2-column row right below Hero) */}
      {featuredPair.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {featuredPair.map((tool) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              variant="compact"
              showCategoryBadge={showCategoryBadge}
              isFavorite={isFavorite(tool.id)}
              onOpen={onOpenTool}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      )}

      {/* Remaining Tools Grid */}
      {remainingTools.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
              More in {selectedCategory === 'all' ? 'All Tools' : CATEGORY_MAP[selectedCategory].label}
            </h2>
            <span className="text-[11px] font-bold tabular-nums wb-muted">
              {remainingTools.length}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {remainingTools.map((tool) => (
              <ToolCard
                key={tool.id}
                tool={tool}
                variant="compact"
                showCategoryBadge={showCategoryBadge}
                isFavorite={isFavorite(tool.id)}
                onOpen={onOpenTool}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        </div>
      )}

      {tools.length === 0 && (
        <div className="wb-card wb-stripes rounded-3xl px-6 py-12 text-center">
          <h2 className="text-sm font-black wb-ink">No tools on this shelf yet.</h2>
        </div>
      )}
    </div>
  );
}
