// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { LESSON_BRIEFS } from '../data/lessonBriefs';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { getLessonStars, setLessonStar } from './lessonStars';

const [first, second] = LESSON_BRIEFS.flatMap(({ nodeId, formulas }) =>
  formulas.map(({ id }) => ({ nodeId, formulaId: id })));

beforeEach(async () => { await db.open(); });

afterEach(async () => {
  await db.delete();
  localStorage.clear();
});

it('serializes concurrent saves, deduplicates, and allows idempotent removal', async () => {
  await Promise.all([setLessonStar(first, true), setLessonStar(second, true), setLessonStar(first, true)]);
  expect(new Set((await getLessonStars()).map(({ formulaId }) => formulaId))).toEqual(new Set([first.formulaId, second.formulaId]));
  await Promise.all([setLessonStar(first, false), setLessonStar(first, false)]);
  expect(await getLessonStars()).toEqual([second]);
  await clearAllProgress();
  expect(await getLessonStars()).toEqual([]);
  expect(db.verno).toBe(9);
});

it('round-trips approved stars in v3, ignores unknown cards and restores v1, v2 and old v3', async () => {
  await setLessonStar(first, true);
  const backup = await exportProgressBackup();
  expect(backup).toMatchObject({ schemaVersion: 3, data: { lessonStars: [first] } });
  await importProgressBackup(JSON.stringify({ ...backup,
    data: { ...backup.data, lessonStars: [first, first, { ...second, formulaId: 'unverified' }, null] },
  }));
  expect(await getLessonStars()).toEqual([first]);

  const { lessonStars: _stars, practiceRecalls, commitments, planTasks, ...legacy } = backup.data;
  const { preferences: _preferences, ...envelope } = backup;
  for (const payload of [
    { ...envelope, schemaVersion: 1, data: legacy },
    { ...envelope, schemaVersion: 2, data: { ...legacy, commitments, planTasks } },
    { ...envelope, data: { ...legacy, commitments, planTasks, practiceRecalls } },
  ]) {
    await setLessonStar(first, true);
    await importProgressBackup(JSON.stringify(payload));
    expect(await getLessonStars()).toEqual([]);
    expect((await exportProgressBackup()).data.lessonStars).toBeUndefined();
  }
});
