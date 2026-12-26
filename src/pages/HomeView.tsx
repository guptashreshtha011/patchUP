import { Brush, ChevronDown, Clock, Grid2X2, Moon, Paperclip, Search, Star, Sun } from 'lucide-react';
import { Oct8Mark } from '../components/Oct8Mark';
import { PatchUpLogo } from '../components/PatchUpLogo';
import { SmartFileDetector } from '../components/SmartFileDetector';
import { ToolIconBadge } from '../components/tools/ToolIconBadge';
import type { WorkbenchTheme } from '../hooks/useTheme';
import type { UiMode } from '../hooks/useUiMode';
import { getToolIcon } from '../lib/toolIcons';
import {
  CATEGORY_MAP,
  getToolsByCategory,
  TOOL_CATEGORIES,
  TOOL_MAP,
  TOOL_REGISTRY,
} from '../registry/toolRegistry';
import type { ToolCategoryId, UtilityTool } from '../types/tool';

interface HomeViewProps {
  theme: WorkbenchTheme;
  uiMode: UiMode;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  detectedFiles: File[];
  sharedSourceLabel?: string | null;
  favoriteIds: string[];
  recentIds: string[];
  onDetectedFilesChange: (files: File[]) => void;
  onOpenTool: (tool: UtilityTool, initialFiles?: File[]) => void;
  onBrowseCategory: (category: ToolCategoryId | 'all') => void;
}

export function HomeView({
  theme,
  uiMode,
  onToggleTheme,
  onOpenSearch,
  onOpenSettings,
  detectedFiles,
  sharedSourceLabel,
  favoriteIds,
  recentIds,
  onDetectedFilesChange,
  onOpenTool,
  onBrowseCategory,
}: HomeViewProps) {
  const quickDrawTool = TOOL_MAP.get('quick-sketchpad');
  const recentTools = recentIds
    .map((id) => TOOL_MAP.get(id))
    .filter((t): t is UtilityTool => Boolean(t))
    .slice(0, 6);

  const favoriteTools = favoriteIds
    .map((id) => TOOL_MAP.get(id))
    .filter((t): t is UtilityTool => Boolean(t))
    .slice(0, 6);

  return (
    <div className="animate-view-enter space-y-5">
      {/* Clean Home-Only Header: Clickable UP Logo (Opens Settings) + Theme Toggle */}
      <header className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open patchUP Settings and Menu"
          className="flex min-h-[44px] items-center gap-2 rounded-2xl pr-2 text-left transition active:scale-[0.97] select-none"
        >
          <PatchUpLogo variant="icon" size={34} theme="dark" />
          <span className="text-[17px] tracking-tight wb-ink">
            <span className="font-semibold">patch</span>
            <span className="font-black text-[#FF5500]">UP</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 wb-muted" strokeWidth={2.5} />
        </button>

        {uiMode !== 'professional' && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark workbench' : 'Switch to light paper'}
            className="wb-card-sm wb-press flex h-10 w-10 items-center justify-center rounded-xl wb-ink"
          >
            {theme === 'light' ? (
              <Moon className="h-4.5 w-4.5" strokeWidth={2.2} />
            ) : (
              <Sun className="h-4.5 w-4.5 text-amber-400" strokeWidth={2.2} />
            )}
          </button>
        )}
      </header>

      {/* Search Bar Directly on Home */}
      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Find a tool"
        className="wb-card-sm wb-press flex h-12 w-full items-center gap-2.5 rounded-full px-4 text-left text-[13.5px] font-medium wb-muted"
      >
        <Search className="h-4 w-4 shrink-0 text-[#FF5500]" strokeWidth={2.4} />
        <span className="truncate">Search {TOOL_REGISTRY.length} tools...</span>
      </button>

      {/* Punchy, Casual Hero Headline with Tilted Sticker Badge */}
      <section className="home-hero-banner pt-1">
        <h1 className="text-[29px] font-black leading-[1.12] tracking-tight wb-ink sm:text-[34px]">
          Fix, convert &amp; build.
          <span className="mt-1.5 block">
            <span className="wb-hero-sticker inline-block -rotate-1 rounded-xl border-[2px] border-[var(--wb-border)] bg-amber-300 px-2.5 py-0.5 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)] dark:border-amber-200 dark:shadow-[4px_4px_0px_#060608]">
              100% on your phone.
            </span>
          </span>
        </h1>
        <p className="mt-3 max-w-md text-[13.5px] font-medium leading-relaxed wb-muted">
          {TOOL_REGISTRY.length} handy offline tools packed like a pocket workbench. Zero uploads,
          zero accounts.
        </p>
      </section>

      {/* Smart File Detector ("Toss it here") with subtle warm ambient glow in dark mode */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="wb-hero-glow pointer-events-none absolute -inset-x-4 -inset-y-5 -z-10"
        />
        <SmartFileDetector
          files={detectedFiles}
          sourceLabel={sharedSourceLabel}
          onFilesChange={onDetectedFilesChange}
          onSelectTool={(tool, files) => onOpenTool(tool, files)}
          uiMode={uiMode}
        />
      </div>

      {/* Action Buttons Strip */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onBrowseCategory('all')}
          className="wb-card-sm wb-press flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-center"
        >
          <Grid2X2 className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" strokeWidth={2.3} />
          <span className="text-[11.5px] font-extrabold wb-ink">All Tools</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (quickDrawTool) onOpenTool(quickDrawTool);
          }}
          className="wb-card-sm wb-press flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-center"
        >
          <Brush className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" strokeWidth={2.3} />
          <span className="text-[11.5px] font-extrabold wb-ink">Quick Draw</span>
        </button>
      </section>

      {/* Everyday Quick Launch Grid */}
      <section className="space-y-2.5">
        <h2 className="text-[12px] font-black uppercase tracking-wider wb-muted">Quick Launch</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { id: 'pdf-sign', label: 'Sign PDF' },
            { id: 'image-background-remover', label: 'Remove BG' },
            { id: 'social-image-resizer', label: 'Social Resize' },
            { id: 'business-invoice-pdf', label: 'Invoice PDF' },
          ].map((item) => {
            const tool = TOOL_MAP.get(item.id);
            if (!tool) return null;
            const category = CATEGORY_MAP[tool.category];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenTool(tool)}
                className="wb-card-sm wb-press flex min-h-[90px] flex-col items-start justify-between rounded-2xl p-3 text-left"
              >
                <div className="flex w-full items-start justify-between gap-1">
                  <ToolIconBadge icon={tool.icon} category={tool.category} size="sm" />
                  {tool.requiresInternet && (
                    <span className="inline-flex rounded-full border border-sky-500/70 bg-sky-100 px-1.5 py-0.5 text-[9px] font-black text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                      Online
                    </span>
                  )}
                </div>
                <div className="mt-2.5 w-full">
                  <div className="truncate text-[12.5px] font-extrabold wb-ink">{item.label}</div>
                  <div className="truncate text-[10px] font-bold wb-muted">{category.label}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Playful Category Sticker Strip */}
      <section className="space-y-2.5">
        <h2 className="text-[12px] font-black uppercase tracking-wider wb-muted">Browse by shelf</h2>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {TOOL_CATEGORIES.map((category) => {
            const Icon = getToolIcon(category.icon);
            const count = getToolsByCategory(category.id).length;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onBrowseCategory(category.id)}
                className="wb-card-sm wb-press flex min-h-[44px] shrink-0 items-center gap-2 rounded-full pl-2 pr-3.5"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${category.iconBgClass}`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
                <span className="text-[12.5px] font-bold wb-ink">{category.label}</span>
                <span className="text-[11px] font-extrabold tabular-nums wb-muted">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Files Shelf (with diagonal blueprint stripe empty state) */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 text-[12px] font-black uppercase tracking-wider wb-muted">
          <Clock className="h-3.5 w-3.5" strokeWidth={2.4} />
          Recent files
        </h2>

        {recentTools.length > 0 ? (
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
            {recentTools.map((tool) => {
              const category = CATEGORY_MAP[tool.category];
              const Icon = getToolIcon(tool.icon);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onOpenTool(tool)}
                  className="wb-card-sm wb-press flex min-h-[68px] w-48 shrink-0 items-center gap-3 rounded-2xl p-3 text-left"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${category.iconBgClass}`}
                  >
                    <Icon className="h-4.5 w-4.5" strokeWidth={2.1} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-bold wb-ink">{tool.title}</p>
                    <p className="text-[10.5px] font-semibold wb-muted">{category.label}</p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="wb-card wb-stripes flex items-center gap-4 rounded-2xl p-4">
            <div className="flex h-11 w-11 shrink-0 -rotate-6 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-amber-200 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]">
              <Paperclip className="h-5 w-5" strokeWidth={2.3} />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold wb-ink">
                {uiMode === 'professional' ? 'No recent files' : 'Nothing on the bench yet.'}
              </p>
              <p className="mt-0.5 text-[11.5px] font-medium leading-snug wb-muted">
                {uiMode === 'professional'
                  ? 'Files you open or edit will appear here.'
                  : 'Files you open will park right here so you can jump back in.'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Pinned Favorites Preview (only shown if user has favorites) */}
      {favoriteTools.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-[12px] font-black uppercase tracking-wider wb-muted">
            <Star className="h-3.5 w-3.5 text-orange-500" fill="currentColor" />
            Pinned favorites
          </h2>
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
            {favoriteTools.map((tool) => {
              const category = CATEGORY_MAP[tool.category];
              const Icon = getToolIcon(tool.icon);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onOpenTool(tool)}
                  className="wb-card-sm wb-press flex min-h-[64px] w-44 shrink-0 items-center gap-2.5 rounded-2xl p-3 text-left"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${category.iconBgClass}`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2.1} />
                  </div>
                  <span className="truncate text-[12px] font-bold wb-ink">{tool.title}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {/* Subtle centered branding footer */}
      <footer className="pt-2 pb-2 text-center">
        <Oct8Mark size="sm" showPrefix />
      </footer>
    </div>
  );
}
