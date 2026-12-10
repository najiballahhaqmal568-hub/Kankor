import { describe, expect, it } from 'vitest';
import { selectTodayMission } from './todayMission';

const input = {
  dueCount: 0, completedExams: 0, diagnosticDismissed: false,
  goal: { todayAnsweredCount: 5, dailyTarget: 15 },
} as const;
const task = { id: 'physics + 11', title: 'فزیک' };

describe('the single Home mission', () => {
  it('resumes an unfinished exam before reviews, plan, or diagnosis', () => {
    const mission = selectTodayMission({ ...input, exam: { answered: 3, total: 16 }, dueCount: 8, plannedTask: task });
    expect(mission).toMatchObject({ kind: 'resume-exam', params: { count: 3, total: 16 }, badgeCount: 3 });
    expect(mission.action).toEqual({ to: '/exam/run' });
  });

  it('reviews due cards before the plan and diagnostic', () => {
    const mission = selectTodayMission({ ...input, dueCount: 3, plannedTask: task });
    expect(mission.kind).toBe('due-review');
    expect(mission.badgeCount).toBe(3);
    expect(mission.action).toEqual({ to: '/review' });
  });

  it('opens the specific pending plan task before the diagnostic', () => {
    expect(selectTodayMission({ ...input, plannedTask: task })).toMatchObject({
      kind: 'planned-session', params: { task: task.title }, action: { to: '/plan?task=physics+%2B+11' },
    });
  });

  it('offers the diagnostic to a first-time exam learner unless dismissed', () => {
    expect(selectTodayMission(input)).toMatchObject({ kind: 'diagnostic', action: { type: 'diagnostic' } });
    expect(selectTodayMission({ ...input, diagnosticDismissed: true }).kind).toBe('daily-practice');
    expect(selectTodayMission({ ...input, completedExams: 1 }).kind).toBe('daily-practice');
  });

  it('sizes practice to the remaining target or ten after the goal is complete', () => {
    const pick = (answered: number) => selectTodayMission({
      ...input, completedExams: 1, goal: { todayAnsweredCount: answered, dailyTarget: 15 },
    });
    expect(pick(14)).toMatchObject({ kind: 'daily-practice', badgeCount: 1, action: { to: '/bank?practice=1&count=1' } });
    expect(pick(15).action).toEqual({ to: '/bank?practice=1&count=10' });
    expect(pick(28).badgeCount).toBe(10);
  });
});
