// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { CUTOFFS_1405 } from '../data/cutoffs';
import { getCorrectIndex } from '../data/schema';
import { applyTheme, getSavedTheme } from '../lib/theme';
import { createDuelCode, DUEL_ALL } from '../logic/duelEngine';
import { exportProgressBackup, importProgressBackup } from './backup';
import { replaceCalcClubRecords } from './calcClubRecords';
import { db } from './db';
import { finishExam, startDuelExam } from './examSession';
import { toggleAnswerMistakeTag } from './mistakeAnswers';
import { saveQuestionReport } from './questionReports';
import { replaceSavedChoices } from './savedChoices';

afterEach(async () => {
  localStorage.clear();
  await db.delete();
});

it('round-trips the integrated release and restores the original v1 and v2 progress shapes', async () => {
  const pool = ALL_QUESTIONS.filter(({ verified }) => verified).slice(0, 7);
  await db.questions.bulkAdd(pool);
  const code = createDuelCode({ questions: pool, scope: DUEL_ALL, seed: 56, countIndex: 0, durationIndex: 0 });
  const active = await startDuelExam(code, null);
  const [first, second] = active.questionIds;
  const question = pool.find(({ id }) => id === first)!;
  await finishExam({
    ...active, answers: { [first]: (getCorrectIndex(question) + 1) % question.options.length },
    questionTimesMs: { [first]: 11_501 }, flagged: [first], fiftyFiftyQuestionIds: [second],
  }, active.startedAt + 12_000);
  const wrong = await db.answers.where('questionId').equals(first).first();
  await toggleAnswerMistakeTag(wrong!, 'calculation');
  const choices = CUTOFFS_1405.programs.slice(0, 5).map(({ id }, index) => ({ programId: id, rank: index + 1 }));
  await replaceSavedChoices(choices);
  const calc = [{ category: 'decimal_roots', correct: 7, elapsedMs: 12000 }] as const;
  await replaceCalcClubRecords(calc);
  await saveQuestionReport(question, 'wrong-answer', '');
  applyTheme('blackout');

  const backup = await exportProgressBackup();
  expect(backup).toMatchObject({
    schemaVersion: 3,
    preferences: { theme: 'blackout' },
    data: {
      savedChoices: choices, calcClubRecords: calc,
      attempts: [expect.objectContaining({ mode: 'duel', blueprint: expect.objectContaining({ duelCode: code }),
        flaggedQuestionIds: [first], fiftyFiftyQuestionIds: [second] })],
      answers: expect.arrayContaining([expect.objectContaining({ mistakeTag: 'calculation', timeSpentMs: 11_501 })]),
    },
  });
  const { attempts, answers, activeExam, srsCards, commitments, planTasks } = backup.data;
  const { format, exportedAt, bankVersion, preferences } = backup;
  const core = { attempts, answers, activeExam, srsCards };
  const shared = { format, exportedAt, bankVersion };
  await importProgressBackup(JSON.stringify({ ...shared, schemaVersion: 1, data: core }));
  expect((await exportProgressBackup()).data).toMatchObject(core);
  expect((await exportProgressBackup()).data).not.toHaveProperty('savedChoices');

  await importProgressBackup(JSON.stringify({ ...shared, schemaVersion: 2, preferences, data: { ...core, commitments, planTasks } }));
  expect((await exportProgressBackup()).data).toMatchObject(core);
  expect((await exportProgressBackup()).data).not.toHaveProperty('calcClubRecords');

  applyTheme('light');
  await importProgressBackup(JSON.stringify(backup));
  const restored = await exportProgressBackup();
  expect(restored.data).toEqual(backup.data);
  expect(getSavedTheme()).toBe('blackout');
  expect(await db.questionReports.count()).toBe(1);
  expect(await db.questions.count()).toBe(pool.length);
  expect(db.verno).toBe(8);
});
