import { db } from './db';
import { isMistakeTag, type AnswerRecord, type MistakeTag, type Question } from '../data/schema';
import { computeMistakeDna } from '../logic/mistakeAnalytics';
import { reviewCard } from '../logic/sm2';
import type { MistakeReflection, StudyMistakeReflection } from '../lib/mistakeReflection';
import { scheduleGuessedReview } from './reviewQueue';

export function isWrongAnswer(answer: AnswerRecord): boolean {
  return answer.selectedIndex != null && answer.correct === false;
}

export function createStudyAnswerSession(): string {
  return `study-${Date.now()}-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
}

export function studyMistakeAnswer(
  attemptId: string, question: Question, selectedIndex: number, studyContext: 'practice' | 'review', guessed = false,
): AnswerRecord {
  return {
    attemptId, questionId: question.id, subject: question.subject, topic: question.topic, selectedIndex,
    correct: question.options[selectedIndex]?.correct === true, studyContext, timeSpentSec: 0,
    ...(guessed && studyContext === 'practice' && question.source_type !== 'kankor_form' && { guessed: true }),
  };
}

export function getMistakeAnswer(attemptId: string, questionId: string) {
  return db.answers.where('attemptId').equals(attemptId).and((row) => row.questionId === questionId).first();
}

export function recordStudyResponse(answer: AnswerRecord, now = Date.now(), repair = false) {
  const guessedCorrect = answer.studyContext === 'practice' && answer.guessed === true && answer.correct;
  return db.transaction('rw', repair || guessedCorrect ? [db.answers, db.srsCards] : [db.answers], async () => {
    const saved = await getMistakeAnswer(answer.attemptId, answer.questionId);
    if (saved?.answeredAt !== undefined) return;
    await db.answers.put({ ...saved, ...answer, answeredAt: now });
    if (guessedCorrect) {
      await scheduleGuessedReview(answer.questionId, answer.subject, now);
    } else if (repair && answer.correct) {
      const card = await db.srsCards.get(answer.questionId);
      if (card && card.dueDate <= now) {
        const updated = { ...card, ...reviewCard(card, 4, now) };
        delete updated.lastMistakeAt;
        await db.srsCards.put(updated);
      }
    }
  });
}

export function toggleAnswerMistakeTag(answer: AnswerRecord, tag: MistakeTag, now = Date.now()) {
  return db.transaction('rw', db.answers, async () => {
    const saved = await getMistakeAnswer(answer.attemptId, answer.questionId);
    if (!isMistakeTag(tag) || !isWrongAnswer(saved ?? answer) || (!saved && !answer.studyContext)) {
      throw new Error('Expected a wrong answer that can be tagged');
    }
    if (!saved) {
      await db.answers.add({ ...answer, mistakeTag: tag, mistakeTaggedAt: now });
      return;
    }
    if (saved.mistakeTag === tag) {
      if (saved.studyContext && saved.answeredAt === undefined) await db.answers.delete(saved.id!);
      else {
        delete saved.mistakeTag;
        delete saved.mistakeTaggedAt;
        await db.answers.put(saved);
      }
    } else await db.answers.put({ ...saved, mistakeTag: tag, mistakeTaggedAt: now });
  });
}

export function loadExamMistakeDna() {
  return db.transaction('r', db.attempts, db.answers, async () => {
    const ids = await db.attempts.toCollection().primaryKeys();
    const wrong = await db.answers.where('attemptId').anyOf(ids)
      .and((row) => !row.studyContext && isWrongAnswer(row)).toArray();
    return computeMistakeDna(wrong);
  });
}

/** The Bank and Stats use the latest reflection per question. Reports keep each individual answer. */
export async function combineMistakeReflections(legacy: readonly MistakeReflection[], database = db) {
  const latest = new Map<string, StudyMistakeReflection>(legacy.map((row) => [row.questionId, row]));
  await database.answers.each((row) => {
    if (!isWrongAnswer(row) || !isMistakeTag(row.mistakeTag)) return;
    const updatedAt = row.mistakeTaggedAt ?? 0;
    const previous = latest.get(row.questionId);
    if (!previous || updatedAt >= previous.updatedAt) {
      latest.set(row.questionId, { questionId: row.questionId, subjectId: row.subject, cause: row.mistakeTag, updatedAt });
    }
  });
  return [...latest.values()];
}
