export type Theme = 'dark' | 'light';

const KEY = 'kankor-theme';
const listeners = new Set<(theme: Theme) => void>();

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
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
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', theme === 'dark' ? '#0B1E3F' : '#f3f5fa');
  for (const listener of listeners) listener(theme);
}
