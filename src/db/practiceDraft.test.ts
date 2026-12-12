// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCurriculumNode } from '../data/curriculum';
import { getCorrectIndex } from '../data/schema';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { getActiveExam, startExam } from './examSession';
import {
  finishPracticeDraft, PracticeDraftChangedError, preparePracticeDraftStart, readPracticeDraftStatus,
  recordPracticeDraftAnswer, savePracticeDraftProgress, startPracticeDraft, type PracticeDraftContext,
} from './practiceDraft';
import { readStudyActivity } from './studyActivity';

const [first, second] = ALL_QUESTIONS.filter(({ verified }) => verified);
const context: PracticeDraftContext = {
  grade: getCurriculumNode(first.curriculum_node_id)?.grade,
  subject: first.subject, topic: first.topic, lessonId: first.curriculum_node_id, sourceType: 'bank',
};

async function newDraft() {
  const saved = await preparePracticeDraftStart();
  await startPracticeDraft([second.id, first.id], context, saved.status === 'missing' ? saved.revision : saved.draft.revision);
  const started = await readPracticeDraftStatus();
  if (started.status !== 'ready') throw new Error('Expected the new Bank draft to be ready');
  return started.draft;
}

beforeEach(async () => { await db.open(); });

afterEach(async () => {
  localStorage.clear();
  await db.delete();
});

it('records a selection, daily activity and SRS once when two tabs answer the same question', async () => {
  await db.questions.bulkAdd([first, second]);
  const draft = await newDraft();
  const selected = (getCorrectIndex(second) + 1) % second.options.length;
  const now = Date.now();
  const results = await Promise.allSettled([
    recordPracticeDraftAnswer(draft, draft, selected, now),
    recordPracticeDraftAnswer(draft, draft, selected, now),
  ]);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: expect.any(PracticeDraftChangedError) });
  const resumed = await readPracticeDraftStatus();
  if (resumed.status !== 'ready') throw new Error('Expected a resumable Bank draft');

  expect(resumed.questions.map(({ id }) => id)).toEqual([second.id, first.id]);
  expect(resumed.draft.answers).toEqual([[second.id, selected]]);
  expect(resumed.draft.context).toEqual(draft.context);
  expect(resumed.draft.sessionId).toBe(draft.sessionId);
  await recordPracticeDraftAnswer(resumed.draft, resumed.draft, getCorrectIndex(second), now);
  expect(await db.answers.toArray()).toMatchObject([
    { attemptId: draft.sessionId, questionId: second.id, selectedIndex: selected, correct: false },
  ]);
  expect(await db.srsCards.get(second.id)).toMatchObject({ lastMistakeAt: now, easiness: 2.5 });
  expect(await readStudyActivity()).toMatchObject([{ count: 1 }]);
});

it('retains the original draft while installed questions are missing and leaves a concurrent exam intact', async () => {
  await db.questions.bulkAdd([first, second]);
  const exam = await startExam({ mode: 'subject', counts: { [first.subject]: 1 }, durationSec: 60 });
  const draft = await newDraft();
  const saved = await savePracticeDraftProgress(draft, {
    position: 1, elapsedMs: 3700, hints: [[first.id, 1]], flagged: [first.id], guessed: [first.id], eliminated: [[first.id, [0]]],
  });
  await db.questions.delete(first.id);
  expect(await readPracticeDraftStatus()).toEqual({ status: 'unavailable', draft: saved });
  await db.questions.add(first);
  expect(await readPracticeDraftStatus()).toMatchObject({ status: 'ready', draft: saved, questions: [second, first] });
  await finishPracticeDraft(saved);
  expect(await readPracticeDraftStatus()).toMatchObject({ status: 'missing' });
  await expect(savePracticeDraftProgress(saved, saved)).rejects.toBeInstanceOf(PracticeDraftChangedError);
  expect(await getActiveExam()).toEqual(exam);
});

it('keeps drafts device-local and invalidates queued starts and saves on reset and restore', async () => {
  await db.questions.bulkAdd([first, second]);
  const prepared = await preparePracticeDraftStart();
  if (prepared.status !== 'missing') throw new Error('Expected no previous Bank draft');
  await clearAllProgress();
  await expect(startPracticeDraft([first.id], context, prepared.revision)).rejects.toBeInstanceOf(PracticeDraftChangedError);

  const draft = await newDraft();
  const backup = await exportProgressBackup();
  expect(JSON.stringify(backup)).not.toContain(draft.sessionId);
  await importProgressBackup(JSON.stringify(backup));
  expect(await readPracticeDraftStatus()).toMatchObject({ status: 'missing' });
  await expect(savePracticeDraftProgress(draft, draft)).rejects.toBeInstanceOf(PracticeDraftChangedError);
  await expect(finishPracticeDraft(draft)).rejects.toBeInstanceOf(PracticeDraftChangedError);
});
