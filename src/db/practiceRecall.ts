import { getCurriculumNode } from '../data/curriculum';
import type { PracticeRecall, Question } from '../data/schema';
import { db } from './db';
import { recordStudyResponse, studyMistakeAnswer } from './mistakeAnswers';
import { samplePracticeQuestions, type QuestionSourceFilter } from './questionQueries';

export const PRACTICE_RECALL_SIZE = 3;
export const PRACTICE_RECALL_DELAY = 48 * 60 * 60 * 1000;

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
}, now = Date.now()): Promise<PracticeRecall | undefined> {
  const { sample, title, chapterRef, sourceType, formId, excludeIds } = target;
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
      id, nodeId, title, dueAt: now + PRACTICE_RECALL_DELAY,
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

export async function saveRecallAnswer(task: PracticeRecall, questionId: string, answer: number): Promise<number | undefined> {
  if (!Number.isInteger(answer) || answer < 0 || answer > 3 || task.dueAt > Date.now()) return undefined;
  return db.transaction('rw', db.practiceRecalls, async () => {
    const current = await db.practiceRecalls.get(task.id);
    if (current?.dueAt !== task.dueAt) return undefined;
    const index = current.questionIds.indexOf(questionId);
    if (index === -1) return undefined;
    const selected = current.selections[index];
    if (selected !== null) return selected;
    current.selections[index] = answer;
    await db.practiceRecalls.put(current);
    return answer;
  });
}

export function recordRecallResponse(task: PracticeRecall, sessionId: string, question: Question, answer: number, now: number) {
  return db.transaction('rw', [db.practiceRecalls, db.answers], async () => {
    const selected = await saveRecallAnswer(task, question.id, answer);
    if (selected !== undefined) await recordStudyResponse(studyMistakeAnswer(sessionId, question, selected, 'practice'), now);
    return selected;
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
