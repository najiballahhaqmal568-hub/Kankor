import { useSyncExternalStore } from 'react';

export const FONT_SIZES = ['sm', 'md', 'lg'] as const;
export type FontSize = typeof FONT_SIZES[number];

const FONT_KEY = 'kankor-fontsize';
const listeners = new Set<() => void>();
let currentFontSize: FontSize | undefined;

export function getFontSize(): FontSize {
  try {
    const stored = localStorage.getItem(FONT_KEY);
    if (stored === 'sm' || stored === 'small') return 'sm';
    if (stored === 'lg' || stored === 'large') return 'lg';
    return 'md';
  } catch {
    return currentFontSize ?? 'md';
  }
}

export function applyFontSize(size: FontSize) {
  currentFontSize = size;
  document.documentElement.dataset.fontScale = size;
  try {
    localStorage.setItem(FONT_KEY, size);
  } catch {
    // The preference still applies for this session when storage is unavailable.
  }
  for (const listener of listeners) listener();
}

function subscribeFontSize(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useFontSize() {
  return useSyncExternalStore(subscribeFontSize, () => currentFontSize ?? getFontSize(), (): FontSize => 'md');
}
