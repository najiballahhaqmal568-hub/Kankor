import { describe, expect, it } from 'vitest';
import { t } from '../lib/i18n';
import { computeFamilyReport, formatFamilyReportText } from './familyReport';

const DAY = 86_400_000;
const nowMs = new Date(2026, 11, 11, 12).getTime();
const masterySummary = { masteredCount: 2, installedNodesCount: 6 };
const compute = (input: Partial<Parameters<typeof computeFamilyReport>[0]> = {}) =>
  computeFamilyReport({ answers: [], attempts: [], masterySummary, nowMs, ...input });
const response = (daysAgo: number, subject: string, correct: boolean, attemptId = 'practice', timeSpentMs?: number) =>
  ({ answeredAt: nowMs - daysAgo * DAY, subject, correct, attemptId, selectedIndex: 0, timeSpentMs });

describe('offline family report', () => {
  it('uses the seven-day boundary, date fallback, and distinct active days', () => {
    const report = compute({
      answers: [
        response(0, 'alpha', true, 'practice', 1_250), response(0.1, 'alpha', false, 'practice', 500),
        { ...response(1, 'beta', true, 'recent', 2_500), answeredAt: undefined },
        response(7, 'alpha', true), response(-1, 'alpha', true),
        { ...response(2, 'beta', false, 'blank', 50_000), selectedIndex: null },
        { ...response(2, 'beta', true), answeredAt: undefined },
      ],
      attempts: [{ id: 'recent', finishedAt: nowMs - DAY, durationSec: 60 },
        { id: 'older', finishedAt: nowMs - 7 * DAY, durationSec: 60 }],
    });
    expect(report).toMatchObject({ activeDaysCount: 2, solvedCount: 3, completedExamsCount: 1,
      studyTimeSec: 4.25, hasTiming: true, accuracy: 2 / 3, accuracyDelta: null, hasActivity: true });
    expect(report.topSubjects).toEqual([{ subject: 'alpha', solvedCount: 2, accuracy: 0.5 },
      { subject: 'beta', solvedCount: 1, accuracy: 1 }]);
  });

  it('uses the whole recorded exam duration once and flags missing practice time', () => {
    const report = compute({
      answers: [
        response(2, 'alpha', true, 'legacy', 25_250), response(2, 'alpha', true, 'legacy'),
        response(2, 'alpha', false, 'legacy'),
        response(3, 'alpha', true, 'complete', 12_500),
        response(4, 'alpha', true, 'practice', 2_500), response(4, 'alpha', true),
      ],
      attempts: [{ id: 'legacy', finishedAt: nowMs - 2 * DAY, durationSec: 80 },
        { id: 'complete', finishedAt: nowMs - 3 * DAY, durationSec: 200 }],
    });
    expect(report).toMatchObject({ studyTimeSec: 95, completedExamsCount: 2, usesExamDuration: true, hasUntimedAnswers: true });
    expect(compute({ answers: [response(1, 'alpha', true)] })).toMatchObject({ studyTimeSec: 0, hasTiming: false });
  });

  it('ranks actual subjects and compares only sufficiently sampled periods', () => {
    const current = [
      ...Array.from({ length: 4 }, () => response(1, 'alpha', true)),
      ...Array.from({ length: 3 }, () => response(2, 'beta', true)),
      ...Array.from({ length: 2 }, () => response(3, 'gamma', false)),
      response(1, 'delta', true),
    ];
    const previous = [
      ...Array.from({ length: 3 }, () => response(8, 'alpha', false)),
      ...Array.from({ length: 3 }, () => response(9, 'beta', true)),
      response(8, 'delta', false),
    ];
    const report = compute({ answers: [...current, ...previous] });
    expect(report.topSubjects.map(({ subject }) => subject)).toEqual(['alpha', 'beta', 'gamma']);
    expect(report.mostImprovedSubject).toMatchObject({ subject: 'alpha', delta: 1 });
    expect(report.accuracyDelta).toBeCloseTo(0.8 - 3 / 7);
    expect(compute({ answers: [...current, ...previous.slice(0, 4)] }).accuracyDelta).toBeNull();
    expect(compute({ answers: [...current, ...previous.slice(0, 2)] }).mostImprovedSubject).toBeNull();
  });

  it.each(['fa-AF', 'ps-AF'] as const)('formats an honest, localized report in %s', (lang) => {
    const blank = compute();
    expect(blank).toMatchObject({ accuracy: null, accuracyDelta: null, hasActivity: false });
    const text = formatFamilyReportText(compute({
      answers: [response(1, 'موضوع تازه', true, 'practice', 90_000)],
      calcStats: [{ category: 'decimal_roots', correct: 9, elapsedMs: 1000 }],
    }), lang, 'هدف 12');
    expect(text).toContain(t('family.title', undefined, lang));
    expect(text).toMatch(/[۰-۹]{4}/u);
    expect(text).toContain('هدف ۱۲');
    expect(text).toContain('موضوع تازه');
    expect(text).toContain('۱۰۰٪');
    expect(text).not.toMatch(/[0-9]|\{[a-z]+\}|پیش‌بینی|تخمین|اټکل/u);
    expect(formatFamilyReportText(blank, lang)).not.toContain('٪');
  });
});
