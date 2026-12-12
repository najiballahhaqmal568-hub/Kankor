import type { TranslationKey } from '../lib/i18n';
import { REPAIR_MINUTES } from './masteryMap';

export const STARTER_PRACTICE_COUNT = 10;
export const SHORT_REVIEW_LIMIT = 15;

export interface DailyCoachSnapshot {
  activeExam?: { answered: number; total: number };
  activePractice?: { answered: number; total: number };
  dueReviewCount: number;
  rustingNodesCount: number;
  quickWin?: { subject: string; topic: string };
  todayTask?: { id: string; title: string };
  hasPracticeQuestions: boolean;
}

interface DailyCoachAction {
  kind: 'resume_exam' | 'resume_practice' | 'due_review' | 'repair_rust' | 'quick_win_roi' | 'today_plan' | 'starter_practice';
  title: TranslationKey;
  subtitle: TranslationKey;
  params?: Record<string, string | number>;
  to: string;
}

export function pickNextBestAction(snapshot: DailyCoachSnapshot): DailyCoachAction {
  const { activeExam, activePractice, dueReviewCount, rustingNodesCount, quickWin, todayTask, hasPracticeQuestions } = snapshot;
  if (activeExam) return {
    kind: 'resume_exam', title: 'home.resumeExam', subtitle: 'mission.examProgress',
    params: { count: activeExam.answered, total: activeExam.total }, to: '/exam/run',
  };
  if (activePractice) return {
    kind: 'resume_practice', title: 'bank.resumePractice', subtitle: 'mission.examProgress',
    params: { count: activePractice.answered, total: activePractice.total }, to: '/bank?resume=1',
  };
  if (dueReviewCount > 0) return {
    kind: 'due_review', title: 'coach.review', subtitle: 'coach.reviewHint',
    params: { count: dueReviewCount }, to: '/review',
  };
  if (rustingNodesCount > 0) return {
    kind: 'repair_rust', title: 'coach.repair', subtitle: 'coach.repairHint',
    params: { count: rustingNodesCount, minutes: REPAIR_MINUTES }, to: '/mastery-map?repair=1',
  };
  if (quickWin) return {
    kind: 'quick_win_roi', title: 'coach.quickWin', subtitle: 'coach.quickWinHint',
    params: { topic: quickWin.topic }, to: `/bank?${new URLSearchParams({ ...quickWin, practice: '1' })}`,
  };
  if (todayTask) return {
    kind: 'today_plan', title: 'coach.todayPlan', subtitle: 'mission.plannedTask',
    params: { task: todayTask.title }, to: `/plan?${new URLSearchParams({ task: todayTask.id })}`,
  };
  if (!hasPracticeQuestions) return {
    kind: 'starter_practice', title: 'calc.entry', subtitle: 'coach.calcHint', to: '/calc-club',
  };
  return {
    kind: 'starter_practice', title: 'coach.starter', subtitle: 'coach.starterHint',
    params: { count: STARTER_PRACTICE_COUNT }, to: `/bank?practice=1&count=${STARTER_PRACTICE_COUNT}`,
  };
}
