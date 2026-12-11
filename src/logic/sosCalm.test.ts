import { describe, expect, it } from 'vitest';
import { computeSosSnapshot, selectConfidenceQuestions } from './sosCalm';
import type { StudyEvidence } from './studyEvidence';

const nowMs = new Date(2026, 11, 11, 12).getTime();
const day = 86_400_000;
const answer = (questionId: string, correct: boolean, answeredAt?: number): StudyEvidence =>
  ({ questionId, correct, answeredAt, selectedIndex: 0 });
const questions = [
  { id: 'a', difficulty: 'آسان', verified: true },
  { id: 'b', difficulty: 'آسان', verified: false },
  { id: 'c', difficulty: 'دشوار', verified: true },
  { id: 'd', difficulty: 'متوسط', verified: true },
  { id: 'e', difficulty: 'آسان', verified: true },
  { id: 'f', difficulty: 'ثبت‌نشده', verified: true },
  { id: 'g', difficulty: 'متوسط', verified: true },
];

describe('calm practice', () => {
  it('shows no invented proofs for new learners, ignores future records and unanswered rows', () => {
    expect(computeSosSnapshot({ nowMs, questions, masterySummary: { masteredCount: 0 }, answers: [] }).proofs).toEqual([]);
    const answers = [answer('a', true, nowMs + day), { ...answer('d', true, nowMs), selectedIndex: null }];
    expect(computeSosSnapshot({ nowMs, questions, masterySummary: { masteredCount: 0 }, answers }).proofs).toEqual([]);
  });

  it('only credits positive progress with dated, non-overlapping samples and limits proofs to three', () => {
    const answers = Array.from({ length: 20 }, (_, i) => answer('a', i >= 10, nowMs - (20 - i) * day));
    expect(computeSosSnapshot({ nowMs, questions, masterySummary: { masteredCount: 4 }, answers }).proofs)
      .toEqual([{ kind: 'solved', count: 20 }, { kind: 'mastered', count: 4 }, { kind: 'improved', first: 0, recent: 1 }]);
    const noImprovement = answers.map((row) => ({ ...row, correct: true }));
    expect(computeSosSnapshot({ nowMs, questions, masterySummary: { masteredCount: 0 }, answers: noImprovement }).proofs)
      .toEqual([{ kind: 'solved', count: 20 }, { kind: 'days', count: 20 }]);
    expect(computeSosSnapshot({ nowMs, questions, masterySummary: { masteredCount: 0 },
      answers: answers.map((row) => ({ ...row, answeredAt: undefined })) }).proofs)
      .toEqual([{ kind: 'solved', count: 20 }]);
  });

  it('puts familiar easy or medium questions first, then easiest verified installed content', () => {
    const answers = [answer('d', true), answer('b', true), answer('c', true), answer('g', false)];
    expect(selectConfidenceQuestions(questions, answers).map(({ id }) => id)).toEqual(['d', 'a', 'e', 'g', 'c']);
    expect(selectConfidenceQuestions(questions, [], 2).map(({ id }) => id)).toEqual(['a', 'e']);
    expect(selectConfidenceQuestions(questions.slice(0, 1), []).map(({ id }) => id)).toEqual(['a']);
  });
});
