import { describe, expect, it } from 'vitest';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import { LESSON_BRIEFS } from '../data/lessonBriefs';
import { computeMasteryMap } from '../logic/masteryMap';
import { filterMasteryLessons } from './masteryFilters';

const [lesson] = LESSON_BRIEFS;
const map = computeMasteryMap({
  nodes: ALL_CURRICULUM_NODES, answers: [], srsCards: [], nowMs: 0,
  questions: [{ id: 'q', subject: lesson.node.subject, curriculum_node_id: lesson.nodeId }],
});
const filter = (query = '', grade = '', status = '') =>
  filterMasteryLessons(map, { query, grade, status }, id => id === lesson.node.subject ? 'ریاضي' : id);

describe('curriculum index', () => {
  it('keeps the complete curriculum in teaching order and counts installed lessons separately', () => {
    const { subjects, resultCount } = filter();
    expect(subjects.flatMap(s => s.groups.flatMap(g => g.shown))).toEqual(map.entries);
    expect(resultCount).toBe(map.totalNodesCount);
    expect(subjects.reduce((count, s) => count + s.available, 0)).toBe(1);
  });

  it('finds a localized subject, an alias and a Pashto lesson title with alternate keyboards', () => {
    expect(filter('  رِیاضی  ').subjects.map(s => s.id)).toContain(lesson.node.subject);
    const node = ALL_CURRICULUM_NODES.find(n => n.aliases?.length)!;
    for (const [term, id] of [[node.aliases![0], node.id], [lesson.titlePs!, lesson.nodeId]]) {
      expect(filter(term).subjects.flatMap(s => s.groups.flatMap(g => g.shown.map(e => e.node.id)))).toContain(id);
    }
  });

  it('prefers the exact subject over a lesson in another subject without hiding either', () => {
    const { subjects } = filter('تاريخ', '11');
    expect(subjects[0]).toMatchObject({ id: 'تاریخ', exact: true });
    expect(subjects.slice(1).some(subject => subject.id === 'دری' && !subject.exact)).toBe(true);
  });

  it('combines grade, search and status without dropping the other status counts', () => {
    const grade = String(lesson.node.grade);
    const selected = filter(lesson.node.title, grade, 'unstarted');
    expect(selected.resultCount).toBe(1);
    expect(selected.subjects[0].groups[0].shown[0].node.id).toBe(lesson.nodeId);
    const empty = filter(lesson.node.title, grade, 'mastered');
    expect(empty.resultCount).toBe(0);
    expect(empty.counts.get('unstarted')).toBe(1);
    expect(filter('', grade, 'no_content').subjects.every(s => s.available === 0)).toBe(true);
    expect(filter('not a lesson').subjects).toEqual([]);
  });
});
