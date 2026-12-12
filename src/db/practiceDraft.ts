import type { GradeLevel, Question, SubjectId } from '../data/schema';
import type { DailyTarget } from '../lib/dailyGoal';
import type { HintLevel } from '../logic/hintLadder';
import { db } from './db';
import { createStudyAnswerSession, recordStudyResponse, studyMistakeAnswer } from './mistakeAnswers';
import { getQuestions } from './questions';
import { enqueueOrResetWrong } from './reviewQueue';
import { recordStudyAnswer } from './studyActivity';

const KEY = 'bank-practice-draft';

export interface PracticeDraftContext {
  grade?: GradeLevel;
  subject: SubjectId | 'all';
  topic: string;
  lessonId?: string;
  sourceType: 'all' | 'bank';
}

export interface PracticeDraftProgress {
  position: number;
  flagged: readonly string[];
  hints: readonly (readonly [string, HintLevel | 'solution'])[];
  guessed: readonly string[];
  eliminated: readonly (readonly [string, readonly number[]])[];
  elapsedMs: number;
}

interface PracticeDraftSession extends PracticeDraftProgress {
  sessionId: string;
  questionIds: readonly string[];
  answers: readonly (readonly [string, number])[];
  context: PracticeDraftContext;
  autoKey?: string;
}

export type PracticeDraft = PracticeDraftSession & { revision: number };
export type PracticeDraftStatus =
  | { status: 'ready'; draft: PracticeDraft; questions: Question[] }
  | { status: 'unavailable'; draft: PracticeDraft }
  | { status: 'missing'; revision: number };

interface DraftRecord {
  schemaVersion: 1;
  revision: number;
  session?: PracticeDraftSession;
}

export class PracticeDraftChangedError extends Error {}
export class PracticeDraftUnavailableError extends Error {}

function isIndex(value: number, length: number) {
  return Number.isInteger(value) && value >= 0 && value < length;
}

function isSession(value?: PracticeDraftSession): value is PracticeDraftSession {
  return !!value && typeof value.sessionId === 'string' && Array.isArray(value.questionIds)
    && value.questionIds.every((id) => typeof id === 'string')
    && isIndex(value.position, value.questionIds.length) && Array.isArray(value.answers)
    && Array.isArray(value.flagged) && Array.isArray(value.hints) && Array.isArray(value.guessed)
    && Array.isArray(value.eliminated) && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0
    && typeof value.context?.subject === 'string' && typeof value.context.topic === 'string'
    && (value.context.sourceType === 'all' || value.context.sourceType === 'bank');
}

async function getRecord(): Promise<DraftRecord> {
  const value = (await db.meta.get(KEY))?.value;
  if (typeof value === 'string') {
    try {
      const record = JSON.parse(value) as DraftRecord | null;
      if (record?.schemaVersion === 1 && Number.isSafeInteger(record.revision) && record.revision > 0) {
        return { ...record, session: isSession(record.session) ? record.session : undefined };
      }
    } catch { /* An unreadable local draft can be replaced. */ }
  }
  return { schemaVersion: 1, revision: 0 };
}

function putRecord(revision: number, session?: PracticeDraftSession) {
  const record: DraftRecord = { schemaVersion: 1, revision, session };
  return db.meta.put({ key: KEY, value: JSON.stringify(record) });
}

function isBankQuestion(question: Question | undefined): question is Question {
  return !!question && question.source_type !== 'kankor_form';
}

export function readPracticeDraftStatus(): Promise<PracticeDraftStatus> {
  return db.transaction('r', db.meta, db.questions, async () => {
    const { session, revision } = await getRecord();
    if (!session) return { status: 'missing', revision };
    const draft: PracticeDraft = { ...session, revision };
    const questions = await getQuestions(draft.questionIds);
    if (questions.length !== draft.questionIds.length || !questions.every(isBankQuestion)) {
      return { status: 'unavailable', draft };
    }
    const optionCounts = new Map(questions.map((question) => [question.id, question.options.length]));
    if (!draft.answers.every((entry) => Array.isArray(entry) && isIndex(entry[1], optionCounts.get(entry[0]) ?? 0))
        || !draft.hints.every((entry) => Array.isArray(entry) && optionCounts.has(entry[0]) &&
          (entry[1] === 0 || entry[1] === 1 || entry[1] === 2 || entry[1] === 'solution'))
        || !draft.eliminated.every((entry) => Array.isArray(entry) && Array.isArray(entry[1]) &&
          entry[1].every((index) => isIndex(index, optionCounts.get(entry[0]) ?? 0)))) {
      return { status: 'unavailable', draft };
    }
    return { status: 'ready', draft, questions };
  });
}

export function preparePracticeDraftStart(): Promise<PracticeDraftStatus> {
  return db.transaction('rw', db.meta, db.questions, async () => {
    const saved = await readPracticeDraftStatus();
    if (saved.status !== 'missing' || saved.revision !== 0) return saved;
    await putRecord(1);
    return { status: 'missing', revision: 1 };
  });
}

export function startPracticeDraft(
  questionIds: readonly string[], context: PracticeDraftContext, expectedRevision: number, autoKey?: string,
): Promise<void> {
  return db.transaction('rw', db.meta, db.questions, async () => {
    const { revision } = await getRecord();
    if (revision !== expectedRevision) throw new PracticeDraftChangedError();
    const questions = await getQuestions(questionIds);
    if (!questionIds.length || new Set(questionIds).size !== questionIds.length ||
        questions.length !== questionIds.length || !questions.every(isBankQuestion)) {
      throw new PracticeDraftUnavailableError();
    }
    await putRecord(revision + 1, {
      sessionId: createStudyAnswerSession(), questionIds, context, autoKey, position: 0, answers: [],
      flagged: [], hints: [], guessed: [], eliminated: [], elapsedMs: 0,
    });
  });
}

async function expectDraft({ sessionId, revision }: PracticeDraft): Promise<PracticeDraftSession> {
  const current = await getRecord();
  if (current.revision !== revision || current.session?.sessionId !== sessionId) throw new PracticeDraftChangedError();
  return current.session;
}

async function updateDraft(expected: PracticeDraft, session: PracticeDraftSession): Promise<PracticeDraft> {
  const revision = expected.revision + 1;
  await putRecord(revision, session);
  return { ...session, revision };
}

function withProgress(session: PracticeDraftSession, { position, flagged, hints, guessed, eliminated, elapsedMs }: PracticeDraftProgress) {
  if (!isIndex(position, session.questionIds.length)) throw new PracticeDraftUnavailableError();
  return { ...session, position, flagged, hints, guessed, eliminated, elapsedMs };
}

export function savePracticeDraftProgress(expected: PracticeDraft, progress: PracticeDraftProgress): Promise<PracticeDraft> {
  return db.transaction('rw', db.meta, async () => updateDraft(expected, withProgress(await expectDraft(expected), progress)));
}

export function recordPracticeDraftAnswer(
  expected: PracticeDraft, progress: PracticeDraftProgress, selectedIndex: number, now: number, target?: DailyTarget,
): Promise<{ draft: PracticeDraft; goalReached: boolean }> {
  return db.transaction('rw', [db.meta, db.questions, db.answers, db.srsCards, db.attempts], async () => {
    const session = withProgress(await expectDraft(expected), progress);
    const questionId = session.questionIds[session.position];
    if (session.answers.some(([id]) => id === questionId)) return { draft: expected, goalReached: false };
    const question = await db.questions.get(questionId);
    if (!isBankQuestion(question) || !isIndex(selectedIndex, question.options.length)) {
      throw new PracticeDraftUnavailableError();
    }
    const answer = studyMistakeAnswer(session.sessionId, question, selectedIndex, 'practice', progress.guessed.includes(questionId));
    await recordStudyResponse(answer, now);
    if (!answer.correct) await enqueueOrResetWrong(question.id, question.subject, now);
    const goalReached = await recordStudyAnswer(now, target);
    const draft = await updateDraft(expected, { ...session, answers: [...session.answers, [questionId, selectedIndex]] });
    return { draft, goalReached };
  });
}

export function finishPracticeDraft(expected: PracticeDraft): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    await expectDraft(expected);
    await putRecord(expected.revision + 1);
  });
}

/** Reset and restore advance the revision so a start already queued in another tab cannot recreate the draft. */
export async function clearPracticeDraft(): Promise<void> {
  const { revision } = await getRecord();
  if (revision > 0) await putRecord(revision + 1);
}
