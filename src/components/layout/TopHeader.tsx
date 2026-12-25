import { Moon, Search, Sun } from 'lucide-react';
import type { WorkbenchTheme } from '../../hooks/useTheme';
import { PatchUpLogo } from '../PatchUpLogo';

interface TopHeaderProps {
  theme: WorkbenchTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onGoHome?: () => void;
}

export function TopHeader({
  theme,
  onToggleTheme,
  onOpenSearch,
  onGoHome,
}: TopHeaderProps) {
  return (
    <header
      style={{ backgroundColor: 'var(--wb-header-bg)' }}
      className="fixed inset-x-0 top-0 z-40 border-b-[1.5px] border-[var(--wb-border)] backdrop-blur-md pt-safe"
    >
      <div className="safe-px mx-auto flex h-16 max-w-3xl items-center justify-between gap-2">
        {/* Brand mark */}
        <button
          type="button"
          onClick={onGoHome}
          aria-label="Go to patchUP Home"
          className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl pr-1 text-left transition active:scale-[0.96]"
        >
          <PatchUpLogo variant="icon" size={34} theme="dark" />
          <span className="hidden text-[15px] tracking-tight min-[390px]:inline wb-ink">
            <span className="font-semibold">patch</span>
            <span className="font-black text-orange-500">UP</span>
          </span>
        </button>

        {/* Chunky pill search trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Find a tool"
          className="wb-card-sm wb-press flex h-11 min-w-0 flex-1 max-w-sm items-center gap-2 rounded-full px-3.5 text-left text-[13px] font-medium wb-muted"
        >
          <Search className="h-4 w-4 shrink-0 text-orange-500" strokeWidth={2.3} />
          <span className="truncate">Find a tool...</span>
          <kbd className="ml-auto hidden rounded-md border border-[var(--wb-border)] bg-[var(--wb-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] font-bold wb-ink sm:inline-block">
            ⌘K
          </kbd>
        </button>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark workbench' : 'Switch to light paper'}
          className="wb-card-sm wb-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl wb-ink"
        >
          {theme === 'light' ? (
            <Moon className="h-4 w-4" strokeWidth={2.2} />
          ) : (
            <Sun className="h-4 w-4 text-amber-400" strokeWidth={2.2} />
          )}
        </button>
      </div>
    </header>
  );
}
