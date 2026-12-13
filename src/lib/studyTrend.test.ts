import { describe, expect, it } from 'vitest';
import { localStudyDate } from './dailyGoal';
import { studyTrend } from './studyTrend';

const now = new Date(2026, 0, 3, 0, 5).getTime();
function day(ago: number, count: number) {
  const date = new Date(now);
  date.setDate(date.getDate() - ago);
  return { dateIso: localStudyDate(date.getTime()), count };
}

describe('study trend', () => {
  it('shows seven local days in order, including quiet days across a year boundary', () => {
    const trend = studyTrend([day(0, 3), day(7, 42), day(6, 5), day(-1, 23), day(2, 8)], now, 'days');
    expect(trend.points.map(point => point.count)).toEqual([5, 0, 0, 0, 8, 0, 3]);
    expect(trend.total).toBe(16);
    expect(trend.activeDays).toBe(3);
    expect(localStudyDate(trend.points[0].start)).toBe('2025-12-28');
    expect(localStudyDate(trend.points[6].end)).toBe('2026-01-03');
  });

  it('totals four non-overlapping weeks and matches the daily view in the final week', () => {
    const activity = [day(28, 99), day(27, 1), day(20, 3), day(14, 6), day(7, 8), day(6, 5), day(0, 7)];
    const { points, total, activeDays } = studyTrend(activity, now, 'weeks');
    expect(points.map(point => point.count)).toEqual([1, 9, 8, 12]);
    expect(points[3].count).toBe(studyTrend(activity, now, 'days').total);
    expect(total).toBe(30);
    expect(activeDays).toBe(6);
  });

  it('does not invent progress when all activity is outside the window', () => {
    expect(studyTrend([day(60, 2)], now, 'weeks')).toMatchObject({ total: 0, activeDays: 0 });
  });
});
