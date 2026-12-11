import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_TOTAL_VOICE_NOTES, MAX_VOICE_NOTE_BYTES, type VoiceNoteRecord } from '../logic/voiceNotes';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { clearAllVoiceNotes, deleteVoiceNote, getAllVoiceNotes, getVoiceNote, getVoiceNotesMap,
  getVoiceNotesStorageSummary, saveVoiceNote } from './voiceNotes';

const makeNote = (questionId: string, sizeBytes = 10, updatedAt = 123): VoiceNoteRecord => {
  const audioBlob = new Blob([new Uint8Array(sizeBytes)], { type: 'audio/webm' });
  return { questionId, sizeBytes, audioBlob, updatedAt, durationMs: 2000, mimeType: audioBlob.type };
};

beforeEach(() => db.delete());
afterEach(() => db.delete());

describe('device-local voice notes', () => {
  it('adds the unique voice table to a v8 database without changing previous stores or rows', async () => {
    const legacy = new Dexie(db.name);
    const schema = {
      questions: 'id, subject, topic, difficulty, curriculum_node_id, packId, [subject+difficulty], [subject+curriculum_node_id], source_type, form_id, exam_year, [subject+source_type]',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
      installedPacks: 'packId, subject, version',
      practiceRecalls: 'id, dueAt',
      questionReports: '++id, questionId, packId, status, createdAt',
      questionBookmarks: 'questionId, bookmarked, updatedAt',
    };
    legacy.version(8).stores(schema);
    const before = new Map();
    try {
      for (const [name, keys] of Object.entries(schema)) {
        const primaryKey = keys.split(',')[0].replace(/^\+\+/, '');
        const row = { [primaryKey]: keys.startsWith('++') ? 1 : 'original', questionId: 'original', marker: name };
        await legacy.table(name).add(row);
        before.set(name, { row, indexes: legacy.table(name).schema.indexes.map(({ name }) => name) });
      }
    } finally { legacy.close(); }
    await db.open();
    expect(db.verno).toBe(9);
    for (const [name, { row, indexes }] of before) {
      expect(await db.table(name).toArray()).toEqual([row]);
      expect(db.table(name).schema.indexes.map(({ name }) => name)).toEqual(indexes);
    }
    expect(db.voiceNotes.schema.primKey.name).toBe('questionId');
    expect(db.voiceNotes.schema.indexes.map(({ name }) => name)).toEqual(['updatedAt']);
    expect(await db.voiceNotes.count()).toBe(0);
  });

  it('stores, replaces, filters, and clears notes while preserving the previous audio on a rejected replacement', async () => {
    await db.open();
    const first = makeNote('a', 10);
    expect(await saveVoiceNote(first)).toBe('ok');
    expect(await saveVoiceNote(makeNote('b', 20, 200))).toBe('ok');
    expect(await saveVoiceNote(makeNote('a', MAX_VOICE_NOTE_BYTES + 1))).toBe('too_large');
    expect(await getVoiceNote('a')).toMatchObject({ durationMs: 2000, sizeBytes: 10, updatedAt: 123 });
    expect(await saveVoiceNote(makeNote('a', 30))).toBe('ok');
    const a = (await getVoiceNote('a'))!;
    expect(a.updatedAt).toBeGreaterThan(first.updatedAt);
    expect((await a.audioBlob.arrayBuffer()).byteLength).toBe(30);
    expect((await getAllVoiceNotes()).map((note) => note.questionId)).toEqual(['b', 'a']);
    expect([...await getVoiceNotesMap(['a', 'missing'])].map(([id]) => id)).toEqual(['a']);
    expect(await getVoiceNotesMap([])).toEqual(new Map());
    expect(await getVoiceNotesStorageSummary()).toEqual({ count: 2, totalBytes: 50 });
    await deleteVoiceNote('b');
    expect(await getVoiceNotesStorageSummary()).toEqual({ count: 1, totalBytes: 30 });
    await clearAllVoiceNotes();
    expect(await getVoiceNotesStorageSummary()).toEqual({ count: 0, totalBytes: 0 });
  });

  it('serializes competing writes under the shared quota', async () => {
    await db.open();
    await db.voiceNotes.bulkAdd(Array.from({ length: MAX_TOTAL_VOICE_NOTES - 1 }, (_, index) => makeNote(String(index))));
    const results = await Promise.all([saveVoiceNote(makeNote('new-a')), saveVoiceNote(makeNote('new-b'))]);
    expect(results.sort()).toEqual(['ok', 'quota_count']);
    expect(await saveVoiceNote(makeNote('0', 300))).toBe('ok');
    expect(await db.voiceNotes.count()).toBe(MAX_TOTAL_VOICE_NOTES);
  });

  it('excludes blobs from JSON v3 and preserves local audio during every supported restore and reset', async () => {
    await db.open();
    await saveVoiceNote(makeNote('kept'));
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    expect(JSON.stringify(backup)).not.toMatch(/voiceNotes|audioBlob|audio\/webm/);
    const { practiceRecalls: _recalls, commitments, planTasks, ...data } = backup.data;
    const { preferences: _preferences, ...envelope } = backup;
    for (const file of [
      { ...envelope, schemaVersion: 1, data },
      { ...envelope, schemaVersion: 2, data: { ...data, commitments, planTasks } },
      backup,
    ]) {
      await importProgressBackup(JSON.stringify(file));
      expect((await getVoiceNote('kept'))?.audioBlob.size).toBe(10);
    }
    await clearAllProgress();
    expect(await getVoiceNotesStorageSummary()).toEqual({ count: 1, totalBytes: 10 });
  });
});
