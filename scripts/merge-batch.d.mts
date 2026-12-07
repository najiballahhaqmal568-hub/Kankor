import type { Question } from '../src/data/schema';

export function normalizeQuestion(raw: unknown):
  | { question: Question; errors: [] }
  | { question: null; errors: string[] };

export function validateCanonicalQuestion(question: unknown, existingIds?: ReadonlySet<string>): string[];

export interface DuplicateQuestion {
  kind: 'exact_stem' | 'near_duplicate';
  existingId: string;
  similarity: number;
}

export function normalizeForDedup(text: string): string;
export function stemSimilarity(a: string, b: string): number;
export function findDuplicateQuestion(
  candidate: Question,
  existing: readonly Question[],
  threshold?: number,
): DuplicateQuestion | null;

export function readPublishedQuestions(): Question[];
