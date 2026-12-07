import type { Question } from '../src/data/schema';

export function normalizeQuestion(raw: unknown):
  | { question: Question; errors: [] }
  | { question: null; errors: string[] };

export function validateCanonicalQuestion(question: unknown, existingIds?: ReadonlySet<string>): string[];
