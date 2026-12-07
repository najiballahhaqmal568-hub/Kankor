import { db } from './db';
import { getQuestions } from './questions';
import { gradeExam } from '../logic/examEngine';
import { buildExamFromDb } from './questionQueries';
import { enqueueOrResetWrong } from './reviewQueue';
import type { ActiveExam, Attempt, ExamBlueprint } from '../data/schema';

export async function startExam(
  blueprint: ExamBlueprint,
  expectedAttemptId?: string | null,
): Promise<ActiveExam> {
  return db.transaction('rw', db.activeExam, db.questions, async () => {
    if (expectedAttemptId !== undefined) {
      const current = await getActiveExam();
      if ((current?.attemptId ?? null) !== expectedAttemptId) {
        throw new Error('آزمون فعال تغییر کرده است.');
      }
    }
    const questions = await buildExamFromDb(blueprint);
    if (!questions.length) throw new Error('برای این آزمون سؤالی در بانک موجود نیست.');
    const now = Date.now();
    const nonce = crypto.getRandomValues(new Uint32Array(2)).join('-');
    const active: ActiveExam = {
      attemptId: `exam-${now}-${nonce}`,
      mode: blueprint.mode,
      blueprint,
      questionIds: questions.map((question) => question.id),
      startedAt: now,
      deadline: now + blueprint.durationSec * 1000,
      answers: {},
      flagged: [],
      currentIndex: 0,
      questionTimes: {},
    };
    await db.activeExam.clear();
    await db.activeExam.put(active);
    return active;
  });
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
}

/** ثبت کارنامه و صف مرور در یک تراکنش، حتی با ثبت هم‌زمان در چند تب */
export async function finishExam(active: ActiveExam, now = Date.now()): Promise<Attempt> {
  return db.transaction('rw', db.attempts, db.answers, db.srsCards, db.activeExam, db.questions, async () => {
    const existing = await db.attempts.get(active.attemptId);
    if (existing) return existing;

    const questions = await getQuestions(active.questionIds);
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
    );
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
}
