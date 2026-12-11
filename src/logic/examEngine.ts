import type {
  AnswerRecord,
  Attempt,
  ExamBlueprint,
  Question,
  SubjectId,
  SubjectResult,
} from '../data/schema';
import { getCorrectIndex } from '../data/schema';

/** درهم‌آمیزی فیشر–یتس بدون تغییر آرایهٔ اصلی */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

export function pickRandom<T>(items: readonly T[], n: number, rng: () => number = Math.random): T[] {
  return shuffle(items, rng).slice(0, Math.max(0, Math.floor(n)));
}

/**
 * ساخت فهرست سؤالات یک آزمون از روی blueprint.
 * برای هر مضمون به تعداد خواسته‌شده سؤال تصادفی برمی‌گزیند (تا حد موجود).
 */
export function buildExam(
  blueprint: ExamBlueprint,
  bank: Question[],
  rng: () => number = Math.random,
): Question[] {
  const pools = new Map<SubjectId, Question[]>();
  for (const question of bank) {
    const pool = pools.get(question.subject);
    if (pool) pool.push(question);
    else pools.set(question.subject, [question]);
  }

  const result: Question[] = [];
  for (const [subject, count] of Object.entries(blueprint.counts)) {
    const requested = Math.max(0, Math.floor(count ?? 0));
    const pool = pools.get(subject);
    if (requested > 0 && pool) result.push(...pickRandom(pool, requested, rng));
  }
  return result;
}

/**
 * نمره‌دهی آزمون و تولید تحلیل مضمون‌به‌مضمون.
 * answers: نگاشت questionId → گزینه انتخابی (null = بی‌جواب).
 */
export function gradeExam(
  attemptId: string,
  blueprint: ExamBlueprint,
  questions: Question[],
  answers: Record<string, number | null>,
  timing: { startedAt: number; finishedAt: number },
  timePerQuestion: Record<string, number> = {},
  timeSpentMsByQuestion: Record<string, number> = {},
): { attempt: Attempt; answerRecords: AnswerRecord[] } {
  const perSubjectMap = new Map<SubjectId, SubjectResult>();
  const answerRecords: AnswerRecord[] = [];
  let score = 0;

  for (const q of questions) {
    const selected = answers[q.id] ?? null;
    const correct = selected != null && selected === getCorrectIndex(q);
    if (correct) score++;

    let bucket = perSubjectMap.get(q.subject);
    if (!bucket) {
      bucket = { subject: q.subject, total: 0, correct: 0, wrong: 0, unanswered: 0 };
      perSubjectMap.set(q.subject, bucket);
    }
    bucket.total++;
    if (selected === null) bucket.unanswered++;
    else if (correct) bucket.correct++;
    else bucket.wrong++;

    const recorded = timeSpentMsByQuestion[q.id];
    const ms = Number.isSafeInteger(recorded) && recorded >= 0 ? recorded : undefined;
    const elapsed = ms !== undefined ? ms / 1000 : timePerQuestion[q.id] ?? 0;
    answerRecords.push({
      attemptId,
      questionId: q.id,
      subject: q.subject,
      selectedIndex: selected,
      correct,
      timeSpentSec: Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed)) : 0,
      ...(ms === undefined ? {} : { timeSpentMs: ms }),
      topic: q.topic,
    });
  }

  const attempt: Attempt = {
    id: attemptId,
    mode: blueprint.mode,
    blueprint,
    ...(blueprint.mode === 'weekly' ? { challengeId: blueprint.challengeId } : {}),
    questionIds: questions.map((q) => q.id),
    startedAt: timing.startedAt,
    finishedAt: timing.finishedAt,
    durationSec: Math.max(0, Math.round((timing.finishedAt - timing.startedAt) / 1000)),
    score,
    total: questions.length,
    perSubject: Array.from(perSubjectMap.values()),
  };

  return { attempt, answerRecords };
}
