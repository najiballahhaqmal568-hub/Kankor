import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { CUTOFFS_1405 } from '../data/cutoffs';
import type { PlanCommitment } from '../data/plannerSchema';
import type { AnswerRecord, Attempt } from '../data/schema';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { editSavedChoices, getSavedChoices } from './savedChoices';
import { loadStudyRoi } from './studyRoi';

const programs = CUTOFFS_1405.programs;
const ids = programs.slice(0, 6).map(({ id }) => id);
const [a, b, c, d, e, f] = ids;

beforeEach(async () => { await db.open(); });
afterEach(async () => { await db.delete(); });

describe('saved choices', () => {
  it('atomically adds unique choices, keeps five, reorders, removes and round-trips the backup', async () => {
    await Promise.all(ids.map((programId) => editSavedChoices({ type: 'add', programId })));
    await editSavedChoices({ type: 'add', programId: b });
    await editSavedChoices({ type: 'add', programId: 'missing' });
    expect((await getSavedChoices()).map(({ programId }) => programId)).toEqual([a, b, c, d, e]);
    await editSavedChoices({ type: 'move', programId: c, direction: -1 });
    await editSavedChoices({ type: 'remove', programId: d });
    await editSavedChoices({ type: 'add', programId: f });
    expect((await getSavedChoices()).map(({ programId }) => programId)).toEqual([a, c, b, e, f]);
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    expect(backup.data.savedChoices?.map(({ rank }) => rank)).toEqual([1, 2, 3, 4, 5]);
    await clearAllProgress();
    expect(await getSavedChoices()).toEqual([]);
    await importProgressBackup(JSON.stringify(backup));
    expect(await getSavedChoices()).toEqual(backup.data.savedChoices);
  });

  it('sanitizes invalid ranks, unknown programs, duplicates and extra choices without rejecting progress', async () => {
    const backup = await exportProgressBackup();
    await importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, savedChoices: [
      null, { programId: 'unknown', rank: 1 }, { programId: a, rank: -1 },
      { programId: c, rank: 4 }, { programId: a, rank: 1, irrelevant: true },
      { programId: a, rank: 2 }, { programId: b, rank: 2 }, { programId: d, rank: 4 },
      { programId: d, rank: 3.5 }, { programId: e, rank: 5 }, { programId: f, rank: 6 },
    ] } }));
    expect(await getSavedChoices()).toEqual([a, b, c, e].map((programId, index) => ({ programId, rank: index + 1 })));
    await importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, savedChoices: {} } }));
    expect(await getSavedChoices()).toEqual([]);
  });

  it('accepts v1, v2 and v3 progress without choices', async () => {
    const legacy = { format: 'kankor-backup', exportedAt: 1, bankVersion: 9 };
    const v1Data = { attempts: [], answers: [], srsCards: [], activeExam: [] };
    const v2Data = { ...v1Data, commitments: [], planTasks: [] };
    for (const [schemaVersion, data] of [[1, v1Data], [2, v2Data], [3, { ...v2Data, practiceRecalls: [] }]]) {
      await editSavedChoices({ type: 'add', programId: a });
      await importProgressBackup(JSON.stringify({ ...legacy, schemaVersion, data }));
      expect(await getSavedChoices()).toEqual([]);
      expect((await exportProgressBackup()).data).not.toHaveProperty('savedChoices');
    }
  });
});

it('reads recent finished answers, excludes blanks and practice rows, and uses the active target', async () => {
  const question = ALL_QUESTIONS[0];
  const target = programs[0];
  const now = new Date(2026, 11, 11, 12).getTime();
  const day = 86_400_000;
  function attempt(id: string, finishedAt: number): Attempt {
    return {
      id, finishedAt, startedAt: finishedAt - 60_000, questionIds: [question.id], mode: 'subject', total: 1,
      blueprint: { mode: 'subject', counts: { [question.subject]: 1 }, durationSec: 60 },
      durationSec: 60, score: 0, perSubject: [],
    };
  }
  function answer(attemptId: string, selection: number | null): AnswerRecord {
    return { questionId: question.id, subject: question.subject, attemptId, selectedIndex: selection,
      correct: false, timeSpentSec: 5, timeSpentMs: 5000, ...(selection !== null && { mistakeTag: 'forgot' }) };
  }
  await db.questions.add(question);
  await db.attempts.bulkAdd([attempt('a', now), attempt('b', now - day), attempt('c', now - 6 * day),
    attempt('blank', now), attempt('old', now - 7 * day)]);
  await db.answers.bulkAdd([answer('a', 1), answer('b', 1), answer('c', 1), answer('blank', null),
    answer('old', 1), { ...answer('practice', 1), studyContext: 'practice' }]);
  expect(await loadStudyRoi(now)).toMatchObject({ usedFieldStrategy: false, topPriorities: [
    { subject: question.subject, topic: question.topic, attempts: 3, dominantMistakeTag: 'forgot' },
  ] });
  await db.commitments.add({
    id: 'target', targetField: target.field, targetProgramId: target.id, active: true, examDateIso: '2027-01-01',
    dailyMinutes: 45, learnerStage: 'grade12', studyMode: 'independent', createdAt: now, updatedAt: now,
  } satisfies PlanCommitment);
  expect(await loadStudyRoi(now)).toMatchObject({ usedFieldStrategy: true, targetFieldName: target.field });
});
