import { useCallback, useEffect, useState } from 'react';

export type UiMode = 'default' | 'professional';

const UI_MODE_STORAGE_KEY = 'patchup_ui_mode';

function readInitialUiMode(): UiMode {
  try {
    const saved = localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (saved === 'professional' || saved === 'default') return saved;
  } catch {
    // ignore storage errors
  }
  return 'default';
}

export function useUiMode() {
  const [uiMode, setUiModeState] = useState<UiMode>(() => readInitialUiMode());

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-mode', uiMode);
    try {
      localStorage.setItem(UI_MODE_STORAGE_KEY, uiMode);
    } catch {
      // ignore storage errors
    }
  }, [uiMode]);

  const setUiMode = useCallback((next: UiMode) => {
    setUiModeState(next);
  }, []);

  return { uiMode, setUiMode };
}
