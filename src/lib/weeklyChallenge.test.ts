import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import type { Attempt } from '../data/schema';
import { diagnosticGroupEntries } from './diagnostic';
import { buildWeeklyChallenge, challengeDateRange, currentChallengeId, isChallengeId, weeklyProgress } from './weeklyChallenge';

const ids = (id: string, pool = ALL_QUESTIONS) => buildWeeklyChallenge(id, pool).questions.map((q) => q.id);

function completed(challengeId: string, finishedAt: number): Attempt {
  return {
    id: String(finishedAt), mode: 'weekly', challengeId,
    blueprint: { mode: 'weekly', challengeId, counts: {}, durationSec: 60 },
    questionIds: [], startedAt: finishedAt - 100, finishedAt, durationSec: 0,
    score: 0, total: 1, perSubject: [],
  };
}

describe('offline weekly editions', () => {
  it('uses the Monday boundary in Kabul and the ISO week-year', () => {
    expect(currentChallengeId(Date.parse('2026-01-04T19:29:59Z'))).toBe('2026-W01');
    expect(currentChallengeId(Date.parse('2026-01-04T19:30:00Z'))).toBe('2026-W02');
    expect(currentChallengeId(Date.parse('2021-01-01T00:00:00Z'))).toBe('2020-W53');
    expect(isChallengeId('2021-W53')).toBe(false);
    expect(isChallengeId('2020-W53')).toBe(true);
    expect(challengeDateRange('2026-W01', 'fa-AF')).toMatch(/[۰-۹].+ – .+[۰-۹]/u);
  });

  it('has a stable, duplicate-free order for the same week and varies across weeks', () => {
    const pool = [...ALL_QUESTIONS].reverse();
    const edition = ids('2026-W02');
    expect(edition).toHaveLength(20);
    expect(new Set(edition).size).toBe(20);
    expect(ids('2026-W02', pool)).toEqual(edition);
    expect(ids('2026-W03')).not.toEqual(edition);
    expect([...ids('2026-W03')].sort()).not.toEqual([...edition].sort());
    expect(edition).not.toContain('rahnamoon-1405-r1-q21');
  });

  it('splits seats across available groups and never samples packs or duplicate IDs', () => {
    const base = ALL_QUESTIONS.find(({ verified }) => verified)!;
    const pool = diagnosticGroupEntries.flatMap(([, subjects]) =>
      subjects.flatMap((subject) => Array.from({ length: 10 }, (_, index) =>
        ({ ...base, subject, id: `${subject}-${index}` }),
      )),
    );
    pool.push(pool[0], { ...base, id: 'foreign-pack', packId: 'history-001' });
    const { blueprint, questions } = buildWeeklyChallenge('2026-W03', pool);
    expect(diagnosticGroupEntries.map(([, subjects]) =>
      subjects.reduce((total, subject) => total + (blueprint.counts[subject] ?? 0), 0))).toEqual([5, 5, 5, 5]);
    expect(new Set(questions.map(({ id }) => id)).size).toBe(20);
    expect(questions.some(({ packId }) => !!packId)).toBe(false);
    expect(buildWeeklyChallenge('2026-W03').blueprint.counts).toMatchObject({ ریاضیات: 10, فزیک: 4, کیمیا: 3, بیولوژی: 3 });
    expect(buildWeeklyChallenge('2026-W03', [base, base]).questions).toEqual([base]);
  });

  it('counts unique consecutive weeks across New Year and permits the current week in progress', () => {
    const attempts = [completed('2020-W53', 1), completed('2021-W01', 2), completed('2021-W01', 3)];
    expect(weeklyProgress(attempts, '2021-W01')).toEqual({ latest: attempts[2], streak: 2 });
    expect(weeklyProgress(attempts, '2021-W02')).toEqual({ latest: undefined, streak: 2 });
    expect(weeklyProgress(attempts, '2021-W03')).toEqual({ latest: undefined, streak: 0 });
  });
});
