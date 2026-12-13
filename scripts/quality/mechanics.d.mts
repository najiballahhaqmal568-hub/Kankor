import type { Question } from '../../src/data/schema';

export function checkMechanics(question: Pick<Question, 'id' | 'question' | 'options'>): {
  status: 'pass' | 'hold' | 'unsupported';
  reasons: string[];
  detail: string;
};
