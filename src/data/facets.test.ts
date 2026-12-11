import { expect, it } from 'vitest';
import { ALL_QUESTIONS } from './bank';
import { computeQuestionFacets } from './facets';
import { getCurriculumNode } from './curriculum';

it('counts installed subjects, topics, difficulties and source types from a single iterable', () => {
  const first = ALL_QUESTIONS[0];
  const later = ALL_QUESTIONS.find((row) => row.subject === first.subject &&
    getCurriculumNode(row.curriculum_node_id)!.order > getCurriculumNode(first.curriculum_node_id)!.order)!;
  const custom = { ...first, subject: 'مضمون تازه', chapter_ref: 'عنوان زیرمبحث', topic: first.topic, difficulty: 'hard' as const };
  const items = [later, first, { ...first, source_type: 'kankor_form' as const }, custom];
  const result = computeQuestionFacets(items.values());
  expect(result.subjects.get(first.subject)).toBe(3);
  expect(result.subjects.get(custom.subject)).toBe(1);
  expect(result.topics.get(first.topic)).toEqual({ count: 3, node: undefined });
  expect(result.topics.has(custom.chapter_ref)).toBe(false);
  expect([...result.bySubject.get(first.subject)!.topics.keys()]).toEqual([first.topic, later.topic]);
  expect(result.bySubject.get(custom.subject)?.difficulties.get('hard')).toBe(1);
  expect(result.sources.get('bank')).toBe(3);
  expect(result.sources.get('kankor_form')).toBe(1);
  expect([...result.difficulties.values()].reduce((sum, n) => sum + n, 0)).toBe(items.length);
});

it('returns empty facets when there is no installed content', () => {
  expect(Object.values(computeQuestionFacets([])).every(({ size }) => size === 0)).toBe(true);
});
