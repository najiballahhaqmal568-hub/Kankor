import { ALL_QUESTIONS } from '../data/bank';
import { CURRICULUM_GRADES, getCurriculumBySubject, getCurriculumNode } from '../data/curriculum';
import type { GradeLevel, Question } from '../data/schema';

export function readBankFilters(params: URLSearchParams, questions: readonly Question[] = ALL_QUESTIONS) {
  const grade = CURRICULUM_GRADES.find((level) => String(level) === params.get('grade'));
  const subject = params.get('subject');
  const scope = grade === undefined ? {} : { grade };
  if (!subject) return { ...scope, subject: 'all', topic: 'all' };
  const nodes = getCurriculumBySubject(subject).filter((node) => !grade || node.grade === grade);
  const subjectQuestions = questions.filter((question) => question.subject === subject &&
    (!grade || getCurriculumNode(question.curriculum_node_id)?.grade === grade));
  if (!nodes.length && !subjectQuestions.length) return { ...scope, subject: 'all', topic: 'all' };

  const topic = params.get('topic');
  const validTopic = topic && (
    nodes.some(({ title }) => title === topic) ||
    subjectQuestions.some((question) => question.topic === topic)
  );
  return { ...scope, subject, topic: validTopic ? topic : 'all' };
}

export function gradeBankPath(grade: GradeLevel, subject?: string) {
  const params = new URLSearchParams({ grade: String(grade) });
  if (subject) params.set('subject', subject);
  return `/bank?${params}`;
}
