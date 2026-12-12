// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import {
  CURRENT_PROFILE_ID, DEFAULT_PROFILE_ID, createProfile, getProfiles, profileStorageKey, renameProfile, switchProfile,
} from '../lib/studentProfiles';
import { KankorDB, db } from './db';
import { seedBankIfNeeded } from './seed';

const ACTIVE_KEY = 'kankor-active-student-profile';
const [question] = ALL_QUESTIONS;

beforeEach(() => db.open());

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const { id } of getProfiles()) {
    if (id !== DEFAULT_PROFILE_ID) await new KankorDB(id).delete();
  }
  localStorage.clear();
  await db.delete();
});

it('retains the original database and copies only installed questions and whitelisted preferences', async () => {
  expect(db.name).toBe('kankor');
  expect(profileStorageKey('kankor-lang')).toBe('kankor-lang');
  await seedBankIfNeeded(db, [question], 10, 'prod');
  await db.questions.bulkAdd([
    { ...question, id: 'installed-question', packId: 'offline-pack' },
    { ...question, id: 'orphan-question', packId: 'missing-pack' },
  ]);
  await db.installedPacks.add({
    packId: 'offline-pack', subject: question.subject, version: 3, questionCount: 1, installedAt: 123, bundled: false,
  });
  await db.meta.add({ key: 'learner-draft', value: 'private' });

  const contentTables = new Set(['questions', 'installedPacks', 'meta']);
  const learnerTables = db.tables.filter(({ name }) => !contentTables.has(name));
  for (const table of learnerTables) {
    const key = table.schema.primKey.name;
    await table.add({ [key]: table.schema.primKey.auto ? 1 : 'original' });
  }
  const inherited = {
    'kankor-lang': 'ps-AF', 'kankor-theme': 'sepia', 'kankor-reading': '{"highContrast":true}', 'kankor-fontsize': 'lg',
  };
  for (const [key, value] of Object.entries(inherited)) localStorage.setItem(key, value);
  localStorage.setItem('kankor-daily-target', '25');

  const { id, name } = await createProfile('   احمد   شاه   ');
  expect(name).toBe('احمد شاه');
  expect(getProfiles()).toEqual([{ id: DEFAULT_PROFILE_ID, name: '' }, { id, name }]);

  const student = new KankorDB(id);
  try {
    expect(await student.questions.toCollection().primaryKeys()).toEqual(['installed-question', question.id]);
    expect(await student.installedPacks.toArray()).toEqual(await db.installedPacks.toArray());
    expect(await student.meta.toArray()).toEqual([
      { key: 'bankEnv', value: 'prod' }, { key: 'bankVersion', value: 10 },
    ]);
    for (const { name } of learnerTables) {
      expect(await student.table(name).count(), name).toBe(0);
      expect(await db.table(name).count(), name).toBe(1);
    }
    for (const [key, value] of Object.entries(inherited)) {
      expect(localStorage.getItem(`kankor-profile:${id}:${key}`)).toBe(value);
    }
    expect(localStorage.getItem(`kankor-profile:${id}:kankor-daily-target`)).toBeNull();
    await renameProfile(id, 'شاه');
    expect(getProfiles()).toContainEqual({ id, name: 'شاه' });
    expect(await student.questions.count()).toBe(2);
  } finally {
    student.close();
  }
});

it('uses one registry commit at a time for competing normalized names', async () => {
  const results = await Promise.allSettled([createProfile('Ａhmad   Shah'), createProfile('ahmad Shah')]);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { code: 'duplicate' } });
  expect(getProfiles()).toHaveLength(2);
  await expect(renameProfile(DEFAULT_PROFILE_ID, 'AHMAD SHAH')).rejects.toMatchObject({ code: 'duplicate' });
  await expect(createProfile('احمد\u202e')).rejects.toMatchObject({ code: 'invalid' });
  await expect(createProfile('ندیم'.repeat(7))).rejects.toMatchObject({ code: 'invalid' });
  await expect(renameProfile(DEFAULT_PROFILE_ID, ' علی‌احمد ')).resolves.toBeUndefined();
  expect(getProfiles()[0]).toEqual({ id: DEFAULT_PROFILE_ID, name: 'علی‌احمد' });
});

it('cleans up an unpublished clone when registry storage fills up', async () => {
  await db.meta.put({ key: 'learner-draft', value: 'private' });
  localStorage.setItem('kankor-lang', 'ps-AF');
  const set = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.startsWith('kankor-student-profile:')) throw new DOMException('Full', 'QuotaExceededError');
    set.call(this, key, value);
  });
  await expect(createProfile('شاگرد')).rejects.toMatchObject({ code: 'storage' });
  expect(getProfiles()).toEqual([{ id: DEFAULT_PROFILE_ID, name: '' }]);
  expect(Object.keys(localStorage)).toEqual(['kankor-lang']);
  expect(await Dexie.getDatabaseNames()).toEqual(['kankor']);
  expect(await db.meta.get('learner-draft')).toEqual({ key: 'learner-draft', value: 'private' });
});

it('fixes the profile per app boot and falls back when storage is corrupt or inaccessible', async () => {
  const { id } = await createProfile('احمد');
  expect(() => switchProfile('nonexistent')).toThrow(expect.objectContaining({ code: 'invalid' }));
  localStorage.setItem(ACTIVE_KEY, id);
  expect(CURRENT_PROFILE_ID).toBe(DEFAULT_PROFILE_ID);
  vi.resetModules();
  const secondBoot = await import('../lib/studentProfiles');
  const { db: secondDatabase } = await import('./db');
  expect(secondBoot.CURRENT_PROFILE_ID).toBe(id);
  expect(secondBoot.profileStorageKey('kankor-lang')).toBe(`kankor-profile:${id}:kankor-lang`);
  expect(secondDatabase.name).toBe(`kankor-profile-${id}`);

  localStorage.setItem(ACTIVE_KEY, 'a'.repeat(32));
  expect(secondBoot.CURRENT_PROFILE_ID).toBe(id);
  vi.resetModules();
  expect((await import('../lib/studentProfiles')).CURRENT_PROFILE_ID).toBe(DEFAULT_PROFILE_ID);

  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
  vi.resetModules();
  const restricted = await import('../lib/studentProfiles');
  expect(restricted.CURRENT_PROFILE_ID).toBe(DEFAULT_PROFILE_ID);
  expect(restricted.getProfiles()).toEqual([{ id: DEFAULT_PROFILE_ID, name: '' }]);
  await expect(restricted.createProfile('شاگرد')).rejects.toMatchObject({ code: 'storage' });
});
