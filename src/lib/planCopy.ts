import { t, type AppLang, type TranslationKey } from './i18n';

const reasonKeys = [
  'plan.taskMovedReason',
  'plan.taskDroppedReason',
  'plan.finalMonthReason',
  'finalMonth.fitRemainingDays',
  'finalMonth.variableAndWeak',
  'finalMonth.variableResults',
  'finalMonth.weakSubjects',
  'finalMonth.startWithFour',
  'finalMonth.completedCycles',
] as const satisfies readonly TranslationKey[];

const titleKeys = [
  'task.studyPracticeTitle',
  'task.nextDayTestTitle',
  'task.memorizeReadTitle',
  'task.nextDayRecallTitle',
  'task.courseRevisionTitle',
  'task.simulationTitle',
  'review.title',
  'finalMonth.rapidReviewTitle',
  'finalMonth.remediationTitle',
  'finalMonth.formulaTitle',
  'finalMonth.flashcardsTitle',
] as const satisfies readonly TranslationKey[];

// Match existing generated text, including history restored from a backup.
const reasonByDari = new Map(reasonKeys.map((key) => [t(key, undefined, 'fa-AF'), key]));
const titleByDari = new Map(titleKeys.map((key) => [t(key, undefined, 'fa-AF'), key]));
const titleSeparator = ' — ';
const roundTitle = /^شبیه‌ساز کامل آزمون — دور ([۰-۹]+) از ([۰-۹]+)$/;

export function localizePlanReason(reason: string, lang: AppLang): string {
  const key = reasonByDari.get(reason);
  return key ? t(key, undefined, lang) : reason;
}

export function localizePlanTaskTitle(title: string, lang: AppLang): string {
  if (lang === 'fa-AF') return title;
  const key = titleByDari.get(title);
  if (key) return t(key, undefined, lang);

  const round = title.match(roundTitle);
  if (round) return t('finalMonth.cycleTitle', { round: round[1], total: round[2] }, lang);

  const separator = title.indexOf(titleSeparator);
  const prefixKey = titleByDari.get(title.slice(0, separator));
  return separator >= 0 && prefixKey
    ? t('task.topicActivity', { topic: title.slice(separator + titleSeparator.length), activity: t(prefixKey, undefined, lang) }, lang)
    : title;
}
