import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Loader2 } from 'lucide-react';
import { BottomNav } from './components/layout/BottomNav';
import { SettingsDrawer } from './components/SettingsDrawer';
import { SearchModal } from './components/search/SearchModal';
import { ToolRenderer } from './components/ToolRenderer';
import { useTheme } from './hooks/useTheme';
import { useUiMode } from './hooks/useUiMode';
import { DeviceCapabilitiesProvider } from './hooks/useDeviceCapabilities';
import { useToolStorage } from './hooks/useToolStorage';
import { dispatchTopBackHandler } from './lib/backButtonStack';
import { subscribeToShareIntents } from './lib/shareIntentHandler';
import { HomeView } from './pages/HomeView';
import { RecentsView } from './pages/RecentsView';
import { ToolsView } from './pages/ToolsView';
import type { TabId, ToolCategoryId, UtilityTool } from './types/tool';

const VaultView = lazy(() => import('./pages/VaultView'));
const CaptureSheet = lazy(() => import('./components/CaptureSheet'));

export function App() {
  const { uiMode, setUiMode } = useUiMode();
  const { theme, toggleTheme } = useTheme(uiMode === 'professional');
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [selectedCategory, setSelectedCategory] = useState<ToolCategoryId | 'all'>('all');
  const [activeTool, setActiveTool] = useState<UtilityTool | null>(null);
  const [activeToolFiles, setActiveToolFiles] = useState<File[] | undefined>(undefined);
  const [detectedFiles, setDetectedFiles] = useState<File[]>([]);
  const [sharedSourceLabel, setSharedSourceLabel] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const navStateRef = useRef({ searchOpen, activeTool, activeTab });
  navStateRef.current = { searchOpen, activeTool, activeTab };

  const { recents, favorites, recordRecent, clearRecents, toggleFavorite, isFavorite } =
    useToolStorage();

  // Single global Android hardware/gesture Back button priority stack:
  // 1) Topmost modal / preview / lightbox -> close it
  // 2) Global Search overlay -> close it
  // 3) Active tool screen -> return to previous tab / Home / Tools list
  // 4) Non-Home tab (Tools, Vault, Favorites, Recents) -> switch to Home
  // 5) Already on Home with nothing open -> exit app
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let removeListener: (() => Promise<void>) | null = null;

    void CapApp.addListener('backButton', () => {
      if (dispatchTopBackHandler()) return;

      const cur = navStateRef.current;
      if (cur.searchOpen) {
        setSearchOpen(false);
        return;
      }
      if (cur.activeTool) {
        setActiveTool(null);
        setActiveToolFiles(undefined);
        return;
      }
      if (cur.activeTab !== 'home') {
        setActiveTab('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      void CapApp.exitApp();
    }).then((handle) => {
      if (cancelled) {
        void handle.remove();
      } else {
        removeListener = () => handle.remove();
      }
    });

    return () => {
      cancelled = true;
      if (removeListener) {
        void removeListener();
      }
    };
  }, []);

  useEffect(() => {
    return subscribeToShareIntents((incomingFiles) => {
      setDetectedFiles(incomingFiles);
      setSharedSourceLabel(
        incomingFiles.length === 1
          ? 'Shared to patchUP'
          : `${incomingFiles.length} files shared to patchUP`
      );
      setActiveTool(null);
      setActiveToolFiles(undefined);
      setActiveTab('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleOpenTool = useCallback(
    (tool: UtilityTool, initialFiles?: File[]) => {
      recordRecent(tool.id);
      setActiveToolFiles(initialFiles && initialFiles.length > 0 ? initialFiles : undefined);
      setActiveTool(tool);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [recordRecent]
  );

  const handleSelectTab = useCallback((tab: TabId) => {
    setActiveTool(null);
    setActiveToolFiles(undefined);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBrowseCategory = useCallback((category: ToolCategoryId | 'all') => {
    setSelectedCategory(category);
    setActiveTool(null);
    setActiveToolFiles(undefined);
    setActiveTab('tools');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDetectedFilesChange = useCallback((files: File[]) => {
    setDetectedFiles(files);
    setSharedSourceLabel(null);
  }, []);

  const handleSendVaultFileToTools = useCallback((file: File) => {
    setDetectedFiles([file]);
    setSharedSourceLabel('Loaded from Vault');
    setActiveTool(null);
    setActiveToolFiles(undefined);
    setActiveTab('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const isHomeCanvas = !activeTool && activeTab === 'home';

  return (
    <DeviceCapabilitiesProvider>
    <div className={`wb-bg wb-ink min-h-dvh ${isHomeCanvas ? 'wb-dot-grid' : ''}`}>
      <main className="safe-px pt-safe bottom-nav-offset mx-auto w-full max-w-3xl">
        <div className="py-4">
          {activeTool ? (
            <ToolRenderer
              tool={activeTool}
              initialFiles={activeToolFiles}
              isFavorite={isFavorite(activeTool.id)}
              onBack={() => {
                setActiveTool(null);
                setActiveToolFiles(undefined);
              }}
              onToggleFavorite={toggleFavorite}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              theme={theme}
              uiMode={uiMode}
              onToggleTheme={toggleTheme}
              onOpenSearch={() => setSearchOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              detectedFiles={detectedFiles}
              sharedSourceLabel={sharedSourceLabel}
              favoriteIds={favorites}
              recentIds={recents}
              onDetectedFilesChange={handleDetectedFilesChange}
              onOpenTool={handleOpenTool}
              onBrowseCategory={handleBrowseCategory}
            />
          ) : activeTab === 'vault' ? (
            <Suspense
              fallback={
                <div className="wb-card flex min-h-48 items-center justify-center gap-2 rounded-3xl text-xs font-bold wb-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                  Loading encrypted vault...
                </div>
              }
            >
              <VaultView onSendFileToTools={handleSendVaultFileToTools} />
            </Suspense>
          ) : activeTab === 'tools' ? (
            <ToolsView
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onOpenTool={(tool) => handleOpenTool(tool)}
              onToggleFavorite={toggleFavorite}
              isFavorite={isFavorite}
              onOpenSearch={() => setSearchOpen(true)}
            />
          ) : activeTab === 'recents' || activeTab === 'favorites' ? (
            <RecentsView
              recentIds={recents}
              favoriteIds={favorites}
              initialSubTab={activeTab === 'favorites' ? 'favorites' : 'recent'}
              uiMode={uiMode}
              onClearRecents={clearRecents}
              onOpenTool={(tool) => handleOpenTool(tool)}
              onToggleFavorite={toggleFavorite}
              isFavorite={isFavorite}
            />
          ) : null}
        </div>
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenCapture={() => setCaptureOpen(true)}
        recentsCount={recents.length}
      />

      {captureOpen && (
        <Suspense fallback={null}>
          <CaptureSheet open={captureOpen} onClose={() => setCaptureOpen(false)} />
        </Suspense>
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        uiMode={uiMode}
        onChangeUiMode={setUiMode}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTool={(tool) => handleOpenTool(tool)}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
      />
    </div>
    </DeviceCapabilitiesProvider>
  );
}

export default App;
