import type { AnswerRecord } from '../data/schema';

export type StudyEvidence = Pick<AnswerRecord, 'questionId' | 'selectedIndex' | 'correct' | 'answeredAt' | 'guessed' | 'mistakeTag' | 'mistakeTaggedAt'> &
  Partial<Pick<AnswerRecord, 'subject'>>;

/** Input order breaks timestamp ties and survives backup export and restore. */
export function indexStudyEvidence(answers: readonly StudyEvidence[], nowMs: number) {
  const ordered = answers.filter(({ selectedIndex, answeredAt }) => selectedIndex != null &&
    (answeredAt === undefined || answeredAt <= nowMs))
    .sort((a, b) => (a.answeredAt ?? 0) - (b.answeredAt ?? 0));
  const byQuestion = new Map<string, StudyEvidence[]>();
  for (const answer of ordered) {
    const history = byQuestion.get(answer.questionId);
    if (history) history.push(answer);
    else byQuestion.set(answer.questionId, [answer]);
  }
  return { ordered, byQuestion };
}
