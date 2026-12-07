import { getFieldWeightProfile } from '../data/fieldWeights';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { Attempt, CurriculumNode, SubjectId } from '../data/schema';
import { FULL_EXAM_DURATION_SEC } from '../data/subjects';
import { faNum } from '../lib/format';
import { getTimeBand, shiftDate } from './planner';

const BASE_ROUNDS = 4;
const MAX_ROUNDS = 8;
const DAYS_PER_ROUND = 3;
const RECENT_MOCK_COUNT = 5;

export function computeFinalMonthRounds(attempts: readonly Attempt[], daysAvailable: number): {
  targetRounds: number;
  reasonDari: string;
  scoreVariancePct: number;
  weakSubjects: SubjectId[];
} {
  const recent = attempts.filter(({ mode, total }) => mode === 'full' && total > 0)
    .sort((a, b) => b.finishedAt - a.finishedAt || a.id.localeCompare(b.id))
    .slice(0, RECENT_MOCK_COUNT);
  const scores = recent.map(({ score, total }) => score / total * 100);
  const scoreVariancePct = scores.length > 1 ? Math.max(...scores) - Math.min(...scores) : 0;
  const subjects = new Map<SubjectId, { sum: number; count: number }>();
  for (const { perSubject } of recent) {
    for (const { subject, correct, total } of perSubject) {
      if (total <= 0) continue;
      const current = subjects.get(subject) ?? { sum: 0, count: 0 };
      current.sum += correct / total;
      current.count++;
      subjects.set(subject, current);
    }
  }
  const weakSubjects = [...subjects].map(([subject, { sum, count }]) => ({ subject, average: sum / count }))
    .filter(({ average }) => average < 0.5)
    .sort((a, b) => a.average - b.average || a.subject.localeCompare(b.subject, 'fa'))
    .map(({ subject }) => subject);

  const highSpread = scoreVariancePct >= 15 - 1e-9;
  const severalWeakSubjects = weakSubjects.length >= 2;
  const suggested = Math.min(MAX_ROUNDS, BASE_ROUNDS + 2 * Number(highSpread) + 2 * Number(severalWeakSubjects));
  const targetRounds = Math.min(suggested, Math.max(0, Math.floor(daysAvailable / DAYS_PER_ROUND)));

  const reasonDari = targetRounds < suggested
    ? 'دورها را با روزهای باقی‌مانده هماهنگ کردیم تا برای مرور سبک روز آخر وقت بماند.'
    : highSpread && severalWeakSubjects
      ? 'نتیجه‌های آزمون‌هایت متفاوت بوده و چند مضمون جای تمرین بیشتر دارد. دورهای بیشتر برای تمرین و مرور این مضمون‌ها وقت می‌دهد.'
      : highSpread
        ? 'نتیجه‌های آزمون‌هایت متفاوت بوده. چند دور بیشتر فرصت می‌دهد با شرایط آزمون آشناتر شوی.'
        : severalWeakSubjects
          ? 'چند مضمون جای تمرین بیشتر دارد. دورهای بیشتر فرصت مرور هدفمند می‌دهد.'
          : 'با چهار دور شروع کن تا برای مرور، آزمون و بررسی پاسخ‌ها وقت داشته باشی.';

  return { targetRounds, reasonDari, scoreVariancePct, weakSubjects };
}

export function getFinalMonthProgress(tasks: readonly PlanTask[], examDateIso: string, todayIso?: string) {
  const finalDay = shiftDate(examDateIso, -1);
  const active = tasks.some(({ activity, dateIso, status }) =>
    activity === 'formula_review' && dateIso === finalDay && (status === 'pending' || status === 'done'));
  const simulations = tasks.filter(({ activity, dateIso, status }) => activity === 'simulation' &&
    (status === 'done' || (status === 'pending' && (!todayIso || dateIso >= todayIso))) && dateIso < finalDay &&
    getTimeBand(dateIso, examDateIso).band === 'final_month');
  return {
    active,
    completedRounds: simulations.filter(({ status }) => status === 'done').length,
    scheduledRounds: simulations.length,
  };
}

export function generateFinalMonthTasks(
  commitment: PlanCommitment,
  attempts: readonly Attempt[],
  curriculum: readonly CurriculumNode[],
  todayIso: string,
  existingTasks: readonly PlanTask[] = [],
): { tasks: PlanTask[]; targetRounds: number; reasonDari: string; weakSubjects: SubjectId[] } {
  const { examDateIso } = commitment;
  const { finalMonthStartIso: start } = getTimeBand(todayIso, examDateIso);
  const { daysRemaining } = getTimeBand(start, examDateIso);
  const done = existingTasks.filter((task) => task.commitmentId === commitment.id && task.status === 'done');
  const { completedRounds } = getFinalMonthProgress(done, examDateIso);
  // Completed rounds count toward the goal. Budget the remaining rounds using the days still open.
  const cycleStart = Number(done.some(({ activity, dateIso }) => activity === 'simulation' && dateIso === start));
  const availableDays = Math.max(0, daysRemaining - cycleStart);
  const { targetRounds: adaptedRounds, reasonDari: adaptationReason, weakSubjects } = computeFinalMonthRounds(
    attempts, availableDays + DAYS_PER_ROUND * completedRounds,
  );
  const targetRounds = Math.max(adaptedRounds, Math.min(MAX_ROUNDS, completedRounds));
  const reasonDari = completedRounds > 0 && completedRounds >= targetRounds
    ? 'دورهای انجام‌شده در برنامه حساب شده‌اند. می‌توانی وقت باقی‌مانده را به مرور سبک و استراحت اختصاص بدهی.'
    : adaptationReason;
  if (daysRemaining === 0) return { tasks: [], targetRounds, reasonDari, weakSubjects };

  const remainingRounds = Math.max(0, targetRounds - completedRounds);
  const coreSubjects = getFieldWeightProfile(commitment.targetField).coreSubjects;
  const curriculumSubjects = new Set(curriculum.map(({ subject }) => subject));
  const availableCore = coreSubjects.filter((subject) => curriculumSubjects.has(subject));
  const focusSubjects = availableCore.length ? availableCore : coreSubjects;
  const dailyMinutes = Math.max(1, Math.floor(commitment.dailyMinutes));
  const days = Array.from({ length: daysRemaining }, (_, offset) => ({
    dateIso: shiftDate(start, offset),
    tasks: [] as PlanTask[],
  }));
  const doneIds = new Set(done.map(({ dateIso, activity, subject }) => JSON.stringify([dateIso, activity, subject])));

  function addTask(
    day: (typeof days)[number], activity: PlanTask['activity'], title: string, estMinutes: number, subject = 'mixed',
  ) {
    if (activity !== 'simulation' && doneIds.has(JSON.stringify([day.dateIso, activity, subject]))) return;
    day.tasks.push({
      id: JSON.stringify(['final-month', commitment.id, day.dateIso, activity]),
      commitmentId: commitment.id,
      dateIso: day.dateIso,
      activity, subject, title, estMinutes,
      order: day.tasks.length + 1,
      status: 'pending',
    });
  }

  const workDays = availableDays - 1;
  const phaseCount = remainingRounds * DAYS_PER_ROUND;
  function cycleDay(phase: number) {
    // At the shortest usable windows, two adjacent phases can share a day.
    return days[cycleStart + Math.round(phase * (workDays - 1) / (phaseCount - 1))];
  }

  for (let round = 0; round < remainingRounds; round++) {
    const phase = round * DAYS_PER_ROUND;
    const core = focusSubjects[round % focusSubjects.length] ?? 'mixed';
    const focus = weakSubjects[0] ?? core;
    addTask(cycleDay(phase), 'rapid_review', 'مرور سریع مباحث کلیدی', Math.min(35, Math.ceil(dailyMinutes / 2)), core);
    addTask(cycleDay(phase + 1), 'simulation',
      `شبیه‌ساز کامل آزمون — دور ${faNum(completedRounds + round + 1)} از ${faNum(targetRounds)}`,
      FULL_EXAM_DURATION_SEC / 60);
    addTask(cycleDay(phase + 2), 'remediation', 'تحلیل کارنامه و رفع ضعف هدفمند',
      Math.min(45, Math.ceil(dailyMinutes / 2)), focus);
  }

  const finalDay = days[days.length - 1];
  addTask(finalDay, 'formula_review', 'مرور آرام فرمول‌ها و خلاصه نکات کلیدی', Math.min(20, Math.ceil(dailyMinutes / 2)));
  for (const day of days) {
    const title = day === finalDay ? 'مرور سبک فلش‌کارت‌ها — بدون مبحث جدید' : 'مرور فاصله‌دار';
    addTask(day, 'srs_review', title, Math.min(15, Math.ceil(dailyMinutes / 4)));
  }
  return { tasks: days.flatMap((day) => day.tasks), targetRounds, reasonDari, weakSubjects };
}

export function isFirstCurriculumPassComplete(tasks: readonly PlanTask[]): boolean {
  const scheduled = tasks.filter(({ activity, status }) =>
    (activity === 'study_practice' || activity === 'memorize_read') && (status === 'pending' || status === 'done'));
  return scheduled.length > 0 && scheduled.filter(({ status }) => status === 'done').length * 5 >= scheduled.length * 4;
}
