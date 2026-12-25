import { Camera, Clock, Grid2X2, Home, Lock } from 'lucide-react';
import type { TabId } from '../../types/tool';

interface BottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  onOpenCapture: () => void;
  recentsCount: number;
}

const LEFT_ITEMS: Array<{ id: TabId; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tools', label: 'Tools', icon: Grid2X2 },
];

const RIGHT_ITEMS: Array<{ id: TabId; label: string; icon: typeof Home }> = [
  { id: 'vault', label: 'Vault', icon: Lock },
  { id: 'recents', label: 'Recent', icon: Clock },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenCapture,
  recentsCount,
}: BottomNavProps) {
  const renderTab = ({ id, label, icon: Icon }: { id: TabId; label: string; icon: typeof Home }) => {
    const isActive = activeTab === id || (id === 'recents' && activeTab === 'favorites');
    const badge = id === 'recents' && recentsCount > 0 ? recentsCount : null;

    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelectTab(id)}
        aria-current={isActive ? 'page' : undefined}
        className="group relative flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] transition active:scale-95"
      >
        <span
          className={`h-[3px] w-5 rounded-full transition-opacity duration-150 ${
            isActive ? 'bg-[#FF5500] opacity-100' : 'opacity-0'
          }`}
        />
        <span
          className={`relative flex h-7 w-10 items-center justify-center transition-colors duration-150 ${
            isActive ? 'text-[#FF5500]' : 'wb-muted group-hover:wb-ink'
          }`}
        >
          <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.4 : 2} />
          {badge !== null && (
            <span className="absolute -right-1 -top-1 min-w-4 rounded-full border-[1.5px] border-[var(--wb-border)] bg-amber-300 px-1 text-center text-[9px] font-black leading-3.5 tabular-nums text-zinc-950">
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </span>
        <span
          className={
            isActive ? 'font-extrabold text-[#FF5500]' : 'font-semibold wb-muted'
          }
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      style={{ backgroundColor: 'var(--wb-header-bg)' }}
      className="wb-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-[var(--wb-border)] backdrop-blur-md pb-safe"
    >
      <div className="mx-auto grid h-[68px] max-w-lg grid-cols-5 items-center justify-items-center gap-1 px-2 pl-safe pr-safe">
        {LEFT_ITEMS.map(renderTab)}

        {/* Single Solid Orange Center Camera Action Button */}
        <button
          type="button"
          onClick={onOpenCapture}
          aria-label="Open Camera and Document Scanner"
          className="group relative flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] font-bold transition active:scale-95"
        >
          <span className="flex h-9 w-12 items-center justify-center rounded-full border-[1.5px] border-[var(--wb-border)] bg-[#FF5500] text-white shadow-[2px_2px_0px_var(--wb-shadow)] dark:border-2 dark:border-amber-200 dark:shadow-[2.5px_2.5px_0px_#060608]">
            <Camera className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </span>
          <span className="font-extrabold wb-ink">Camera</span>
        </button>

        {RIGHT_ITEMS.map(renderTab)}
      </div>
    </nav>
  );
}
