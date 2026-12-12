import { profileStorageKey } from './studentProfiles';
import { useSyncExternalStore } from 'react';
import { DEFAULT_DAILY_TARGET, normalizeDailyTarget, type DailyTarget } from './dailyGoal';
export const THEMES = ['dark', 'light', 'blackout', 'sepia'] as const;
export type Theme = (typeof THEMES)[number];

const THEME_KEY = profileStorageKey('kankor-theme');
let sessionTheme: Theme | undefined;

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value);
}

export function getSavedTheme(): Theme | undefined {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_KEY);
    return isTheme(saved) ? saved : undefined;
  } catch {
    return sessionTheme;
  }
}

export function saveThemePreference(theme: Theme) {
  sessionTheme = theme;
  try { globalThis.localStorage?.setItem(THEME_KEY, theme); }
  catch { /* The preference still applies in this session. */ }
}

export const FONT_SIZES = ['sm', 'md', 'lg'] as const;
export type FontSize = typeof FONT_SIZES[number];

const FONT_KEY = profileStorageKey('kankor-fontsize');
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

const DAILY_TARGET_KEY = profileStorageKey('kankor-daily-target');
const ONBOARDING_KEY = profileStorageKey('kankor-onboarding-complete');
const dailyTargetListeners = new Set<() => void>();
let sessionDailyTarget = DEFAULT_DAILY_TARGET;
let sessionOnboardingComplete = false;

export function getDailyTarget(): DailyTarget {
  try {
    return normalizeDailyTarget(Number(localStorage.getItem(DAILY_TARGET_KEY)));
  } catch {
    return sessionDailyTarget;
  }
}

export function saveDailyTarget(target: DailyTarget) {
  sessionDailyTarget = target;
  try { localStorage.setItem(DAILY_TARGET_KEY, String(target)); }
  catch { /* The preference still applies in this session. */ }
  for (const listener of dailyTargetListeners) listener();
}

function subscribeDailyTarget(listener: () => void) {
  dailyTargetListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    dailyTargetListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useDailyTarget() {
  return useSyncExternalStore(subscribeDailyTarget, getDailyTarget, () => DEFAULT_DAILY_TARGET);
}

export function isOnboardingComplete(): boolean {
  try { return localStorage.getItem(ONBOARDING_KEY) === '1'; }
  catch { return sessionOnboardingComplete; }
}

export function completeOnboarding(): void {
  sessionOnboardingComplete = true;
  try { localStorage.setItem(ONBOARDING_KEY, '1'); }
  catch { /* The welcome remains dismissed for this session. */ }
}

const SWIPE_KEY = profileStorageKey('kankor-swipe-navigation');
const swipeListeners = new Set<() => void>();
let sessionSwipe = true;

export function getSwipeNavigation(): boolean {
  try { return localStorage.getItem(SWIPE_KEY) !== 'off'; }
  catch { return sessionSwipe; }
}

export function saveSwipeNavigation(enabled: boolean) {
  sessionSwipe = enabled;
  try { localStorage.setItem(SWIPE_KEY, enabled ? 'on' : 'off'); }
  catch { /* The preference still applies in this session. */ }
  for (const listener of swipeListeners) listener();
}

function subscribeSwipe(listener: () => void) {
  swipeListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    swipeListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useSwipeNavigation() {
  return useSyncExternalStore(subscribeSwipe, getSwipeNavigation, () => true);
}

const TIMER_HIDDEN_KEY = profileStorageKey('kankor-hide-exam-timer');
let sessionTimerHidden = false;

export function getExamTimerHidden(): boolean {
  try { return localStorage.getItem(TIMER_HIDDEN_KEY) === '1'; }
  catch { return sessionTimerHidden; }
}

export function saveExamTimerHidden(hidden: boolean) {
  sessionTimerHidden = hidden;
  try { localStorage.setItem(TIMER_HIDDEN_KEY, hidden ? '1' : '0'); }
  catch { /* The preference still applies in this session. */ }
}

export const DEFAULT_HAPTICS_ENABLED = true;
export const DEFAULT_SOUND_ENABLED = false;

function feedbackPreference(key: string, defaultValue: boolean) {
  let session = defaultValue;
  const listeners = new Set<() => void>();
  const get = () => {
    try { return (localStorage.getItem(key) ?? (defaultValue ? 'on' : 'off')) === 'on'; }
    catch { return session; }
  };
  const save = (enabled: boolean) => {
    session = enabled;
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); }
    catch { /* The preference still applies in this session. */ }
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', listener);
    };
  };
  return { get, save, subscribe };
}

const hapticPreference = feedbackPreference(profileStorageKey('kankor-haptics'), DEFAULT_HAPTICS_ENABLED);
const soundPreference = feedbackPreference(profileStorageKey('kankor-sound'), DEFAULT_SOUND_ENABLED);

export const getHapticsEnabled = hapticPreference.get;
export const saveHapticsEnabled = hapticPreference.save;
export const getSoundEnabled = soundPreference.get;
export const saveSoundEnabled = soundPreference.save;

export function useHapticsEnabled() {
  return useSyncExternalStore(hapticPreference.subscribe, getHapticsEnabled, () => DEFAULT_HAPTICS_ENABLED);
}

export function useSoundEnabled() {
  return useSyncExternalStore(soundPreference.subscribe, getSoundEnabled, () => DEFAULT_SOUND_ENABLED);
}
