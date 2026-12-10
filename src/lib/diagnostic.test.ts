import { describe, expect, it } from 'vitest';
import type { AnswerRecord } from '../data/schema';
import { buildQuickDiagnostic, diagnosticGroupEntries, studyPriorities } from './diagnostic';

describe('quick diagnostic blueprint', () => {
  it('gives each group four seats independently of installed pack size', () => {
    const available = { ریاضیات: 600, فزیک: 300, کیمیا: 20, بیولوژی: 10, تاریخ: 5000,
      جغرافیه: 5, 'علوم دینی': 5, دری: 30, پشتو: 10, انگلیسی: 10 };
    const quiz = buildQuickDiagnostic(available);
    expect(quiz.mode).toBe('diagnostic');
    expect(quiz.durationSec).toBe(1080);
    expect(diagnosticGroupEntries.map(([, subjects]) =>
      subjects.reduce((total, subject) => total + (quiz.counts[subject] ?? 0), 0))).toEqual([4, 4, 4, 4]);
    expect(quiz.counts).toMatchObject({ ریاضیات: 4, فزیک: 2, کیمیا: 1, بیولوژی: 1 });
  });

  it('redistributes missing seats and respects a small bank', () => {
    expect(buildQuickDiagnostic({ ریاضیات: 40, فزیک: 2, تاریخ: 9 }).counts).toEqual({ ریاضیات: 7, فزیک: 2, تاریخ: 7 });
    expect(buildQuickDiagnostic({ ریاضیات: 1, فزیک: 1 })).toEqual({
      mode: 'diagnostic', counts: { ریاضیات: 1, فزیک: 1 }, durationSec: 135,
    });
    expect(buildQuickDiagnostic({}).counts).toEqual({});
  });

  it('ranks weak subjects, retains the weakest tested topic, and reports group accuracy', () => {
    const answer: AnswerRecord = {
      attemptId: 'readiness', questionId: 'a', subject: 'فزیک',
      selectedIndex: 1, correct: false, topic: 'میخانیک', timeSpentSec: 3,
    };
    const result = studyPriorities([
      { subject: 'ریاضیات', total: 4, correct: 4, wrong: 0, unanswered: 0 },
      { subject: 'فزیک', total: 2, correct: 0, wrong: 1, unanswered: 1 },
      { subject: 'تاریخ', total: 2, correct: 1, wrong: 1, unanswered: 0 },
    ], [answer]);
    expect(result.groups.map(({ group, ratio }) => [group, ratio])).toEqual([['math', 1], ['natural', 0], ['social', 0.5]]);
    expect(result.priorities).toEqual([
      { subject: 'فزیک', total: 2, correct: 0, ratio: 0, topic: 'میخانیک' },
      { subject: 'تاریخ', total: 2, correct: 1, ratio: 0.5, topic: undefined },
    ]);
  });
});
