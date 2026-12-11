import type { AnswerRecord, Attempt } from '../data/schema';

export function examConfidence(attempt: Attempt, answers: readonly AnswerRecord[]) {
  const marked = new Map(answers.map((answer) => [answer.questionId, answer]));
  const questions = new Set(attempt.questionIds);
  function count(ids: readonly string[] | undefined) {
    let total = 0;
    let answered = 0;
    let correct = 0;
    for (const id of new Set(ids)) {
      if (!questions.has(id)) continue;
      total++;
      const answer = marked.get(id);
      if (answer?.selectedIndex == null) continue;
      answered++;
      if (answer.correct) correct++;
    }
    return { total, answered, correct };
  }
  return { fiftyFifty: count(attempt.fiftyFiftyQuestionIds), flagged: count(attempt.flaggedQuestionIds) };
}
