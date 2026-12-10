import { ALL_QUESTIONS } from '../data/bank';
import type { Attempt, ExamBlueprint, Question } from '../data/schema';
import { FULL_EXAM_DURATION_SEC, FULL_EXAM_MAX_QUESTIONS } from '../data/subjects';
import { buildExam, shuffle } from '../logic/examEngine';
import { allocateBalancedCounts } from './diagnostic';
import { faDate } from './format';
import type { AppLang } from './i18n';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const KABUL_OFFSET_MS = 4.5 * 3_600_000;
export const WEEKLY_SIZE = 20;
const baseQuestions = ALL_QUESTIONS.filter(({ verified }) => verified === true);
const baseById = new Map(baseQuestions.map((question) => [question.id, question]));

function isoYearStart(year: number): number {
  const january4 = Date.UTC(year, 0, 4);
  return january4 - ((new Date(january4).getUTCDay() + 6) % 7) * DAY_MS;
}

export function currentChallengeId(now = Date.now()): string {
  const kabul = new Date(now + KABUL_OFFSET_MS);
  const day = Date.UTC(kabul.getUTCFullYear(), kabul.getUTCMonth(), kabul.getUTCDate());
  const monday = day - ((kabul.getUTCDay() + 6) % 7) * DAY_MS;
  const year = new Date(monday + 3 * DAY_MS).getUTCFullYear();
  const week = 1 + (monday - isoYearStart(year)) / WEEK_MS;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

function challengeStart(id: string): number | undefined {
  const match = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(id);
  if (!match) return undefined;
  const year = Number(match[1]);
  if (year < 100) return undefined;
  const monday = isoYearStart(year) + (Number(match[2]) - 1) * WEEK_MS;
  return monday < isoYearStart(year + 1) ? monday - KABUL_OFFSET_MS : undefined;
}

export function isChallengeId(value: unknown): value is string {
  return typeof value === 'string' && challengeStart(value) !== undefined;
}

export function challengeDateRange(id: string, lang: AppLang): string {
  const start = challengeStart(id);
  if (start === undefined) return '';
  const options = { month: 'short', day: 'numeric', timeZone: 'Asia/Kabul' } as const;
  return `${faDate(start, options, lang)} – ${faDate(start + 6 * DAY_MS, { ...options, year: 'numeric' }, lang)}`;
}

function seededRandom(seed: string): () => number {
  let state = 0x811c9dc5;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 0x01000193);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function buildWeeklyChallenge(challengeId: string, bank: readonly Question[] = baseQuestions) {
  const unique = new Map<string, Question>();
  for (const question of bank) {
    if (question.verified === true && !question.packId && !unique.has(question.id)) unique.set(question.id, question);
  }
  const pool = [...unique.values()].sort((a, b) => a.id < b.id ? -1 : Number(a.id > b.id));
  const available: Record<string, number> = Object.create(null);
  for (const { subject } of pool) available[subject] = (available[subject] ?? 0) + 1;
  const { counts, assigned } = allocateBalancedCounts(available, WEEKLY_SIZE);
  const blueprint: ExamBlueprint = {
    mode: 'weekly', challengeId, counts,
    durationSec: Math.round(assigned * FULL_EXAM_DURATION_SEC / FULL_EXAM_MAX_QUESTIONS),
  };
  const rng = seededRandom(`kankor-weekly-${challengeId}`);
  return { blueprint, questions: shuffle(buildExam(blueprint, pool, rng), rng) };
}

export function getWeeklyBaseQuestions(ids: readonly string[]): Question[] {
  return ids.flatMap((id) => {
    const question = baseById.get(id);
    return question ? [question] : [];
  });
}

export function weeklyProgress(attempts: readonly Attempt[], challengeId: string) {
  const completed = new Map<string, Attempt>();
  for (const attempt of attempts) {
    if (attempt.mode !== 'weekly' || !isChallengeId(attempt.challengeId)) continue;
    const previous = completed.get(attempt.challengeId);
    if (!previous || previous.finishedAt < attempt.finishedAt) completed.set(attempt.challengeId, attempt);
  }
  const latest = completed.get(challengeId);
  let cursor = (challengeStart(challengeId) ?? Number.NaN) - (latest ? 0 : WEEK_MS);
  let streak = 0;
  while (Number.isFinite(cursor) && completed.has(currentChallengeId(cursor))) {
    streak++;
    cursor -= WEEK_MS;
  }
  return { latest, streak };
}
