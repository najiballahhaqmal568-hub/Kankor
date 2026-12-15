import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import type { QuestionPackMeta } from '../data/packSchema';
import { getCurriculumNode } from '../data/curriculum';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { ActiveExam, AnswerRecord, Attempt, ExamBlueprint, Question, SrsCard } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { examConfidence } from '../lib/examConfidence';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup, validateBackupPayload, type KankorBackupV1, type KankorBackupV2 } from './backup';
import { db, KankorDB } from './db';
import { getMistakeAnswer, loadExamMistakeDna, studyMistakeAnswer, toggleAnswerMistakeTag } from './mistakeAnswers';
import { MAX_QUESTION_NOTE, saveQuestionNote, toggleBookmark } from './bookmarks';
import { previewSm2Intervals, SM2_DAY_MS } from '../logic/sm2';
import {
  clearSentReports, exportPendingReports, getQuestionReportCounts, saveQuestionReport, syncPendingReports,
} from './questionReports';
import publishedHistory from '../../public/packs/history-001.json';
import publishedManifest from '../../public/packs/manifest.json';
import { getQuestions } from './questions';
import { clearActiveExam, ExamChangedError, finishExam, getActiveExam, saveActiveExam, startDiagnosticExam, startExam, startFormExam, startWeeklyExam } from './examSession';
import {
  activateFinalMonthPlan, appendCourseRevisionTasks, applyReplan, clearPlannerData, getActiveCommitment,
  getPlanTasks, getTasksForDate, ReplanPreviewChangedError, saveCommitmentAndPlan, togglePlanTaskDone,
} from './planner';
import { completePracticeRecall, loadPracticeRecall, PRACTICE_RECALL_DELAY, recordRecallResponse, saveRecallAnswer, schedulePracticeRecall } from './practiceRecall';
import { enqueueManualReview, enqueueOrResetWrong, getDueCards, getDueCount, getSrsQuestionIds, gradeCard, ReviewScheduleChangedError } from './reviewQueue';
import { readPracticeDraftStatus, startPracticeDraft } from './practiceDraft';
import { seedBankIfNeeded } from './seed';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks, installQuestionPack, removeQuestionPack } from './packs';
import {
  buildDiagnosticBlueprintFromCounts, buildExamFromDb, buildFullExamBlueprintFromCounts, getBankFilterOptions,
  getDistinctTopicsForSubject, getQuestionCountsBySubject,
  getQuestionsByFormId, getTotalQuestionCount, listInstalledKankorForms, queryQuestionsPage, samplePracticeQuestions,
} from './questionQueries';
import { readStudyActivity, recordStudyAnswer } from './studyActivity';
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

it('refreshes both forms of three v18 math problems while keeping saved work tied to the same options', async () => {
  await db.open();
  const ids = ['q23', 'r1-q23', 'q34', 'r1-q34', 'q40', 'r1-q40'].map(s => 'rahnamoon-1405-' + s);
  const keys = [0, 1, 0, 0, 1, 1];
  const current = ALL_QUESTIONS.filter(q => q.verified);
  const oldRadicals = ['2/3 زیر رادیکال (√(2/3))', '5/3 زیر رادیکال', '1/√3', '7/3 زیر رادیکال'];
  const prior = current.map(q => {
    if (!ids.includes(q.id)) return q;
    if (q.id === 'rahnamoon-1405-q34' && q.worked_solution) {
      return { ...q, question: 'انحراف معیاری داتاهای 1, 2, 3 عبارت است از:',
        options: q.options.map((o, i) => ({ ...o, text: oldRadicals[i] })),
        worked_solution: { ...q.worked_solution, answer: oldRadicals[0] } };
    }
    return { ...q, question: 'صورت پیشین ' + q.id, explanation: 'توضیح پیشین' };
  });
  await seedBankIfNeeded(db, prior, 18, 'prod');
  await startPracticeDraft(ids, { subject: 'ریاضیات', topic: 'all', sourceType: 'bank' }, 0);
  const saved = await db.meta.get('bank-practice-draft');
  const answers = ids.map((questionId, i) => ({
    ...progress.answer, id: i + 1, questionId, subject: 'ریاضیات' as const,
    selectedIndex: 0, correct: keys[i] === 0,
  }));
  const cards = answers.filter(a => !a.correct).map(a => ({
    ...progress.card, questionId: a.questionId, subject: a.subject,
  }));
  await db.answers.bulkPut(answers);
  await db.srsCards.bulkPut(cards);
  expect(BANK_VERSION).toBe(19);
  await seedBankIfNeeded(db, current, BANK_VERSION, 'prod');
  expect((await db.installedPacks.get('core'))?.version).toBe(BANK_VERSION);
  expect(await db.meta.get('bank-practice-draft')).toEqual(saved);
  const resumed = await readPracticeDraftStatus();
  if (resumed.status !== 'ready') throw new Error('Missing saved math practice');
  expect(resumed.questions.map(q => q.id)).toEqual(ids);
  expect(resumed.questions.map(getCorrectIndex)).toEqual(keys);
  for (const row of resumed.questions) {
    const expected = current.find(q => q.id === row.id)!;
    expect(row).toMatchObject(expected);
    expect(row.question).toMatch(/هر نقطۀ|تمام اعضای|a ≠ 0/u);
  }
  expect(await db.answers.toArray()).toEqual(answers);
  expect(await db.srsCards.bulkGet(cards.map(c => c.questionId))).toEqual(cards);
  expect(await db.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
});

it('upgrades v17 alkane questions without changing existing grades or learner progress', async () => {
  await db.open();
  const current = ALL_QUESTIONS.filter(q => q.verified);
  const ids = ['rahnamoon-1405-q51', 'rahnamoon-1405-r1-q51'];
  const rows = current.filter(q => ids.includes(q.id));
  const prior = current.map(q => {
    if (!ids.includes(q.id)) return q;
    const { worked_solution: _solution, ...rest } = q;
    return { ...rest, question: 'الکان‌های بیشتر از ۱۶ کاربن کدام حالت فزیکی دارند؟' };
  });
  expect(rows).toHaveLength(2);
  await seedBankIfNeeded(db, prior, 17, 'prod');
  const attempt = { ...progress.attempt, questionIds: ids, score: 2, total: 2,
    perSubject: [{ subject: rows[0].subject, total: 2, correct: 2, wrong: 0, unanswered: 0 }] };
  const answers = rows.map((q, i) => ({ ...progress.answer, id: i + 1,
    questionId: q.id, subject: q.subject, selectedIndex: 2, correct: true }));
  const cards = rows.map(q => ({ ...progress.card, questionId: q.id, subject: q.subject }));
  const active = { ...progress.exam, questionIds: ids, answers: { [ids[0]]: 2, [ids[1]]: 2 } };
  await db.attempts.put(attempt);
  await db.answers.bulkPut(answers);
  await db.srsCards.bulkPut(cards);
  await db.activeExam.put(active);
  await seedBankIfNeeded(db, current, BANK_VERSION, 'prod');
  for (const q of rows) {
    const updated = (await db.questions.get(q.id))!;
    expect(getCorrectIndex(updated)).toBe(2);
    expect(updated.worked_solution?.answer).toBe('جامد');
    expect(updated.question).toContain('تعادل پایدار');
  }
  expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION });
  expect(await db.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
  expect(await db.attempts.toArray()).toEqual([attempt]);
  expect(await db.answers.toArray()).toEqual(answers);
  expect(await db.srsCards.toArray()).toEqual(cards);
  expect(await db.activeExam.toArray()).toEqual([active]);
});

it('upgrades v16 dietary-category guides while preserving both existing keys and stored progress', async () => {
  await db.open();
  const current = ALL_QUESTIONS.filter(q => q.verified);
  const ids = ['rahnamoon-1405-q50', 'rahnamoon-1405-r1-q50'];
  const rows = current.filter(q => ids.includes(q.id));
  const prior = current.map(q => {
    if (!ids.includes(q.id)) return q;
    const { verbal_steps: _steps, ...rest } = q;
    return { ...rest, question: 'امینو اسیدها بر اساس ضرورت بدن (غذا) به چند دسته تقسیم شده‌اند؟' };
  });
  expect(rows).toHaveLength(2);
  await seedBankIfNeeded(db, prior, 16, 'prod');
  const attempt = { ...progress.attempt, questionIds: ids, score: 2, total: 2,
    perSubject: rows.map(q => ({ subject: q.subject, total: 1, correct: 1, wrong: 0, unanswered: 0 })) };
  const answers = rows.map((q, i) => ({ ...progress.answer, id: i + 1,
    questionId: q.id, subject: q.subject, selectedIndex: 2, correct: true }));
  const cards = rows.map(q => ({ ...progress.card, questionId: q.id, subject: q.subject }));
  const active = { ...progress.exam, questionIds: ids, answers: { [ids[0]]: 2, [ids[1]]: 2 } };
  await db.attempts.put(attempt);
  await db.answers.bulkPut(answers);
  await db.srsCards.bulkPut(cards);
  await db.activeExam.put(active);
  await seedBankIfNeeded(db, current, BANK_VERSION, 'prod');
  for (const q of rows) {
    const updated = (await db.questions.get(q.id))!;
    expect(getCorrectIndex(updated)).toBe(2);
    expect(updated.verbal_steps).toEqual(q.verbal_steps);
    expect(updated.question).toContain('بیولوژی صنف دهم');
  }
  expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION });
  expect(await db.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
  expect(await db.attempts.toArray()).toEqual([attempt]);
  expect(await db.answers.toArray()).toEqual(answers);
  expect(await db.srsCards.toArray()).toEqual(cards);
  expect(await db.activeExam.toArray()).toEqual([active]);
});

it('upgrades v15 pyrite keys without changing saved grades or learner progress', async () => {
  await db.open();
  const current = ALL_QUESTIONS.filter(q => q.verified);
  const ids = ['rahnamoon-1405-q49', 'rahnamoon-1405-r1-q49'];
  const rows = current.filter(q => ids.includes(q.id));
  const prior = current.map(q => {
    if (!ids.includes(q.id)) return q;
    const { worked_solution: _solution, ...rest } = q;
    return { ...rest, options: q.options.map((o, i) => ({ ...o, correct: i === 3 })) };
  });
  expect(rows).toHaveLength(2);
  await seedBankIfNeeded(db, prior, 15, 'prod');
  const attempt = { ...progress.attempt, questionIds: ids, score: 2, total: 2,
    perSubject: [{ subject: rows[0].subject, total: 2, correct: 2, wrong: 0, unanswered: 0 }] };
  const answers = rows.map((q, i) => ({ ...progress.answer, id: i + 1,
    questionId: q.id, subject: q.subject, selectedIndex: 3, correct: true }));
  const cards = rows.map(q => ({ ...progress.card, questionId: q.id, subject: q.subject }));
  const active = { ...progress.exam, questionIds: ids, answers: { [ids[0]]: 3, [ids[1]]: 3 } };
  await db.attempts.put(attempt);
  await db.answers.bulkPut(answers);
  await db.srsCards.bulkPut(cards);
  await db.activeExam.put(active);
  await seedBankIfNeeded(db, current, BANK_VERSION, 'prod');
  for (const row of rows) {
    const updated = (await db.questions.get(row.id))!;
    expect(getCorrectIndex(updated)).toBe(2);
    expect(updated.worked_solution?.answer).toBe('S');
  }
  expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION });
  expect(await db.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
  expect(await db.attempts.toArray()).toEqual([attempt]);
  expect(await db.answers.toArray()).toEqual(answers);
  expect(await db.srsCards.toArray()).toEqual(cards);
  expect(await db.activeExam.toArray()).toEqual([active]);
});

it('upgrades v14 clarified physics while preserving historic grades, drafts, schedules and packs', async () => {
  await db.open();
  const lens = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-q61')!;
  const magnet = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-q64')!;
  const { worked_solution: _worked, ...oldLens } = lens;
  const { verbal_steps: _verbal, ...magnetWithoutSteps } = magnet;
  const oldMagnet = { ...magnetWithoutSteps,
    options: magnet.options.map((o, i) => ({ ...o, correct: i === 1 })),
  };
  expect(BANK_VERSION).toBeGreaterThan(14);
  await seedBankIfNeeded(db, [oldLens, oldMagnet].filter(q => q.verified), 14, 'prod');
  const history = publishedManifest.packs.find(p => p.id === 'history-001')!;
  await installQuestionPack(history as QuestionPackMeta, publishedHistory as Question[]);
  const installed = await db.installedPacks.get(history.id);
  const packRows = await db.questions.where('packId').equals(history.id).toArray();
  const attempt = { ...progress.attempt, questionIds: [magnet.id], score: 1,
    perSubject: [{ subject: magnet.subject, total: 1, correct: 1, wrong: 0, unanswered: 0 }] };
  const answer = { ...progress.answer, questionId: magnet.id, subject: magnet.subject, selectedIndex: 1, correct: true };
  const card = { ...progress.card, questionId: magnet.id, subject: magnet.subject };
  const active = { ...progress.exam, questionIds: [lens.id, magnet.id], answers: { [magnet.id]: 1 } };
  const draft = { key: 'bank-practice-draft', value: JSON.stringify({ questionIds: [magnet.id], answers: [[magnet.id, 1]] }) };
  await db.attempts.put(attempt);
  await db.answers.put(answer);
  await db.srsCards.put(card);
  await db.activeExam.put(active);
  await db.meta.put(draft);
  await seedBankIfNeeded(db, ALL_QUESTIONS.filter(q => q.verified), BANK_VERSION, 'prod');
  expect((await db.questions.get(lens.id))?.worked_solution?.answer).toBe('p = x + f');
  const updated = (await db.questions.get(magnet.id))!;
  expect(getCorrectIndex(updated)).toBe(0);
  expect(updated.verbal_steps).toEqual(magnet.verbal_steps);
  expect(await db.meta.get('bankVersion')).toEqual({ key: 'bankVersion', value: BANK_VERSION });
  expect(await db.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
  expect(await db.attempts.toArray()).toEqual([attempt]);
  expect(await db.answers.toArray()).toEqual([answer]);
  expect(await db.srsCards.toArray()).toEqual([card]);
  expect(await db.activeExam.toArray()).toEqual([active]);
  expect(await db.meta.get(draft.key)).toEqual(draft);
  expect(await db.installedPacks.get(history.id)).toEqual(installed);
  expect(await db.questions.where('packId').equals(history.id).toArray()).toEqual(packRows);
});

it('upgrades v11 core solutions without disturbing either learner or the installed pack', async () => {
  const id = 'rahnamoon-1405-q57';
  const current = ALL_QUESTIONS.filter(q => q.verified);
  const prior = current.map(q => q.id === id ? { ...q, worked_solution: undefined } : q);
  const students = [new KankorDB('upgrade-first'), new KankorDB('upgrade-second')];
  const history = publishedManifest.packs.find(p => p.id === 'history-001')!;
  expect(BANK_VERSION).toBeGreaterThan(11);
  try {
    for (const [i, student] of students.entries()) {
      await seedBankIfNeeded(student, prior, 11, 'prod');
      await installQuestionPack(history as QuestionPackMeta, publishedHistory as Question[], { database: student });
      const attempt = { ...progress.attempt, id: 'saved-' + i, questionIds: [id] };
      const answer = { ...progress.answer, questionId: id, attemptId: attempt.id, selectedIndex: i + 1 };
      const card = { ...progress.card, questionId: id, dueDate: now + i };
      const draft = JSON.stringify({ schemaVersion: 1, revision: 1, session: {
        sessionId: attempt.id, questionIds: [id], context: { subject: 'فزیک', topic: '', sourceType: 'bank' },
        position: 0, answers: [[id, i + 1]], flagged: [], hints: [], guessed: [], eliminated: [], elapsedMs: 100,
      } });
      await student.attempts.put(attempt);
      await student.answers.put(answer);
      await student.srsCards.put(card);
      await student.meta.put({ key: 'bank-practice-draft', value: draft });
      const pack = await student.installedPacks.get(history.id);
      const installed = () => student.questions.where('packId').equals(history.id).toArray();
      const rows = await installed();
      expect(rows).toHaveLength(312);
      expect((await student.questions.get(id))?.worked_solution).toBeUndefined();
      await seedBankIfNeeded(student, current, BANK_VERSION, 'prod');
      expect((await student.questions.get(id))?.worked_solution?.answer).toBe('1 kg·m/s');
      expect(await student.questions.get('rahnamoon-1405-r1-q21')).toBeUndefined();
      expect(await student.attempts.toArray()).toEqual([attempt]);
      expect(await student.answers.toArray()).toEqual([answer]);
      expect(await student.srsCards.toArray()).toEqual([card]);
      expect((await student.meta.get('bank-practice-draft'))?.value).toBe(draft);
      expect(await student.installedPacks.get(history.id)).toEqual(pack);
      expect(await installed()).toEqual(rows);
    }
  } finally {
    for (const student of students) await student.delete();
  }
});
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
  it.each([1, 2])('upgrades v%s to the current schema and preserves all progress and meta records', async (version) => {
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
    expect(db.verno).toBe(9);
    expect(db.answers.schema.indexes.map(({ name }) => name)).toEqual(['attemptId', 'questionId', 'subject']);
    expect(await db.attempts.toArray()).toEqual([progress.attempt]);
    expect(await db.answers.toArray()).toEqual([progress.answer]);
    expect(await db.srsCards.toArray()).toEqual([progress.card]);
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
    expect(await db.questions.toArray()).toEqual([{ ...question, packId: 'core', source_type: 'bank' }]);
    expect(await db.commitments.toArray()).toEqual([]);
    expect(await db.planTasks.toArray()).toEqual([]);
  });

  it('upgrades the published recall database without losing partially answered recalls', async () => {
    const legacy = new Dexie(db.name);
    legacy.version(6).stores({ practiceRecalls: 'id, dueAt' });
    const recall = {
      id: 'existing-recall', nodeId: question.curriculum_node_id, title: question.topic,
      dueAt: now, questionIds: ['a', 'b', 'c'], selections: [2, null, null],
    };
    try { await legacy.table('practiceRecalls').add(recall); }
    finally { legacy.close(); }

    await db.open();
    expect(db.verno).toBe(9);
    expect(await db.practiceRecalls.get(recall.id)).toEqual(recall);
    expect(await db.questionReports.count()).toBe(0);
    expect(await db.questionBookmarks.count()).toBe(0);
  });

  it('adds recalls to the v7 database while retaining bookmarks', async () => {
    const legacy = new Dexie(db.name);
    legacy.version(7).stores({
      questionReports: '++id, questionId, packId, status, createdAt',
      questionBookmarks: 'questionId, bookmarked, updatedAt',
    });
    const bookmark = {
      questionId: question.id, bookmarked: 1, note: 'Read again',
      createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
    };
    try { await legacy.table('questionBookmarks').add(bookmark); }
    finally { legacy.close(); }

    await db.open();
    expect(db.verno).toBe(9);
    expect(await db.questionBookmarks.get(question.id)).toEqual(bookmark);
    expect(await db.practiceRecalls.count()).toBe(0);
  });

  it('serializes competing seeds and skips a second write for the same version and environment', async () => {
    await db.open();
    const results = await Promise.all([
      seedBankIfNeeded(db, [question], BANK_VERSION, 'prod'),
      seedBankIfNeeded(db, [otherQuestion], BANK_VERSION, 'prod'),
    ]);
    expect(results).toHaveLength(2);
    expect(await db.questions.toArray()).toEqual([{ ...question, packId: 'core', source_type: 'bank' }]);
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
    expect(await db.questions.get(unverified.id)).toEqual({ ...unverified, packId: 'core', source_type: 'bank' });
    await seedBankIfNeeded(db, [otherQuestion], BANK_VERSION + 1, 'dev');
    expect(await db.questions.toArray()).toEqual([{ ...otherQuestion, packId: 'core', source_type: 'bank' }]);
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

const formFields = {
  source_type: 'kankor_form', form_id: 'kankor-1403-kabul-r1', exam_year: 1403,
  form_title: 'فورم اول کابل', exam_province: 'کابل', exam_round: 'دور اول',
} as const;

it('caps form exams at 160 in booklet order and keeps the active exam if the form becomes unavailable', async () => {
  await db.open();
  const form = { id: formFields.form_id, title: formFields.form_title };
  const rows = Array.from({ length: 160 }, (_, index) => ({
    ...packQuestion, ...formFields, id: `form-item-${160 - index}`, form_question_number: index + 1,
  }));
  await installQuestionPack({ ...packMeta, questionCount: 161, verifiedCount: 161 }, [
    { ...packQuestion, ...formFields, id: 'form-extra' }, ...rows.slice().reverse(),
  ]);
  const active = await startFormExam(form, null);
  expect(active.questionIds).toEqual(rows.map(({ id }) => id));
  expect(active.deadline - active.startedAt).toBe(180 * 60 * 1000);
  await expect(startFormExam(form, null)).rejects.toThrow();
  await removeQuestionPack(packMeta.id);
  await expect(startFormExam(form, active.attemptId)).rejects.toThrow();
  expect(await getActiveExam()).toEqual(active);
});

describe('Dexie pack ownership and upgrades', () => {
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
    expect(db.verno).toBe(9);
    expect(await db.questions.get(question.id)).toEqual({ ...question, packId: 'core', source_type: 'bank' });
    expect(await db.questions.get(packQuestion.id)).toEqual({ ...packQuestion, packId: packMeta.id, source_type: 'bank' });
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

  it('backfills v4 questions without changing existing form metadata, pack ownership or progress', async () => {
    const legacy = new Dexie(db.name);
    legacy.version(4).stores({
      questions: 'id, subject, topic, difficulty, curriculum_node_id, packId, [subject+difficulty], [subject+curriculum_node_id]',
      attempts: 'id, mode, finishedAt', answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate', activeExam: 'attemptId', meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
      installedPacks: 'packId, subject, version',
    });
    const oldPack = { ...packQuestion, packId: packMeta.id };
    const oldForm = { ...physics, ...formFields, id: 'imported-form', packId: packMeta.id, form_question_number: 37 };
    const task = plannerTask('v4-task');
    const installed = { packId: packMeta.id, subject: 'فزیک', version: 1, questionCount: 2, installedAt: now, bundled: false };
    try {
      await legacy.table('questions').bulkAdd([{ ...question, packId: 'core' }, oldPack, oldForm]);
      await legacy.table('installedPacks').add(installed);
      await legacy.table('attempts').add(progress.attempt);
      await legacy.table('answers').add(progress.answer);
      await legacy.table('srsCards').add(progress.card);
      await legacy.table('activeExam').add(progress.exam);
      await legacy.table('meta').add(progress.meta);
      await legacy.table('commitments').add(commitment);
      await legacy.table('planTasks').add(task);
    } finally {
      legacy.close();
    }

    await db.open();
    expect(db.verno).toBe(9);
    expect(await db.questions.get(question.id)).toEqual({ ...question, packId: 'core', source_type: 'bank' });
    expect(await db.questions.get(oldPack.id)).toEqual({ ...oldPack, source_type: 'bank' });
    expect(await db.questions.where('exam_year').equals(1403).toArray()).toEqual([oldForm]);
    expect(await db.installedPacks.get(packMeta.id)).toEqual(installed);
    expect(await db.attempts.toArray()).toEqual([progress.attempt]);
    expect(await db.answers.toArray()).toEqual([progress.answer]);
    expect(await db.srsCards.toArray()).toEqual([progress.card]);
    expect(await db.activeExam.toArray()).toEqual([progress.exam]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
    expect(await db.commitments.toArray()).toEqual([commitment]);
    expect(await db.planTasks.toArray()).toEqual([task]);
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
    expect(await db.questions.get(packQuestion.id)).toEqual({ ...packQuestion, packId: packMeta.id, source_type: 'bank' });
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

  it('rejects a downloaded form missing required metadata before replacing its installed pack', async () => {
    await db.open();
    const installed = await installQuestionPack(packMeta, [packQuestion]);
    await expect(installQuestionPack({ ...packMeta, version: 2 }, [
      { ...packQuestion, source_type: 'kankor_form', exam_year: 1403 },
    ])).rejects.toThrow(/form_id/);
    expect(await db.installedPacks.get(packMeta.id)).toEqual(installed);
    expect(await db.questions.get(packQuestion.id)).toMatchObject({ source_type: 'bank' });
  });

  it('fetches a fresh manifest and rejects unsafe paths or inconsistent metadata', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    try {
      const manifest = { schemaVersion: 1, generatedAt: '2026-12-01T00:00:00Z', packs: [packMeta] };
      fetch.mockResolvedValueOnce(Response.json(manifest));
      expect(await fetchPackManifest('/test/manifest.json', { allowLegacy: true })).toEqual({ ...manifest, source: 'local' });
      expect(fetch).toHaveBeenCalledWith('/test/manifest.json', { cache: 'no-cache' });
      for (const packs of [
        [{ ...packMeta, url: '../outside.json' }],
        [{ ...packMeta, url: 'https://example.invalid/pack.json' }],
        [{ ...packMeta, verifiedCount: 2 }],
        [{ ...packMeta, gradeCounts: { 10: 0, 11: 0, 12: 0 } }],
        [{ ...packMeta, gradeCounts: { 10: 1, 11: 0 } }],
        [{ ...packMeta, gradeCounts: { 10: 2, 11: -1, 12: 0 } }],
        [packMeta, packMeta],
      ]) {
        fetch.mockResolvedValueOnce(Response.json({ ...manifest, packs }));
        await expect(fetchPackManifest(undefined, { allowLegacy: true })).rejects.toThrow(/Invalid question pack manifest/);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('preserves the installed pack if a newer catalog advertises the wrong grade', async () => {
    await db.open();
    const installed = await installQuestionPack(packMeta, [packQuestion]);
    const gradeCounts = { 10: 0, 11: 0, 12: 0 };
    gradeCounts[getCurriculumNode(packQuestion.curriculum_node_id)!.grade === 10 ? 11 : 10] = 1;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json([packQuestion])));
    try {
      await expect(fetchAndInstallPack({ ...packMeta, version: 2, gradeCounts }, { allowLegacy: true }))
        .rejects.toThrow(/advertised grades/);
      expect(await db.installedPacks.get(packMeta.id)).toEqual(installed);
      expect(await db.questions.get(packQuestion.id)).toBeDefined();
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
      await expect(fetchAndInstallPack(meta, { allowLegacy: true })).rejects.toThrow(/does not match/);
      const result = await fetchAndInstallPack(meta, { allowLegacy: true, onProgress });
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

  it('shows every counted question when a grade lookup spans several curriculum nodes', async () => {
    const filter = { grade: 10, subject: 'فزیک', sourceType: 'bank', pageSize: 1 } as const;
    const first = await queryQuestionsPage(filter);
    const second = await queryQuestionsPage({ ...filter, page: 2 });
    expect(first.totalCount).toBe(2);
    expect([...first.items, ...second.items].map(({ id }) => id).sort()).toEqual(physicsRows.map(({ id }) => id));
    const onlyMeasurement = await queryQuestionsPage({ ...filter, topic: physicsRows[1].topic });
    expect(onlyMeasurement.items.map(({ id }) => id)).toEqual([physicsRows[1].id]);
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

  it('filters bank and form rows before pagination, counts, search and sampling', async () => {
    const form = { ...physicsRows[0], ...formFields, id: 'physics-form' };
    await installQuestionPack({ ...packMeta, questionCount: 2, verifiedCount: 2 }, [physicsRows[0], form]);
    const filter = { subject: 'فزیک', difficulty: form.difficulty, topic: form.topic, search: 'کاربرد', pageSize: 1 };
    expect(await queryQuestionsPage({ ...filter, sourceType: 'all' })).toMatchObject({ totalCount: 2, hasMore: true });
    expect(await queryQuestionsPage({ ...filter, sourceType: 'bank' })).toMatchObject({
      totalCount: 1, items: [{ id: physicsRows[0].id, source_type: 'bank' }], hasMore: false,
    });
    expect(await queryQuestionsPage({ ...filter, sourceType: 'kankor_form' })).toMatchObject({
      totalCount: 1, items: [{ id: form.id, source_type: 'kankor_form' }], hasMore: false,
    });
    expect(await getQuestionCountsBySubject(db, 'bank')).toMatchObject({ ریاضیات: 1, فزیک: 2 });
    expect(await getQuestionCountsBySubject(db, 'kankor_form')).toMatchObject({ ریاضیات: 0, فزیک: 1 });
    expect(await getTotalQuestionCount(db, 'bank')).toBe(3);
    expect(await getTotalQuestionCount(db, 'kankor_form')).toBe(1);
    expect(await getTotalQuestionCount()).toBe(4);
    expect(await samplePracticeQuestions({ sourceType: 'kankor_form' }, 20)).toMatchObject([{ id: form.id }]);
  });

  it('lists forms across subject packs by year and title and restores booklet order', async () => {
    const early = { ...physicsRows[0], ...formFields, id: 'z-early', form_question_number: 2 };
    const late = { ...physicsRows[1], ...formFields, id: 'a-late', form_question_number: 16 };
    const unnumbered = { ...question, ...formFields, id: 'a-unnumbered' };
    const otherUnnumbered = { ...physicsRows[0], ...formFields, id: 'b-unnumbered' };
    const newer = { ...early, id: 'newer-row', form_id: 'latest-form', exam_year: 1404, form_title: undefined };
    const sameYear = { ...early, id: 'same-year-row', form_id: 'same-year', form_title: 'الف' };
    const bankCitation = { ...physicsRows[1], ...formFields, id: 'bank-citation', source_type: 'bank' } as const;
    const physicsForms = [early, late, otherUnnumbered, newer, sameYear, bankCitation];
    await installQuestionPack({ ...packMeta, questionCount: physicsForms.length, verifiedCount: physicsForms.length }, physicsForms);
    await installQuestionPack({ ...packMeta, id: 'math-001', subject: question.subject }, [unnumbered]);

    expect(await listInstalledKankorForms()).toMatchObject([
      { formId: newer.form_id, formTitle: newer.form_id, examYear: 1404, questionCount: 1 },
      { formId: sameYear.form_id, formTitle: sameYear.form_title, examYear: 1403, questionCount: 1 },
      { formId: formFields.form_id, formTitle: formFields.form_title, examYear: 1403,
        examProvince: 'کابل', examRound: 'دور اول', questionCount: 4, subjects: [question.subject, physics.subject] },
    ]);
    expect((await getQuestionsByFormId(formFields.form_id)).map(({ id }) => id))
      .toEqual([early.id, late.id, unnumbered.id, otherUnnumbered.id]);
    expect(await getQuestionsByFormId('missing-form')).toEqual([]);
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

  it('starts a verified unique diagnostic across core and installed packs and backs up millisecond answers', async () => {
    await installQuestionPack(packMeta, [packQuestion]);
    await db.questions.bulkAdd(Array.from({ length: 20 }, (_, i) => ({
      ...question, id: `diagnostic-core-${i}`, packId: 'core', verified: true,
    })));
    await db.questions.add({ ...packQuestion, id: 'diagnostic-unverified', verified: false });
    const exam = await startDiagnosticExam(null);
    expect(exam).toMatchObject({ mode: 'diagnostic', blueprint: { mode: 'diagnostic', durationSec: 1080 } });
    expect(exam.questionIds).toHaveLength(16);
    expect(new Set(exam.questionIds).size).toBe(16);
    expect(exam.questionIds).toContain(packQuestion.id);
    expect(exam.questionIds).not.toContain('diagnostic-unverified');
    exam.timeSpentMsByQuestion = { [packQuestion.id]: 3207 };
    const saved = await saveActiveExam(exam);
    expect(validateBackupPayload(await exportProgressBackup()).data.activeExam[0].timeSpentMsByQuestion).toEqual({ [packQuestion.id]: 3207 });
    const attempt = await finishExam(saved);
    expect(attempt.mode).toBe('diagnostic');
    const before = await exportProgressBackup();
    expect(before.schemaVersion).toBe(3);
    await importProgressBackup(JSON.stringify(before));
    expect(await db.answers.where('questionId').equals(packQuestion.id).first()).toMatchObject({
      timeSpentMs: 3207, timeSpentSec: 3, topic: packQuestion.topic, attemptId: attempt.id,
    });
  });

  it('starts and grades a downloaded question and resolves its report by ID', async () => {
    await installQuestionPack(packMeta, [packQuestion]);
    const exam = await startExam({ mode: 'subject', counts: { [packQuestion.subject]: 1 }, durationSec: 60 });
    expect(exam.questionIds).toEqual([packQuestion.id]);
    exam.answers[packQuestion.id] = packQuestion.options.findIndex(({ correct }) => correct);
    const result = await finishExam(exam);
    expect(result).toMatchObject({ score: 1, total: 1 });
    expect(await getQuestions(result.questionIds)).toEqual([{ ...packQuestion, packId: packMeta.id, source_type: 'bank' }]);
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

  it('rejects stale saves, submission and discard while retaining the latest answers', async () => {
    const original = await startExam(blueprint);
    const id = original.questionIds[0];
    const saved = await saveActiveExam({ ...original, answers: { [id]: 0 } });
    await expect(saveActiveExam({ ...original, currentIndex: 1 })).rejects.toBeInstanceOf(ExamChangedError);
    await expect(clearActiveExam(original)).rejects.toBeInstanceOf(ExamChangedError);
    await expect(finishExam(original)).rejects.toBeInstanceOf(ExamChangedError);
    expect(await db.attempts.count()).toBe(0);
    expect(await getActiveExam()).toEqual(saved);
    await clearActiveExam(saved);
    await expect(finishExam(saved)).rejects.toBeInstanceOf(ExamChangedError);
    expect(await db.attempts.count()).toBe(0);
  });

  it('does not reject an answer because another tab wrote only the clock', async () => {
    const exam = await startExam(blueprint);
    const id = exam.questionIds[0];
    await saveActiveExam({ ...exam, questionTimesMs: { [id]: 1000 } });
    const saved = await saveActiveExam({ ...exam, answers: { [id]: 0 } });
    expect(saved.answers[id]).toBe(0);
    expect(saved.questionTimesMs?.[id]).toBe(1000);
  });

  it('allows exactly one writer for a revision and protects a replacement exam', async () => {
    const exam = await startExam(blueprint);
    const writes = await Promise.allSettled([0, 1].map(i =>
      saveActiveExam({ ...exam, answers: { [exam.questionIds[0]]: i } })));
    expect(writes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const saved = (await getActiveExam())!;
    const replacement = await startExam(blueprint, saved.attemptId);
    await expect(finishExam(saved)).rejects.toBeInstanceOf(ExamChangedError);
    expect(await getActiveExam()).toEqual(replacement);
  });

  it('grades once across concurrent submissions, preserves a newer exam, and only queues answered-wrong questions', async () => {
    await db.open();
    const exam = await startExam(blueprint);
    exam.questionIds = [question.id, otherQuestion.id];
    exam.answers = { [question.id]: question.options.findIndex((option) => !option.correct) };
    exam.questionTimes = { [question.id]: 2.8, [otherQuestion.id]: 1.1 };
    const finishedAt = exam.startedAt + 5000;
    const [first, second] = await Promise.all([finishExam(exam, finishedAt), finishExam(exam, finishedAt)]);
    expect(second).toEqual(first);
    const newer = await startExam(blueprint, null);
    expect(await finishExam(exam, finishedAt)).toEqual(first);
    expect(await db.attempts.toArray()).toEqual([first]);
    expect(await db.activeExam.toArray()).toEqual([newer]);
    expect(await db.answers.toArray()).toEqual([
      expect.objectContaining({ questionId: question.id, correct: false, timeSpentSec: 3 }),
      expect.objectContaining({ questionId: otherQuestion.id, selectedIndex: null, timeSpentSec: 1 }),
    ]);
    expect(await db.srsCards.toArray()).toEqual([{
      questionId: question.id, subject: question.subject, easiness: 2.5,
      intervalDays: 0, repetitions: 0, dueDate: finishedAt, lastQuality: 0, addedAt: finishedAt, lastMistakeAt: finishedAt,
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
      ...progress.card, dueDate: finishedAt, easiness: 1.3, intervalDays: 1, repetitions: 0, lastQuality: 1, lastMistakeAt: finishedAt,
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

  it('activates the final month without deleting or overwriting history and round-trips the backup', async () => {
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
    expect(backup.schemaVersion).toBe(3);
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

describe('delayed practice recall', () => {
  it('saves a recall selection, answer, wrong card and activity together only once across tabs', async () => {
    await db.open();
    const task = { id: 'two-tabs', nodeId: question.curriculum_node_id, title: question.topic,
      dueAt: now + PRACTICE_RECALL_DELAY, questionIds: [question.id, 'two', 'three'],
      selections: [null, null, null] };
    await db.practiceRecalls.add(task);
    const wrong = question.options.findIndex((option) => !option.correct);
    const submit = (answer: number) => recordRecallResponse(task, 'recall-two-tabs', question, answer, task.dueAt, 10);
    const failCount = () => { throw new Error('test counter failure'); };
    db.meta.hook('creating', failCount);
    try {
      await expect(submit(wrong)).rejects.toThrow('test counter failure');
    } finally {
      db.meta.hook('creating').unsubscribe(failCount);
    }
    expect(await db.practiceRecalls.get(task.id)).toEqual(task);
    expect(await db.answers.count()).toBe(0);
    expect(await db.srsCards.count()).toBe(0);
    const pair = await Promise.all([submit(wrong), submit(getCorrectIndex(question))]);
    expect(pair.map((result) => result?.selected)).toEqual([wrong, wrong]);
    expect(await db.answers.count()).toBe(1);
    expect(await db.srsCards.get(question.id)).toMatchObject({ lastMistakeAt: task.dueAt });
    expect(await readStudyActivity()).toMatchObject([{ count: 1 }]);
  });

  it('reserves one set of exactly three fresh questions per lesson and preserves its deadline and answers', async () => {
    await db.open();
    const sample: Question = { ...question, chapter_ref: 'درس اول: آغاز', source_type: 'bank', verified: true };
    const fresh = [1, 2, 3].map((n) => ({ ...sample, id: `recall-fresh-${n}` }));
    await db.questions.bulkAdd([sample, ...fresh.slice(0, 2), { ...sample, id: 'outside-lesson', chapter_ref: 'درس دوم: گسترش' }]);
    const target = { sample, title: sample.chapter_ref, chapterRef: sample.chapter_ref, sourceType: 'bank', excludeIds: new Set([sample.id]) } as const;
    expect(await schedulePracticeRecall(target, now)).toBeUndefined();
    await db.questions.add(fresh[2]);
    const [task, duplicate] = await Promise.all([schedulePracticeRecall(target, now), schedulePracticeRecall(target, now + 1)]);
    expect(duplicate).toEqual(task);
    expect(task).toBeDefined();
    if (!task) throw new Error('Expected a recall to be scheduled.');
    expect(task.dueAt).toBeGreaterThanOrEqual(now + PRACTICE_RECALL_DELAY);
    expect(task.dueAt).toBeLessThanOrEqual(now + PRACTICE_RECALL_DELAY + 1);
    expect(new Set(task.questionIds)).toEqual(new Set(fresh.map(({ id }) => id)));
    expect(await loadPracticeRecall(task.id, task.dueAt - 1)).toEqual({ status: 'early', dueAt: task.dueAt });
    expect(await completePracticeRecall(task)).toBe(false);
    await expect(saveRecallAnswer(task, task.questionIds[0], 1)).resolves.toBe(1);
    await expect(saveRecallAnswer(task, task.questionIds[0], 0)).resolves.toBe(1);
    expect(await loadPracticeRecall(task.id, task.dueAt)).toMatchObject({ status: 'ready', session: { task: { selections: [1, null, null] } } });
    for (const id of task.questionIds.slice(1)) await saveRecallAnswer(task, id, 0);
    expect(await completePracticeRecall(task)).toBe(true);
    expect(await loadPracticeRecall(task.id, task.dueAt)).toEqual({ status: 'missing' });
  });
});

describe('offline backup', () => {
  const recall = {
    id: 'scheduled-recall', nodeId: question.curriculum_node_id, title: question.topic,
    dueAt: now + PRACTICE_RECALL_DELAY, questionIds: ['one', 'two', 'three'], selections: [1, null, null],
  };
  beforeEach(async () => {
    await db.open();
    await db.attempts.add(progress.attempt);
    await db.answers.add(progress.answer);
    await db.srsCards.add(progress.card);
    await db.activeExam.add(progress.exam);
    await db.questions.add(question);
    await db.meta.add(progress.meta);
    await saveCommitmentAndPlan(commitment, [plannerTask('planned')]);
    await db.practiceRecalls.add(recall);
  });

  it('resumes millisecond timing and restores tags scoped to individual exam answers', async () => {
    await db.questions.add(otherQuestion);
    await db.activeExam.update(progress.exam.attemptId, {
      questionIds: [question.id, otherQuestion.id],
      answers: { [question.id]: (getCorrectIndex(question) + 1) % question.options.length },
      questionTimesMs: { [question.id]: 11_501, [otherQuestion.id]: 102_145 },
    });
    const activeExport = await exportProgressBackup();
    await importProgressBackup(JSON.stringify(activeExport));
    const active = (await getActiveExam())!;
    expect(active.questionTimesMs).toEqual({ [question.id]: 11_501, [otherQuestion.id]: 102_145 });
    const exam = await finishExam(active, now + 1000);
    const answer = (await getMistakeAnswer(exam.id, question.id))!;
    const blank = (await getMistakeAnswer(exam.id, otherQuestion.id))!;
    expect(answer).toMatchObject({ timeSpentMs: 11_501, selectedIndex: expect.any(Number), correct: false });
    expect(blank).toMatchObject({ selectedIndex: null, timeSpentMs: 102_145 });
    await expect(toggleAnswerMistakeTag(blank, 'concept')).rejects.toThrow();
    await toggleAnswerMistakeTag(answer, 'rushed');
    await toggleAnswerMistakeTag(answer, 'calculation');
    await toggleAnswerMistakeTag(progress.answer, 'forgot');
    expect(await getMistakeAnswer(exam.id, question.id)).toMatchObject({ mistakeTag: 'calculation' });
    expect(await getMistakeAnswer(progress.attempt.id, question.id)).toMatchObject({ mistakeTag: 'forgot' });

    const tagged = await exportProgressBackup();
    expect(tagged.data.answers).toContainEqual(expect.objectContaining({ timeSpentMs: 11_501, mistakeTag: 'calculation' }));
    await importProgressBackup(JSON.stringify(tagged));
    expect((await exportProgressBackup()).data.answers).toEqual(tagged.data.answers);
    await toggleAnswerMistakeTag(answer, 'calculation');
    expect(await getMistakeAnswer(exam.id, question.id)).not.toHaveProperty('mistakeTag');
    expect(await loadExamMistakeDna()).toMatchObject({ totalWrong: 2, taggedCount: 1 });

    await importProgressBackup(JSON.stringify({ ...tagged, data: { ...tagged.data, answers: [progress.answer]
      .map(({ id: _id, ...legacy }) => legacy) } }));
    expect((await exportProgressBackup()).data.answers[0]).not.toHaveProperty('timeSpentMs');
    expect(await loadExamMistakeDna()).toMatchObject({ totalWrong: 1, taggedCount: 0 });
  });

  it('persists practice and review tags without including them in the exam history', async () => {
    const wrongChoice = (getCorrectIndex(question) + 1) % question.options.length;
    const practice = studyMistakeAnswer('practice-fixture', question, wrongChoice, 'practice');
    const review = studyMistakeAnswer('review-fixture', otherQuestion, (getCorrectIndex(otherQuestion) + 1) % otherQuestion.options.length, 'review');
    await toggleAnswerMistakeTag(practice, 'concept');
    await toggleAnswerMistakeTag(review, 'between_two');
    expect(await loadExamMistakeDna()).toMatchObject({ totalWrong: 1, taggedCount: 0 });
    const practiceExport = await exportProgressBackup();
    await importProgressBackup(JSON.stringify(practiceExport));
    expect(await getMistakeAnswer(practice.attemptId, question.id)).toMatchObject({ mistakeTag: 'concept', studyContext: 'practice' });
    expect(await getMistakeAnswer(review.attemptId, otherQuestion.id)).toMatchObject({ mistakeTag: 'between_two', studyContext: 'review' });
    expect((await queryQuestionsPage({ scope: 'recentMistakes', cause: 'concept' })).items.map(({ id }) => id)).toEqual([question.id]);
    await toggleAnswerMistakeTag(practice, 'concept');
    expect(await getMistakeAnswer(practice.attemptId, question.id)).toBeUndefined();
  });

  it('rejects invalid tag, time, or active question data before restoring progress', async () => {
    const stored = await exportProgressBackup();
    const row = stored.data.answers[0];
    for (const bad of [{ mistakeTag: 'unknown' }, { timeSpentMs: -500 },
      { mistakeTag: 'forgot', selectedIndex: null }, { mistakeTag: 'rushed', correct: true }]) {
      const data = { ...stored.data, answers: [{ ...row, ...bad }] };
      await expect(importProgressBackup(JSON.stringify({ ...stored, data }))).rejects.toBeInstanceOf(BackupValidationError);
    }
    const activeExam = [{ ...stored.data.activeExam[0], questionTimesMs: { unknown: 600 } }];
    await expect(importProgressBackup(JSON.stringify({ ...stored, data: { ...stored.data, activeExam } })))
      .rejects.toBeInstanceOf(BackupValidationError);
    expect((await exportProgressBackup()).data).toEqual(stored.data);
  });

  it('round-trips confidence marks on active exams and completed attempts independently of flags', async () => {
    await db.questions.add(otherQuestion);
    await db.activeExam.update(progress.exam.attemptId, {
      questionIds: [question.id, otherQuestion.id],
      answers: { [question.id]: getCorrectIndex(question) },
      flagged: [question.id],
      fiftyFiftyQuestionIds: [otherQuestion.id, question.id],
    });
    const activeBackup = await exportProgressBackup();
    await importProgressBackup(JSON.stringify(activeBackup));
    const active = await getActiveExam();
    expect(active).toMatchObject({
      flagged: [question.id],
      fiftyFiftyQuestionIds: [otherQuestion.id, question.id],
    });
    const attempt = await finishExam(active!, now + 3000);
    expect(attempt.flaggedQuestionIds).toEqual([question.id]);
    expect(attempt.fiftyFiftyQuestionIds).toEqual([question.id, otherQuestion.id]);

    await importProgressBackup(JSON.stringify(await exportProgressBackup()));
    const restored = await db.attempts.get(attempt.id);
    const answers = await db.answers.where('attemptId').equals(attempt.id).toArray();
    expect(examConfidence(restored!, answers)).toEqual({
      fiftyFifty: { total: 2, answered: 1, correct: 1 },
      flagged: { total: 1, answered: 1, correct: 1 },
    });
    expect(await db.attempts.get(progress.attempt.id)).toEqual(progress.attempt);
  });

  it('rejects duplicate or unrelated confidence marks before changing progress', async () => {
    const backup = await exportProgressBackup();
    for (const ids of [[question.id, question.id], [otherQuestion.id]]) {
      const activeExam = [{ ...backup.data.activeExam[0], fiftyFiftyQuestionIds: ids }];
      await expect(importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, activeExam } })))
        .rejects.toBeInstanceOf(BackupValidationError);
    }
    expect((await exportProgressBackup()).data).toEqual(backup.data);
  });

  it('clears all user progress tables while preserving the question bank and metadata', async () => {
    await clearAllProgress();
    expect((await exportProgressBackup()).data).toEqual({
      attempts: [], answers: [], srsCards: [], activeExam: [], commitments: [], planTasks: [], practiceRecalls: [],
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

  it('round-trips progress and pending recalls without importing answer IDs or touching the bank', async () => {
    await db.activeExam.update(progress.exam.attemptId, { questionTimes: { [question.id]: 1.5 } });
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ format: 'kankor-backup', schemaVersion: 3 });
    expect(backup.data.answers[0]).not.toHaveProperty('id');
    expect(backup.data.commitments).toEqual([commitment]);
    expect(backup.data.planTasks).toEqual([plannerTask('planned')]);
    expect(backup.data.practiceRecalls).toEqual([recall]);
    await db.attempts.add({ ...progress.attempt, id: 'to-replace' });
    await clearPlannerData();
    await importProgressBackup(JSON.stringify(backup));
    expect((await exportProgressBackup()).data).toEqual(backup.data);
    expect((await db.answers.toArray())[0].id).not.toBe(progress.answer.id);
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('imports a legacy v1 backup and clears the planner tables while preserving the bank', async () => {
    const { preferences: _preferences, ...stored } = await exportProgressBackup();
    const { commitments: _commitments, planTasks: _tasks, practiceRecalls: _recalls, ...data } = stored.data;
    const legacy: KankorBackupV1 = { ...stored, schemaVersion: 1, data };
    expect(validateBackupPayload(legacy)).toEqual({
      ...legacy, schemaVersion: 3, data: { ...data, commitments: [], planTasks: [], practiceRecalls: [] },
    });
    await db.attempts.clear();
    await importProgressBackup(JSON.stringify(legacy));
    expect((await exportProgressBackup()).data).toEqual({ ...data, commitments: [], planTasks: [], practiceRecalls: [] });
    expect(await db.questions.toArray()).toEqual([question]);
    expect(await db.meta.toArray()).toEqual([progress.meta]);
  });

  it('imports a v2 backup with planner data and an empty recall list', async () => {
    const stored = await exportProgressBackup();
    const { practiceRecalls: _recalls, ...data } = stored.data;
    const legacy: KankorBackupV2 = { ...stored, schemaVersion: 2, data };
    await importProgressBackup(JSON.stringify(legacy));
    expect((await exportProgressBackup()).data).toEqual({ ...data, practiceRecalls: [] });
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

describe('optional diagrams in downloaded packs', () => {
  beforeEach(async () => { await db.open(); });

  it('installs the published legacy History pack without diagram fields', async () => {
    const meta = publishedManifest.packs.find(({ id }) => id === 'history-001')!;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(publishedHistory) + '\n')));
    try {
      const record = await fetchAndInstallPack(meta);
      expect(record.questionCount).toBe(meta.questionCount);
      expect(await db.questions.where('packId').equals(meta.id).count()).toBe(meta.questionCount);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stores safe diagrams and rejects an unsafe replacement before changing installed content', async () => {
    const diagram = { kind: 'svg', alt: 'مسیر نیرو', svg: '<svg width="200" height="100"><line x2="90" stroke="currentColor"/></svg>' } as const;
    await installQuestionPack(packMeta, [{ ...packQuestion, diagram }]);
    await expect(installQuestionPack({ ...packMeta, version: 2 }, [{
      ...packQuestion, diagram: { ...diagram, svg: '<svg width="2" height="2"><image href="https://invalid.example"/></svg>' },
    }])).rejects.toThrow('Invalid question diagram');
    expect((await db.questions.get(packQuestion.id))?.diagram).toEqual(diagram);
    expect((await db.installedPacks.get(packMeta.id))?.version).toBe(1);
  });
});

describe('offline question reports', () => {
  it.each([5, 6])('upgrades v%s preserving every existing store and index', async (version) => {
    const schema: Record<string, string> = {
      questions: 'id, subject, topic, difficulty, curriculum_node_id, packId, [subject+difficulty], [subject+curriculum_node_id], source_type, form_id, exam_year, [subject+source_type]',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
      installedPacks: 'packId, subject, version',
    };
    const fixtures: Record<string, unknown> = {
      questions: { ...packQuestion, ...formFields, packId: packMeta.id, form_question_number: 4 },
      attempts: progress.attempt,
      answers: progress.answer,
      srsCards: progress.card,
      activeExam: progress.exam,
      meta: progress.meta,
      commitments: commitment,
      planTasks: plannerTask('legacy-v5'),
      installedPacks: {
        packId: packMeta.id, subject: packMeta.subject, version: 1, questionCount: 1, installedAt: now, bundled: false,
      },
    };
    if (version === 6) {
      schema.questionReports = '++id, questionId, packId, status, createdAt';
      fixtures.questionReports = {
        id: 8, questionId: question.id, bankVersion: BANK_VERSION,
        appVersion: '1.0.0', reason: 'wrong-answer', status: 'pending', createdAt: new Date(now).toISOString(),
      };
    }
    const legacy = new Dexie(db.name);
    legacy.version(version).stores(schema);
    try {
      for (const [table, row] of Object.entries(fixtures)) await legacy.table(table).add(row);
    } finally {
      legacy.close();
    }

    await db.open();
    expect(db.verno).toBe(9);
    for (const [tableName, row] of Object.entries(fixtures)) {
      expect(await db.table(tableName).toArray()).toEqual([row]);
      expect(db.table(tableName).schema.indexes.map(({ name }) => name)).toEqual(
        schema[tableName as keyof typeof schema].split(', ').slice(1),
      );
    }
    if (version === 5) expect(await db.questionReports.toArray()).toEqual([]);
    expect(await db.questionBookmarks.toArray()).toEqual([]);
    expect(db.questionBookmarks.schema.primKey.name).toBe('questionId');
    expect(db.questionBookmarks.schema.indexes.map(({ name }) => name)).toEqual(['bookmarked', 'updatedAt']);
    expect(db.questionReports.schema.primKey.auto).toBe(true);
    expect(db.questionReports.schema.indexes.map(({ name }) => name)).toEqual(['questionId', 'packId', 'status', 'createdAt']);
  });

  it('deduplicates concurrent pending reports by question and reason and exports them offline', async () => {
    await db.open();
    const input = { ...question, packId: 'core' };
    const note = '  ' + 'الف'.repeat(140) + '  ';
    const results = await Promise.all([
      saveQuestionReport(input, 'typo-or-formula', note),
      saveQuestionReport(input, 'typo-or-formula', note),
    ]);
    expect(results.sort()).toEqual(['duplicate', 'saved']);
    await saveQuestionReport(input, 'other', '   ');
    await saveQuestionReport(otherQuestion, 'typo-or-formula', ' متنی کوتاه ');
    expect(await getQuestionReportCounts()).toEqual({ pending: 3, sent: 0 });
    const batch = await exportPendingReports();
    expect(JSON.parse(JSON.stringify(batch))).toMatchObject({
      schemaVersion: 1,
      exportedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      reports: [
        {
          id: expect.any(Number), questionId: question.id, packId: 'core', source: question.source,
          reason: 'typo-or-formula', note: note.trim().slice(0, 300),
          appVersion: expect.stringMatching(/^\d+\.\d+\.\d+/), bankVersion: BANK_VERSION,
          status: 'pending', createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        },
        { questionId: question.id, reason: 'other' },
        { questionId: otherQuestion.id, note: 'متنی کوتاه' },
      ],
    });
    expect(batch.reports[1]).not.toHaveProperty('note');
    expect(await getQuestionReportCounts()).toEqual({ pending: 3, sent: 0 });
  });

  it('leaves the queue outside of progress backup v2 import and export', async () => {
    await db.open();
    await saveQuestionReport(question, 'other', '');
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    expect(backup.data).not.toHaveProperty('questionReports');
    await importProgressBackup(JSON.stringify(backup));
    expect(await getQuestionReportCounts()).toEqual({ pending: 1, sent: 0 });
  });

  it('posts the pending snapshot, marks only that snapshot sent, and clears only sent rows', async () => {
    await db.open();
    const endpoint = 'https://reports.example.test/questions';
    await saveQuestionReport(question, 'wrong-answer', '');
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        schemaVersion: 1,
        reports: [{ questionId: question.id, status: 'pending', reason: 'wrong-answer' }],
      });
      await saveQuestionReport(otherQuestion, 'other', '');
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      expect(await Promise.all([syncPendingReports(endpoint), syncPendingReports(endpoint)])).toEqual([1, 1]);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'POST' }));
      expect(await getQuestionReportCounts()).toEqual({ pending: 1, sent: 1 });
      expect(await db.questionReports.where('status').equals('sent').first()).toMatchObject({
        questionId: question.id, sentAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
      expect(await saveQuestionReport(question, 'wrong-answer', '')).toBe('saved');
      expect(await clearSentReports()).toBe(1);
      expect(await getQuestionReportCounts()).toEqual({ pending: 2, sent: 0 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps unsent reports intact when the network or endpoint fails', async () => {
    await db.open();
    await saveQuestionReport(question, 'wrong-answer', 'بررسی شود');
    const before = await db.questionReports.toArray();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Network unavailable'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(syncPendingReports('https://reports.example.test/questions')).rejects.toThrow('Network unavailable');
      await expect(syncPendingReports('https://reports.example.test/questions')).rejects.toThrow('503');
      expect(await db.questionReports.toArray()).toEqual(before);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('weekly challenge persistence', () => {
  it('starts and grades only base questions and preserves weekly progress in backup v2', async () => {
    await db.open();
    const pack = { ...question, id: 'downloaded-pack-item', packId: 'history-001' };
    await db.questions.bulkPut([pack, { ...question, verified: false }]);
    const id = '2026-W17';
    const active = await startWeeklyExam(id, null);
    expect(active).toMatchObject({ mode: 'weekly', challengeId: id });
    expect(active.questionIds).toHaveLength(20);
    expect(active.questionIds).not.toContain(pack.id);
    const activeBackup = await exportProgressBackup();
    expect(validateBackupPayload(activeBackup).data.activeExam[0]).toEqual(active);
    const inconsistent = { ...active, challengeId: '2026-W18' };
    expect(() => validateBackupPayload({ ...activeBackup, data: { ...activeBackup.data, activeExam: [inconsistent] } }))
      .toThrow(BackupValidationError);

    const finished = await finishExam(active, active.startedAt + 1_000);
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    await clearAllProgress();
    await importProgressBackup(JSON.stringify(backup));
    expect(await db.attempts.get(finished.id))
      .toMatchObject({ mode: 'weekly', challengeId: id, total: 20, questionIds: active.questionIds });
    expect(await db.answers.where('attemptId').equals(finished.id).count()).toBe(20);
    expect(await db.questions.get(pack.id)).toEqual(pack);
  });
});

describe('daily study counts in Dexie v6 and backup v2', () => {
  it('reports the daily target crossing once across concurrent Bank practice and Review saves', async () => {
    await db.open();
    const today = new Date(2026, 3, 10, 12).getTime();
    await db.attempts.add({ ...progress.attempt, finishedAt: today });
    await db.attempts.add({ ...progress.attempt, id: 'yesterday', finishedAt: new Date(2026, 3, 9, 12).getTime() });
    await enqueueManualReview(question.id, question.subject, today);
    for (let i = 0; i < 8; i++) expect(await recordStudyAnswer(today, 10)).toBe(false);
    const crossings = await Promise.all([recordStudyAnswer(today, 10), gradeCard(question.id, 4, today, undefined, 10)]);
    expect(crossings.filter(Boolean)).toHaveLength(1);
    expect(await recordStudyAnswer(today, 10)).toBe(false);
  });

  it('combines concurrent practice and graded review and round-trips daily activity without changing bank metadata', async () => {
    await db.open();
    await db.meta.put(progress.meta);
    await enqueueManualReview(question.id, question.subject, now);
    expect(await readStudyActivity()).toEqual([]);
    await Promise.all([recordStudyAnswer(now), recordStudyAnswer(now), gradeCard(question.id, 4, now)]);
    const [day] = await readStudyActivity();
    expect(day.count).toBe(3);
    const backup = await exportProgressBackup();
    expect(backup.data.studyActivity).toEqual([day]);
    const invalid = { ...backup, data: { ...backup.data, studyActivity: [day, day] } };
    await expect(importProgressBackup(JSON.stringify(invalid))).rejects.toBeInstanceOf(BackupValidationError);
    expect(await readStudyActivity()).toEqual([day]);
    await clearAllProgress();
    expect(await readStudyActivity()).toEqual([]);
    await importProgressBackup(JSON.stringify(backup));
    expect(await readStudyActivity()).toEqual([day]);
    expect(await db.meta.get(progress.meta.key)).toEqual(progress.meta);
    delete backup.data.studyActivity;
    await importProgressBackup(JSON.stringify(backup));
    expect(await readStudyActivity()).toEqual([]);
    expect(await db.meta.get(progress.meta.key)).toEqual(progress.meta);
  });
});

describe('bookmarks, notes and smart Bank filters', () => {
  it('updates bookmark and note atomically and deletes a record with neither', async () => {
    await db.open();
    await Promise.all([toggleBookmark(question.id, now), saveQuestionNote(question.id, '  نکتهٔ مهم  ', now + 1000)]);
    expect(await db.questionBookmarks.get(question.id)).toEqual({
      questionId: question.id, bookmarked: 1, note: 'نکتهٔ مهم',
      createdAt: new Date(now).toISOString(), updatedAt: new Date(now + 1000).toISOString(),
    });
    expect(await db.questionBookmarks.where('bookmarked').equals(1).count()).toBe(1);
    await toggleBookmark(question.id);
    expect(await db.questionBookmarks.get(question.id)).toMatchObject({ bookmarked: 0, note: 'نکتهٔ مهم' });
    await expect(saveQuestionNote(question.id, 'ا'.repeat(MAX_QUESTION_NOTE + 1))).rejects.toThrow();
    await saveQuestionNote(question.id, '   ');
    expect(await db.questionBookmarks.get(question.id)).toBeUndefined();
    await toggleBookmark(question.id);
    await toggleBookmark(question.id);
    expect(await db.questionBookmarks.count()).toBe(0);
  });

  it('restores saved questions through backup v2 and imports older v2 without bookmarks', async () => {
    await db.open();
    await db.meta.put(progress.meta);
    await toggleBookmark(question.id);
    await saveQuestionNote(otherQuestion.id, 'یادداشت');
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ schemaVersion: 3, data: { questionBookmarks: expect.any(Array) } });
    expect(backup.data.questionBookmarks).toHaveLength(2);
    const duplicate = [...backup.data.questionBookmarks!, backup.data.questionBookmarks![0]];
    await expect(importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, questionBookmarks: duplicate } })))
      .rejects.toBeInstanceOf(BackupValidationError);
    expect(await db.questionBookmarks.count()).toBe(2);

    await clearAllProgress();
    expect(await db.questionBookmarks.count()).toBe(0);
    await importProgressBackup(JSON.stringify(backup));
    expect((await exportProgressBackup()).data.questionBookmarks).toEqual(backup.data.questionBookmarks);
    delete backup.data.questionBookmarks;
    await importProgressBackup(JSON.stringify(backup));
    expect(await db.questionBookmarks.count()).toBe(0);
    expect(await db.meta.get(progress.meta.key)).toEqual(progress.meta);
  });

  it('queries only saved candidates for search and pagination in a 5,000-question bank', async () => {
    await db.open();
    const rows = Array.from({ length: 5000 }, (_, index) => ({
      ...question, id: `saved-filter-${String(index).padStart(4, '0')}`,
      question: index < 23 ? 'نکتهٔ فزیک' : 'سؤال دیگری', source_type: 'bank' as const,
    }));
    await db.questions.bulkAdd(rows);
    await db.questionBookmarks.bulkAdd([...rows.slice(0, 30).map(({ id }, index) => ({
      questionId: id, bookmarked: index % 2 as 0 | 1, note: index % 2 ? '' : 'یادداشت',
      createdAt: new Date(now).toISOString(), updatedAt: new Date(now + index * 1000).toISOString(),
    })), { questionId: 'uninstalled', bookmarked: 1, note: '', createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() }]);
    const reading = vi.fn((row: Question) => row);
    db.questions.hook('reading', reading);
    try {
      const filter = { scope: 'saved', subject: question.subject, search: 'فزيك', sourceType: 'bank', difficulty: question.difficulty } as const;
      const result = await queryQuestionsPage({ ...filter, page: 2 });
      expect(result.totalCount).toBe(23);
      expect(result.items.map(({ id }) => id)).toEqual([rows[2].id, rows[1].id, rows[0].id]);
      expect(result.hasMore).toBe(false);
      expect(reading.mock.calls.length).toBeLessThan(32);
      expect((await samplePracticeQuestions(filter, 1)).map(({ id }) => id)).toEqual([rows[22].id]);
      expect((await queryQuestionsPage({ ...filter, sourceType: 'kankor_form' })).totalCount).toBe(0);
    } finally { db.questions.hook('reading').unsubscribe(reading); }
  });

  it('merges recent answered-wrong attempts with lapsed cards in order without manual or skipped cards', async () => {
    await db.open();
    const when = Date.now();
    const ids = ['latest', 'exam', 'lapsed', 'legacy', 'old', 'manual', 'skipped', 'other'];
    await db.questions.bulkAdd(ids.map((id) => ({
      ...question, id, question: id === 'other' ? 'Other' : 'A shared search term',
    })));
    await db.attempts.bulkAdd([
      { ...progress.attempt, id: 'recent', finishedAt: when - 10_000 },
      { ...progress.attempt, id: 'stale', finishedAt: when - 31 * SM2_DAY_MS },
    ]);
    const { id: _id, ...answer } = progress.answer;
    await db.answers.bulkAdd([
      ...['exam', 'lapsed', 'removed', 'other'].map((questionId) => ({ ...answer, attemptId: 'recent', questionId })),
      { ...answer, attemptId: 'stale', questionId: 'old' },
      { ...answer, attemptId: 'recent', questionId: 'skipped', selectedIndex: null },
    ]);
    await enqueueManualReview('manual', question.subject, when - 500);
    await enqueueOrResetWrong('latest', question.subject, when - 1000);
    await enqueueOrResetWrong('lapsed', question.subject, when - 20_000);
    await db.srsCards.put({ ...progress.card, questionId: 'legacy', lastQuality: 2, intervalDays: 1,
      addedAt: when - 2 * SM2_DAY_MS, dueDate: when + SM2_DAY_MS - 30_000 });
    const filter = { scope: 'recentMistakes', subject: question.subject, search: 'shared search' } as const;
    const first = await queryQuestionsPage({ ...filter, pageSize: 2 });
    const second = await queryQuestionsPage({ ...filter, page: 2, pageSize: 2 });
    expect(first.totalCount).toBe(4);
    expect(first.items.map(({ id }) => id)).toEqual(['latest', 'exam']);
    expect(second.items.map(({ id }) => id)).toEqual(['lapsed', 'legacy']);
    await gradeCard('latest', 4, when);
    expect((await queryQuestionsPage(filter)).items.map(({ id }) => id)).toEqual(['exam', 'lapsed', 'legacy']);
  });

  it('persists the selected scheduling preview and rejects a stale preview', async () => {
    await db.open();
    await db.srsCards.add(progress.card);
    const preview = previewSm2Intervals(progress.card, now)[5];
    await gradeCard(question.id, 5, now, progress.card);
    expect(await db.srsCards.get(question.id)).toMatchObject(preview);
    await expect(gradeCard(question.id, 5, now + 1000, progress.card)).rejects.toBeInstanceOf(ReviewScheduleChangedError);
    expect(await db.srsCards.get(question.id)).toMatchObject(preview);
  });
});
