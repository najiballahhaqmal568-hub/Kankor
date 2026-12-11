import { describe, expect, it } from 'vitest';
import { localStudyDate, summarizeDailyGoal, type StudyDay } from './dailyGoal';

const local = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const row = (day: number, count: number): StudyDay => ({ dateIso: localStudyDate(local(day)), count });

describe('local daily study progress', () => {
  it('sums the current calendar day across sources and ignores future or invalid rows', () => {
    expect(summarizeDailyGoal([row(10, 4), row(10, 6), row(9, 8), row(11, 12), row(10, -5)], 20, local(10, 12)))
      .toEqual({ todayAnsweredCount: 10, dailyTarget: 20, progressRatio: 0.5, goalMet: false, currentStreakDays: 2, streakStatus: 'active' });
  });

  it('rolls progress over at local midnight without losing yesterday’s streak', () => {
    expect(localStudyDate(local(10, 23, 59))).toBe('2026-12-10');
    expect(localStudyDate(local(11))).toBe('2026-12-11');
    const activity = [row(9, 1), row(10, 15)];
    expect(summarizeDailyGoal(activity, 15, local(10, 23, 59))).toMatchObject({ goalMet: true, streakStatus: 'active' });
    expect(summarizeDailyGoal(activity, 15, local(11))).toMatchObject({
      todayAnsweredCount: 0, currentStreakDays: 2, goalMet: false, streakStatus: 'at-risk',
    });
  });

  it('breaks a streak after a full day away and handles month and year boundaries', () => {
    const year = new Date(2027, 0, 1, 16).getTime();
    expect(summarizeDailyGoal([row(31, 1), row(30, 2), row(28, 1)], 10, year))
      .toMatchObject({ currentStreakDays: 2, streakStatus: 'at-risk' });
    expect(summarizeDailyGoal([row(30, 2)], 10, year)).toMatchObject({ currentStreakDays: 0, streakStatus: 'none' });
  });

  it('keeps real answer counts while clamping progress and using valid targets only', () => {
    expect(summarizeDailyGoal([row(10, 32)], -9, local(10))).toMatchObject({
      todayAnsweredCount: 32, dailyTarget: 15, progressRatio: 1, goalMet: true,
    });
    expect(summarizeDailyGoal([], 30, local(10))).toMatchObject({ dailyTarget: 30, progressRatio: 0 });
  });
});
