import { localStudyDate, type StudyDay } from './dailyGoal';

export const DAYS_PER_WEEK = 7;
export const WEEK_COUNT = 4;
export type StudyPeriod = 'days' | 'weeks';

/** Rolling local calendar days ending today. Missing days count as zero, never as future work. */
export function studyTrend(activity: readonly StudyDay[], now: number, period: StudyPeriod) {
  const size = period === 'days' ? 1 : DAYS_PER_WEEK;
  const length = period === 'days' ? DAYS_PER_WEEK : WEEK_COUNT;
  const daily = new Map(activity.map(day => [day.dateIso, day.count]));
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  cursor.setDate(cursor.getDate() - size * length + 1);
  let total = 0;
  let activeDays = 0;
  const points = Array.from({ length }, () => {
    const start = cursor.getTime();
    let end = start;
    let count = 0;
    for (let day = 0; day < size; day++) {
      end = cursor.getTime();
      const answered = daily.get(localStudyDate(end)) ?? 0;
      if (answered) activeDays++;
      count += answered;
      cursor.setDate(cursor.getDate() + 1);
    }
    total += count;
    return { start, end, count };
  });
  return { total, activeDays, points };
}
