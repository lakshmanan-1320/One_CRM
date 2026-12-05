/**
 * frontend/src/hooks/useTheme.js
 *
 * Dark / warm-light theme. The choice lives on <html data-theme> and in
 * localStorage, so every component (and portalled modals) follows it.
 */

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'crm_theme';
const THEMES = ['dark', 'light'];
const listeners = new Set();

function readStored() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(value) ? value : 'dark';
  } catch {
    return 'dark';
  }
}

/** Applies the stored theme to <html>. Called once before the first render. */
export function applyStoredTheme() {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = readStored();
}

function setTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable: theme still applies for this session */
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => document.documentElement.dataset.theme || 'dark';

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, () => 'dark');
  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme]);
  return { theme, setTheme, toggleTheme };
}

export default useTheme;
