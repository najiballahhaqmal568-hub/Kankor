import { isStudyCount, isStudyDate, localStudyDate, type DailyTarget, type StudyDay } from '../lib/dailyGoal';
import { db } from './db';

const PREFIX = 'answered-day:';
const studyDays = () => db.meta.where('key').startsWith(PREFIX);

export async function readStudyActivity(): Promise<StudyDay[]> {
  return (await studyDays().toArray()).flatMap(({ key, value }) => {
    const dateIso = key.slice(PREFIX.length);
    return isStudyDate(dateIso) && isStudyCount(value) ? [{ dateIso, count: value }] : [];
  });
}

/** Practice and review use these counts. Exam answers are derived from attempts. */
export function recordStudyAnswer(now = Date.now(), target?: DailyTarget): Promise<boolean> {
  const date = localStudyDate(now);
  return db.transaction('rw', target ? [db.meta, db.attempts] : [db.meta], async () => {
    const key = PREFIX + date;
    const value = (await db.meta.get(key))?.value;
    const count = isStudyCount(value) ? Math.min(value + 1, Number.MAX_SAFE_INTEGER) : 1;
    await db.meta.put({ key, value: count });
    if (!target || count > target) return false;
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const tomorrow = new Date(start);
    tomorrow.setDate(tomorrow.getDate() + 1);
    let examAnswers = 0;
    await db.attempts.where('finishedAt').between(start.getTime(), tomorrow.getTime()).each(({ perSubject }) => {
      for (const { correct, wrong } of perSubject) examAnswers += correct + wrong;
    });
    return count + examAnswers === target;
  });
}

export async function replaceStudyActivity(days: readonly StudyDay[]): Promise<void> {
  await studyDays().delete();
  await db.meta.bulkPut(days.map(({ dateIso, count }) => ({ key: PREFIX + dateIso, value: count })));
}
