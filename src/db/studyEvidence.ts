import { db } from './db';
import type { StudyEvidence } from '../logic/studyEvidence';

/** A consistent snapshot of installed content and recorded responses for local study tools. */
export function loadStudyEvidence(nowMs?: number) {
  return db.transaction('r', [db.questions, db.answers, db.attempts, db.srsCards], async () => {
    const [questions, records, attempts, srsCards] = await Promise.all([
      db.questions.filter(({ verified }) => verified).toArray(),
      db.answers.toArray(),
      db.attempts.toArray(),
      db.srsCards.toArray(),
    ]);
    const finishedAt = new Map(attempts.map(({ id, finishedAt }) => [id, finishedAt]));
    const answers: StudyEvidence[] = records.filter(({ selectedIndex }) => selectedIndex != null).map((answer) => ({
      questionId: answer.questionId, subject: answer.subject, selectedIndex: answer.selectedIndex, correct: answer.correct,
      ...(answer.guessed && { guessed: true }),
      mistakeTag: answer.mistakeTag, mistakeTaggedAt: answer.mistakeTaggedAt,
      answeredAt: answer.answeredAt ?? finishedAt.get(answer.attemptId),
    }));
    return { questions, answers, records, attempts, srsCards, nowMs: nowMs ?? Date.now() };
  });
}
