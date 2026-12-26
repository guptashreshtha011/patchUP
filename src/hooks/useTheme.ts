import { useCallback, useEffect, useState } from 'react';
import { applyNativeStatusBarStyle } from '../lib/deviceSettings';

export type WorkbenchTheme = 'light' | 'dark';

const THEME_KEY = 'patchup:theme:v1';

function readInitialTheme(): WorkbenchTheme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage issues
  }
  return 'light';
}

export function useTheme(forceLight = false) {
  const [theme, setTheme] = useState<WorkbenchTheme>(readInitialTheme);
  const effectiveTheme: WorkbenchTheme = forceLight ? 'light' : theme;

  useEffect(() => {
    const root = document.documentElement;
    if (effectiveTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const bgColor = forceLight ? '#F5F5F3' : effectiveTheme === 'dark' ? '#15161B' : '#F7F4EE';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', bgColor);
    }
    void applyNativeStatusBarStyle(effectiveTheme === 'light', bgColor);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage issues
    }
  }, [theme, effectiveTheme, forceLight]);

  const toggleTheme = useCallback(() => {
    if (forceLight) return;
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, [forceLight]);

  return { theme: effectiveTheme, savedTheme: theme, setTheme, toggleTheme };
}
