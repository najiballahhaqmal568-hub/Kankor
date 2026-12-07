import type { Question } from '../data/schema';
import { db } from './db';

/** Resolve only the requested rows, in the caller's order. Removed packs can leave missing IDs. */
export async function getQuestions(ids: readonly string[]): Promise<Question[]> {
  if (!ids.length) return [];
  return (await db.questions.bulkGet([...ids])).filter((question): question is Question => question !== undefined);
}
