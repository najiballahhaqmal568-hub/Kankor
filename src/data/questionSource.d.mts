import type { QuestionSourceMetadata, QuestionSourceType } from './schema';

export function normalizeQuestionSource(row: Partial<Record<keyof QuestionSourceMetadata, unknown>>): {
  metadata: QuestionSourceMetadata & { source_type: QuestionSourceType };
  errors: string[];
};
