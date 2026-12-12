import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCorrectIndex } from '../data/schema';
import { getPracticeRecallDelayHours, summarizePractice } from './practiceResult';

const sample = ALL_QUESTIONS.find(({ verified }) => verified)!;
const question = (id: string, chapter_ref: string) => ({ ...sample, id, chapter_ref });
const correct = getCorrectIndex(sample);
const wrong = (correct + 1) % sample.options.length;

describe('practice recall timing', () => {
  it('defaults to 48 hours for missing, sparse, or mixed evidence', () => {
    expect(getPracticeRecallDelayHours()).toBe(48);
    expect(getPracticeRecallDelayHours({ answered: 1, missed: 1, guessed: 0 })).toBe(48);
    expect(getPracticeRecallDelayHours({ answered: 3, missed: 0, guessed: 1 })).toBe(48);
  });

  it('uses 24 hours for at least half uncertain and 72 hours after consistently independent answers', () => {
    expect(getPracticeRecallDelayHours({ answered: 2, missed: 1, guessed: 0 })).toBe(24);
    expect(getPracticeRecallDelayHours({ answered: 4, missed: 1, guessed: 1 })).toBe(24);
    expect(getPracticeRecallDelayHours({ answered: 2, missed: 0, guessed: 0 })).toBe(72);
  });

  it('considers answered guesses once in recall priority and preserves raw results', () => {
    const questions = [question('wrong', 'درس اول'), question('unmarked', 'درس اول'), question('guess-a', 'درس دوم'),
      question('guess-b', 'درس دوم'), question('unanswered', 'درس دوم')];
    const answers = new Map([['wrong', wrong], ['unmarked', correct], ['guess-a', correct], ['guess-b', correct]]);
    const result = summarizePractice({ sessionId: 'practice', questions, answers, flagged: new Set(), durationSec: 8,
      guessed: new Set(['wrong', 'guess-a', 'guess-b', 'unanswered']),
    });

    expect(result).toMatchObject({ answered: 4, correct: 3, guessed: 3, strength: undefined });
    expect(result.missed.map(({ id }) => id)).toEqual(['wrong']);
    expect(result.priority).toMatchObject({ title: 'درس اول', recallEvidence: { answered: 2, missed: 1, guessed: 0 } });
    expect(result.recallTopic).toMatchObject({ title: 'درس دوم', recallEvidence: { answered: 2, missed: 0, guessed: 2 } });
  });
});
