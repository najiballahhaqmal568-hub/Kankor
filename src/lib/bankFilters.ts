import { ALL_QUESTIONS } from '../data/bank';
import { CURRICULUM_GRADES, getCurriculumBySubject, getCurriculumNode } from '../data/curriculum';
import type { GradeLevel, Question } from '../data/schema';
import { DIAGNOSTIC_GROUPS, isDiagnosticGroup } from './diagnostic';
import { isStudyMistakeCause } from './mistakeReflection';

export const BANK_SCOPES = ['all', 'saved', 'recentMistakes'] as const;
export type BankScope = (typeof BANK_SCOPES)[number];

export function readBankFilters(params: URLSearchParams, questions: readonly Question[] = ALL_QUESTIONS) {
  const scope = BANK_SCOPES.find((value) => value === params.get('scope')) ?? 'all';
  const cause = params.get('cause');
  const group = params.get('group');
  const grade = CURRICULUM_GRADES.find((level) => String(level) === params.get('grade'));
  const shared = {
    scope,
    ...(grade !== undefined && { grade }),
    ...(scope === 'recentMistakes' && isStudyMistakeCause(cause) && { cause }),
    ...(isDiagnosticGroup(group) && { group }),
  };
  const subject = params.get('subject');
  if (!subject || (shared.group && !(DIAGNOSTIC_GROUPS[shared.group] as readonly string[]).includes(subject))) {
    return { subject: 'all', topic: 'all', ...shared };
  }
  const nodes = getCurriculumBySubject(subject).filter((node) => !grade || node.grade === grade);
  const subjectQuestions = questions.filter((question) => question.subject === subject &&
    (!grade || getCurriculumNode(question.curriculum_node_id)?.grade === grade));
  if (!nodes.length && !subjectQuestions.length) return { subject: 'all', topic: 'all', ...shared };

  const topic = params.get('topic');
  const validTopic = topic && (
    nodes.some(({ title }) => title === topic) ||
    subjectQuestions.some((question) => question.topic === topic)
  );
  return { subject, topic: validTopic ? topic : 'all', ...shared };
}

export function gradeBankPath(grade: GradeLevel, subject?: string) {
  const params = new URLSearchParams({ grade: String(grade) });
  if (subject) params.set('subject', subject);
  return `/bank?${params}`;
}
