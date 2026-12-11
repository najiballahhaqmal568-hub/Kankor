import { describe, expect, it } from 'vitest';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { Attempt } from '../data/schema';
import { localizePlanReason, localizePlanTaskTitle } from '../lib/planCopy';
import { computeFinalMonthRounds, generateFinalMonthTasks, isFirstCurriculumPassComplete } from './finalMonth';

const commitment: PlanCommitment = {
  id: 'final-study', targetField: 'طب', targetProgramId: 'target', examDateIso: '2026-04-02',
  dailyMinutes: 45, learnerStage: 'grade12', studyMode: 'independent', active: true,
  createdAt: Date.parse('2026-02-01'), updatedAt: Date.parse('2026-02-01'),
};

function mock(finishedAt: number, score: number, biology = 7, chemistry = 6,
  mode: Exclude<Attempt['mode'], 'form' | 'weekly' | 'duel' | 'teacher'> = 'full'): Attempt {
  return {
    id: `mock-${finishedAt}`, mode, blueprint: { mode, durationSec: 180 * 60, counts: {} },
    questionIds: [], startedAt: finishedAt - 100, finishedAt, durationSec: 100,
    score, total: 100,
    perSubject: Object.entries({ بیولوژی: biology, کیمیا: chemistry }).map(([subject, correct]) => ({
      subject, total: 10, correct, wrong: 10 - correct, unanswered: 0,
    })),
  };
}

const challengingMocks = [mock(200, 80, 2, 4), mock(300, 65, 3, 5)];

it('localizes a final-month recommendation and a stored cycle title for display', () => {
  const result = generateFinalMonthTasks(commitment, [], ALL_CURRICULUM_NODES, '2026-03-08');
  const simulation = result.tasks.find(({ activity }) => activity === 'simulation')!;
  expect(localizePlanReason(result.reasonDari, 'ps-AF')).toContain('له څلورو دورو پیل وکړه');
  expect(localizePlanTaskTitle(simulation.title, 'ps-AF')).toBe('بشپړه تمریني ازموینه — له ۴ دورو څخه ۱مه دوره');
  expect(simulation.title).toBe('شبیه‌ساز کامل آزمون — دور ۱ از ۴');
  expect(localizePlanReason('پیش از دورهٔ نهایی وقت کافی برای این وظیفه نمانده است.', 'ps-AF'))
    .toBe('تر وروستي پړاو مخکې دې دندې ته پوره وخت نه دی پاتې.');
});

describe('computeFinalMonthRounds', () => {
  it('starts with four rounds and a supportive explanation without mock data', () => {
    expect(computeFinalMonthRounds([], 30)).toEqual({
      targetRounds: 4, reasonDari: expect.stringContaining('مرور'), scoreVariancePct: 0, weakSubjects: [],
    });
  });

  it('adds rounds for either score spread or two subjects averaging below half', () => {
    expect(computeFinalMonthRounds([mock(200, 80), mock(300, 65)], 30)).toMatchObject({
      targetRounds: 6, scoreVariancePct: 15, weakSubjects: [],
    });
    expect(computeFinalMonthRounds([mock(200, 40, 2, 4)], 30)).toMatchObject({
      targetRounds: 6, scoreVariancePct: 0, weakSubjects: ['بیولوژی', 'کیمیا'],
    });
  });

  it('combines both signals up to eight rounds and orders weak subjects weakest-first', () => {
    expect(computeFinalMonthRounds(challengingMocks, 30)).toMatchObject({
      targetRounds: 8, scoreVariancePct: 15, weakSubjects: ['بیولوژی', 'کیمیا'],
    });
  });

  it('uses the five latest full mocks and excludes diagnostic and subject attempts', () => {
    const attempts = [
      mock(100, 0, 0, 0), mock(900, 0, 0, 0, 'custom'), mock(800, 0, 0, 0, 'subject'),
      mock(400, 70), mock(300, 70), mock(500, 70), mock(200, 70), mock(600, 70),
    ];
    expect(computeFinalMonthRounds(attempts, 30)).toMatchObject({
      targetRounds: 4, scoreVariancePct: 0, weakSubjects: [],
    });
  });

  it.each([[23, 7], [12, 4], [11, 3], [3, 1], [1, 0]])('fits %i days to %i rounds', (days, rounds) => {
    expect(computeFinalMonthRounds(challengingMocks, days)).toMatchObject({
      targetRounds: rounds, reasonDari: expect.stringContaining('روز آخر'),
    });
  });
});

describe('generateFinalMonthTasks', () => {
  it('schedules eight ordered cycles, daily SRS, and only calm review on the last day', () => {
    const result = generateFinalMonthTasks(commitment, challengingMocks, ALL_CURRICULUM_NODES, '2026-02-09');
    const { tasks } = result;
    expect(result.targetRounds).toBe(8);
    expect(tasks[0].dateIso).toBe('2026-03-03');
    const calm = tasks.filter(({ dateIso }) => dateIso === '2026-04-01');
    expect(calm.map(({ activity, title }) => [activity, title])).toEqual([
      ['formula_review', 'مرور آرام فرمول‌ها و خلاصه نکات کلیدی'],
      ['srs_review', 'مرور سبک فلش‌کارت‌ها — بدون مبحث جدید'],
    ]);
    expect(new Set(tasks.filter(({ activity }) => activity === 'srs_review').map(({ dateIso }) => dateIso)).size).toBe(30);
    expect(new Set(tasks.map(({ id }) => id)).size).toBe(tasks.length);
    const phases = tasks.filter(({ activity }) => activity !== 'srs_review' && activity !== 'formula_review');
    expect(phases.map(({ activity }) => activity)).toEqual(
      Array.from({ length: 8 }, () => ['rapid_review', 'simulation', 'remediation']).flat(),
    );
    expect(phases.filter(({ activity }) => activity === 'remediation').every(({ subject }) => subject === 'بیولوژی')).toBe(true);
    expect(phases[1]).toMatchObject({ estMinutes: 180, title: expect.stringContaining('دور ۱ از ۸') });
  });

  it('starts today for a short window and fits every phase before the calm day', () => {
    const { tasks, targetRounds } = generateFinalMonthTasks(commitment, [], ALL_CURRICULUM_NODES, '2026-03-21');
    expect(targetRounds).toBe(4);
    expect(tasks[0].dateIso).toBe('2026-03-21');
    expect(tasks.filter(({ activity }) => activity === 'simulation')).toHaveLength(4);
    expect(tasks.filter(({ activity }) => activity === 'remediation').map(({ subject }) => subject))
      .toEqual(['بیولوژی', 'کیمیا', 'بیولوژی', 'کیمیا']);
    expect(tasks.filter(({ dateIso }) => dateIso === '2026-04-01').map(({ activity }) => activity))
      .toEqual(['formula_review', 'srs_review']);
  });

  it('keeps the calm tasks when only one day is left and schedules nothing once the exam starts', () => {
    const calm = generateFinalMonthTasks(commitment, [], [], '2026-04-01');
    expect(calm.targetRounds).toBe(0);
    expect(calm.tasks.map(({ activity }) => activity)).toEqual(['formula_review', 'srs_review']);
    expect(generateFinalMonthTasks(commitment, [], [], '2026-04-02').tasks).toEqual([]);
  });
});

describe('isFirstCurriculumPassComplete', () => {
  it('requires 80% of actionable study and memorize tasks and ignores other work or history', () => {
    const base = {
      id: 'study', commitmentId: commitment.id, dateIso: '2026-02-01', subject: 'بیولوژی',
      title: 'سلول', activity: 'study_practice', estMinutes: 25, order: 1, status: 'pending',
    } satisfies PlanTask;
    const complete: PlanTask = { ...base, status: 'done' };
    const tasks = [
      complete, { ...complete, id: 'two' }, { ...complete, id: 'three' },
      { ...complete, id: 'four', activity: 'memorize_read' }, base,
      { ...base, id: 'five', status: 'rescheduled' }, { ...base, id: 'six', status: 'dropped' },
      { ...base, id: 'review', activity: 'srs_review' },
    ] satisfies PlanTask[];
    expect(isFirstCurriculumPassComplete(tasks)).toBe(true);
    expect(isFirstCurriculumPassComplete([...tasks, { ...base, id: 'extra' }])).toBe(false);
    expect(isFirstCurriculumPassComplete([tasks[tasks.length - 1]])).toBe(false);
  });
});
