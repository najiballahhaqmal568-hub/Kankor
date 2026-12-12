import { profileStorageKey } from './studentProfiles';
import { useSyncExternalStore } from 'react';
import { isMistakeTag, MISTAKE_TAGS, type MistakeTag } from '../data/schema';

export const MISTAKE_CAUSES = ['careless', 'forgot-rule', 'misread', 'concept-gap'] as const;
export type MistakeCause = (typeof MISTAKE_CAUSES)[number];

export interface MistakeReflection {
  questionId: string;
  subjectId: string;
  cause: MistakeCause;
  updatedAt: number;
}

export const STUDY_MISTAKE_CAUSES = [...MISTAKE_TAGS, ...MISTAKE_CAUSES] as const;
export type StudyMistakeCause = MistakeTag | MistakeCause;
export type StudyMistakeReflection = Omit<MistakeReflection, 'cause'> & { cause: StudyMistakeCause };

export function isStudyMistakeCause(value: unknown): value is StudyMistakeCause {
  return isMistakeTag(value) || isMistakeCause(value);
}

export const MAX_MISTAKE_REFLECTIONS = 1000;
const KEY = profileStorageKey('kankor-mistake-reflections');
const EMPTY: readonly MistakeReflection[] = [];
const listeners = new Set<() => void>();
let cached = EMPTY;
let previousRaw: string | null | undefined;

export function isMistakeCause(value: unknown): value is MistakeCause {
  return MISTAKE_CAUSES.some((cause) => cause === value);
}

function isReflection(value: unknown): value is MistakeReflection {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 4 &&
    typeof row.questionId === 'string' && row.questionId.trim().length > 0 &&
    typeof row.subjectId === 'string' && row.subjectId.trim().length > 0 && isMistakeCause(row.cause) &&
    typeof row.updatedAt === 'number' && Number.isSafeInteger(row.updatedAt) && row.updatedAt >= 0;
}

export function isMistakeReflectionList(value: unknown): value is MistakeReflection[] {
  return Array.isArray(value) && value.length <= MAX_MISTAKE_REFLECTIONS && value.every(isReflection) &&
    new Set(value.map(({ questionId }) => questionId)).size === value.length;
}

export function getMistakeReflections(): readonly MistakeReflection[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== previousRaw) {
      previousRaw = raw;
      try {
        const parsed: unknown = raw === null ? EMPTY : JSON.parse(raw);
        cached = isMistakeReflectionList(parsed) ? parsed : EMPTY;
      } catch { cached = EMPTY; }
    }
  } catch { /* The in-memory snapshot still works in this session. */ }
  return cached;
}

export function replaceMistakeReflections(rows: readonly MistakeReflection[]): void {
  getMistakeReflections();
  cached = rows.length ? [...rows].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_MISTAKE_REFLECTIONS) : EMPTY;
  try {
    if (cached.length) {
      const raw = JSON.stringify(cached);
      localStorage.setItem(KEY, raw);
      previousRaw = raw;
    } else {
      localStorage.removeItem(KEY);
      previousRaw = null;
    }
  } catch { /* Keep the new snapshot if storage is unavailable or full. */ }
  for (const listener of listeners) listener();
}

export function toggleMistakeCause(questionId: string, subjectId: string, cause: MistakeCause, now = Date.now()): void {
  const rows = getMistakeReflections();
  const previous = rows.find((row) => row.questionId === questionId);
  const next = rows.filter((row) => row.questionId !== questionId);
  if (previous?.cause !== cause || previous.subjectId !== subjectId) {
    const row = { questionId, subjectId, cause, updatedAt: now };
    if (!isReflection(row)) return;
    next.unshift(row);
  }
  replaceMistakeReflections(next);
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === KEY || event.key === null) listener(); };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); };
}

export function useMistakeReflections() {
  return useSyncExternalStore(subscribe, getMistakeReflections, () => EMPTY);
}

export function rankMistakeCauses(reflections: readonly StudyMistakeReflection[]) {
  const counts = new Map<StudyMistakeCause, number>();
  for (const { cause } of reflections) counts.set(cause, (counts.get(cause) ?? 0) + 1);
  return STUDY_MISTAKE_CAUSES.flatMap((cause) => {
    const count = counts.get(cause);
    return count ? [{ cause, count, ratio: count / reflections.length }] : [];
  }).sort((a, b) => b.count - a.count);
}
