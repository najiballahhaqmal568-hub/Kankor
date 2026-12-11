import { db } from './db';

export const MAX_QUESTION_NOTE = 280;

export interface QuestionBookmark {
  questionId: string;
  /** IndexedDB does not index booleans. */
  bookmarked: 0 | 1;
  note: string;
  createdAt: string;
  updatedAt: string;
}

type BookmarkFields = Pick<QuestionBookmark, 'bookmarked' | 'note'>;

function editBookmark(
  questionId: string,
  edit: (fields: BookmarkFields) => BookmarkFields,
  now: number,
): Promise<void> {
  const timestamp = new Date(now).toISOString();
  return db.transaction('rw', db.questionBookmarks, async () => {
    const current = await db.questionBookmarks.get(questionId);
    const next = edit(current ?? { bookmarked: 0, note: '' });
    if (!next.bookmarked && !next.note) {
      if (current) await db.questionBookmarks.delete(questionId);
    } else {
      await db.questionBookmarks.put({
        ...next, questionId, createdAt: current?.createdAt ?? timestamp, updatedAt: timestamp,
      });
    }
  });
}

export function toggleBookmark(questionId: string, now = Date.now()): Promise<void> {
  return editBookmark(questionId, ({ bookmarked, note }) => ({ bookmarked: bookmarked ? 0 : 1, note }), now);
}

export async function saveQuestionNote(questionId: string, note: string, now = Date.now()): Promise<void> {
  const trimmed = note.trim();
  if (trimmed.length > MAX_QUESTION_NOTE) throw new RangeError('Personal note exceeds the character limit');
  await editBookmark(questionId, ({ bookmarked }) => ({ bookmarked, note: trimmed }), now);
}
