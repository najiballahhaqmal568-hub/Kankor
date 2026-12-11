import { expect, it } from 'vitest';
import { retryMissedIds } from './retryMissed';

it('keeps wrong and unanswered questions in exam order, skipping missing packs and duplicates', () => {
  const attempt = { score: 1, total: 5, questionIds: ['wrong', 'correct', 'removed', 'blank', 'wrong', 'unrecorded'] };
  const answers = [
    { questionId: 'blank', selectedIndex: null, correct: false },
    { questionId: 'correct', selectedIndex: 2, correct: true },
    { questionId: 'wrong', selectedIndex: 1, correct: false },
    { questionId: 'removed', selectedIndex: 1, correct: false },
  ];
  expect(retryMissedIds(attempt, answers, new Set(['wrong', 'correct', 'blank', 'unrecorded'])))
    .toEqual(['wrong', 'blank', 'unrecorded']);
});

it('returns no IDs for a perfect attempt or where no missed questions are available', () => {
  expect(retryMissedIds({ score: 1, total: 1, questionIds: ['correct'] }, [], new Set(['correct']))).toEqual([]);
  expect(retryMissedIds({ score: 0, total: 1, questionIds: ['removed'] }, [], new Set())).toEqual([]);
});
