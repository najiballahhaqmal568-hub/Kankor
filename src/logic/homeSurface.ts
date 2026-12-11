const SURVIVAL_WINDOW_DAYS = 14;

interface HomeSurfaceSnapshot {
  totalAnswers: number;
  hasActiveExam: boolean;
  weeklySolvedCount: number;
  stubbornCount: number;
  daysUntilExam?: number;
  finalMonthActive: boolean;
}

export function computeHomeSurfaceState(snapshot: HomeSurfaceSnapshot) {
  const { totalAnswers, hasActiveExam, weeklySolvedCount, stubbornCount, daysUntilExam, finalMonthActive } = snapshot;
  const isFirstDay = totalAnswers === 0 && !hasActiveExam;
  const nearExam = daysUntilExam !== undefined && daysUntilExam >= 0 && daysUntilExam <= SURVIVAL_WINDOW_DAYS;
  return {
    isFirstDay,
    showWeeklyMomentum: weeklySolvedCount > 0,
    showSurvivalShortcutOnHome: !isFirstDay && stubbornCount > 0 && (nearExam || finalMonthActive),
    showBankStubbornBadge: stubbornCount > 0 ? stubbornCount : undefined,
  };
}
