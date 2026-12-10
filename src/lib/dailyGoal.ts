export const DAILY_TARGETS = [10, 15, 20, 30] as const;
export type DailyTarget = (typeof DAILY_TARGETS)[number];
export const DEFAULT_DAILY_TARGET: DailyTarget = 15;

export interface StudyDay {
  dateIso: string;
  count: number;
}

export function normalizeDailyTarget(value: unknown): DailyTarget {
  return DAILY_TARGETS.find((target) => target === value) ?? DEFAULT_DAILY_TARGET;
}

export function localStudyDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${month}-${day}`;
}

export function isStudyDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isStudyCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function summarizeDailyGoal(activity: readonly StudyDay[], target: unknown, now: number) {
  const today = localStudyDate(now);
  const counts = new Map<string, number>();
  for (const { dateIso, count } of activity) {
    if (dateIso <= today && isStudyDate(dateIso) && isStudyCount(count)) {
      counts.set(dateIso, (counts.get(dateIso) ?? 0) + count);
    }
  }

  const todayAnsweredCount = counts.get(today) ?? 0;
  const dailyTarget = normalizeDailyTarget(target);
  const cursor = new Date(now);
  const previousDay = () => cursor.setDate(cursor.getDate() - 1);
  if (!todayAnsweredCount) previousDay();

  let currentStreakDays = 0;
  while (counts.has(localStudyDate(cursor.getTime()))) {
    currentStreakDays++;
    previousDay();
  }

  return {
    todayAnsweredCount, dailyTarget, currentStreakDays,
    progressRatio: Math.min(1, todayAnsweredCount / dailyTarget),
    goalMet: todayAnsweredCount >= dailyTarget,
    streakStatus: currentStreakDays === 0 ? 'none' : todayAnsweredCount > 0 ? 'active' : 'at-risk',
  } as const;
}

export type DailyGoalProgress = ReturnType<typeof summarizeDailyGoal>;
