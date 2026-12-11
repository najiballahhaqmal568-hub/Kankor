import { describe, expect, it } from 'vitest';
import { computeMistakeDna, computeTimeAutopsy } from './mistakeAnalytics';

describe('time autopsy', () => {
  const base = { questionId: 'base', subject: 'geography-fixture', topic: 'chapter', isCorrect: false, isAnswered: true };

  it('distinguishes costly misses from slow correct answers and counts opened blanks', () => {
    const answers = [
      { ...base, questionId: 'wrong', timeSpentMs: 120_000 },
      { ...base, questionId: 'blank', isAnswered: false, timeSpentMs: 170_000 },
      { ...base, questionId: 'correct', isCorrect: true, timeSpentMs: 150_000 },
      { ...base, questionId: 'fast', subject: 'history-fixture', timeSpentMs: 1_000 },
      { ...base, questionId: 'exactly-12', subject: 'history-fixture', timeSpentMs: 12_000 },
      { ...base, questionId: 'unvisited', isAnswered: false },
    ];
    const result = computeTimeAutopsy({ answers, durationSec: 360, totalQuestions: answers.length });
    expect(result).toMatchObject({
      hasTimingData: true, idealPaceSec: 60, medianSec: 120, bleedThresholdSec: 120, totalBleedSec: 290,
      unansweredCount: 2,
      subjectTiming: [
        { subject: 'geography-fixture', averageSec: 440 / 3, count: 3 },
        { subject: 'history-fixture', averageSec: 6.5, count: 2 },
      ],
    });
    if (!result.hasTimingData) throw new Error('Expected recorded timing');
    expect(result.bleedQuestions.map(({ questionId }) => questionId)).toEqual(['blank', 'wrong']);
    expect(result.rushedWrongQuestions.map(({ questionId }) => questionId)).toEqual(['fast']);
    expect(answers[0].questionId).toBe('wrong');
  });

  it('returns no analysis for legacy, unvisited, or invalid timings', () => {
    const answers = [undefined, 0, -1, Infinity, NaN].map((timeSpentMs) => ({ ...base, timeSpentMs }));
    expect(computeTimeAutopsy({ answers, durationSec: 0, totalQuestions: 0 })).toEqual({ hasTimingData: false });
    expect(computeTimeAutopsy({ answers: [], durationSec: 123, totalQuestions: 0 })).toEqual({ hasTimingData: false });
  });

  it('guards division by zero, applies both floors, and takes the even median', () => {
    const answers = [
      { ...base, timeSpentMs: 25_250 },
      { ...base, questionId: 'short-blank', isAnswered: false, timeSpentMs: 1_000 },
    ];
    expect(computeTimeAutopsy({ answers, durationSec: 0, totalQuestions: 0 })).toMatchObject({
      idealPaceSec: 15, bleedThresholdSec: 90, medianSec: 13.125, rushedWrongQuestions: [], unansweredCount: 1,
    });
    expect(computeTimeAutopsy({ answers, durationSec: 60, totalQuestions: 0 })).toMatchObject({
      idealPaceSec: 60, bleedThresholdSec: 120,
    });
  });
});

describe('mistake DNA', () => {
  it('keeps all five labels with zero shares for an empty history', () => {
    const dna = computeMistakeDna([]);
    expect(dna).toMatchObject({ totalWrong: 0, taggedCount: 0, dominantTag: undefined, bySubject: [] });
    expect(dna.breakdown).toHaveLength(5);
    expect(dna.breakdown.every(({ count, share }) => count === 0 && share === 0)).toBe(true);
  });

  it('requires three tags for history and accepts one for an individual exam', () => {
    const wrong = [{ subject: 'subject-a', mistakeTag: 'concept' as const }, { subject: 'subject-a' }];
    expect(computeMistakeDna(wrong)).toMatchObject({ totalWrong: 2, taggedCount: 1, dominantTag: undefined });
    expect(computeMistakeDna(wrong, 'exam')).toMatchObject({
      totalWrong: 2, taggedCount: 1, dominantTag: 'concept',
      bySubject: [{ subject: 'subject-a', totalWrong: 2, taggedCount: 1, dominantTag: 'concept' }],
    });
  });

  it('ranks by count with a stable tie break and computes subject thresholds independently', () => {
    const wrong = [
      { subject: 'subject-a', mistakeTag: 'forgot' }, { subject: 'subject-a', mistakeTag: 'forgot' },
      { subject: 'subject-a', mistakeTag: 'concept' }, { subject: 'subject-b', mistakeTag: 'rushed' },
      { subject: 'subject-b', mistakeTag: 'rushed' }, { subject: 'subject-c', mistakeTag: 'calculation' },
      { subject: 'subject-c' },
    ] as const;
    const dna = computeMistakeDna(wrong);
    expect(dna.dominantTag).toBe('rushed');
    expect(dna.breakdown).toEqual([
      { tag: 'rushed', count: 2, share: 2 / 6 },
      { tag: 'forgot', count: 2, share: 2 / 6 },
      { tag: 'calculation', count: 1, share: 1 / 6 },
      { tag: 'concept', count: 1, share: 1 / 6 },
      { tag: 'between_two', count: 0, share: 0 },
    ]);
    expect(dna.bySubject).toEqual([
      { subject: 'subject-a', totalWrong: 3, taggedCount: 3, dominantTag: 'forgot' },
      { subject: 'subject-b', totalWrong: 2, taggedCount: 2, dominantTag: undefined },
      { subject: 'subject-c', totalWrong: 2, taggedCount: 1, dominantTag: undefined },
    ]);
  });
});
