import { getLessonFormula } from './lessonBriefs';
import type { Question } from './schema';

// Match the concept actually needed to answer the question. A shared chapter is too broad.
const formulaByQuestion = new Map<string, readonly [nodeId: string, formulaId: string]>([
  ['rahnamoon-1405-q30', ['math-10-trigonometry', 'half-turn']],
  ['rahnamoon-1405-r1-q30', ['math-10-trigonometry', 'half-turn']],
  ['rahnamoon-1405-q40', ['math-10-quadratic-equations', 'discriminant']],
  ['rahnamoon-1405-r1-q40', ['math-10-quadratic-equations', 'discriminant']],
  ['rahnamoon-1405-q48', ['chem-10-atomic-structure', 'mass-number']],
  ['rahnamoon-1405-r1-q48', ['chem-10-atomic-structure', 'mass-number']],
]);

export function getQuestionFormulaRecall(question: Question) {
  const mapping = formulaByQuestion.get(question.id);
  if (!question.verified || !mapping || mapping[0] !== question.curriculum_node_id) return undefined;
  return getLessonFormula(...mapping);
}
