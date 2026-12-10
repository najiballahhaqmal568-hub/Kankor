import { ALL_QUESTIONS } from '../data/bank';
import { getCurriculumBySubject } from '../data/curriculum';
import type { Question } from '../data/schema';
import { DIAGNOSTIC_GROUPS, isDiagnosticGroup } from './diagnostic';
import { isStudyMistakeCause } from './mistakeReflection';

export const BANK_SCOPES = ['all', 'saved', 'recentMistakes'] as const;
export type BankScope = (typeof BANK_SCOPES)[number];

export function readBankFilters(params: URLSearchParams, questions: readonly Question[] = ALL_QUESTIONS) {
  const scope = BANK_SCOPES.find((value) => value === params.get('scope')) ?? 'all';
  const cause = params.get('cause');
  const group = params.get('group');
  const shared = {
    scope,
    ...(scope === 'recentMistakes' && isStudyMistakeCause(cause) && { cause }),
    ...(isDiagnosticGroup(group) && { group }),
  };
  const subject = params.get('subject');
  if (!subject || (shared.group && !(DIAGNOSTIC_GROUPS[shared.group] as readonly string[]).includes(subject))) {
    return { subject: 'all', topic: 'all', ...shared };
  }
  const nodes = getCurriculumBySubject(subject);
  if (!nodes.length && !questions.some((question) => question.subject === subject)) {
    return { subject: 'all', topic: 'all', ...shared };
  }

  const topic = params.get('topic');
  const validTopic = topic && (
    nodes.some(({ title }) => title === topic) ||
    questions.some((question) => question.subject === subject && question.topic === topic)
  );
  return { subject, topic: validTopic ? topic : 'all', ...shared };
}
