import { useSyncExternalStore } from 'react';
import { isNativePlatform, syncStatusBar } from '../platform/native';
import { getSavedTheme, saveThemePreference, type Theme } from './settings';

export { getSavedTheme, isTheme, THEMES, type Theme } from './settings';

const COLORS: Record<Theme, string> = { dark: '#111214', light: '#F5F5F2', blackout: '#000000', sepia: '#F4ECD8' };
const listeners = new Set<(theme: Theme) => void>();

export function getTheme(): Theme {
  return getSavedTheme() ??
    (isNativePlatform() && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}

export function subscribeTheme(listener: (theme: Theme) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTheme() {
  return useSyncExternalStore(subscribeTheme, getTheme, getTheme);
}

export function applyTheme(theme: Theme) {
  saveThemePreference(theme);
  const color = COLORS[theme];
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }
  void syncStatusBar(theme === 'dark' || theme === 'blackout' ? 'dark' : 'light', color);
  for (const listener of listeners) listener(theme);
}
