import { db } from './db';
import { MIN_EASINESS, reviewCard } from '../logic/sm2';
import type { SrsCard, SubjectId } from '../data/schema';

export const INITIAL_EASINESS = 2.5;

function newDueCard(questionId: string, subject: SubjectId, now: number): SrsCard {
  return {
    questionId,
    subject,
    easiness: INITIAL_EASINESS,
    intervalDays: 0,
    repetitions: 0,
    dueDate: now,
    lastQuality: 0,
    addedAt: now,
  };
}

export function enqueueManualReview(
  questionId: string,
  subject: SubjectId,
  now = Date.now(),
): Promise<'added' | 'exists'> {
  return db.transaction('rw', db.srsCards, async () => {
    if (await db.srsCards.get(questionId)) return 'exists';
    await db.srsCards.add(newDueCard(questionId, subject, now));
    return 'added';
  });
}

export async function getSrsQuestionIds(): Promise<Set<string>> {
  return new Set(await db.srsCards.toCollection().primaryKeys());
}

export async function enqueueOrResetWrong(
  questionId: string,
  subject: SubjectId,
  now = Date.now(),
): Promise<void> {
  await db.transaction('rw', db.srsCards, async () => {
    const existing = await db.srsCards.get(questionId);
    await db.srsCards.put({
      ...newDueCard(questionId, subject, now),
      ...(existing && {
        easiness: Math.max(MIN_EASINESS, existing.easiness - 0.2),
        intervalDays: 1,
        lastQuality: 1,
        addedAt: existing.addedAt ?? now,
      }),
    });
  });
}

export function getDueCards(now = Date.now()): Promise<SrsCard[]> {
  return db.transaction('r', db.srsCards, db.questions, async () => {
    const cards = await db.srsCards.where('dueDate').belowOrEqual(now).toArray();
    if (!cards.length) return cards;
    const present = new Set(await db.questions.where('id').anyOf(cards.map(({ questionId }) => questionId)).primaryKeys());
    return cards.filter(({ questionId }) => present.has(questionId));
  });
}

export async function getDueCount(now = Date.now()): Promise<number> {
  return (await getDueCards(now)).length;
}

/** اعمال نتیجه مرور (SM-2) روی یک کارت و ذخیره آن */
export async function gradeCard(questionId: string, quality: number, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.srsCards, async () => {
    const card = await db.srsCards.get(questionId);
    if (card) await db.srsCards.put({ ...card, ...reviewCard(card, quality, now) });
  });
}
