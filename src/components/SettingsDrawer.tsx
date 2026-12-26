import { useEffect, useState } from 'react';
import { Clipboard } from '@capacitor/clipboard';
import {
  Bug,
  Check,
  Coffee,
  Copy,
  ExternalLink,
  Heart,
  Layers,
  Mail,
  Moon,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { WorkbenchTheme } from '../hooks/useTheme';
import type { UiMode } from '../hooks/useUiMode';
import { pushBackHandler } from '../lib/backButtonStack';
import { Oct8Mark } from './Oct8Mark';
import { PatchUpLogo } from './PatchUpLogo';

// Configurable brand & support constants
const SUPPORT_UPI_ID = 'oct8@upi';
const OCT8_SITE_URL = ''; // Set to 'https://oct8.site' once live
const SUPPORT_EMAIL = 'support@oct8.site';
const APP_VERSION = '1.0.0';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  theme: WorkbenchTheme;
  onToggleTheme: () => void;
}

export function SettingsDrawer({
  open,
  onClose,
  uiMode,
  onChangeUiMode,
  theme,
  onToggleTheme,
}: SettingsDrawerProps) {
  const [showBugModal, setShowBugModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [bugNote, setBugNote] = useState('');
  const [siteNote, setSiteNote] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    return pushBackHandler(() => {
      if (showBugModal) {
        setShowBugModal(false);
        return true;
      }
      if (showSupportModal) {
        setShowSupportModal(false);
        return true;
      }
      onClose();
      return true;
    });
  }, [open, showBugModal, showSupportModal, onClose]);

  const copyText = async (text: string, key: string) => {
    try {
      await Clipboard.write({ string: text });
    } catch {
      await navigator.clipboard?.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  };

  const handleOpenSite = () => {
    if (OCT8_SITE_URL) {
      window.open(OCT8_SITE_URL, '_blank', 'noopener,noreferrer');
    } else {
      setSiteNote('oct8.site is launching soon!');
      window.setTimeout(() => setSiteNote(null), 3200);
    }
  };

  const handleSendBugEmail = () => {
    const subject = encodeURIComponent(`patchUP v${APP_VERSION} Feedback`);
    const body = encodeURIComponent(
      `${bugNote.trim() || 'Describe what happened:'}\n\n---\nApp: patchUP v${APP_VERSION}\nTheme: ${theme}\nLayout: ${uiMode}`
    );
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  };

  if (!open) return null;

  return (
    <>
      {/* Slide-Over Drawer Backdrop */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="App Settings and Menu"
        onClick={onClose}
        className="animate-modal-fade fixed inset-0 z-50 flex bg-black/55 backdrop-blur-xs"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="wb-bg wb-ink flex h-full w-[85%] max-w-xs flex-col border-r-[1.5px] border-[var(--wb-border)] pt-safe pb-safe shadow-2xl"
        >
          {/* Drawer Header */}
          <div className="flex shrink-0 items-center justify-between border-b-[1.5px] border-[var(--wb-border)] px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <PatchUpLogo variant="icon" size={32} theme="dark" />
              <div>
                <div className="text-[16px] leading-tight tracking-tight wb-ink">
                  <span className="font-semibold">patch</span>
                  <span className="font-black text-[#FF5500]">UP</span>
                </div>
                <div className="text-[10.5px] font-bold wb-muted">Menu &amp; Preferences</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="wb-card-sm wb-press flex h-9 w-9 items-center justify-center rounded-xl wb-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Menu Body */}
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            {/* Preferences */}
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
                Preferences
              </h2>

              {/* UI Mode Segmented Control */}
              <div className="wb-card-sm space-y-2 rounded-2xl p-3">
                <div className="flex items-center gap-2 text-xs font-extrabold wb-ink">
                  <Layers className="h-4 w-4 text-orange-500" />
                  <span>App Look</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1">
                  <button
                    type="button"
                    onClick={() => onChangeUiMode('default')}
                    className={`rounded-lg py-2 text-[11px] font-extrabold transition ${
                      uiMode === 'default'
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'wb-muted hover:wb-ink'
                    }`}
                  >
                    Default
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeUiMode('professional')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-extrabold transition ${
                      uiMode === 'professional'
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'wb-muted hover:wb-ink'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Professional
                  </button>
                </div>
                <p className="text-[10.5px] font-medium wb-muted">
                  {uiMode === 'professional'
                    ? 'Clean utility look with soft cards and subtle borders.'
                    : 'Playful neo-brutalist workshop look.'}
                </p>
              </div>

              {/* Theme Toggle (Locked to Day mode in Professional UI) */}
              <button
                type="button"
                disabled={uiMode === 'professional'}
                onClick={onToggleTheme}
                className="wb-card-sm wb-press flex w-full items-center justify-between rounded-2xl p-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
              >
                <div className="flex items-center gap-2.5">
                  {theme === 'light' ? (
                    <Sun className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Moon className="h-4 w-4 text-amber-400" />
                  )}
                  <div>
                    <div className="text-xs font-extrabold wb-ink">Theme</div>
                    <div className="text-[10.5px] font-medium wb-muted">
                      {uiMode === 'professional'
                        ? 'Day mode only'
                        : theme === 'light'
                          ? 'Light Mode'
                          : 'Dark Mode'}
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-[var(--wb-border)] bg-[var(--wb-surface-alt)] px-2.5 py-1 text-[10.5px] font-extrabold wb-ink">
                  {uiMode === 'professional' ? 'Locked' : 'Switch'}
                </span>
              </button>
            </section>

            {/* Help & Support */}
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
                Help &amp; Support
              </h2>
              <button
                type="button"
                onClick={() => setShowBugModal(true)}
                className="wb-card-sm wb-press flex w-full items-center justify-between rounded-2xl p-3 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Bug className="h-4 w-4 text-rose-500" />
                  <div>
                    <div className="text-xs font-extrabold wb-ink">Report a Bug</div>
                    <div className="text-[10.5px] font-medium wb-muted">
                      Share feedback or spotted issues
                    </div>
                  </div>
                </div>
                <Mail className="h-3.5 w-3.5 wb-muted" />
              </button>
            </section>

            {/* About */}
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-black uppercase tracking-wider wb-muted">
                About
              </h2>

              <div className="wb-card-sm space-y-3 rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <Oct8Mark showPrefix size="sm" />
                  <span className="rounded-full border border-[var(--wb-border)] bg-[var(--wb-surface-alt)] px-2 py-0.5 text-[10px] font-bold wb-muted">
                    v{APP_VERSION}
                  </span>
                </div>
                <p className="text-[11px] font-medium leading-relaxed wb-muted">
                  Pocket utility workbench built for speed and privacy on your phone.
                </p>
                <button
                  type="button"
                  onClick={handleOpenSite}
                  className="wb-surface-alt wb-press flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--wb-border)] text-xs font-extrabold wb-ink"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-orange-500" />
                  oct8.site
                </button>
                {siteNote && (
                  <p className="text-center text-[11px] font-extrabold text-orange-500">
                    {siteNote}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowSupportModal(true)}
                className="wb-card-sm wb-press flex w-full items-center justify-between rounded-2xl p-3 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Coffee className="h-4 w-4 text-amber-500" />
                  <div>
                    <div className="text-xs font-extrabold wb-ink">Buy OCT8* a Coffee</div>
                    <div className="text-[10.5px] font-medium wb-muted">
                      Optional support for indie development
                    </div>
                  </div>
                </div>
                <Heart className="h-3.5 w-3.5 text-rose-500" />
              </button>
            </section>
          </div>
        </aside>
      </div>

      {/* Report a Bug Modal */}
      {showBugModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowBugModal(false)}
          className="animate-modal-fade fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="wb-card w-full max-w-sm space-y-3 rounded-3xl p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black wb-ink">Report a Bug</h3>
              <button
                type="button"
                onClick={() => setShowBugModal(false)}
                className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={bugNote}
              onChange={(e) => setBugNote(e.target.value)}
              placeholder="Tell us what happened and which tool you were using..."
              className="wb-surface-alt w-full rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3 text-xs font-medium wb-ink outline-none placeholder:wb-muted"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    `patchUP v${APP_VERSION} (${theme}, ${uiMode}): ${bugNote.trim()}`,
                    'bug'
                  )
                }
                className="wb-card-sm wb-press flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
              >
                {copiedKey === 'bug' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Info
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleSendBugEmail}
                className="wb-btn-accent wb-press flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-black"
              >
                <Mail className="h-3.5 w-3.5" /> Send Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Buy OCT8* a Coffee / Support Modal */}
      {showSupportModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowSupportModal(false)}
          className="animate-modal-fade fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="wb-card w-full max-w-sm space-y-4 rounded-3xl p-5 text-center"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black wb-ink">Support OCT8*</h3>
              <button
                type="button"
                onClick={() => setShowSupportModal(false)}
                className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-zinc-950">
              <Coffee className="h-6 w-6" />
            </div>
            <p className="text-xs font-medium leading-relaxed wb-muted">
              patchUP has zero ads and zero tracking. If it saved you time, thank you for helping
              us keep building!
            </p>
            <div className="wb-surface-alt flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5">
              <span className="truncate font-mono text-xs font-black wb-ink">
                {SUPPORT_UPI_ID}
              </span>
              <button
                type="button"
                onClick={() => void copyText(SUPPORT_UPI_ID, 'upi')}
                className="wb-btn-accent wb-press shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-black"
              >
                {copiedKey === 'upi' ? 'Copied!' : 'Copy UPI'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
