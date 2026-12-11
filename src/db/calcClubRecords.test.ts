import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CalcClubRecord } from '../data/calcClub';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from './backup';
import { getCalcClubRecords, saveCalcClubRecord } from './calcClubRecords';
import { db } from './db';

const sample: CalcClubRecord = { category: 'decimal_roots', correct: 7, elapsedMs: 18000 };

beforeEach(async () => { await db.open(); });
afterEach(async () => { await db.delete(); });

describe('calculator-free club records', () => {
  it('ranks accuracy before speed, preserves other categories and serializes concurrent attempts', async () => {
    expect(await saveCalcClubRecord(sample)).toBe(true);
    expect(await saveCalcClubRecord({ ...sample, correct: 6, elapsedMs: 8000 })).toBe(false);
    await Promise.all([
      saveCalcClubRecord({ ...sample, correct: 8, elapsedMs: 15000 }),
      saveCalcClubRecord({ ...sample, correct: 8, elapsedMs: 13000 }),
      saveCalcClubRecord({ ...sample, correct: 8, elapsedMs: 22000 }),
      saveCalcClubRecord({ ...sample, category: 'powers_of_ten' }),
    ]);
    expect(await getCalcClubRecords()).toEqual(expect.arrayContaining([
      { ...sample, correct: 8, elapsedMs: 13000 }, { ...sample, category: 'powers_of_ten' },
    ]));
    expect(await getCalcClubRecords()).toHaveLength(2);
  });

  it('keeps records in backup v3 and accepts legacy backups without them', async () => {
    expect(db.verno).toBe(8);
    await db.meta.put({ key: 'unrelated', value: 'keep' });
    await saveCalcClubRecord(sample);
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    expect(backup.data.calcClubRecords).toEqual([sample]);
    await clearAllProgress();
    expect(await getCalcClubRecords()).toEqual([]);
    expect((await db.meta.get('unrelated'))?.value).toBe('keep');
    await importProgressBackup(JSON.stringify(backup));
    expect(await getCalcClubRecords()).toEqual([sample]);

    const invalid = { ...backup, data: { ...backup.data, calcClubRecords: [{ ...sample, elapsedMs: -1 }] } };
    await expect(importProgressBackup(JSON.stringify(invalid))).rejects.toThrow();
    expect(await getCalcClubRecords()).toEqual([sample]);

    const { practiceRecalls: _recalls, calcClubRecords: _records, ...legacy } = backup.data;
    await importProgressBackup(JSON.stringify({ ...backup, schemaVersion: 2, data: legacy }));
    expect(await getCalcClubRecords()).toEqual([]);
  });
});
