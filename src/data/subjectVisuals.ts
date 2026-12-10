import type { CanonicalSubjectId } from './subjects';

const SUBJECT_VISUALS = {
  ریاضیات: { key: 'math', legacyIcon: '📐', path: 'M3 15V3l12 12H3Zm0-4h4v4' },
  فزیک: { key: 'physics', legacyIcon: '⚛️', path: 'M10 2 4 10h5l-1 6 6-8H9l1-6Z' },
  کیمیا: { key: 'chemistry', legacyIcon: '🧪', path: 'M6 3h6M7 3v5l-4 5a1.5 1.5 0 0 0 1 2.5h10a1.5 1.5 0 0 0 1-2.5L11 8V3M5 11h8' },
  بیولوژی: { key: 'biology', legacyIcon: '🧬', path: 'M3 15 13 5M6 12C2 4 10 3 15 3c0 5-1 13-9 9Z' },
  دری: { key: 'dari', legacyIcon: '📖', path: 'M9 5C7 3 4 3 2 4v10c2-1 5-1 7 1 2-2 5-2 7-1V4c-2-1-5-1-7 1Zm0 0v10' },
  پشتو: { key: 'pashto', legacyIcon: '📜', path: 'M4 13c-2-2-2-6 0-8 3-3 10-2 12 1-2 1-3 3-3 6H8l-3 3v-3H4m3-4h4' },
  انگلیسی: { key: 'english', legacyIcon: '🔤', path: 'M3 14 9 3l6 11M5.2 10h7.6' },
  'علوم دینی': { key: 'religious', legacyIcon: '🕌', path: 'M4 15V9l5-6 5 6v6H4Zm3 0v-3a2 2 0 0 1 4 0v3' },
  تاریخ: { key: 'history', legacyIcon: '🏛️', path: 'M2 7 9 3l7 4H2Zm2 2v5m5-5v5m5-5v5M2 15h14' },
  جغرافیه: { key: 'geography', legacyIcon: '🗺️', path: 'M9 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 0c-4 4-4 10 0 14 4-4 4-10 0-14ZM2 9h14' },
} as const satisfies Record<CanonicalSubjectId, { key: string; legacyIcon: string; path: string }>;

const FALLBACK = { key: 'default', legacyIcon: '📘', path: 'M4 3h10v12H4a2 2 0 0 1 0-4h10M4 3a2 2 0 0 0-2 2v8m5-6h4' } as const;

export function getSubjectVisual(subject: string) {
  return Object.prototype.hasOwnProperty.call(SUBJECT_VISUALS, subject)
    ? SUBJECT_VISUALS[subject as CanonicalSubjectId] : FALLBACK;
}
