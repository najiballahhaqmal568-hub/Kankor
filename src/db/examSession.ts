import { db } from './db';
import { clearExamOptionElimination } from '../lib/optionElimination';
import { clearExamScratch } from '../lib/examScratch';
import { getExamQuestions, getQuestions, getVerifiedSharedExamPool } from './questions';
import { buildWeeklyChallenge, isChallengeId } from '../lib/weeklyChallenge';
import { gradeExam } from '../logic/examEngine';
import { decodeDuelCode, encodeDuelCode, resolveDuelPool } from '../logic/duelEngine';
import { resolveTeacherExamPack, validateTeacherExamPack, type TeacherExamPack } from '../logic/teacherExamPack';
import { buildExamFromDb, FULL_EXAM_MAX_QUESTIONS, getQuestionsByFormId, loadQuickDiagnostic } from './questionQueries';
import { FULL_EXAM_DURATION_SEC } from '../data/subjects';
import { enqueueOrResetWrong } from './reviewQueue';
import { isSharedExam, type ActiveExam, type Attempt, type ExamBlueprint, type Question } from '../data/schema';

export async function startExam(
  blueprint: ExamBlueprint,
  expectedAttemptId?: string | null,
): Promise<ActiveExam> {
  if (blueprint.mode === 'form') throw new Error('برای آغاز آزمون، فورم را انتخاب کنید.');
  if (isSharedExam(blueprint.mode)) throw new Error('A shared exam must be verified before starting.');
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

export class SharedExamUnavailableError extends Error {}

function countsOf(questions: readonly Question[]) {
  const counts = new Map<string, number>();
  for (const { subject } of questions) counts.set(subject, (counts.get(subject) ?? 0) + 1);
  return Object.fromEntries(counts);
}

export function startDuelExam(rawCode: string, expectedAttemptId: string | null): Promise<ActiveExam> {
  return createActiveExam(async () => {
    const parsed = decodeDuelCode(rawCode);
    if (!parsed.ok) throw new SharedExamUnavailableError();
    const { questions, exactPoolMatch, insufficientCount, durationMin } = resolveDuelPool(parsed.payload, await getVerifiedSharedExamPool());
    if (!exactPoolMatch || insufficientCount) throw new SharedExamUnavailableError();
    const blueprint: ExamBlueprint = { mode: 'duel', duelCode: encodeDuelCode(parsed.payload),
      durationSec: durationMin * 60,
      counts: countsOf(questions) };
    return { questions, blueprint };
  }, expectedAttemptId);
}

export function startTeacherExam(pack: TeacherExamPack, expectedAttemptId: string | null): Promise<ActiveExam> {
  const snapshot = validateTeacherExamPack(pack);
  return createActiveExam(async () => {
    if (!snapshot) throw new SharedExamUnavailableError();
    const { questions, missingIds } = resolveTeacherExamPack(snapshot, await getQuestions(snapshot.questionIds));
    if (missingIds.length) throw new SharedExamUnavailableError();
    const blueprint: ExamBlueprint = { mode: 'teacher', teacherTitle: snapshot.title,
      durationSec: snapshot.durationSec, counts: countsOf(questions) };
    return { questions, blueprint };
  }, expectedAttemptId);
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
    const blueprint: ExamBlueprint = {
      mode: 'form', form, counts: countsOf(questions),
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

export class ExamChangedError extends Error {
  constructor(readonly current?: ActiveExam) {
    super('The saved exam has changed');
  }
}

// Call only inside the transaction that writes, discards or grades the attempt.
async function checkRevision(active: ActiveExam) {
  const saved = await db.activeExam.get(active.attemptId);
  if (!saved || saved.revision !== active.revision) throw new ExamChangedError(saved);
  return saved;
}

function preserveElapsedTime(active: ActiveExam, prior: ActiveExam): ActiveExam {
  if (!prior.questionTimesMs) return active;
  const questionTimesMs = { ...active.questionTimesMs };
  for (const [id, ms] of Object.entries(prior.questionTimesMs)) {
    questionTimesMs[id] = Math.max(ms, questionTimesMs[id] ?? 0);
  }
  return { ...active, questionTimesMs };
}

export async function saveActiveExam(active: ActiveExam): Promise<ActiveExam> {
  return db.transaction('rw', db.activeExam, async () => {
    const prior = await checkRevision(active);
    // Clock checkpoints alone should never invalidate another tab's next answer.
    const checkpoint = prior.currentIndex === active.currentIndex &&
      JSON.stringify(prior.answers) === JSON.stringify(active.answers) &&
      JSON.stringify(prior.flagged) === JSON.stringify(active.flagged) &&
      JSON.stringify(prior.fiftyFiftyQuestionIds) === JSON.stringify(active.fiftyFiftyQuestionIds);
    const saved = { ...preserveElapsedTime(active, prior) };
    if (!checkpoint) {
      saved.revision = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    } else if (!prior.revision) {
      delete saved.revision;
    }
    await db.activeExam.put(saved);
    return saved;
  });
}

export async function clearActiveExam(active: ActiveExam): Promise<void> {
  await db.transaction('rw', db.activeExam, async () => {
    await checkRevision(active);
    await db.activeExam.delete(active.attemptId);
  });
  clearExamScratch(active.attemptId);
  clearExamOptionElimination(active.attemptId);
}

/** ثبت کارنامه و صف مرور در یک تراکنش، حتی با ثبت هم‌زمان در چند تب */
export async function finishExam(active: ActiveExam, now = Date.now()): Promise<Attempt> {
  const saved = await db.transaction('rw', db.attempts, db.answers, db.srsCards, db.activeExam, db.questions, async () => {
    const existing = await db.attempts.get(active.attemptId);
    if (existing) return existing;
    const prior = await checkRevision(active);

    const questions = await getExamQuestions(active.mode, active.questionIds);
    if (!questions.length || questions.length !== active.questionIds.length) {
      throw new Error('بعضی سؤال‌های آزمون در بانک موجود نیستند.');
    }
    const { attempt, answerRecords } = gradeExam(
      active.attemptId,
      active.blueprint,
      questions,
      active.answers,
      { startedAt: active.startedAt, finishedAt: Math.max(active.startedAt,
        active.blueprint.durationSec ? Math.min(now, active.deadline) : now) },
      active.questionTimes,
      { ...active.timeSpentMsByQuestion, ...preserveElapsedTime(active, prior).questionTimesMs },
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
