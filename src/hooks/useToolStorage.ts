import { useCallback, useEffect, useState } from 'react';

const RECENTS_KEY = 'patchup:recents:v1';
const FAVORITES_KEY = 'patchup:favorites:v1';
const MAX_RECENTS = 24;

function readStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function useToolStorage() {
  const [recents, setRecents] = useState<string[]>(() => readStringArray(RECENTS_KEY));
  const [favorites, setFavorites] = useState<string[]>(() => readStringArray(FAVORITES_KEY));

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
    } catch {
      // Ignore storage quota errors in restricted webviews
    }
  }, [recents]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage quota errors in restricted webviews
    }
  }, [favorites]);

  const recordRecent = useCallback((toolId: string) => {
    setRecents((prev) => [toolId, ...prev.filter((id) => id !== toolId)].slice(0, MAX_RECENTS));
  }, []);

  const clearRecents = useCallback(() => {
    setRecents([]);
  }, []);

  const toggleFavorite = useCallback((toolId: string) => {
    setFavorites((prev) =>
      prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [toolId, ...prev]
    );
  }, []);

  const isFavorite = useCallback((toolId: string) => favorites.includes(toolId), [favorites]);

  return {
    recents,
    favorites,
    recordRecent,
    clearRecents,
    toggleFavorite,
    isFavorite,
  };
}
