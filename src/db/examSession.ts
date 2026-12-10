import { db } from './db';
import { clearExamOptionElimination } from '../lib/optionElimination';
import { clearExamScratch } from '../lib/examScratch';
import { getExamQuestions } from './questions';
import { buildWeeklyChallenge, isChallengeId } from '../lib/weeklyChallenge';
import { gradeExam } from '../logic/examEngine';
import { buildExamFromDb, FULL_EXAM_MAX_QUESTIONS, getQuestionsByFormId, loadQuickDiagnostic } from './questionQueries';
import { FULL_EXAM_DURATION_SEC } from '../data/subjects';
import { enqueueOrResetWrong } from './reviewQueue';
import type { ActiveExam, Attempt, ExamBlueprint, Question } from '../data/schema';

export async function startExam(
  blueprint: ExamBlueprint,
  expectedAttemptId?: string | null,
): Promise<ActiveExam> {
  if (blueprint.mode === 'form') throw new Error('برای آغاز آزمون، فورم را انتخاب کنید.');
  if (blueprint.mode === 'weekly') return startWeeklyExam(blueprint.challengeId, expectedAttemptId);
  if (blueprint.mode === 'diagnostic') return startDiagnosticExam(expectedAttemptId);
  return createActiveExam(async () => ({ blueprint, questions: await buildExamFromDb(blueprint) }), expectedAttemptId);
}

export function startWeeklyExam(challengeId: string, expectedAttemptId?: string | null): Promise<ActiveExam> {
  if (!isChallengeId(challengeId)) return Promise.reject(new Error('نسخهٔ آزمون هفتگی معتبر نیست.'));
  return createActiveExam(async () => buildWeeklyChallenge(challengeId), expectedAttemptId);
}

export function startDiagnosticExam(expectedAttemptId?: string | null): Promise<ActiveExam> {
  return createActiveExam(() => loadQuickDiagnostic(), expectedAttemptId);
}

export function formExamDuration(questionCount: number): number {
  return Math.round(Math.min(questionCount, FULL_EXAM_MAX_QUESTIONS) * FULL_EXAM_DURATION_SEC / FULL_EXAM_MAX_QUESTIONS);
}

export function startFormExam(
  form: { id: string; title: string },
  expectedAttemptId?: string | null,
): Promise<ActiveExam> {
  return createActiveExam(async () => {
    const questions = (await getQuestionsByFormId(form.id)).filter(({ verified }) => verified)
      .slice(0, FULL_EXAM_MAX_QUESTIONS);
    const counts = new Map<string, number>();
    for (const { subject } of questions) counts.set(subject, (counts.get(subject) ?? 0) + 1);
    const blueprint: ExamBlueprint = {
      mode: 'form', form, counts: Object.fromEntries(counts),
      durationSec: formExamDuration(questions.length),
    };
    return { blueprint, questions };
  }, expectedAttemptId);
}

async function createActiveExam(
  load: () => Promise<{ blueprint: ExamBlueprint; questions: Question[] }>,
  expectedAttemptId: string | null | undefined,
): Promise<ActiveExam> {
  const active = await db.transaction('rw', db.activeExam, db.questions, async () => {
    if (expectedAttemptId !== undefined) {
      const current = await getActiveExam();
      if ((current?.attemptId ?? null) !== expectedAttemptId) {
        throw new Error('آزمون فعال تغییر کرده است.');
      }
    }
    const { blueprint, questions } = await load();
    if (!questions.length) throw new Error('برای این آزمون سؤالی در بانک موجود نیست.');
    const now = Date.now();
    const nonce = crypto.getRandomValues(new Uint32Array(2)).join('-');
    const active: ActiveExam = {
      attemptId: `exam-${now}-${nonce}`,
      mode: blueprint.mode,
      blueprint,
      ...(blueprint.mode === 'weekly' ? { challengeId: blueprint.challengeId } : {}),
      questionIds: questions.map((question) => question.id),
      startedAt: now,
      deadline: now + blueprint.durationSec * 1000,
      answers: {},
      flagged: [],
      currentIndex: 0,
      questionTimes: {},
      questionTimesMs: {},
    };
    await db.activeExam.clear();
    await db.activeExam.put(active);
    return active;
  });
  clearExamScratch();
  clearExamOptionElimination();
  return active;
}

export async function getActiveExam(): Promise<ActiveExam | undefined> {
  return db.activeExam.toCollection().first();
}

export async function saveActiveExam(active: ActiveExam): Promise<void> {
  // به‌روزرسانی با کلید فعلی، تا یک تب قدیمی آزمون پاک‌شده را دوباره نسازد.
  await db.transaction('rw', db.activeExam, async () => {
    if (!(await db.activeExam.get(active.attemptId))) {
      throw new Error('این آزمون دیگر فعال نیست.');
    }
    await db.activeExam.put(active);
  });
}

export async function clearActiveExam(attemptId: string): Promise<void> {
  await db.activeExam.delete(attemptId);
  clearExamScratch(attemptId);
  clearExamOptionElimination(attemptId);
}

/** ثبت کارنامه و صف مرور در یک تراکنش، حتی با ثبت هم‌زمان در چند تب */
export async function finishExam(active: ActiveExam, now = Date.now()): Promise<Attempt> {
  const saved = await db.transaction('rw', db.attempts, db.answers, db.srsCards, db.activeExam, db.questions, async () => {
    const existing = await db.attempts.get(active.attemptId);
    if (existing) return existing;

    const questions = await getExamQuestions(active.mode, active.questionIds);
    if (!questions.length || questions.length !== active.questionIds.length) {
      throw new Error('بعضی سؤال‌های آزمون در بانک موجود نیستند.');
    }
    const { attempt, answerRecords } = gradeExam(
      active.attemptId,
      active.blueprint,
      questions,
      active.answers,
      { startedAt: active.startedAt, finishedAt: Math.max(active.startedAt, Math.min(now, active.deadline)) },
      active.questionTimes,
      { ...active.timeSpentMsByQuestion, ...active.questionTimesMs },
    );
    const flagged = new Set(active.flagged);
    const fiftyFifty = new Set(active.fiftyFiftyQuestionIds);
    const flaggedIds = attempt.questionIds.filter((id) => flagged.has(id));
    const narrowedIds = attempt.questionIds.filter((id) => fiftyFifty.has(id));
    if (flaggedIds.length) attempt.flaggedQuestionIds = flaggedIds;
    if (narrowedIds.length) attempt.fiftyFiftyQuestionIds = narrowedIds;
    await db.attempts.add(attempt);
    await db.answers.bulkAdd(answerRecords);
    for (const rec of answerRecords) {
      if (rec.selectedIndex !== null && !rec.correct) {
        await enqueueOrResetWrong(rec.questionId, rec.subject, now);
      }
    }
    await db.activeExam.delete(active.attemptId);
    return attempt;
  });
  clearExamScratch(active.attemptId);
  clearExamOptionElimination(active.attemptId);
  return saved;
}
