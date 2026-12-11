import { describe, expect, it } from 'vitest';
import { computeHomeSurfaceState } from './homeSurface';

const fresh = {
  totalAnswers: 0, hasActiveExam: false, weeklySolvedCount: 0, stubbornCount: 0, finalMonthActive: false,
};
const returning = { ...fresh, totalAnswers: 25, weeklySolvedCount: 5, stubbornCount: 2 };

describe('progressive Home disclosure', () => {
  it('keeps the first-day Home clear and recognises an unfinished exam', () => {
    expect(computeHomeSurfaceState(fresh)).toEqual({
      isFirstDay: true, showWeeklyMomentum: false, showSurvivalShortcutOnHome: false, showBankStubbornBadge: undefined,
    });
    expect(computeHomeSurfaceState({ ...fresh, hasActiveExam: true }).isFirstDay).toBe(false);
  });

  it('shows weekly activity but keeps the booklet in Bank before the 14-day window', () => {
    expect(computeHomeSurfaceState({ ...returning, daysUntilExam: 15 })).toEqual({
      isFirstDay: false, showWeeklyMomentum: true, showSurvivalShortcutOnHome: false, showBankStubbornBadge: 2,
    });
    expect(computeHomeSurfaceState({ ...returning, weeklySolvedCount: 0 }).showWeeklyMomentum).toBe(false);
  });

  it('shows the booklet through the exam day when there are stubborn questions', () => {
    for (const daysUntilExam of [14, 7, 0]) {
      expect(computeHomeSurfaceState({ ...returning, daysUntilExam }).showSurvivalShortcutOnHome).toBe(true);
    }
    expect(computeHomeSurfaceState({ ...returning, daysUntilExam: -1 }).showSurvivalShortcutOnHome).toBe(false);
    expect(computeHomeSurfaceState({ ...returning, stubbornCount: 0, daysUntilExam: 7 }).showSurvivalShortcutOnHome).toBe(false);
  });

  it('shows the booklet during an activated final-month plan, and requires actual questions', () => {
    expect(computeHomeSurfaceState({ ...returning, daysUntilExam: 25, finalMonthActive: true }).showSurvivalShortcutOnHome).toBe(true);
    expect(computeHomeSurfaceState({ ...returning, stubbornCount: 0, finalMonthActive: true }).showSurvivalShortcutOnHome).toBe(false);
  });
});
