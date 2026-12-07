import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import type { QuestionPackMeta } from '../data/packSchema';
import { getCurriculumNode } from '../data/curriculum';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { ActiveExam, AnswerRecord, Attempt, ExamBlueprint, Question, SrsCard } from '../data/schema';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup, validateBackupPayload, type KankorBackupV1 } from './backup';
import { db } from './db';
import { getQuestions } from './questions';
import { finishExam, getActiveExam, saveActiveExam, startExam } from './examSession';
import {
  activateFinalMonthPlan, appendCourseRevisionTasks, applyReplan, clearPlannerData, getActiveCommitment,
  getPlanTasks, getTasksForDate, ReplanPreviewChangedError, saveCommitmentAndPlan, togglePlanTaskDone,
} from './planner';
import { enqueueManualReview, enqueueOrResetWrong, getDueCards, getDueCount, getSrsQuestionIds } from './reviewQueue';
import { seedBankIfNeeded } from './seed';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks, installQuestionPack, removeQuestionPack } from './packs';
import {
  buildDiagnosticBlueprintFromCounts, buildExamFromDb, buildFullExamBlueprintFromCounts, getBankFilterOptions,
  getDistinctTopicsForSubject, getQuestionCountsBySubject,
  getTotalQuestionCount, queryQuestionsPage, samplePracticeQuestions,
} from './questionQueries';
import { replanTasks } from '../logic/planner';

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

const plannerToday = '2026-03-01';
const commitment: PlanCommitment = {
  id: 'planner-1',
  targetField: 'طب',
  targetProgramId: 'target-1',
  examDateIso: '2026-04-02',
  dailyMinutes: 50,
  learnerStage: 'grade12',
  studyMode: 'course',
  createdAt: now,
  updatedAt: now,
  diagnosticAttemptId: progress.attempt.id,
  diagnosticScores: { ریاضیات: 0.6, بیولوژی: 0.3 },
  active: true,
};

function plannerTask(id: string, patch: Partial<PlanTask> = {}): PlanTask {
  return {
    id,
    commitmentId: commitment.id,
    title: 'منطق و استدلال ریاضی',
    dateIso: plannerToday,
    subject: 'ریاضیات',
    nodeId: 'math-10-logic',
    order: 1,
    activity: 'study_practice',
    estMinutes: 30,
    status: 'pending',
    ...patch,
  };
}

beforeEach(async () => {
  await db.delete();
});

afterAll(async () => {
  await db.delete();
});

describe('Dexie schema and seeding', () => {
  it.each([1, 2])('upgrades v%s to v4 and preserves all progress and meta records', async (version) => {
    const legacy = new Dexie(db.name);
    legacy.version(version).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject' + (version === 1 ? ', correct' : ''),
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
      await legacy.table('questions').add(question);
    } finally {
      legacy.close();
    }

    await db.open();
    expect(db.verno).toBe(4);
    expect(db.answers.schema.indexes.map(({ name }) => name)).toEqual(['attemptId', 'questionId', 'subject']);
    expect(await db.attempts.toArray()).toEqual([progress.attempt]);
    expect(await db.answers.toArray()).toEqual([progress.answer]);
    expect(await db.srsCards.toArray()).toEqual([progress.card]);
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
    expect(await db.questions.toArray()).toEqual([{ ...question, packId: 'core' }]);
    expect(await db.commitments.toArray()).toEqual([]);
    expect(await db.planTasks.toArray()).toEqual([]);
  });

  it('serializes competing seeds and skips a second write for the same version and environment', async () => {
    await db.open();
    const results = await Promise.all([
      seedBankIfNeeded(db, [question], BANK_VERSION, 'prod'),
      seedBankIfNeeded(db, [otherQuestion], BANK_VERSION, 'prod'),
    ]);
    expect(results).toHaveLength(2);
    expect(await db.questions.toArray()).toEqual([{ ...question, packId: 'core' }]);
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
    expect(await db.questions.get(unverified.id)).toEqual({ ...unverified, packId: 'core' });
    await seedBankIfNeeded(db, [otherQuestion], BANK_VERSION + 1, 'dev');
    expect(await db.questions.toArray()).toEqual([{ ...otherQuestion, packId: 'core' }]);
    expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION + 1 });
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
  });
});

const physics = ALL_QUESTIONS.find((item) => item.subject === 'فزیک' && item.verified)!;
const packQuestion: Question = { ...physics, id: 'physics-downloaded-1' };
const packMeta: QuestionPackMeta = {
  id: 'physics-001', subject: 'فزیک', titleDari: 'فزیک', titlePashto: 'فزیک',
  version: 1, questionCount: 1, verifiedCount: 1, sizeBytes: 200,
  bundled: false, shardIndex: 1, url: 'packs/physics-001.json',
};

describe('Dexie v4 and subject packs', () => {
  it('upgrades a v3 database, tagging legacy rows and preserving all six progress tables', async () => {
    const legacy = new Dexie(db.name);
    legacy.version(3).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
    });
    const task = plannerTask('legacy-task');
    try {
      await legacy.table('questions').bulkAdd([question, { ...packQuestion, packId: packMeta.id }]);
      await legacy.table('attempts').add(progress.attempt);
      await legacy.table('answers').add(progress.answer);
      await legacy.table('srsCards').add(progress.card);
      await legacy.table('activeExam').add(progress.exam);
      await legacy.table('commitments').add(commitment);
      await legacy.table('planTasks').add(task);
    } finally {
      legacy.close();
    }

    await db.open();
    expect(db.verno).toBe(4);
    expect(await db.questions.get(question.id)).toEqual({ ...question, packId: 'core' });
    expect(await db.questions.get(packQuestion.id)).toEqual({ ...packQuestion, packId: packMeta.id });
    expect(await db.questions.where('[subject+difficulty]').equals([question.subject, question.difficulty]).count()).toBe(1);
    expect(await db.questions.where('[subject+curriculum_node_id]').equals([question.subject, question.curriculum_node_id]).count()).toBe(1);
    const { data } = await exportProgressBackup();
    expect(data.attempts).toEqual([progress.attempt]);
    expect(data.answers).toEqual([expect.objectContaining({ questionId: question.id, attemptId: progress.attempt.id })]);
    expect(data.srsCards).toEqual([progress.card]);
    expect(data.activeExam).toEqual([progress.exam]);
    expect(data.commitments).toEqual([commitment]);
    expect(data.planTasks).toEqual([task]);
  });

  it('reseeds the core in 500-row writes and preserves the downloaded pack', async () => {
    await db.open();
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
    const installed = await installQuestionPack(packMeta, [packQuestion]);
    await db.questions.add({ ...question, id: 'untagged-legacy' });
    const replacement = Array.from({ length: 1001 }, (_, i) => ({ ...otherQuestion, id: `core-test-${i}` }));
    const bulkPut = vi.spyOn(db.questions, 'bulkPut');
    try {
      await seedBankIfNeeded(db, replacement, BANK_VERSION + 1, 'prod');
      expect(bulkPut.mock.calls.map(([rows]) => rows.length)).toEqual([500, 500, 1]);
    } finally {
      bulkPut.mockRestore();
    }
    expect(await db.questions.get(question.id)).toBeUndefined();
    expect(await db.questions.get('untagged-legacy')).toBeUndefined();
    expect(await db.questions.get(packQuestion.id)).toEqual({ ...packQuestion, packId: packMeta.id });
    expect(await getInstalledPacks()).toEqual([
      expect.objectContaining({ packId: 'core', version: BANK_VERSION + 1, questionCount: 1001 }),
      installed,
    ]);
  });

  it('replaces only its own pack, filters unverified questions in production, and preserves progress on removal', async () => {
    await db.open();
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
    await installQuestionPack(packMeta, [packQuestion]);
    const secondMeta = { ...packMeta, id: 'physics-002', url: 'packs/physics-002.json' };
    const otherPackQuestion = { ...packQuestion, id: 'other-pack' };
    await installQuestionPack(secondMeta, [otherPackQuestion]);
    const devOnly = { ...packQuestion, id: 'pack-draft', verified: false };
    const live = { ...packQuestion, id: 'pack-published' };
    const meta = { ...packMeta, version: 2, questionCount: 2 };
    await installQuestionPack(meta, [live, devOnly], { env: 'dev' });
    expect(await db.questions.get(devOnly.id)).toBeDefined();
    const installed = await installQuestionPack(meta, [live, devOnly], { env: 'prod' });
    expect(installed).toMatchObject({ version: 2, questionCount: 1 });
    expect(await db.questions.get(devOnly.id)).toBeUndefined();
    expect(await db.questions.get(packQuestion.id)).toBeUndefined();
    await db.attempts.add(progress.attempt);
    await db.answers.add(progress.answer);
    const saved = { ...progress.card, questionId: live.id, subject: live.subject };
    await db.srsCards.add(saved);

    await expect(removeQuestionPack('core')).rejects.toThrow(/cannot be removed/);
    expect(await removeQuestionPack(packMeta.id)).toBe(1);
    expect(await removeQuestionPack(packMeta.id)).toBe(0);
    expect(await db.installedPacks.get(packMeta.id)).toBeUndefined();
    expect(await db.questions.get(live.id)).toBeUndefined();
    expect(await db.questions.get(otherPackQuestion.id)).toMatchObject({ packId: secondMeta.id });
    expect(await db.questions.get(question.id)).toMatchObject({ packId: 'core' });
    expect(await db.attempts.get(progress.attempt.id)).toEqual(progress.attempt);
    expect(await db.answers.get(progress.answer.id)).toEqual(progress.answer);
    expect(await db.srsCards.get(live.id)).toEqual(saved);
  });

  it('rolls back prior chunks and the old copy when a later chunk collides with core', async () => {
    await db.open();
    await seedBankIfNeeded(db, [physics], BANK_VERSION, 'prod');
    const old = await installQuestionPack(packMeta, [packQuestion]);
    const replacement = Array.from({ length: 500 }, (_, i) => ({ ...packQuestion, id: `new-${i}` }));
    replacement.push(physics);
    const onProgress = vi.fn();
    await expect(installQuestionPack({ ...packMeta, version: 2 }, replacement, { onProgress }))
      .rejects.toThrow(/already belongs to another pack/);
    expect(onProgress.mock.calls).toEqual([[500, 501]]);
    expect(await db.installedPacks.get(packMeta.id)).toEqual(old);
    expect(await db.questions.get(packQuestion.id)).toMatchObject({ packId: packMeta.id });
    expect(await db.questions.get(physics.id)).toMatchObject({ packId: 'core' });
    expect(await db.questions.count()).toBe(2);
  });

  it('rejects invalid subject, options, curriculum IDs and duplicate question IDs', async () => {
    await db.open();
    for (const invalid of [
      [{ ...packQuestion, subject: 'علوم دینی' }],
      [{ ...packQuestion, options: packQuestion.options.slice(1) }],
      [{ ...packQuestion, curriculum_node_id: 'unknown' }],
      [packQuestion, packQuestion],
    ]) {
      await expect(installQuestionPack(packMeta, invalid)).rejects.toThrow(/Invalid or duplicate question/);
    }
    expect(await db.questions.count()).toBe(0);
  });

  it('fetches a fresh manifest and rejects unsafe paths or inconsistent metadata', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    try {
      const manifest = { schemaVersion: 1, generatedAt: '2026-12-01T00:00:00Z', packs: [packMeta] };
      fetch.mockResolvedValueOnce(Response.json(manifest));
      expect(await fetchPackManifest('/test/manifest.json')).toEqual(manifest);
      expect(fetch).toHaveBeenCalledWith('/test/manifest.json', { cache: 'no-cache' });
      for (const packs of [
        [{ ...packMeta, url: '../outside.json' }],
        [{ ...packMeta, url: 'https://example.invalid/pack.json' }],
        [{ ...packMeta, verifiedCount: 2 }],
        [packMeta, packMeta],
      ]) {
        fetch.mockResolvedValueOnce(Response.json({ ...manifest, packs }));
        await expect(fetchPackManifest()).rejects.toThrow(/Invalid question pack manifest/);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('downloads the manifest path, verifies the payload and reports installed row counts', async () => {
    await db.open();
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ questions: [packQuestion] }))
      .mockResolvedValueOnce(Response.json([packQuestion]));
    const onProgress = vi.fn();
    vi.stubGlobal('fetch', fetch);
    try {
      const meta = { ...packMeta, url: '/packs/physics-001.json' };
      await expect(fetchAndInstallPack(meta)).rejects.toThrow(/does not match/);
      const result = await fetchAndInstallPack(meta, { onProgress });
      expect(fetch).toHaveBeenLastCalledWith(`${import.meta.env.BASE_URL}packs/physics-001.json`, { cache: 'no-cache' });
      expect(onProgress).toHaveBeenCalledWith(1, 1);
      expect(result).toMatchObject({ packId: packMeta.id, questionCount: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('indexed question queries', () => {
  const physicsRows = ['phys-10-optics', 'phys-10-measurement'].map((id, i) => {
    const node = getCurriculumNode(id)!;
    return { ...packQuestion, id: `indexed-${i}`, curriculum_node_id: node.id, topic: node.title, question: `كاربرد داده ${i}` };
  });

  beforeEach(async () => {
    await db.open();
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
    await installQuestionPack(packMeta, [physicsRows[0]]);
    await installQuestionPack({ ...packMeta, id: 'physics-002' }, [physicsRows[1]]);
  });

  it('paginates combined indexed filters and applies normalized search before counting', async () => {
    const filter = { subject: 'فزیک', difficulty: packQuestion.difficulty, search: 'کاربرد', pageSize: 1 };
    const first = await queryQuestionsPage(filter);
    const second = await queryQuestionsPage({ ...filter, page: 2 });
    expect(first).toMatchObject({ totalCount: 2, page: 1, pageSize: 1, hasMore: true });
    expect(second).toMatchObject({ totalCount: 2, page: 2, pageSize: 1, hasMore: false });
    expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(physicsRows.map(({ id }) => id));
    expect(await queryQuestionsPage({ ...filter, page: 3 })).toMatchObject({ items: [], totalCount: 2, hasMore: false });
    expect(await queryQuestionsPage({ topic: physicsRows[1].topic })).toMatchObject({ totalCount: 1, pageSize: 20 });
    expect(await queryQuestionsPage({ ...filter, topic: physicsRows[1].topic })).toMatchObject({ totalCount: 1 });
    expect(await queryQuestionsPage({ ...filter, search: 'غایب' })).toMatchObject({ totalCount: 0, items: [] });
  });

  it('counts canonical subjects and returns only the present topics in curriculum order', async () => {
    expect(await getTotalQuestionCount()).toBe(3);
    const counts = await getQuestionCountsBySubject();
    expect(Object.keys(counts)).toHaveLength(10);
    expect(counts).toMatchObject({ ریاضیات: 1, فزیک: 2, 'علوم دینی': 0 });
    expect(await getDistinctTopicsForSubject('فزیک')).toEqual([physicsRows[1].topic, physicsRows[0].topic]);
    expect(await getDistinctTopicsForSubject('علوم دینی')).toEqual([]);
  });

  it('enumerates canonical topics from index keys without reading question records', async () => {
    const onRead = vi.fn((row: Question) => row);
    db.questions.hook('reading', onRead);
    try {
      expect(await getDistinctTopicsForSubject('فزیک')).toEqual([physicsRows[1].topic, physicsRows[0].topic]);
      expect(onRead).not.toHaveBeenCalled();
    } finally {
      db.questions.hook('reading').unsubscribe(onRead);
    }
  });

  it('retains unmapped legacy topics while core reseeding is pending', async () => {
    const legacyTopic = 'مبحث قدیمی';
    await db.questions.add({
      ...physicsRows[0], id: 'legacy-physics', topic: legacyTopic, curriculum_node_id: '', packId: 'core',
    });
    await db.questions.update('legacy-physics', { curriculum_node_id: undefined });
    expect(await getDistinctTopicsForSubject('فزیک'))
      .toEqual([physicsRows[1].topic, physicsRows[0].topic, legacyTopic]);
  });

  it('exposes indexed facets and samples only a bounded batch matching the bank filters', async () => {
    expect(await getBankFilterOptions('فزیک')).toEqual({
      topics: [physicsRows[1].topic, physicsRows[0].topic],
      difficulties: [packQuestion.difficulty],
    });
    const sample = await samplePracticeQuestions({ subject: 'فزیک', topic: physicsRows[1].topic, search: 'کاربرد' }, 1);
    expect(sample.map(({ id }) => id)).toEqual([physicsRows[1].id]);
    const limited = await samplePracticeQuestions({ subject: 'فزیک' }, 1);
    expect(limited).toHaveLength(1);
    expect(physicsRows.map(({ id }) => id)).toContain(limited[0].id);
  });

  it('keeps the full simulation bounded and includes subjects with downloaded questions', () => {
    expect(buildFullExamBlueprintFromCounts({ ریاضیات: 50_000, فزیک: 8 })).toEqual({
      mode: 'full', counts: { ریاضیات: 152, فزیک: 8 }, durationSec: 180 * 60,
    });
  });

  it('samples only the requested available rows and balances diagnostic counts', async () => {
    const exam = await buildExamFromDb({ ...blueprint, counts: { فزیک: 1, ریاضیات: 5, کیمیا: 1 } });
    expect(exam.map(({ subject }) => subject)).toEqual(['فزیک', 'ریاضیات']);
    expect(physicsRows.map(({ id }) => id)).toContain(exam[0].id);
    expect(await buildExamFromDb({ ...blueprint, counts: { فزیک: 0, ریاضیات: -1 } })).toEqual([]);
    expect(buildDiagnosticBlueprintFromCounts(await getQuestionCountsBySubject(), 40)).toEqual({
      mode: 'custom', counts: { ریاضیات: 1, فزیک: 2 }, durationSec: 180,
    });
  });
});

describe('exam transactions', () => {
  beforeEach(async () => {
    await db.open();
    await seedBankIfNeeded(db, [question, otherQuestion], BANK_VERSION, 'prod');
  });

  it('starts and grades a downloaded question and resolves its report by ID', async () => {
    await installQuestionPack(packMeta, [packQuestion]);
    const exam = await startExam({ mode: 'subject', counts: { [packQuestion.subject]: 1 }, durationSec: 60 });
    expect(exam.questionIds).toEqual([packQuestion.id]);
    exam.answers[packQuestion.id] = packQuestion.options.findIndex(({ correct }) => correct);
    const result = await finishExam(exam);
    expect(result).toMatchObject({ score: 1, total: 1 });
    expect(await getQuestions(result.questionIds)).toEqual([{ ...packQuestion, packId: packMeta.id }]);
    await removeQuestionPack(packMeta.id);
    expect(await db.attempts.get(result.id)).toEqual(result);
    expect(await getQuestions(result.questionIds)).toEqual([]);
  });

  it('preserves an in-progress exam when a required pack is removed and allows submission after reinstall', async () => {
    await installQuestionPack(packMeta, [packQuestion]);
    const exam = await startExam({
      mode: 'custom', counts: { [question.subject]: 1, [packQuestion.subject]: 1 }, durationSec: 120,
    });
    await removeQuestionPack(packMeta.id);
    await expect(finishExam(exam)).rejects.toThrow();
    expect(await getActiveExam()).toEqual(exam);
    expect(await db.attempts.count()).toBe(0);
    await installQuestionPack(packMeta, [packQuestion]);
    expect(await finishExam(exam)).toMatchObject({ total: 2 });
  });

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

describe('manual review queue', () => {
  beforeEach(async () => {
    await db.open();
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
  });

  it('surfaces review cards for installed packs and retains them through removal and reinstall', async () => {
    await installQuestionPack(packMeta, [packQuestion]);
    await enqueueManualReview(packQuestion.id, packQuestion.subject, now);
    expect(await getDueCount(now)).toBe(1);
    await removeQuestionPack(packMeta.id);
    expect(await getDueCount(now)).toBe(0);
    expect(await getSrsQuestionIds()).toEqual(new Set([packQuestion.id]));
    await installQuestionPack(packMeta, [packQuestion]);
    expect(await getDueCards(now)).toEqual([expect.objectContaining({ questionId: packQuestion.id })]);
  });

  it('adds a new card that is immediately due with the initial SM-2 values', async () => {
    expect(await enqueueManualReview(question.id, question.subject, now)).toBe('added');
    expect(await getDueCards(now)).toEqual([{
      questionId: question.id,
      subject: question.subject,
      easiness: 2.5,
      intervalDays: 0,
      repetitions: 0,
      dueDate: now,
      lastQuality: 0,
      addedAt: now,
    }]);
  });

  it('preserves the full record and schedule when a card already exists', async () => {
    await db.srsCards.add(progress.card);
    expect(await enqueueManualReview(question.id, 'کیمیا', now + 1000)).toBe('exists');
    expect(await db.srsCards.get(question.id)).toEqual(progress.card);
    expect(await getDueCards(now + 1000)).toEqual([]);
  });

  it('inserts only once across concurrent manual adds', async () => {
    const results = await Promise.all([
      enqueueManualReview(question.id, question.subject, now),
      enqueueManualReview(question.id, question.subject, now + 1000),
    ]);
    expect(results.sort()).toEqual(['added', 'exists']);
    expect(await db.srsCards.count()).toBe(1);
  });

  it('returns stored IDs even when a card is scheduled later or absent from the bank', async () => {
    expect(await getSrsQuestionIds()).toEqual(new Set());
    await db.srsCards.add(progress.card);
    await enqueueManualReview('retired', question.subject, now);
    expect(await getSrsQuestionIds()).toEqual(new Set([question.id, 'retired']));
    expect(await getDueCards(now)).toEqual([]);
  });
});

describe('planner persistence', () => {
  beforeEach(async () => { await db.open(); });

  it('activates the new commitment, keeps previous plans, and returns tasks in date and order sequence', async () => {
    const prior = plannerTask('earlier-commitment');
    await saveCommitmentAndPlan(commitment, [prior]);
    const next = { ...commitment, id: 'planner-2', active: false, updatedAt: now + 1 };
    const tasks = [
      plannerTask('late', { commitmentId: next.id, dateIso: '2026-03-02' }),
      plannerTask('second', { commitmentId: next.id, order: 2 }),
      plannerTask('first', { commitmentId: next.id }),
    ];
    await saveCommitmentAndPlan(next, tasks);
    expect(await getActiveCommitment()).toEqual({ ...next, active: true });
    expect(await db.commitments.get(commitment.id)).toEqual({ ...commitment, active: false });
    expect(await getPlanTasks(commitment.id)).toEqual([prior]);
    expect(await getPlanTasks(next.id)).toEqual([tasks[2], tasks[1], tasks[0]]);
    expect(await getTasksForDate(next.id, plannerToday)).toEqual([tasks[2], tasks[1]]);
  });

  it('rolls back activation when storing the plan fails', async () => {
    const prior = plannerTask('prior');
    await saveCommitmentAndPlan(commitment, [prior]);
    const next = { ...commitment, id: 'planner-2' };
    const rejectInsert = () => { throw new Error('test insert failure'); };
    db.planTasks.hook('creating', rejectInsert);
    try {
      await expect(saveCommitmentAndPlan(next, [plannerTask('candidate', { commitmentId: next.id })]))
        .rejects.toThrow('test insert failure');
    } finally {
      db.planTasks.hook('creating').unsubscribe(rejectInsert);
    }
    expect(await db.commitments.toArray()).toEqual([commitment]);
    expect(await db.planTasks.toArray()).toEqual([prior]);
  });

  it('toggles only the requested task and preserves completion if the initial save is retried', async () => {
    const task = plannerTask('target');
    const neighbor = plannerTask('neighbor');
    const history = plannerTask('history', { status: 'dropped', reason: 'زمان کافی نیست.' });
    await saveCommitmentAndPlan(commitment, [task, neighbor, history]);
    const completed = await togglePlanTaskDone(task.id, now + 100);
    expect(completed).toEqual({ ...task, status: 'done', completedAt: now + 100 });
    await saveCommitmentAndPlan(commitment, [task, neighbor, history]);
    expect(await db.planTasks.get(task.id)).toEqual(completed);
    expect(await togglePlanTaskDone(task.id)).toEqual(task);
    expect(await db.planTasks.get(task.id)).not.toHaveProperty('completedAt');
    expect(await db.planTasks.get(neighbor.id)).toEqual(neighbor);
    expect(await togglePlanTaskDone(history.id)).toEqual(history);
    expect(await db.planTasks.get(history.id)).toEqual(history);
    expect(await togglePlanTaskDone('missing')).toBeUndefined();
  });

  it('deduplicates concurrent course revisions without overwriting a completed revision', async () => {
    const node = getCurriculumNode('math-10-logic')!;
    const dateIso = '2026-03-02';
    const initial = plannerTask('next-day', { dateIso, order: 4 });
    await saveCommitmentAndPlan(commitment, [initial]);
    const results = await Promise.all([
      appendCourseRevisionTasks(commitment.id, [node, node], plannerToday),
      appendCourseRevisionTasks(commitment.id, [node], plannerToday),
    ]);
    const revisions = results.flat();
    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toMatchObject({ dateIso, nodeId: node.id, activity: 'course_revision_test', order: 5 });

    await togglePlanTaskDone(revisions[0].id, now);
    const [separate] = await appendCourseRevisionTasks(commitment.id, [node], plannerToday);
    expect(separate.id).not.toBe(revisions[0].id);
    expect(separate.status).toBe('pending');
    expect(await db.planTasks.get(revisions[0].id)).toMatchObject({ status: 'done', completedAt: now });
    expect(await getTasksForDate(commitment.id, dateIso)).toHaveLength(3);
  });

  it('applies a replan atomically, retaining both rescheduled and dropped history', async () => {
    const moved = plannerTask('core', { dateIso: '2026-02-20', subject: 'بیولوژی', nodeId: 'bio-10-cells' });
    const dropped = plannerTask('overflow', { dateIso: '2026-02-19', estMinutes: 40 });
    const done = plannerTask('done', { dateIso: '2026-02-21', status: 'done', completedAt: now });
    const future = plannerTask('future', { dateIso: '2026-03-02', estMinutes: 50 });
    await saveCommitmentAndPlan(commitment, [done, future, moved, dropped]);

    const failReplacement = () => { throw new Error('test replan failure'); };
    db.planTasks.hook('creating', failReplacement);
    try {
      await expect(applyReplan(commitment.id, plannerToday)).rejects.toThrow('test replan failure');
    } finally {
      db.planTasks.hook('creating').unsubscribe(failReplacement);
    }
    expect(await getPlanTasks(commitment.id)).toEqual([dropped, moved, done, future]);
    expect(await getActiveCommitment()).toEqual(commitment);

    const summary = await applyReplan(commitment.id, plannerToday);
    const plan = await getPlanTasks(commitment.id);
    expect(plan).toHaveLength(5);
    expect(plan.filter(({ status }) => status === 'pending')).toEqual([
      expect.objectContaining({ subject: 'بیولوژی', dateIso: plannerToday, originalDateIso: moved.dateIso }),
      future,
    ]);
    expect(await db.planTasks.get(moved.id)).toMatchObject({ status: 'rescheduled', reason: expect.any(String) });
    expect(await db.planTasks.get(dropped.id)).toMatchObject({ status: 'dropped', reason: expect.any(String) });
    expect(await db.planTasks.get(done.id)).toEqual(done);
    expect(summary).toEqual({
      movedCount: 1, droppedCount: 1, keptCount: 2, newEndDateIso: future.dateIso,
      droppedTopics: [{
        subject: dropped.subject, nodeId: dropped.nodeId, title: dropped.title, reason: expect.any(String),
      }],
    });
    expect((await getActiveCommitment())!.updatedAt).toBeGreaterThan(now);
    expect(await applyReplan(commitment.id, plannerToday)).toMatchObject({ movedCount: 0, droppedCount: 0 });
    expect(await getPlanTasks(commitment.id)).toEqual(plan);
  });

  it('rejects confirmation if task changes make a replan preview stale', async () => {
    const overdue = plannerTask('overdue', { dateIso: '2026-02-20' });
    await saveCommitmentAndPlan(commitment, [overdue]);
    const preview = replanTasks(commitment, [overdue], plannerToday).summary;
    expect(preview.movedCount).toBe(1);
    const completed = await togglePlanTaskDone(overdue.id, now + 10);
    await expect(applyReplan(commitment.id, plannerToday, preview)).rejects.toThrow(ReplanPreviewChangedError);
    expect(await getPlanTasks(commitment.id)).toEqual([completed]);
    expect(await getActiveCommitment()).toEqual(commitment);
  });

  it('activates the final month without deleting or overwriting history and round-trips the v2 backup', async () => {
    const today = '2026-03-05';
    const prior = plannerTask('prior', { dateIso: '2026-03-04' });
    const replaced = plannerTask('replaced', { dateIso: today });
    const lastDayRevision = plannerTask('last-day-revision', { dateIso: '2026-04-01', activity: 'course_revision_test' });
    const done = plannerTask('done', { dateIso: today, status: 'done', completedAt: now });
    const history = plannerTask('history', { dateIso: today, status: 'dropped', reason: 'زمان کافی نیست.' });
    const examDay = plannerTask('exam-day', { dateIso: commitment.examDateIso });
    const original = [prior, replaced, lastDayRevision, done, history, examDay];
    await saveCommitmentAndPlan(commitment, original);

    const node = getCurriculumNode('math-10-logic')!;
    const result = await activateFinalMonthPlan(commitment.id, [], [node], today);
    expect(result).toMatchObject({ addedCount: 41, targetRounds: 4, weakSubjects: [] });
    expect(await db.planTasks.count()).toBe(original.length + result.addedCount);
    expect(await db.planTasks.bulkGet([prior.id, done.id, history.id, examDay.id])).toEqual([prior, done, history, examDay]);
    expect(await db.planTasks.bulkGet([replaced.id, lastDayRevision.id])).toEqual(
      [replaced, lastDayRevision].map((task) => ({ ...task, status: 'rescheduled', reason: 'تبدیل به برنامه فشرده ۳۰ روز آخر' })),
    );
    expect((await getActiveCommitment())!.updatedAt).toBeGreaterThan(now);
    expect(await appendCourseRevisionTasks(commitment.id, [node], '2026-03-31')).toEqual([]);
    expect((await getTasksForDate(commitment.id, '2026-04-01')).filter(({ status }) => status === 'pending')
      .map(({ activity }) => activity)).toEqual(['formula_review', 'srs_review']);

    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(2);
    expect(backup.data.planTasks.map(({ activity }) => activity))
      .toEqual(expect.arrayContaining(['rapid_review', 'remediation', 'formula_review']));
    await clearPlannerData();
    await importProgressBackup(JSON.stringify(backup));
    expect((await exportProgressBackup()).data).toEqual(backup.data);
  });

  it('updates future cycles without repeating a completed round or erasing an earlier schedule', async () => {
    const today = '2026-03-05';
    await saveCommitmentAndPlan(commitment, []);
    await activateFinalMonthPlan(commitment.id, [], [], today);
    const firstPlan = await getPlanTasks(commitment.id);
    const [first, second] = firstPlan.filter(({ activity }) => activity === 'simulation');
    const completed = await togglePlanTaskDone(first.id, now);

    const results = await Promise.all([
      activateFinalMonthPlan(commitment.id, [], [], first.dateIso),
      activateFinalMonthPlan(commitment.id, [], [], first.dateIso),
    ]);
    expect(results.map(({ targetRounds }) => targetRounds)).toEqual([4, 4]);
    const updated = await getPlanTasks(commitment.id);
    expect(updated).toHaveLength(firstPlan.length + results[0].addedCount + results[1].addedCount);
    expect(await db.planTasks.get(first.id)).toEqual(completed);
    expect(await db.planTasks.get(second.id)).toMatchObject({ status: 'rescheduled' });
    const pending = updated.filter(({ activity, status }) => activity === 'simulation' && status === 'pending');
    expect(pending).toHaveLength(3);
    expect(pending[0]).toMatchObject({ title: expect.stringContaining('دور ۲ از ۴') });
    expect(pending.every(({ dateIso }) => dateIso > first.dateIso)).toBe(true);
  });

  it('rolls back final-month activation when a replacement cannot be inserted', async () => {
    const pending = plannerTask('pending', { dateIso: '2026-03-05' });
    await saveCommitmentAndPlan(commitment, [pending]);
    const rejectInsert = () => { throw new Error('test final month insertion failure'); };
    db.planTasks.hook('creating', rejectInsert);
    try {
      await expect(activateFinalMonthPlan(commitment.id, [], [], pending.dateIso))
        .rejects.toThrow('test final month insertion failure');
    } finally {
      db.planTasks.hook('creating').unsubscribe(rejectInsert);
    }
    expect(await getPlanTasks(commitment.id)).toEqual([pending]);
    expect(await getActiveCommitment()).toEqual(commitment);
  });

  it('clears only the planner tables', async () => {
    await saveCommitmentAndPlan(commitment, [plannerTask('one')]);
    await db.attempts.add(progress.attempt);
    await db.meta.add(progress.meta);
    await clearPlannerData();
    expect(await db.commitments.count()).toBe(0);
    expect(await db.planTasks.count()).toBe(0);
    expect(await db.attempts.toArray()).toEqual([progress.attempt]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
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
    await saveCommitmentAndPlan(commitment, [plannerTask('planned')]);
  });

  it('clears all six user tables while preserving the question bank and metadata', async () => {
    await clearAllProgress();
    expect((await exportProgressBackup()).data).toEqual({
      attempts: [], answers: [], srsCards: [], activeExam: [], commitments: [], planTasks: [],
    });
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('rolls back the entire progress reset if the final planner table cannot be cleared', async () => {
    const before = (await exportProgressBackup()).data;
    const rejectDelete = () => { throw new Error('test reset failure'); };
    db.planTasks.hook('deleting', rejectDelete);
    try {
      await expect(clearAllProgress()).rejects.toThrow('test reset failure');
    } finally {
      db.planTasks.hook('deleting').unsubscribe(rejectDelete);
    }
    expect((await exportProgressBackup()).data).toEqual(before);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('round-trips all six progress tables without importing answer IDs or touching the bank', async () => {
    await db.activeExam.update(progress.exam.attemptId, { questionTimes: { [question.id]: 1.5 } });
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ format: 'kankor-backup', schemaVersion: 2 });
    expect(backup.data.answers[0]).not.toHaveProperty('id');
    expect(backup.data.commitments).toEqual([commitment]);
    expect(backup.data.planTasks).toEqual([plannerTask('planned')]);
    await db.attempts.add({ ...progress.attempt, id: 'to-replace' });
    await clearPlannerData();
    await importProgressBackup(JSON.stringify(backup));
    expect((await exportProgressBackup()).data).toEqual(backup.data);
    expect((await db.answers.toArray())[0].id).not.toBe(progress.answer.id);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('imports a legacy v1 backup and clears the planner tables while preserving the bank', async () => {
    const stored = await exportProgressBackup();
    const { commitments: _commitments, planTasks: _tasks, ...data } = stored.data;
    const legacy: KankorBackupV1 = { ...stored, schemaVersion: 1, data };
    expect(validateBackupPayload(legacy)).toEqual({
      ...legacy, schemaVersion: 2, data: { ...data, commitments: [], planTasks: [] },
    });
    await db.attempts.clear();
    await importProgressBackup(JSON.stringify(legacy));
    expect((await exportProgressBackup()).data).toEqual({ ...data, commitments: [], planTasks: [] });
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it.each([
    { table: 'commitments', patch: { examDateIso: '2026-02-30' }, message: 'تعهدهای' },
    { table: 'commitments', patch: { active: 1 }, message: 'تعهدهای' },
    { table: 'commitments', patch: { diagnosticScores: { ریاضیات: 1.1 } }, message: 'تعهدهای' },
    { table: 'planTasks', patch: { status: 'unknown' }, message: 'وظیفه‌های' },
    { table: 'planTasks', patch: { activity: 'unknown' }, message: 'وظیفه‌های' },
    { table: 'planTasks', patch: { estMinutes: 0 }, message: 'وظیفه‌های' },
    { table: 'planTasks', patch: { unknown: 'unexpected' }, message: 'وظیفه‌های' },
    { table: 'planTasks', patch: { commitmentId: 'missing' }, message: 'تعهد یکی از وظیفه‌ها' },
  ] as const)('rejects malformed planner records ($table $patch) without writing', async ({ table, patch, message }) => {
    const stored = await exportProgressBackup();
    const invalid = { ...stored, data: { ...stored.data, [table]: [{ ...stored.data[table][0], ...patch }] } };
    await expect(importProgressBackup(JSON.stringify(invalid))).rejects.toThrow(message);
    expect((await exportProgressBackup()).data).toEqual(stored.data);
  });

  it('localizes a backup validation error with its original table and row details', async () => {
    const stored = await exportProgressBackup();
    const broken = { ...stored, data: { ...stored.data, planTasks: [{}] } };
    const error = await importProgressBackup(JSON.stringify(broken)).catch((issue: unknown) => issue);
    expect(error).toBeInstanceOf(BackupValidationError);
    if (!(error instanceof BackupValidationError)) throw new Error('Expected backup validation to fail');
    expect(error.message).toBe('رکورد ۱ در بخش «وظیفه‌های برنامهٔ مطالعه» معتبر نیست.');
    expect(error.localizedMessage('ps-AF')).toBe('د «د مطالعې د پلان دندې» په برخه کې ۱مه ثبت شوې لیکنه سمه نه ده.');
    expect((await exportProgressBackup()).data).toEqual(stored.data);
  });

  it('rolls back the entire restore when a late planner insertion fails', async () => {
    const stored = await exportProgressBackup();
    const replacement = structuredClone(stored);
    replacement.data.attempts = [];
    replacement.data.answers = [];
    const rejectInsert = () => { throw new Error('test restore failure'); };
    db.planTasks.hook('creating', rejectInsert);
    try {
      await expect(importProgressBackup(JSON.stringify(replacement))).rejects.toThrow('test restore failure');
    } finally {
      db.planTasks.hook('creating').unsubscribe(rejectInsert);
    }
    expect((await exportProgressBackup()).data).toEqual(stored.data);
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
