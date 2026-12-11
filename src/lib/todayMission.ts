import type { TranslationKey } from './i18n';
import type { DailyGoalProgress } from './dailyGoal';
import { DIAGNOSTIC_SIZE } from './diagnostic';

interface MissionInput {
  exam?: { answered: number; total: number };
  dueCount: number;
  plannedTask?: { id: string; title: string };
  completedExams: number;
  diagnosticDismissed: boolean;
  goal: Pick<DailyGoalProgress, 'dailyTarget' | 'todayAnsweredCount'>;
}

interface Mission {
  kind: 'resume-exam' | 'due-review' | 'planned-session' | 'diagnostic' | 'daily-practice';
  title: TranslationKey;
  subtitle: TranslationKey;
  params?: Record<string, string | number>;
  badgeCount?: number;
  action: { to: string } | { type: 'diagnostic' };
}

export function selectTodayMission(input: MissionInput): Mission {
  if (input.exam) {
    return {
      kind: 'resume-exam', title: 'home.resumeExam', subtitle: 'mission.examProgress',
      params: { count: input.exam.answered, total: input.exam.total },
      badgeCount: input.exam.answered, action: { to: '/exam/run' },
    };
  }
  if (input.dueCount > 0) {
    return {
      kind: 'due-review', title: 'mission.review', subtitle: 'home.cardsDue',
      params: { count: input.dueCount }, badgeCount: input.dueCount, action: { to: '/review' },
    };
  }
  if (input.plannedTask) {
    return {
      kind: 'planned-session', title: 'home.openTodayPlan', subtitle: 'mission.plannedTask',
      params: { task: input.plannedTask.title },
      action: { to: `/plan?${new URLSearchParams({ task: input.plannedTask.id })}` },
    };
  }
  if (input.completedExams === 0 && !input.diagnosticDismissed) {
    return {
      kind: 'diagnostic', title: 'diagnostic.start', subtitle: 'diagnostic.description',
      params: { count: DIAGNOSTIC_SIZE }, badgeCount: DIAGNOSTIC_SIZE, action: { type: 'diagnostic' },
    };
  }
  const count = Math.max(0, input.goal.dailyTarget - input.goal.todayAnsweredCount) || 10;
  return {
    kind: 'daily-practice', title: 'mission.practice', subtitle: 'mission.practiceCount',
    params: { count }, badgeCount: count, action: { to: `/bank?practice=1&count=${count}` },
  };
}
