import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import { getFieldWeightProfile, MIN_SUBJECT_WEIGHT } from '../data/fieldWeights';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import {
  buildDiagnosticBlueprint, computeAdjustedWeights, computePlanProgress, createCourseRevisionTasks,
  generateInitialPlan, getTimeBand, replanTasks,
} from './planner';

const today = '2026-03-01';
const plan: PlanCommitment = {
  id: 'my-plan',
  targetField: 'طب',
  targetProgramId: 'target',
  examDateIso: '2026-04-04',
  dailyMinutes: 120,
  learnerStage: 'grade12',
  studyMode: 'independent',
  createdAt: Date.parse('2026-03-01T00:00:00Z'),
  updatedAt: Date.parse('2026-03-01T00:00:00Z'),
  active: true,
};

const node = (id: string) => getCurriculumNode(id)!;
const math = node('math-10-logic');
const biology = node('bio-10-cells');

describe('time bands', () => {
  it.each([
    ['2026-05-31', 'long', 91, 61, '2026-05-01'],
    ['2026-05-30', 'medium', 90, 60, '2026-04-30'],
    ['2026-04-01', 'medium', 31, 1, '2026-03-02'],
    ['2026-03-31', 'final_month', 30, 0, '2026-03-01'],
    ['2026-03-17', 'final_month', 16, 0, '2026-03-01'],
    ['2026-02-28', 'final_month', 0, 0, '2026-03-01'],
  ])('reserves the final period for an exam on %s', (exam, band, daysRemaining, studyDaysBeforeFinalMonth, finalMonthStartIso) => {
    expect(getTimeBand(today, exam)).toEqual({ band, daysRemaining, studyDaysBeforeFinalMonth, finalMonthStartIso });
  });

  it('counts days across leap day and rejects nonexistent calendar dates', () => {
    expect(getTimeBand('2028-02-28', '2028-03-01').daysRemaining).toBe(2);
    expect(() => getTimeBand('2026-02-30', '2026-03-15')).toThrow(RangeError);
  });
});

describe('adjusted weights', () => {
  const { weights: base, coreSubjects } = getFieldWeightProfile('طب');

  it.each(['long', 'medium', 'final_month'] as const)('conserves weight, protects cores and floors, and bounds the shift in %s', (band) => {
    const scores = { بیولوژی: 0.4, کیمیا: 0.42, فزیک: 0.5 };
    const adjusted = computeAdjustedWeights('طب', scores, band);
    let shifted = 0;
    for (const [subject, weight] of Object.entries(adjusted)) {
      expect(weight).toBeGreaterThanOrEqual(MIN_SUBJECT_WEIGHT);
      expect(weight - base[subject]).toBeLessThanOrEqual(12);
      if (coreSubjects.includes(subject)) expect(weight).toBeGreaterThanOrEqual(base[subject]);
      shifted += Math.max(0, weight - base[subject]);
    }
    expect(shifted).toBeGreaterThan(0);
    expect(shifted).toBeLessThanOrEqual({ long: 18, medium: 12, final_month: 8 }[band]);
    expect(Object.values(adjusted).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(100);
  });

  it('spends final-month time on near-mastery topics and gives no boost to deep gaps', () => {
    const scores = { بیولوژی: 0.1, کیمیا: 0.55 };
    const adjusted = computeAdjustedWeights('طب', scores, 'final_month');
    expect(adjusted['بیولوژی']).toBe(base['بیولوژی']);
    expect(adjusted['کیمیا']).toBeGreaterThan(base['کیمیا']);
    expect(computeAdjustedWeights('طب')).toEqual(base);
  });

  it('works with missing or invalid diagnostic scores and never takes time from higher-priority subjects', () => {
    const adjusted = computeAdjustedWeights('طب', { ریاضیات: 0, فزیک: 1, انگلیسی: Number.NaN });
    expect(adjusted['فزیک']).toBe(base['فزیک']);
    expect(adjusted['ریاضیات']).toBeGreaterThan(base['ریاضیات']);
    expect(adjusted['انگلیسی']).toBeLessThanOrEqual(base['انگلیسی']);
  });
});

describe('diagnostic blueprint', () => {
  it('balances 40 questions across the four available science subjects', () => {
    expect(buildDiagnosticBlueprint(ALL_QUESTIONS)).toEqual({
      mode: 'custom',
      counts: { ریاضیات: 10, فزیک: 10, کیمیا: 10, بیولوژی: 10 },
      durationSec: 2400,
    });
  });

  it('caps undersupplied subjects, redistributes slots, and handles an empty bank', () => {
    const mathQs = ALL_QUESTIONS.filter(({ subject }) => subject === 'ریاضیات').slice(0, 5);
    const physics = ALL_QUESTIONS.find(({ subject }) => subject === 'فزیک')!;
    const bank = [...mathQs, physics];
    expect(buildDiagnosticBlueprint(bank, 5.7).counts).toEqual({ ریاضیات: 4, فزیک: 1 });
    expect(buildDiagnosticBlueprint(bank, 40).counts).toEqual({ ریاضیات: 5, فزیک: 1 });
    expect(buildDiagnosticBlueprint([])).toEqual({ mode: 'custom', counts: {}, durationSec: 0 });
  });
});

describe('initial plan', () => {
  it('pairs practice and reading with next-day tests and recall inside the learning period', () => {
    const tasks = generateInitialPlan(plan, [math, biology], today);
    for (const [activity, followup, chapter] of [
      ['study_practice', 'next_day_test', math],
      ['memorize_read', 'next_day_recall', biology],
    ] as const) {
      const lessons = tasks.filter((task) => task.nodeId === chapter.id && task.activity === activity);
      expect(lessons.length).toBeGreaterThan(0);
      expect(lessons.reduce((sum, lesson) => sum + lesson.estMinutes, 0)).toBe(chapter.estMinutes);
      for (const lesson of lessons) {
        const nextDate = new Date(Date.parse(lesson.dateIso) + 86_400_000).toISOString().slice(0, 10);
        expect(tasks).toContainEqual(expect.objectContaining({ activity: followup, nodeId: chapter.id, dateIso: nextDate }));
      }
    }
    const final = tasks.filter(({ dateIso }) => dateIso >= '2026-03-05');
    expect(final.some(({ activity }) => activity === 'simulation')).toBe(true);
    expect(final.every(({ activity }) => activity === 'simulation' || activity === 'srs_review')).toBe(true);
    expect(tasks.filter(({ activity }) => activity === 'srs_review')).toHaveLength(34);
  });

  it('prioritizes earlier grades for younger learners and is deterministic under input reordering', () => {
    const early = node('dari-10-grammar');
    const late = node('bio-12-nutrition');
    const young = { ...plan, learnerStage: 'grade10' } as const;
    const tasks = generateInitialPlan(young, [late, early], today);
    expect(tasks.find((task) => task.nodeId)?.nodeId).toBe(early.id);
    expect(generateInitialPlan(young, [early, late], today)).toEqual(tasks);
    const eleventh = { ...plan, learnerStage: 'grade11' } as const;
    expect(generateInitialPlan(eleventh, [late, node('math-11-matrices')], today)
      .find((task) => task.nodeId)?.nodeId).toBe('math-11-matrices');
  });

  it('respects minutes and unique task IDs across a long plan with the full curriculum', () => {
    const config = { ...plan, examDateIso: '2026-07-01', dailyMinutes: 65 };
    const tasks = generateInitialPlan(config, ALL_CURRICULUM_NODES, today);
    const totals = new Map<string, number>();
    for (const task of tasks) {
      expect(task.estMinutes).toBeGreaterThan(0);
      expect(task.dateIso < config.examDateIso).toBe(true);
      totals.set(task.dateIso, (totals.get(task.dateIso) ?? 0) + task.estMinutes);
    }
    expect(Math.max(...totals.values())).toBeLessThanOrEqual(65);
    expect(new Set(tasks.map(({ id }) => id)).size).toBe(tasks.length);
    expect(tasks.some(({ activity }) => activity === 'study_practice')).toBe(true);
  });

  it('provides revision only in the final month and no tasks after the exam', () => {
    const finalPlan = { ...plan, examDateIso: '2026-03-08' };
    const tasks = generateInitialPlan(finalPlan, [math], today);
    expect(tasks.every((task) => !task.nodeId)).toBe(true);
    expect(tasks.filter(({ activity }) => activity === 'srs_review')).toHaveLength(7);
    expect(generateInitialPlan(finalPlan, [math], '2026-03-08')).toEqual([]);
  });

  it('limits course plans to SRS and weekly milestones, with next-day revisions only for marked lessons', () => {
    const tasks = generateInitialPlan({ ...plan, studyMode: 'course' }, [math, biology], today);
    expect(tasks.every((task) => task.activity === 'srs_review' || task.activity === 'simulation')).toBe(true);
    expect(tasks.filter(({ activity }) => activity === 'simulation').map(({ dateIso }) => dateIso))
      .toEqual(['2026-03-07', '2026-03-14', '2026-03-21', '2026-03-28']);
    const revisions = createCourseRevisionTasks(plan.id, [math, biology, math], '2026-03-31');
    expect(revisions).toHaveLength(2);
    expect(revisions.map(({ nodeId }) => nodeId)).toEqual([math.id, biology.id]);
    expect(revisions.every(({ dateIso, activity }) => dateIso === '2026-04-01' && activity === 'course_revision_test')).toBe(true);
    expect(createCourseRevisionTasks(plan.id, [biology], '2026-03-31')[0].id).toBe(revisions[1].id);
  });
});

function task(id: string, dateIso: string, data: Partial<PlanTask> = {}): PlanTask {
  return {
    id, commitmentId: plan.id, dateIso, subject: 'ریاضیات', nodeId: math.id,
    activity: 'study_practice', title: math.title, estMinutes: 30, status: 'pending', order: 1,
    ...data,
  };
}

describe('replanning', () => {
  it('moves a core task first, records overflow, and keeps all old rows and unaffected tasks', () => {
    const config = { ...plan, dailyMinutes: 50, examDateIso: '2026-04-02' };
    const done = task('done', '2026-02-22', { status: 'done' });
    const future = task('existing', '2026-03-02', { estMinutes: 50 });
    const lower = task('lower', '2026-02-22', { estMinutes: 31 });
    const core = task('core', '2026-02-24', { subject: 'بیولوژی', nodeId: biology.id, title: biology.title });
    const input = [done, future, lower, core];
    const { updatedTasks, newTasks, summary } = replanTasks(config, input, today);
    expect(updatedTasks.map(({ id }) => id)).toEqual(input.map(({ id }) => id));
    expect(updatedTasks.slice(0, 2)).toEqual([done, future]);
    expect(updatedTasks[2]).toMatchObject({ status: 'dropped', reason: expect.any(String) });
    expect(updatedTasks[3]).toMatchObject({ status: 'rescheduled', originalDateIso: core.dateIso, reason: expect.any(String) });
    expect(newTasks).toEqual([expect.objectContaining({
      status: 'pending', dateIso: today, originalDateIso: core.dateIso, nodeId: biology.id,
    })]);
    expect(newTasks[0].id).not.toBe(core.id);
    expect(summary).toEqual({
      movedCount: 1, droppedCount: 1, keptCount: 2, newEndDateIso: future.dateIso,
      droppedTopics: [{ subject: lower.subject, nodeId: lower.nodeId, title: lower.title, reason: updatedTasks[2].reason }],
    });
    expect(input.every((item) => item === done || item.status === 'pending')).toBe(true);
  });

  it('preserves the final month and lists every dropped item when no study day remains', () => {
    const rows = [task('one', '2026-02-25'), task('two', '2026-02-26')];
    const result = replanTasks({ ...plan, examDateIso: '2026-03-31' }, rows, today);
    expect(result.newTasks).toEqual([]);
    expect(result.updatedTasks.map(({ status }) => status)).toEqual(['dropped', 'dropped']);
    expect(result.summary.droppedTopics).toHaveLength(2);
    const replay = replanTasks({ ...plan, examDateIso: '2026-03-31' }, result.updatedTasks, today);
    expect(replay.updatedTasks).toEqual(result.updatedTasks);
    expect(replay.summary.droppedCount).toBe(0);
  });
});

describe('plan progress', () => {
  it('counts actionable rows and computes elapsed time, overdue age and inactivity in UTC', () => {
    const config = { ...plan, examDateIso: '2026-03-11' };
    const rows = [
      task('done', '2026-03-01', { status: 'done', completedAt: Date.parse('2026-03-03T22:00:00Z') }),
      task('late', '2026-03-02'),
      task('future', '2026-03-08'),
      task('dropped', '2026-03-01', { status: 'dropped' }),
      task('moved', '2026-03-02', { status: 'rescheduled' }),
    ];
    expect(computePlanProgress(config, rows, '2026-03-06')).toEqual({
      totalActionable: 3, completedCount: 1, percentComplete: 33, percentTimeElapsed: 50,
      overdueDays: 4, status: 'needs_replan', inactiveDays: 3,
    });
    expect(computePlanProgress(config, rows, '2026-03-05').status).toBe('slightly_behind');
    expect(computePlanProgress(config, rows, '2026-03-02').status).toBe('on_track');
    expect(computePlanProgress(config, [], '2026-03-12').percentTimeElapsed).toBe(100);
  });
});
