import { getCurriculumNode } from './curriculum';
import type { CurriculumNode, Question, QuestionSourceType, SubjectId } from './schema';

type QuestionFacetInput = Pick<Question, 'subject' | 'topic' | 'difficulty' | 'source_type' | 'curriculum_node_id'>;
interface TopicFacet {
  count: number;
  node?: CurriculumNode;
}

function increment<Key>(counts: Map<Key, number>, key: Key) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function collectTopic(topics: Map<string, TopicFacet>, title: string, node?: CurriculumNode) {
  const existing = topics.get(title);
  if (!existing) topics.set(title, { count: 1, node });
  else {
    existing.count++;
    if (existing.node !== node) existing.node = undefined;
  }
}

export function compareCurriculumTopics(first: string, second: string, a?: CurriculumNode, b?: CurriculumNode) {
  if (a && b) return a.grade - b.grade || a.order - b.order || first.localeCompare(second, 'fa');
  if (a) return -1;
  if (b) return 1;
  return first.localeCompare(second, 'fa');
}

function orderedTopics(topics: Map<string, TopicFacet>, pedagogical: boolean) {
  return new Map([...topics].sort(([first, { node: a }], [second, { node: b }]) =>
    pedagogical ? compareCurriculumTopics(first, second, a, b) : first.localeCompare(second, 'fa')));
}

export function computeQuestionFacets(questions: Iterable<QuestionFacetInput>) {
  const subjects = new Map<SubjectId, number>();
  const allTopics = new Map<string, TopicFacet>();
  const difficulties = new Map<string, number>();
  const sources = new Map<QuestionSourceType, number>();
  const bySubject = new Map<SubjectId, { topics: Map<string, TopicFacet>; difficulties: Map<string, number> }>();
  for (const { subject, topic, difficulty, source_type, curriculum_node_id } of questions) {
    increment(subjects, subject);
    increment(difficulties, difficulty);
    increment(sources, source_type ?? 'bank');
    const node = getCurriculumNode(curriculum_node_id);
    const matchingNode = node?.subject === subject && node.title === topic ? node : undefined;
    const facets = bySubject.get(subject) ?? { topics: new Map(), difficulties: new Map() };
    collectTopic(facets.topics, topic, matchingNode);
    collectTopic(allTopics, topic, matchingNode);
    increment(facets.difficulties, difficulty);
    bySubject.set(subject, facets);
  }
  for (const facets of bySubject.values()) {
    facets.topics = orderedTopics(facets.topics, true);
  }
  return {
    subjects: new Map([...subjects].sort(([a], [b]) => a.localeCompare(b, 'fa'))),
    topics: orderedTopics(allTopics, false),
    difficulties, sources, bySubject,
  };
}
