import { isNativePlatform, syncStatusBar } from '../platform/native';

export const THEMES = ['dark', 'light', 'sepia'] as const;
export type Theme = (typeof THEMES)[number];

const COLORS: Record<Theme, string> = { dark: '#111214', light: '#F5F5F2', sepia: '#F4ECD8' };
const KEY = 'kankor-theme';
const listeners = new Set<(theme: Theme) => void>();
let sessionTheme: Theme | undefined;

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value);
}

export function getSavedTheme(): Theme | undefined {
  try {
    const saved = globalThis.localStorage?.getItem(KEY);
    return isTheme(saved) ? saved : undefined;
  } catch {
    return sessionTheme;
  }
}

export function getTheme(): Theme {
  return getSavedTheme() ??
    (isNativePlatform() && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}

export function subscribeTheme(listener: (theme: Theme) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function applyTheme(theme: Theme) {
  sessionTheme = theme;
  try { globalThis.localStorage?.setItem(KEY, theme); }
  catch { /* The preference still applies in this session. */ }
  const color = COLORS[theme];
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }
  void syncStatusBar(theme === 'dark' ? 'dark' : 'light', color);
  for (const listener of listeners) listener(theme);
}
