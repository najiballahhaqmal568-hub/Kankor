import { isNativePlatform, syncStatusBar } from '../platform/native';

export type Theme = 'dark' | 'light';

const KEY = 'kankor-theme';
const listeners = new Set<(theme: Theme) => void>();

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Fall back to the launch appearance when storage is unavailable.
  }
  return isNativePlatform() && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function subscribeTheme(listener: (theme: Theme) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // تغییر تم در این جلسه همچنان اعمال می‌شود.
  }
  const color = theme === 'dark' ? '#111214' : '#F5F5F2';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  void syncStatusBar(theme, color);
  for (const listener of listeners) listener(theme);
}
