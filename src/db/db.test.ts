import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import type { ActiveExam, AnswerRecord, Attempt, ExamBlueprint, SrsCard } from '../data/schema';
import { exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { finishExam, getActiveExam, saveActiveExam, startExam } from './examSession';
import { enqueueOrResetWrong, getDueCards, getDueCount } from './reviewQueue';
import { seedBankIfNeeded } from './seed';

const [question, otherQuestion] = ALL_QUESTIONS;
const now = 1_700_000_000_000;
const blueprint: ExamBlueprint = {
  mode: 'subject',
  counts: { [question.subject]: 2 },
  durationSec: 60,
};
const progress = {
  attempt: {
    id: 'legacy',
    mode: blueprint.mode,
    blueprint,
    questionIds: [question.id],
    startedAt: now,
    finishedAt: now + 2000,
    durationSec: 2,
    score: 0,
    total: 1,
    perSubject: [{ subject: question.subject, total: 1, correct: 0, wrong: 1, unanswered: 0 }],
  } satisfies Attempt,
  answer: {
    id: 12,
    attemptId: 'legacy',
    questionId: question.id,
    subject: question.subject,
    selectedIndex: 1,
    timeSpentSec: 2,
    correct: false,
  } satisfies AnswerRecord,
  card: {
    questionId: question.id,
    subject: question.subject,
    easiness: 1.4,
    intervalDays: 6,
    repetitions: 2,
    dueDate: now + 10_000,
    lastQuality: 4,
    addedAt: now - 1000,
  } satisfies SrsCard,
  exam: {
    attemptId: 'in-progress',
    mode: blueprint.mode,
    blueprint,
    questionIds: [question.id],
    startedAt: now,
    deadline: now + 60_000,
    answers: {},
    currentIndex: 0,
    flagged: [],
  } satisfies ActiveExam,
  meta: { key: 'bankVersion', value: 8 },
};

beforeEach(async () => {
  await db.delete();
});

afterAll(async () => {
  await db.delete();
});

describe('Dexie schema and seeding', () => {
  it('upgrades v1 to v2 and preserves all progress and meta records', async () => {
    const legacy = new Dexie(db.name);
    legacy.version(1).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject, correct',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
    });
    try {
      await legacy.table('attempts').add(progress.attempt);
      await legacy.table('answers').add(progress.answer);
      await legacy.table('srsCards').add(progress.card);
      await legacy.table('activeExam').add(progress.exam);
      await legacy.table('meta').add(progress.meta);
    } finally {
      legacy.close();
    }

    await db.open();
    expect(db.verno).toBe(2);
    expect(db.answers.schema.indexes.map(({ name }) => name)).toEqual(['attemptId', 'questionId', 'subject']);
    expect(await db.attempts.toArray()).toEqual([progress.attempt]);
    expect(await db.answers.toArray()).toEqual([progress.answer]);
    expect(await db.srsCards.toArray()).toEqual([progress.card]);
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('serializes competing seeds and skips a second write for the same version and environment', async () => {
    await db.open();
    const results = await Promise.all([
      seedBankIfNeeded(db, [question], BANK_VERSION, 'prod'),
      seedBankIfNeeded(db, [otherQuestion], BANK_VERSION, 'prod'),
    ]);
    expect(results).toHaveLength(2);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([
      { key: 'bankEnv', value: 'prod' },
      { key: 'bankVersion', value: BANK_VERSION },
    ]);
  });

  it('reseeds on both environment switches and on a version increase while preserving user progress', async () => {
    await db.open();
    await db.activeExam.add(progress.exam);
    const unverified = ALL_QUESTIONS.find((item) => item.verified === false)!;
    await seedBankIfNeeded(db, [question, unverified], BANK_VERSION, 'dev');
    expect(await db.questions.count()).toBe(2);
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
    expect(await db.questions.get(unverified.id)).toBeUndefined();
    expect(await db.meta.get('bankEnv')).toEqual({ key: 'bankEnv', value: 'prod' });
    await seedBankIfNeeded(db, [question, unverified], BANK_VERSION, 'dev');
    expect(await db.questions.get(unverified.id)).toEqual(unverified);
    await seedBankIfNeeded(db, [otherQuestion], BANK_VERSION + 1, 'dev');
    expect(await db.questions.toArray()).toEqual([otherQuestion]);
    expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION + 1 });
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
  });
});

describe('exam transactions', () => {
  it('replaces the active exam and rolls back a failed replacement', async () => {
    await db.open();
    await db.activeExam.add(progress.exam);
    const rejectInsert = () => { throw new Error('test insert failure'); };
    db.activeExam.hook('creating', rejectInsert);
    try {
      await expect(startExam(blueprint)).rejects.toThrow('test insert failure');
      expect(await db.activeExam.toArray()).toEqual([progress.exam]);
    } finally {
      db.activeExam.hook('creating').unsubscribe(rejectInsert);
    }
    const exam = await startExam(blueprint, progress.exam.attemptId);
    expect(exam.questionTimes).toEqual({});
    expect(await db.activeExam.toArray()).toEqual([exam]);
    await expect(saveActiveExam(progress.exam)).rejects.toThrow();
    expect(await getActiveExam()).toEqual(exam);
  });

  it('grades once across concurrent submissions, preserves a newer exam, and only queues answered-wrong questions', async () => {
    await db.open();
    const exam = await startExam(blueprint);
    exam.questionIds = [question.id, otherQuestion.id];
    exam.answers = { [question.id]: question.options.findIndex((option) => !option.correct) };
    exam.questionTimes = { [question.id]: 2.8, [otherQuestion.id]: 1.1 };
    const newer = await startExam(blueprint, exam.attemptId);
    const finishedAt = exam.startedAt + 5000;
    const [first, second] = await Promise.all([finishExam(exam, finishedAt), finishExam(exam, finishedAt)]);
    expect(second).toEqual(first);
    expect(await db.attempts.toArray()).toEqual([first]);
    expect(await db.activeExam.toArray()).toEqual([newer]);
    expect(await db.answers.toArray()).toEqual([
      expect.objectContaining({ questionId: question.id, correct: false, timeSpentSec: 3 }),
      expect.objectContaining({ questionId: otherQuestion.id, selectedIndex: null, timeSpentSec: 1 }),
    ]);
    expect(await db.srsCards.toArray()).toEqual([{
      questionId: question.id, subject: question.subject, easiness: 2.5,
      intervalDays: 0, repetitions: 0, dueDate: finishedAt, lastQuality: 0, addedAt: finishedAt,
    }]);
  });

  it('resets an existing card on a repeated wrong answer and excludes retired cards from review', async () => {
    await db.open();
    await db.srsCards.add(progress.card);
    await enqueueOrResetWrong('retired', question.subject, now);
    const exam = await startExam(blueprint);
    exam.questionIds = [question.id];
    exam.answers[question.id] = question.options.findIndex((option) => !option.correct);
    const finishedAt = exam.startedAt + 4000;
    await finishExam(exam, finishedAt);
    const reset = {
      ...progress.card, dueDate: finishedAt, easiness: 1.3, intervalDays: 1, repetitions: 0, lastQuality: 1,
    };
    expect(await getActiveExam()).toBeUndefined();
    expect(await getDueCards(finishedAt)).toEqual([reset]);
    expect(await getDueCount(finishedAt)).toBe(1);
  });
});

describe('offline backup', () => {
  beforeEach(async () => {
    await db.open();
    await db.attempts.add(progress.attempt);
    await db.answers.add(progress.answer);
    await db.srsCards.add(progress.card);
    await db.activeExam.add(progress.exam);
    await db.questions.add(question);
    await db.meta.add(progress.meta);
  });

  it('round-trips the four progress tables without importing answer IDs or touching the bank', async () => {
    await db.activeExam.update(progress.exam.attemptId, { questionTimes: { [question.id]: 1.5 } });
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ format: 'kankor-backup', schemaVersion: 1 });
    expect(backup.data.answers[0]).not.toHaveProperty('id');
    await db.attempts.add({ ...progress.attempt, id: 'to-replace' });
    await importProgressBackup(JSON.stringify(backup));
    expect((await exportProgressBackup()).data).toEqual(backup.data);
    expect((await db.answers.toArray())[0].id).not.toBe(progress.answer.id);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('rejects invalid JSON and malformed records without replacing existing records', async () => {
    const backup = await exportProgressBackup();
    const bad = structuredClone(backup);
    bad.data.answers[0].timeSpentSec = -1;
    await expect(importProgressBackup('{')).rejects.toThrow('JSON');
    await expect(importProgressBackup(JSON.stringify(bad))).rejects.toThrow('پاسخ‌ها');
    expect((await exportProgressBackup()).data).toEqual(backup.data);
    expect(await db.answers.toArray()).toEqual([progress.answer]);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });
});
