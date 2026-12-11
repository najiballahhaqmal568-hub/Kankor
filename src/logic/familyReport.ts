import type { CalcClubRecord } from '../data/calcClub';
import { CALC_ROUND_SIZE } from '../data/calcClub';
import type { AnswerRecord, Attempt, SubjectId } from '../data/schema';
import { localStudyDate } from '../lib/dailyGoal';
import { faDate, faDuration, faNum, faPercent } from '../lib/format';
import { subjectLabel, t, type AppLang } from '../lib/i18n';

export const FAMILY_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;
const MIN_WEEK_ANSWERS = 5;
const MIN_SUBJECT_ANSWERS = 3;

type ReportAnswer = Pick<AnswerRecord, 'attemptId' | 'subject' | 'selectedIndex' | 'correct' | 'answeredAt' | 'timeSpentMs'>;
type ReportAttempt = Pick<Attempt, 'id' | 'finishedAt' | 'durationSec'>;
export interface MasterySummary {
  masteredCount: number;
  installedNodesCount: number;
}
interface SubjectStat {
  subject: SubjectId;
  solvedCount: number;
  accuracy: number;
}

const accuracyOf = (answers: readonly ReportAnswer[]) =>
  answers.length ? answers.filter(({ correct }) => correct).length / answers.length : null;

function subjectStats(answers: readonly ReportAnswer[]): SubjectStat[] {
  const groups = new Map<SubjectId, { solved: number; correct: number }>();
  for (const { subject, correct } of answers) {
    const group = groups.get(subject) ?? { solved: 0, correct: 0 };
    group.solved++;
    group.correct += Number(correct);
    groups.set(subject, group);
  }
  return [...groups].map(([subject, { solved, correct }]) => ({ subject, solvedCount: solved, accuracy: correct / solved }));
}

export function computeFamilyReport({ answers, attempts, masterySummary, calcStats, nowMs, windowDays = FAMILY_WINDOW_DAYS }: {
  answers: readonly ReportAnswer[];
  attempts: readonly ReportAttempt[];
  masterySummary: MasterySummary;
  calcStats?: readonly CalcClubRecord[];
  nowMs: number;
  windowDays?: number;
}) {
  const startMs = nowMs - windowDays * DAY_MS;
  const previousStart = startMs - windowDays * DAY_MS;
  const attemptById = new Map(attempts.map((attempt) => [attempt.id, attempt]));
  const recent = [];
  const previous = [];
  const activeDays = new Set<string>();
  const examTiming = new Map<string, { measuredMs: number; incomplete: boolean }>();
  let recordedMs = 0;
  let hasTiming = false;
  let usesExamDuration = false;
  let hasUntimedAnswers = false;
  for (const answer of answers) {
    const attempt = attemptById.get(answer.attemptId);
    const date = answer.answeredAt ?? attempt?.finishedAt;
    if (answer.selectedIndex == null || date === undefined || !Number.isFinite(date) || date > nowMs) continue;
    if (date <= startMs) {
      if (date > previousStart) previous.push(answer);
      continue;
    }
    recent.push(answer);
    activeDays.add(localStudyDate(date));
    const measured = answer.timeSpentMs;
    const valid = measured !== undefined && Number.isFinite(measured) && measured >= 0;
    recordedMs += valid ? measured : 0;
    hasTiming ||= valid;
    if (attempt) {
      const timing = examTiming.get(attempt.id) ?? { measuredMs: 0, incomplete: false };
      if (valid) timing.measuredMs += measured;
      else timing.incomplete = true;
      examTiming.set(attempt.id, timing);
    } else if (!valid) hasUntimedAnswers = true;
  }
  const completed = attempts.filter(({ finishedAt }) => finishedAt > startMs && finishedAt <= nowMs);
  for (const [id, timing] of examTiming) {
    if (!timing.incomplete) continue;
    const attempt = attemptById.get(id)!;
    if (attempt.finishedAt > startMs && attempt.finishedAt <= nowMs &&
        Number.isFinite(attempt.durationSec) && attempt.durationSec > 0) {
      // The duration covers the entire attempt. Add only its uncovered part.
      const uncoveredMs = Math.max(0, attempt.durationSec * 1000 - timing.measuredMs);
      recordedMs += uncoveredMs;
      usesExamDuration ||= uncoveredMs > 0;
      hasTiming = true;
    } else hasUntimedAnswers = true;
  }

  const accuracy = accuracyOf(recent);
  const previousAccuracy = accuracyOf(previous);
  const accuracyDelta = recent.length >= MIN_WEEK_ANSWERS && previous.length >= MIN_WEEK_ANSWERS &&
    accuracy !== null && previousAccuracy !== null ? accuracy - previousAccuracy : null;
  const subjects = subjectStats(recent).sort((a, b) => b.solvedCount - a.solvedCount || a.subject.localeCompare(b.subject));
  const previousSubjects = new Map(subjectStats(previous).map((stat) => [stat.subject, stat]));
  let mostImprovedSubject: (SubjectStat & { delta: number }) | null = null;
  for (const stat of subjects) {
    const older = previousSubjects.get(stat.subject);
    if (!older || older.solvedCount < MIN_SUBJECT_ANSWERS || stat.solvedCount < MIN_SUBJECT_ANSWERS) continue;
    const delta = stat.accuracy - older.accuracy;
    if (delta > (mostImprovedSubject?.delta ?? 0)) mostImprovedSubject = { ...stat, delta };
  }

  const calcBest = calcStats?.reduce<CalcClubRecord | null>((best, row) =>
    !best || row.correct > best.correct || (row.correct === best.correct && row.elapsedMs < best.elapsedMs) ? row : best, null) ?? null;
  return {
    startMs, nowMs, windowDays, activeDaysCount: Math.min(windowDays, activeDays.size), solvedCount: recent.length, accuracy, accuracyDelta,
    studyTimeSec: recordedMs / 1000, hasTiming, usesExamDuration, hasUntimedAnswers, completedExamsCount: completed.length,
    topSubjects: subjects.slice(0, 3), mostImprovedSubject, masteredNodesCount: masterySummary.masteredCount,
    installedNodesCount: masterySummary.installedNodesCount, calcBest, hasActivity: recent.length > 0 || completed.length > 0,
  };
}

export type FamilyReport = ReturnType<typeof computeFamilyReport>;
const DATE_ONLY = { year: 'numeric', month: 'long', day: 'numeric' } as const;

export function familyReportRange(report: FamilyReport, locale: AppLang): string {
  return t('family.range', { start: faDate(report.startMs, DATE_ONLY, locale), end: faDate(report.nowMs, DATE_ONLY, locale) }, locale);
}

export function familyReportTrend(delta: number, locale: AppLang): string {
  if (delta !== 0 && Math.abs(delta) < 0.0005) {
    return t(delta > 0 ? 'family.trendUpSmall' : 'family.trendDownSmall', undefined, locale);
  }
  const key = delta > 0 ? 'family.trendUp' : delta < 0 ? 'family.trendDown' : 'family.trendSame';
  return t(key, { value: faNum((Math.abs(delta) * 100).toFixed(1).replace(/\.0$/, '').replace('.', '٫'), locale) }, locale);
}

export function familyCalcBest(report: FamilyReport, locale: AppLang): string | undefined {
  const best = report.calcBest;
  if (!best) return undefined;
  return t('family.calcBest', {
    category: t(`calc.category.${best.category}`, undefined, locale),
    correct: faNum(best.correct, locale), total: faNum(CALC_ROUND_SIZE, locale),
  }, locale);
}

export function formatFamilyReportText(report: FamilyReport, locale: AppLang, studentTitle?: string): string {
  const translate = (key: Parameters<typeof t>[0], vars?: Parameters<typeof t>[1]) => t(key, vars, locale);
  const n = (value: number) => faNum(value, locale);
  const lines = [translate('family.title'), familyReportRange(report, locale)];
  if (studentTitle?.trim()) lines.push(translate('family.goal', { goal: faNum(studentTitle.trim(), locale) }));
  if (!report.hasActivity) lines.push(translate('family.empty', { days: n(report.windowDays) }));
  else {
    lines.push(translate('family.activityLine', {
      days: n(report.activeDaysCount), solved: n(report.solvedCount), exams: n(report.completedExamsCount),
    }));
    if (report.hasTiming) lines.push(translate('family.timingLine', { duration: faDuration(report.studyTimeSec, locale) }));
    if (report.accuracy !== null) lines.push(translate('family.accuracyLine', { accuracy: faPercent(report.accuracy, locale) }));
    if (report.accuracyDelta !== null) lines.push(familyReportTrend(report.accuracyDelta, locale));
    for (const { subject, solvedCount, accuracy } of report.topSubjects) {
      lines.push(translate('family.subjectLine', {
        subject: subjectLabel(subject, locale), count: n(solvedCount), accuracy: faPercent(accuracy, locale),
      }));
    }
    const improved = report.mostImprovedSubject;
    if (improved) lines.push(translate('family.improved', {
      subject: subjectLabel(improved.subject, locale), trend: familyReportTrend(improved.delta, locale),
    }));
    if (report.usesExamDuration) lines.push(translate('family.fallback'));
    if (report.hasUntimedAnswers) lines.push(translate('family.untimed'));
  }
  lines.push(translate('family.mastery', { mastered: n(report.masteredNodesCount), installed: n(report.installedNodesCount) }));
  const calcBest = familyCalcBest(report, locale);
  if (calcBest) lines.push(calcBest);
  lines.push(translate('family.source'));
  return lines.join('\n');
}
