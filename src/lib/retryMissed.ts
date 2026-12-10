import type { AnswerRecord, Attempt } from '../data/schema';

export function retryMissedIds(
  attempt: Pick<Attempt, 'questionIds' | 'score' | 'total'>,
  answers: readonly Pick<AnswerRecord, 'questionId' | 'selectedIndex' | 'correct'>[],
  availableIds: ReadonlySet<string>,
): string[] {
  if (attempt.total > 0 && attempt.score === attempt.total) return [];
  const byQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  return [...new Set(attempt.questionIds)].filter((id) => {
    const answer = byQuestion.get(id);
    return availableIds.has(id) && (answer?.selectedIndex == null || !answer.correct);
  });
}
