import { profileStorageKey } from './studentProfiles';
import { useSyncExternalStore } from 'react';

export type LineSpacing = 'normal' | 'relaxed';
export interface ReadingPreferences { highContrast: boolean; lineSpacing: LineSpacing }
export const DEFAULT_READING: ReadingPreferences = { highContrast: false, lineSpacing: 'normal' };
const KEY = profileStorageKey('kankor-reading');
const listeners = new Set<() => void>();
let cached = DEFAULT_READING;
let previousRaw: string | null | undefined;

export function isLineSpacing(value: unknown): value is LineSpacing {
  return value === 'normal' || value === 'relaxed';
}

export function getReadingPreferences(): ReadingPreferences {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== previousRaw) {
      previousRaw = raw;
      try {
        const saved = raw == null ? null : JSON.parse(raw);
        cached = { highContrast: saved?.highContrast === true,
          lineSpacing: isLineSpacing(saved?.lineSpacing) ? saved.lineSpacing : 'normal' };
      } catch { cached = DEFAULT_READING; }
    }
  } catch { /* The in-memory preference still applies. */ }
  return cached;
}

function applyReadingAttributes({ highContrast, lineSpacing }: ReadingPreferences) {
  if (typeof document === 'undefined') return;
  const { dataset } = document.documentElement;
  if (highContrast) dataset.contrast = 'high';
  else delete dataset.contrast;
  if (lineSpacing === 'relaxed') dataset.lineSpacing = lineSpacing;
  else delete dataset.lineSpacing;
}

export function applyReadingPreferences(preferences: ReadingPreferences) {
  getReadingPreferences();
  cached = preferences;
  applyReadingAttributes(preferences);
  try {
    const raw = JSON.stringify(preferences);
    localStorage.setItem(KEY, raw);
    previousRaw = raw;
  } catch { /* The new settings apply even when storage is unavailable. */ }
  for (const listener of listeners) listener();
}

export function initReadingPreferences() {
  applyReadingAttributes(getReadingPreferences());
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    applyReadingAttributes(getReadingPreferences());
    for (const listener of listeners) listener();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReadingPreferences() {
  return useSyncExternalStore(subscribe, getReadingPreferences, () => DEFAULT_READING);
}
