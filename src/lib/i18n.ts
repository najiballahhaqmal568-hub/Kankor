import { profileStorageKey } from './studentProfiles';
import { useSyncExternalStore } from 'react';
import * as dari from '../data/locales/fa-AF';
import * as pashto from '../data/locales/ps-AF';
import type { TranslationKey } from '../data/locales/fa-AF';
import type { Difficulty, SubjectId } from '../data/schema';

export type AppLang = 'fa-AF' | 'ps-AF';
export type { TranslationKey };
type Variables = Record<string, string | number>;
type Listener = (lang: AppLang) => void;

const STORAGE_KEY = profileStorageKey('kankor-lang');
const DEFAULT_LANG: AppLang = 'fa-AF';
const messages = { 'fa-AF': dari.faAF, 'ps-AF': pashto.psAF };
const labels = { 'fa-AF': dari, 'ps-AF': pashto };
const listeners = new Set<Listener>();
let activeLang: AppLang | undefined;

function validateLang(value: unknown): AppLang {
  return value === 'ps-AF' ? value : DEFAULT_LANG;
}

function readLang(): AppLang {
  try {
    return validateLang(globalThis.localStorage?.getItem(STORAGE_KEY));
  } catch {
    return activeLang ?? DEFAULT_LANG;
  }
}

export function getLang(): AppLang {
  return activeLang ?? readLang();
}

function applyLang(lang: AppLang): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = 'rtl';
  }
  activeLang = lang;
}

export function setLang(lang: AppLang): void {
  const validated = validateLang(lang);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, validated);
  } catch {
    // The preference still applies for this session when storage is unavailable.
  }
  applyLang(validated);
  for (const listener of listeners) listener(validated);
}

export function initLang(): AppLang {
  const lang = readLang();
  applyLang(lang);
  return lang;
}

export function subscribeLang(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function t(key: TranslationKey, vars?: Variables, lang: AppLang = getLang()): string {
  const message = messages[lang][key];
  if (!vars) return message;
  return message.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : placeholder,
  );
}

// Data can contain new canonical labels before translations are available.
function displayLabel(map: Readonly<Record<string, string>>, value: string): string {
  return Object.prototype.hasOwnProperty.call(map, value) ? map[value] : value;
}

export function subjectLabel(id: SubjectId, lang: AppLang = getLang()): string {
  return displayLabel(labels[lang].subjectLabels, id);
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribeLang, getLang, () => DEFAULT_LANG);
  const { difficultyLabels, fieldLabels } = labels[lang];

  return {
    lang,
    setLang,
    t: (key: TranslationKey, vars?: Variables) => t(key, vars, lang),
    subjectLabel: (id: SubjectId) => subjectLabel(id, lang),
    difficultyLabel: (diff: Difficulty) => displayLabel(difficultyLabels, diff),
    fieldLabel: (field: string) => displayLabel(fieldLabels, field),
  };
}
