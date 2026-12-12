import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import historyPack from '../../public/packs/history-001.json';
import { ALL_QUESTIONS } from '../data/bank';
import { getCurriculumByGrade } from '../data/curriculum';
import type { GradeLevel, Question, SubjectId } from '../data/schema';
import { BOOKLET_SECTIONS, bookletSectionFor } from '../data/subjects';
import { db } from './db';
import { samplePracticeQuestions } from './questionQueries';

const core = ALL_QUESTIONS.filter(({ verified }) => verified);

function practiceRow(subject: SubjectId, id: string, grade: GradeLevel = 10, extra: Partial<Question> = {}): Question {
  const [node] = getCurriculumByGrade(subject, grade);
  return {
    ...core[0], id, subject, topic: node?.title ?? subject, curriculum_node_id: node?.id ?? '',
    source_type: 'bank', difficulty: 'آسان', question: 'نشان تمرین', ...extra,
  };
}

beforeEach(async () => { await db.open(); });
afterEach(async () => { await db.delete(); });

it.each([5, 20])('balances a %i-question round when the published History pack is installed', async (size) => {
  await db.questions.bulkAdd([...core, ...(historyPack as Question[])]);

  const sampled = await samplePracticeQuestions({ subject: 'all', scope: 'all' }, size);
  expect(new Set(sampled.map(({ id }) => id)).size).toBe(size);
  const groups = ['mathematics', 'naturalSciences', 'socialSciences'] as const;
  for (const group of groups) {
    const assigned = sampled.filter(({ subject }) => bookletSectionFor(subject) === group).length;
    expect(assigned).toBeGreaterThanOrEqual(Math.floor(size / groups.length));
    expect(assigned).toBeLessThanOrEqual(Math.ceil(size / groups.length));
  }
});

it('rotates through subjects and reads only the selected rows with thousands of History candidates', async () => {
  const otherSubjects = ['ریاضیات', 'فزیک', 'کیمیا', 'بیولوژی', 'جغرافیه', 'علوم دینی', 'دری', 'پشتو', 'انگلیسی'];
  await db.questions.bulkAdd([
    ...Array.from({ length: 2400 }, (_, index) => practiceRow('تاریخ', `history-${index}`)),
    ...otherSubjects.flatMap((subject) => Array.from({ length: 6 }, (_, index) => practiceRow(subject, `${subject}-${index}`))),
  ]);
  const readQuestion = vi.fn((question: Question) => question);
  db.questions.hook('reading', readQuestion);
  try {
    const sampled = await samplePracticeQuestions({}, 20);
    for (const group of BOOKLET_SECTIONS) {
      expect(sampled.filter(({ subject }) => bookletSectionFor(subject) === group)).toHaveLength(5);
    }
    expect(sampled.filter(({ subject }) => subject === 'تاریخ').length).toBeLessThanOrEqual(2);
    expect(new Set(sampled.map(({ subject }) => subject)).size).toBe(10);
    expect(new Set(sampled.map(({ id }) => id)).size).toBe(20);
    expect(readQuestion).toHaveBeenCalledTimes(20);
  } finally {
    db.questions.hook('reading').unsubscribe(readQuestion);
  }
});

it('applies filters and exclusions before redistributing slots among available subjects', async () => {
  await db.questions.bulkAdd([
    practiceRow('تاریخ', 'history-one'),
    practiceRow('تاریخ', 'history-two'),
    practiceRow('تاریخ', 'history-three'),
    practiceRow('فزیک', 'physics'),
    practiceRow('دری', 'language'),
    practiceRow('ریاضیات', 'excluded'),
    practiceRow('انگلیسی', 'wrong-grade', 11),
    practiceRow('بیولوژی', 'wrong-source', 10, { source_type: 'kankor_form' }),
    practiceRow('پشتو', 'wrong-difficulty', 10, { difficulty: 'سخت' }),
    practiceRow('کیمیا', 'wrong-search', 10, { question: 'متن دیگر' }),
  ]);
  const filter = { grade: 10, difficulty: 'آسان', sourceType: 'bank', search: 'نشان تمرین',
    excludeIds: new Set(['excluded']) } as const;

  const sampled = await samplePracticeQuestions(filter, 4);
  expect(sampled).toHaveLength(4);
  expect(sampled.filter(({ subject }) => subject === 'تاریخ')).toHaveLength(2);
  expect(sampled.map(({ id }) => id)).toEqual(expect.arrayContaining(['physics', 'language']));

  const allMatches = await samplePracticeQuestions(filter, 20);
  expect(new Set(allMatches.map(({ id }) => id))).toEqual(new Set(['history-one', 'history-two', 'history-three', 'physics', 'language']));
  expect(allMatches).toHaveLength(5);
});

it('keeps installed subjects outside the four curriculum groups eligible', async () => {
  await db.questions.bulkAdd([
    practiceRow('تاریخ', 'history-one'), practiceRow('تاریخ', 'history-two'),
    practiceRow('تعلیمات مدنی', 'other'),
  ]);

  const sampled = await samplePracticeQuestions({}, 2);
  expect(sampled.map(({ subject }) => subject).sort()).toEqual(['تاریخ', 'تعلیمات مدنی']);
});
