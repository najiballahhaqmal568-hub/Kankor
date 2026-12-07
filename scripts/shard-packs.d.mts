import type { QuestionPackMeta } from '../src/data/packSchema';
import type { Question, SubjectId } from '../src/data/schema';

export function getPackSubjectSlug(subject: SubjectId): string | undefined;

export function shardQuestionsIntoPacks(
  subject: SubjectId,
  questions: readonly Question[],
  options?: { maxPerShard?: number; version?: number },
): { meta: QuestionPackMeta; questions: Question[] }[];
