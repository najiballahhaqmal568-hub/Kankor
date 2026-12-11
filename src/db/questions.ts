import { getWeeklyBaseQuestions } from '../lib/weeklyChallenge';
import type { ExamMode, Question } from '../data/schema';
import { db } from './db';

/** Resolve only the requested rows, in the caller's order. Removed packs can leave missing IDs. */
export async function getQuestions(ids: readonly string[]): Promise<Question[]> {
  if (!ids.length) return [];
  return (await db.questions.bulkGet([...ids])).filter((question): question is Question => question !== undefined);
}

export async function getExamQuestions(mode: ExamMode, ids: readonly string[]): Promise<Question[]> {
  return mode === 'weekly' ? getWeeklyBaseQuestions(ids) : getQuestions(ids);
}
