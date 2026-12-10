// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { clearAllProgress, exportProgressBackup, importProgressBackup } from '../db/backup';
import { db } from '../db/db';
import { queryQuestionsPage, samplePracticeQuestions } from '../db/questionQueries';
import { readBankFilters } from './bankFilters';
import { getMistakeReflections, MAX_MISTAKE_REFLECTIONS, replaceMistakeReflections, toggleMistakeCause } from './mistakeReflection';

const sample = ALL_QUESTIONS.find(({ subject }) => subject === 'ریاضیات')!;

beforeEach(async () => {
  await db.delete();
  await db.open();
  replaceMistakeReflections([]);
});
afterAll(async () => { await db.delete(); });

it('saves one cause per question, replaces it, and clears on a second tap', () => {
  toggleMistakeCause('q1', 'ریاضیات', 'careless', 1);
  expect(getMistakeReflections()).toEqual([{ questionId: 'q1', subjectId: 'ریاضیات', cause: 'careless', updatedAt: 1 }]);
  toggleMistakeCause('q1', 'ریاضیات', 'misread', 2);
  expect(getMistakeReflections()).toEqual([{ questionId: 'q1', subjectId: 'ریاضیات', cause: 'misread', updatedAt: 2 }]);
  toggleMistakeCause('q1', 'ریاضیات', 'misread', 3);
  expect(getMistakeReflections()).toEqual([]);
});

it('evicts the oldest reflection at the storage cap', () => {
  replaceMistakeReflections(Array.from({ length: MAX_MISTAKE_REFLECTIONS }, (_, index) => ({
    questionId: `q${index}`, subjectId: 'ریاضیات', cause: 'careless' as const, updatedAt: index,
  })));
  toggleMistakeCause('newest', 'ریاضیات', 'concept-gap', MAX_MISTAKE_REFLECTIONS);
  expect(getMistakeReflections()).toHaveLength(MAX_MISTAKE_REFLECTIONS);
  expect(getMistakeReflections()[0].questionId).toBe('newest');
  expect(getMistakeReflections().find(({ questionId }) => questionId === 'q0')).toBeUndefined();
});

it('round-trips backup v2, rejects duplicates, and clears reflections for legacy backups and progress reset', async () => {
  toggleMistakeCause('q1', 'ریاضیات', 'forgot-rule', 1);
  const backup = await exportProgressBackup();
  const saved = backup.data.mistakeReflections!;
  expect(backup.schemaVersion).toBe(2);
  expect(saved).toEqual(getMistakeReflections());
  await expect(importProgressBackup(JSON.stringify({ ...backup, data: { ...backup.data, mistakeReflections: [...saved, ...saved] } }))).rejects.toThrow();
  expect(getMistakeReflections()).toEqual(saved);
  await clearAllProgress();
  expect(getMistakeReflections()).toEqual([]);
  await importProgressBackup(JSON.stringify(backup));
  expect(getMistakeReflections()).toEqual(saved);
  const { mistakeReflections: _reflections, ...legacy } = backup.data;
  await importProgressBackup(JSON.stringify({ ...backup, data: legacy }));
  expect(getMistakeReflections()).toEqual([]);
});

it('accepts a known cause only in recent mistakes links and validates group routes', () => {
  expect(readBankFilters(new URLSearchParams('scope=recentMistakes&cause=misread')).cause).toBe('misread');
  expect(readBankFilters(new URLSearchParams('scope=saved&cause=misread')).cause).toBeUndefined();
  expect(readBankFilters(new URLSearchParams('scope=recentMistakes&cause=other')).cause).toBeUndefined();
  expect(readBankFilters(new URLSearchParams({ group: 'natural', subject: 'ریاضیات' }))).toMatchObject({ group: 'natural', subject: 'all' });
  expect(readBankFilters(new URLSearchParams('group=constructor')).group).toBeUndefined();
});

it('combines cause, subject, normalized search and pagination for Bank and filtered practice', async () => {
  await db.questions.bulkAdd([
    { ...sample, id: 'matching-first', question: 'کتابچه نمونه' },
    { ...sample, id: 'matching-second', question: 'کتابچه دوم' },
    { ...sample, id: 'wrong-search', question: 'نمونه' },
    { ...sample, id: 'wrong-cause', question: 'کتابچه نمونه' },
    { ...sample, subject: 'فزیک', id: 'wrong-subject', question: 'کتابچه نمونه' },
    { ...sample, id: 'untagged', question: 'کتابچه نمونه' },
  ]);
  toggleMistakeCause('matching-first', sample.subject, 'misread', 3);
  toggleMistakeCause('matching-second', sample.subject, 'misread', 2);
  toggleMistakeCause('wrong-search', sample.subject, 'misread', 10);
  toggleMistakeCause('wrong-cause', sample.subject, 'careless', 11);
  toggleMistakeCause('wrong-subject', 'فزیک', 'misread', 12);
  toggleMistakeCause('missing', sample.subject, 'misread', 13);
  const filter = { scope: 'recentMistakes', cause: 'misread', subject: sample.subject, search: 'كتابچه' } as const;
  const result = await queryQuestionsPage({ ...filter, page: 2, pageSize: 1 });
  expect(result.totalCount).toBe(2);
  expect(result.items.map(({ id }) => id)).toEqual(['matching-second']);
  expect((await samplePracticeQuestions(filter, 2)).map(({ id }) => id)).toEqual(['matching-first', 'matching-second']);
  expect((await samplePracticeQuestions({ group: 'natural' }, 10)).map(({ id }) => id)).toEqual(['wrong-subject']);
  expect((await queryQuestionsPage({ ...filter, scope: 'all' })).totalCount).toBe(4);
});
