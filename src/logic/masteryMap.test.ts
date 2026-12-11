import { describe, expect, it } from 'vitest';
import type { CurriculumNode, Question } from '../data/schema';
import { computeMasteryMap, selectRepairQuestions } from './masteryMap';
import { SM2_DAY_MS as day } from './sm2';
import type { StudyEvidence } from './studyEvidence';

const nowMs = 100 * day;
const node = (id: string, grade: CurriculumNode['grade'] = 10, order = 1, subject = 'subject-a'): CurriculumNode =>
  ({ id, subject, grade, order, title: id, kind: 'practice', estMinutes: 10 });
const q = (id: string, curriculum_node_id: string, source_type?: Question['source_type']) =>
  ({ id, curriculum_node_id, subject: 'subject-a', source_type });
const answer = (questionId: string, correct: boolean, daysAgo = 1): StudyEvidence =>
  ({ questionId, correct, selectedIndex: 0, answeredAt: nowMs - daysAgo * day });
const card = (questionId: string, daysOverdue: number) => ({ questionId, dueDate: nowMs - daysOverdue * day });

describe('curriculum mastery', () => {
  it('counts all five statuses, counts only primary nodes and real forms, and orders grades and lessons', () => {
    const nodes = [node('no-content', 12), node('new', 10, 2), node('fragile', 10), node('mastered', 11),
      node('stale', 11, 2), node('overdue', 11, 3), node('another-subject', 10, 1, 'subject-b')];
    const questions = [q('new', 'new', 'kankor_form'), q('mastered', 'mastered', 'bank'), q('fragile', 'fragile'),
      { ...q('other', 'new'), secondary_node_ids: ['no-content'] }, q('stale', 'stale'), q('overdue', 'overdue')];
    const answers = [answer('fragile', true), { ...answer('new', false), selectedIndex: null },
      answer('mastered', true, 21), answer('mastered', true, 21), answer('stale', true, 23), answer('stale', true, 22),
      answer('overdue', true, 5), answer('overdue', true, 1)];
    const result = computeMasteryMap({ nodes, questions, answers, srsCards: [card('overdue', 8), card('mastered', 7)], nowMs });
    expect(result).toMatchObject({ totalNodesCount: 7, installedNodesCount: 5, noContentCount: 2,
      unstartedCount: 1, fragileCount: 1, masteredCount: 1, rustingCount: 2 });
    expect(result.entries.map(({ node, status }) => [node.id, status])).toEqual([
      ['fragile', 'fragile'], ['new', 'unstarted'], ['mastered', 'mastered'], ['stale', 'rusting'],
      ['overdue', 'rusting'], ['no-content', 'no_content'], ['another-subject', 'no_content'],
    ]);
    expect(result.bySubject.get('subject-a')?.get(10)?.[1]).toMatchObject({ realFormCount: 1, installedQuestionCount: 2 });
  });

  it('recognizes prior mastery before recent errors and does not invent activity dates', () => {
    const questions = [q('a', 'topic'), q('b', 'legacy')];
    const answers = [answer('a', true, 19), answer('a', true, 18), answer('a', false, 12),
      { ...answer('b', true), answeredAt: undefined }, { ...answer('b', true), answeredAt: undefined }];
    const result = computeMasteryMap({ nodes: [node('topic'), node('legacy', 11)], questions, answers,
      srsCards: [card('a', 8)], nowMs });
    expect(result.entries[0]).toMatchObject({ status: 'rusting', accuracy: 2 / 3 });
    expect(result.entries[1]).toMatchObject({ status: 'mastered', lastPracticedAt: undefined });
  });

  it('ranks overdue, wrong, unseen, and then previously correct rows, with a six-item cap', () => {
    const ids = ['a-correct', 'b-unseen', 'c-wrong', 'd-due', 'e-due-older', 'f-wrong-newer', 'g-unseen'];
    const questions = [...ids.map((id) => q(id, 'rusting')), q('other-node', 'fresh')];
    const answers = [answer('a-correct', true, 11), answer('d-due', true, 10), answer('e-due-older', true, 9),
      answer('c-wrong', false, 4), answer('f-wrong-newer', false, 2)];
    const cards = [card('d-due', 8), card('e-due-older', 9), card('other-node', 12)];
    const order = ['e-due-older', 'd-due', 'f-wrong-newer', 'c-wrong', 'b-unseen', 'g-unseen'];
    expect(selectRepairQuestions(null, questions, answers, cards, nowMs).map(({ id }) => id)).toEqual(order);
    expect(selectRepairQuestions('rusting', questions, answers, cards, nowMs, 8).map(({ id }) => id))
      .toEqual([...order, 'a-correct']);
    expect(selectRepairQuestions('fresh', questions, answers, cards, nowMs).map(({ id }) => id)).toEqual(['other-node']);
  });
});
