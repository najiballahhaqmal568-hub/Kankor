import { db } from './db';
import { recordStudyAnswer } from './studyActivity';
import { MIN_EASINESS, reviewCard } from '../logic/sm2';
import type { SrsCard, SubjectId } from '../data/schema';
import type { DailyTarget } from '../lib/dailyGoal';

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
      lastMistakeAt: now,
      ...(existing && {
        easiness: Math.max(MIN_EASINESS, existing.easiness - 0.2),
        intervalDays: 1,
        lastQuality: 1,
        addedAt: existing.addedAt ?? now,
      }),
    });
  });
}

export function scheduleGuessedReview(questionId: string, subject: SubjectId, now: number): Promise<void> {
  return db.transaction('rw', db.srsCards, async () => {
    const existing = await db.srsCards.get(questionId);
    const card = existing ?? newDueCard(questionId, subject, now);
    const scheduled = reviewCard(card, 2, now);
    if (!existing || scheduled.dueDate < existing.dueDate) {
      await db.srsCards.put({ ...card, ...scheduled });
    }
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

export class ReviewScheduleChangedError extends Error {}

/** اعمال نتیجه مرور (SM-2) روی یک کارت و ذخیره آن */
export function gradeCard(questionId: string, quality: number, now = Date.now(), expected?: SrsCard,
  target?: DailyTarget, assistance?: 'hint' | 'solution'): Promise<boolean> {
  return db.transaction('rw', target ? [db.srsCards, db.meta, db.attempts] : [db.srsCards, db.meta], async () => {
    const card = await db.srsCards.get(questionId);
    if (expected && (!card || card.dueDate !== expected.dueDate || card.lastQuality !== expected.lastQuality ||
      card.easiness !== expected.easiness || card.intervalDays !== expected.intervalDays || card.repetitions !== expected.repetitions)) {
      throw new ReviewScheduleChangedError('The review schedule changed before grading');
    }
    if (!card) return false;
    const scheduled = reviewCard(card, quality, now);
    const updated = { ...card, ...scheduled };
    if (!assistance) {
      if (scheduled.lastQuality < 3) updated.lastMistakeAt = now;
      else delete updated.lastMistakeAt;
    }
    await db.srsCards.put(updated);
    return assistance === 'solution' ? false : recordStudyAnswer(now, target);
  });
}
