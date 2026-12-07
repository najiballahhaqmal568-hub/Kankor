import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from './bank';
import { getBankFacets } from './subjects';

const byNode = (id: string) => ALL_QUESTIONS.find((question) => question.curriculum_node_id === id)!;

describe('getBankFacets', () => {
  const limits = byNode('math-12-limits');
  const quadratics = byNode('math-10-quadratic-equations');
  const logic = byNode('math-10-logic');

  it('orders a selected subject by grade and chapter order, deduplicating topics', () => {
    const { topics, topicNodes } = getBankFacets([limits, quadratics, logic, logic]);
    expect(topics).toEqual([logic.topic, quadratics.topic, limits.topic]);
    expect(topicNodes.get(logic.topic)?.grade).toBe(10);
  });

  it('keeps topics with missing references available in Dari order after curriculum topics', () => {
    const fallback = ['هندسه', 'احصائیه'].map((topic) => ({
      ...logic,
      topic,
      curriculum_node_id: 'missing',
    }));
    const { topics, topicNodes } = getBankFacets([...fallback, logic]);
    expect(topics).toEqual([logic.topic, 'احصائیه', 'هندسه']);
    expect(topicNodes.get('هندسه')).toBeUndefined();
  });

  it('uses Dari alphabetical order for the all-subject view', () => {
    const physics = byNode('phys-11-kinematics');
    const { topics } = getBankFacets([physics, limits, logic]);
    expect(topics).toEqual([physics.topic, limits.topic, logic.topic].sort((a, b) => a.localeCompare(b, 'fa')));
  });
});
