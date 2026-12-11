import { getFieldWeightProfile } from '../data/fieldWeights';
import type { Question } from '../data/schema';
import { computeStudyRoi, STUDY_WINDOW_DAYS } from '../logic/studyRoi';
import { db } from './db';
import { getActiveCommitment } from './planner';

export async function loadStudyRoi(now = Date.now(), eligibleTopics?: ReadonlySet<string>) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (STUDY_WINDOW_DAYS - 1));

  return db.transaction('r', [db.attempts, db.answers, db.questions, db.commitments], async () => {
    const attemptIds = await db.attempts.where('finishedAt').between(start.getTime(), now, true, true).primaryKeys();
    const answers = await db.answers.where('attemptId').anyOf(attemptIds)
      .and((row) => row.selectedIndex !== null).toArray();
    const missingTopicIds = [...new Set(answers.filter(({ topic }) => !topic?.trim()).map(({ questionId }) => questionId))];
    const questions = await db.questions.bulkGet(missingTopicIds);
    const questionsById = new Map(questions.filter((question): question is Question => question !== undefined)
      .map((question) => [question.id, question]));
    const targetField = (await getActiveCommitment())?.targetField.trim();
    const profile = targetField ? getFieldWeightProfile(targetField) : undefined;
    return computeStudyRoi({
      answers: answers.map((row) => ({ ...row, isCorrect: row.correct })),
      questionsById, eligibleTopics,
      fieldStrategy: profile?.field === targetField ? profile : undefined,
    });
  });
}
