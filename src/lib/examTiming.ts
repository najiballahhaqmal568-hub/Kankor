import type { ActiveExam, AnswerRecord, Attempt } from '../data/schema';

export const QUESTION_TIMING_CHECKPOINT_MS = 10_000;
const MAX_TIMING_GAP_MS = 60_000;

export function createQuestionTimer() {
  let segment: { questionId: string; startedAt: number } | undefined;

  function checkpoint(active: ActiveExam, now: number): ActiveExam {
    if (!segment) return active;
    const { questionId, startedAt } = segment;
    segment.startedAt = now;
    const gap = now - startedAt;
    if (gap <= 0 || gap > MAX_TIMING_GAP_MS) return active;
    const elapsed = (active.blueprint.durationSec ? Math.min(now, active.deadline) : now) - startedAt;
    if (elapsed <= 0) return active;
    const prior = active.questionTimesMs?.[questionId] ?? active.timeSpentMsByQuestion?.[questionId]
      ?? Math.round((active.questionTimes?.[questionId] ?? 0) * 1000);
    return { ...active, questionTimesMs: { ...active.questionTimesMs, [questionId]: prior + elapsed } };
  }

  return {
    start(questionId: string, now = Date.now()) {
      segment ??= { questionId, startedAt: now };
    },
    checkpoint(active: ActiveExam, now = Date.now()): ActiveExam {
      return checkpoint(active, now);
    },
    pause(active: ActiveExam, now = Date.now()): ActiveExam {
      const next = checkpoint(active, now);
      segment = undefined;
      return next;
    },
    clear() {
      segment = undefined;
    },
  };
}

export function classifyPace(averageSec: number, targetSec: number, accuracy: number): 'sink' | 'rushed' | 'balanced' {
  if (accuracy < 0.6 && averageSec > targetSec) return 'sink';
  if (accuracy < 0.6 && averageSec < targetSec * 0.4) return 'rushed';
  return 'balanced';
}

export function analyzeExamPace(attempt: Attempt, answers: readonly AnswerRecord[]) {
  const targetSec = attempt.total > 0 ? attempt.blueprint.durationSec / attempt.total : 0;
  if (targetSec <= 0) return undefined;
  const order = new Map(attempt.questionIds.map((id, index) => [id, index + 1]));
  const samples = answers.flatMap((answer) => {
    const position = order.get(answer.questionId);
    const ms = answer.timeSpentMs ?? (answer.timeSpentSec > 0 ? answer.timeSpentSec * 1000 : undefined);
    return position && ms !== undefined && Number.isFinite(ms) && ms >= 0
      ? [{ id: answer.questionId, subject: answer.subject, position, seconds: ms / 1000 }] : [];
  });
  if (!samples.length) return undefined;
  const totalSec = samples.reduce((sum, row) => sum + row.seconds, 0);
  const subjects = attempt.perSubject.flatMap((row) => {
    const times = samples.filter(({ subject }) => subject === row.subject);
    if (!times.length || !row.total) return [];
    const averageSec = times.reduce((sum, sample) => sum + sample.seconds, 0) / times.length;
    const accuracy = row.correct / row.total;
    return [{ subject: row.subject, averageSec, accuracy, badge: classifyPace(averageSec, targetSec, accuracy) }];
  });
  const slowest = samples.sort((a, b) => b.seconds - a.seconds || a.position - b.position).slice(0, 3);
  return { targetSec, averageSec: totalSec / samples.length, timedCount: samples.length, subjects, slowest };
}
