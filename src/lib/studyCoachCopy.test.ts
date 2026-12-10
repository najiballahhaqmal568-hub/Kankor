import { expect, it } from 'vitest';
import { studyCoachCopy } from './studyCoachCopy';

const fresh = { taggedMistakes: 0, carelessMistakes: 0, streakDays: 0, streakStatus: 'none' as const, hasStudyHistory: false };
const prior = { averageSec: 60, accuracy: 0.8, count: 5 };

it('recognizes faster measured answers when accuracy held, ahead of the other signals', () => {
  const input = { ...fresh, taggedMistakes: 5, carelessMistakes: 4, pace: { prior, latest: { ...prior, averageSec: 48 } } };
  expect(studyCoachCopy(input)).toEqual({ key: 'coach.pace' });
  expect(studyCoachCopy(input)).toEqual(studyCoachCopy(input));
});

it('prefers a concrete pause suggestion when careless tags dominate a useful sample', () => {
  expect(studyCoachCopy({ ...fresh, taggedMistakes: 5, carelessMistakes: 3,
    pace: { prior, latest: { ...prior, averageSec: 42, accuracy: 0.6 } } })).toEqual({ key: 'coach.careless' });
  expect(studyCoachCopy({ ...fresh, taggedMistakes: 2, carelessMistakes: 2 }).key).toBe('coach.start');
});

it('celebrates an active streak, gives a warm restart after a break, and keeps first-run advice simple', () => {
  expect(studyCoachCopy({ ...fresh, streakStatus: 'active', streakDays: 4, hasStudyHistory: true }))
    .toEqual({ key: 'coach.streak', days: 4 });
  expect(studyCoachCopy({ ...fresh, hasStudyHistory: true })).toEqual({ key: 'coach.restart' });
  expect(studyCoachCopy(fresh)).toEqual({ key: 'coach.start' });
});
