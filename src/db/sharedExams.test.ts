import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCorrectIndex } from '../data/schema';
import { createDuelCode, DUEL_ALL } from '../logic/duelEngine';
import { TEACHER_PACK_FORMAT, type TeacherExamPack } from '../logic/teacherExamPack';
import { createQuestionTimer } from '../lib/examTiming';
import { exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { finishExam, getActiveExam, SharedExamUnavailableError, startDuelExam, startTeacherExam } from './examSession';

const questions = ALL_QUESTIONS.filter(({ verified }) => verified).slice(0, 7);
const code = createDuelCode({ scope: DUEL_ALL, countIndex: 0, durationIndex: 0, seed: 506, questions });
const pack: TeacherExamPack = { format: TEACHER_PACK_FORMAT, title: 'آزمون استاد', durationSec: 0,
  questionIds: questions.slice(1, 6).reverse().map(({ id }) => id), createdAt: 1 };

beforeEach(async () => { await db.open(); await db.questions.bulkAdd(questions); });
afterEach(() => db.delete());

describe('shared exams use the existing attempt store', () => {
  it('verifies the pool inside the launch transaction and never replaces an active attempt when packs differ', async () => {
    const active = await startDuelExam(code, null);
    expect(active.blueprint).toMatchObject({ mode: 'duel', durationSec: 0, duelCode: code });
    await db.questions.delete(questions[1].id);
    await expect(startDuelExam(code, active.attemptId)).rejects.toBeInstanceOf(SharedExamUnavailableError);
    await expect(startTeacherExam(pack, active.attemptId)).rejects.toBeInstanceOf(SharedExamUnavailableError);
    expect(await getActiveExam()).toEqual(active);
  });

  it('preserves explicit teacher order, untimed duration, answer evidence and both modes through backup v3', async () => {
    const active = await startTeacherExam(pack, null);
    expect(active.questionIds).toEqual(pack.questionIds);
    const first = questions.find(({ id }) => id === active.questionIds[0])!;
    const timer = createQuestionTimer();
    timer.start(first.id, active.startedAt);
    const updated = timer.pause({ ...active, answers: { [first.id]: getCorrectIndex(first) } }, active.startedAt + 4200);
    const attempt = await finishExam(updated, active.startedAt + 4200);
    expect(attempt).toMatchObject({ mode: 'teacher', durationSec: 4, score: 1, total: 5 });
    expect(await db.answers.where('questionId').equals(first.id).first()).toMatchObject({ correct: true, timeSpentMs: 4200 });
    const duel = await startDuelExam(code, null);
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    await db.attempts.clear();
    await db.activeExam.clear();
    await importProgressBackup(JSON.stringify(backup));
    expect(await getActiveExam()).toEqual(duel);
    expect(await db.attempts.get(attempt.id)).toEqual(attempt);
    const wrong = { ...duel, questionIds: duel.questionIds.slice(1) };
    await expect(importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, activeExam: [wrong] } }))).rejects.toThrow();
    expect(await getActiveExam()).toEqual(duel);
  });
});
