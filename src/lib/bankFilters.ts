import { ALL_QUESTIONS } from '../data/bank';
import { getCurriculumBySubject } from '../data/curriculum';
import type { Question } from '../data/schema';

export function readBankFilters(params: URLSearchParams, questions: readonly Question[] = ALL_QUESTIONS) {
  const subject = params.get('subject');
  if (!subject) return { subject: 'all', topic: 'all' };
  const nodes = getCurriculumBySubject(subject);
  if (!nodes.length && !questions.some((question) => question.subject === subject)) {
    return { subject: 'all', topic: 'all' };
  }

  const topic = params.get('topic');
  const validTopic = topic && (
    nodes.some(({ title }) => title === topic) ||
    questions.some((question) => question.subject === subject && question.topic === topic)
  );
  return { subject, topic: validTopic ? topic : 'all' };
}
