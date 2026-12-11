import { isCalcClubRecord, isCalcClubRecordList, type CalcClubRecord } from '../data/calcClub';
import { db } from './db';

const META_KEY = 'calc-club-records';

export async function getCalcClubRecords(): Promise<CalcClubRecord[]> {
  const stored = (await db.meta.get(META_KEY))?.value;
  if (typeof stored !== 'string') return [];
  try {
    const records: unknown = JSON.parse(stored);
    return isCalcClubRecordList(records) ? records : [];
  } catch {
    return [];
  }
}

export async function replaceCalcClubRecords(records: readonly CalcClubRecord[]): Promise<void> {
  if (records.length) await db.meta.put({ key: META_KEY, value: JSON.stringify(records) });
  else await db.meta.delete(META_KEY);
}

export async function saveCalcClubRecord(result: CalcClubRecord): Promise<boolean> {
  if (!isCalcClubRecord(result)) return false;
  return db.transaction('rw', db.meta, async () => {
    const records = await getCalcClubRecords();
    const previous = records.find(({ category }) => category === result.category);
    if (previous && (previous.correct > result.correct ||
      (previous.correct === result.correct && previous.elapsedMs <= result.elapsedMs))) return false;
    await replaceCalcClubRecords([...records.filter(({ category }) => category !== result.category), result]);
    return true;
  });
}
