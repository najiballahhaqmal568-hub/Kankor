import { getCurriculumNode } from '../data/curriculum';
import type { PracticeRecall, Question } from '../data/schema';
import { getPracticeRecallDelayHours, type PracticeRecallEvidence } from '../logic/practiceResult';
import type { DailyTarget } from '../lib/dailyGoal';
import { db } from './db';
import { enqueueOrResetWrong } from './reviewQueue';
import { recordStudyAnswer } from './studyActivity';
import { recordStudyResponse, studyMistakeAnswer } from './mistakeAnswers';
import { samplePracticeQuestions, type QuestionSourceFilter } from './questionQueries';

export const PRACTICE_RECALL_SIZE = 3;
const HOUR_MS = 60 * 60 * 1000;
export const PRACTICE_RECALL_DELAY = getPracticeRecallDelayHours() * HOUR_MS;

export interface RecallSession {
  task: PracticeRecall;
  questions: Question[];
}

export function getPracticeRecalls(): Promise<PracticeRecall[]> {
  return db.practiceRecalls.orderBy('dueAt').toArray();
}

export async function schedulePracticeRecall(target: {
  sample: Question;
  title: string;
  chapterRef?: string;
  sourceType: QuestionSourceFilter;
  formId?: string;
  excludeIds: ReadonlySet<string>;
  evidence?: PracticeRecallEvidence;
}, now = Date.now()): Promise<PracticeRecall | undefined> {
  const { sample, title, chapterRef, sourceType, formId, excludeIds, evidence } = target;
  const nodeId = sample.curriculum_node_id;
  const id = JSON.stringify([nodeId, chapterRef ?? '', sourceType, formId ?? '']);
  const node = getCurriculumNode(nodeId);
  if (!node) return undefined;

  return db.transaction('rw', db.practiceRecalls, db.questions, async () => {
    const pending = await db.practiceRecalls.get(id);
    if (pending) return pending;
    const questions = await samplePracticeQuestions({
      verifiedNodeId: nodeId, grade: node.grade, subject: node.subject, topic: node.title,
      sourceType, formId, chapterRef, excludeIds,
    }, PRACTICE_RECALL_SIZE);
    if (questions.length < PRACTICE_RECALL_SIZE) return undefined;
    const task: PracticeRecall = {
      id, nodeId, title, dueAt: now + getPracticeRecallDelayHours(evidence) * HOUR_MS,
      questionIds: questions.map(({ id: questionId }) => questionId),
      selections: questions.map(() => null),
    };
    await db.practiceRecalls.add(task);
    return task;
  });
}

export async function loadPracticeRecall(id: string, now = Date.now()): Promise<
  { status: 'ready'; session: RecallSession } | { status: 'early'; dueAt: number } | { status: 'missing' | 'unavailable' }
> {
  return db.transaction('r', db.practiceRecalls, db.questions, async () => {
    const task = await db.practiceRecalls.get(id);
    if (!task) return { status: 'missing' };
    if (task.dueAt > now) return { status: 'early', dueAt: task.dueAt };
    const rows = await db.questions.bulkGet(task.questionIds);
    const questions = rows.filter((row): row is Question => !!row?.verified && row.curriculum_node_id === task.nodeId);
    if (questions.length !== PRACTICE_RECALL_SIZE) return { status: 'unavailable' };
    return { status: 'ready', session: { task, questions } };
  });
}

async function selectRecallAnswer(task: PracticeRecall, questionId: string, answer: number, now: number) {
  if (!Number.isInteger(answer) || answer < 0 || answer > 3 || task.dueAt > now) return undefined;
  const current = await db.practiceRecalls.get(task.id);
  if (current?.dueAt !== task.dueAt) return undefined;
  const index = current.questionIds.indexOf(questionId);
  if (index === -1) return undefined;
  const selected = current.selections[index];
  if (selected !== null) return { selected, fresh: false };
  current.selections[index] = answer;
  await db.practiceRecalls.put(current);
  return { selected: answer, fresh: true };
}

export function saveRecallAnswer(task: PracticeRecall, questionId: string, answer: number): Promise<number | undefined> {
  return db.transaction('rw', db.practiceRecalls, async () =>
    (await selectRecallAnswer(task, questionId, answer, Date.now()))?.selected);
}

export function recordRecallResponse(task: PracticeRecall, sessionId: string, question: Question, answer: number,
  now: number, target?: DailyTarget) {
  return db.transaction('rw', [db.practiceRecalls, db.answers, db.srsCards, db.meta, db.attempts], async () => {
    const saved = await selectRecallAnswer(task, question.id, answer, now);
    if (!saved) return undefined;
    // A second tab may have already submitted this question and counted it.
    if (!saved.fresh) return { selected: saved.selected, goalReached: false };
    const response = studyMistakeAnswer(sessionId, question, saved.selected, 'practice');
    await recordStudyResponse(response, now);
    if (!response.correct) await enqueueOrResetWrong(question.id, question.subject, now);
    return { selected: saved.selected, goalReached: await recordStudyAnswer(now, target) };
  });
}

export async function completePracticeRecall(task: PracticeRecall): Promise<boolean> {
  if (task.dueAt > Date.now()) return false;
  return db.transaction('rw', db.practiceRecalls, async () => {
    const current = await db.practiceRecalls.get(task.id);
    if (current?.dueAt !== task.dueAt || current.selections.includes(null)) return false;
    await db.practiceRecalls.delete(task.id);
    return true;
  });
}
