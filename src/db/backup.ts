import { backupCode, isBackupCode } from '../lib/studentProfiles';
import { BANK_VERSION } from '../data/bank';
import { isCalcClubRecordList, type CalcClubRecord } from '../data/calcClub';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { ActiveExam, AnswerRecord, Attempt, PracticeRecall, SrsCard } from '../data/schema';
import { isMistakeTag, isSharedExam } from '../data/schema';
import { faNum } from '../lib/format';
import { t, type AppLang, type TranslationKey } from '../lib/i18n';
import { MIN_EASINESS } from '../logic/sm2';
import { decodeDuelCode, DUEL_COUNTS, DUEL_DURATIONS } from '../logic/duelEngine';
import { isTeacherDuration, isTeacherQuestionIds, isTeacherTitle } from '../logic/teacherExamPack';
import { MAX_QUESTION_NOTE, type QuestionBookmark } from './bookmarks';
import { db } from './db';
import { getCalcClubRecords, replaceCalcClubRecords } from './calcClubRecords';
import { getLessonStars, replaceLessonStars, sanitizeLessonStars, type LessonStar } from './lessonStars';
import { clearPracticeDraft } from './practiceDraft';
import { getSavedChoices, replaceSavedChoices, sanitizeSavedChoices, type SavedChoice } from './savedChoices';
import { PRACTICE_RECALL_SIZE } from './practiceRecall';
import { clearExamOptionElimination } from '../lib/optionElimination';
import { applyTheme, getSavedTheme, isTheme, type Theme } from '../lib/theme';
import { clearExamScratch } from '../lib/examScratch';
import { isChallengeId } from '../lib/weeklyChallenge';
import { isStudyCount, isStudyDate, type StudyDay } from '../lib/dailyGoal';
import { readStudyActivity, replaceStudyActivity } from './studyActivity';
import { getMistakeReflections, isMistakeReflectionList, replaceMistakeReflections, type MistakeReflection } from '../lib/mistakeReflection';
import { applyReadingPreferences, DEFAULT_READING, getReadingPreferences, isLineSpacing, type ReadingPreferences } from '../lib/readingPreferences';
import {
  DEFAULT_HAPTICS_ENABLED, DEFAULT_SOUND_ENABLED, getHapticsEnabled, getSoundEnabled, saveHapticsEnabled, saveSoundEnabled,
} from '../lib/settings';

export interface KankorBackupV1 {
  format: 'kankor-backup';
  schemaVersion: 1;
  exportedAt: number;
  bankVersion: number;
  ownerCode?: string;
  data: {
    attempts: Attempt[];
    answers: Omit<AnswerRecord, 'id'>[];
    srsCards: SrsCard[];
    activeExam: ActiveExam[];
  };
}

export interface KankorBackupV2 extends Omit<KankorBackupV1, 'schemaVersion' | 'data'> {
  schemaVersion: 2;
  preferences?: { theme?: Theme; hapticsEnabled?: boolean; soundEnabled?: boolean } & Partial<ReadingPreferences>;
  data: KankorBackupV1['data'] & {
    commitments: PlanCommitment[];
    planTasks: PlanTask[];
    studyActivity?: StudyDay[];
    questionBookmarks?: QuestionBookmark[];
    mistakeReflections?: MistakeReflection[];
  };
}

export interface KankorBackupV3 extends Omit<KankorBackupV2, 'schemaVersion' | 'data'> {
  schemaVersion: 3;
  data: KankorBackupV2['data'] & {
    practiceRecalls: PracticeRecall[];
    savedChoices?: SavedChoice[];
    calcClubRecords?: CalcClubRecord[];
    lessonStars?: LessonStar[];
  };
}

export class BackupValidationError extends Error {
  constructor(
    private readonly key: TranslationKey,
    private readonly details?: { label: TranslationKey; index?: number },
  ) {
    super(t(key, details ? backupErrorDetails(details, 'fa-AF') : undefined, 'fa-AF'));
  }

  localizedMessage(lang: AppLang): string {
    return t(this.key, this.details ? backupErrorDetails(this.details, lang) : undefined, lang);
  }
}

function backupErrorDetails(
  { label, index }: { label: TranslationKey; index?: number },
  lang: AppLang,
): Record<string, string> {
  const section = t(label, undefined, lang);
  return index === undefined ? { section } : { section, index: faNum(index) };
}

type Check = (value: unknown) => boolean;
type Fields = Record<string, Check>;

interface TableShape {
  key: string | null;
  label: TranslationKey;
  fields: Fields;
  optional?: Fields;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function shape(value: unknown, required: Fields, optional: Fields = {}): boolean {
  if (!isRecord(value)) return false;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(value, key);
  return Object.entries(required).every(([key, check]) => has(key) && check(value[key])) &&
    Object.entries(optional).every(([key, check]) => !has(key) || check(value[key])) &&
    Object.keys(value).every((key) =>
      Object.prototype.hasOwnProperty.call(required, key) ||
      Object.prototype.hasOwnProperty.call(optional, key),
    );
}

const text: Check = (value) => typeof value === 'string' && value.trim().length > 0;
const integer: Check = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const seconds: Check = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const mode: Check = (value) => value === 'full' || value === 'subject' || value === 'custom' || value === 'form' || value === 'diagnostic' || value === 'weekly' || isSharedExam(value);
const selection: Check = (value) => value === null || (typeof value === 'number' && integer(value) && value < 4);
const arrayOf = (value: unknown, check: Check): boolean =>
  Array.isArray(value) && Array.from(value).every(check);
const mapOf = (value: unknown, check: Check): boolean =>
  isRecord(value) && Object.entries(value).every(([key, item]) => text(key) && check(item));
const ids: Check = (value) => arrayOf(value, text);
const uniqueIds: Check = (value) => Array.isArray(value) && ids(value) && new Set(value).size === value.length;

const blueprint: Check = (value) => isRecord(value) &&
  (value.mode === 'form') === Object.prototype.hasOwnProperty.call(value, 'form') &&
  (value.mode === 'duel') === Object.prototype.hasOwnProperty.call(value, 'duelCode') &&
  (value.mode === 'teacher') === Object.prototype.hasOwnProperty.call(value, 'teacherTitle') &&
  (value.mode === 'weekly') === Object.prototype.hasOwnProperty.call(value, 'challengeId') && shape(value, {
    mode,
    counts: (counts) => mapOf(counts, seconds),
    durationSec: seconds,
  }, { form: (form) => shape(form, { id: text, title: text }), challengeId: isChallengeId,
    duelCode: (code) => typeof code === 'string' && decodeDuelCode(code).ok, teacherTitle: isTeacherTitle });

function isValidSharedExamRow(row: Record<string, unknown>, plan: Record<string, unknown>): boolean {
  if (row.mode !== plan.mode || !Array.isArray(row.questionIds) || !uniqueIds(row.questionIds)) return false;
  if ('total' in row && (row.total !== row.questionIds.length || typeof row.score !== 'number' || row.score > row.total)) return false;
  if (plan.mode === 'teacher') return isTeacherDuration(plan.durationSec) && isTeacherQuestionIds(row.questionIds);
  if (typeof plan.duelCode !== 'string') return false;
  const parsed = decodeDuelCode(plan.duelCode);
  return parsed.ok && DUEL_COUNTS[parsed.payload.countIndex] === row.questionIds.length &&
    DUEL_DURATIONS[parsed.payload.durationIndex] * 60 === plan.durationSec;
}

const subjectResult: Check = (value) => shape(value, {
  subject: text,
  total: integer,
  correct: integer,
  wrong: integer,
  unanswered: integer,
});

const oneOf = (...values: string[]): Check =>
  (value) => typeof value === 'string' && values.includes(value);

const dateIso: Check = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const positiveInteger: Check = (value) => integer(value) && value !== 0;
const timestamp: Check = (value) => typeof value === 'number' && integer(value) && value <= 8_640_000_000_000_000;
const scoreRatio: Check = (value) => typeof value === 'number' && seconds(value) && value <= 1;

const legacyTables: Record<keyof KankorBackupV1['data'], TableShape> = {
  attempts: {
    key: 'id',
    label: 'backup.attempts',
    fields: {
      id: text, mode, blueprint, questionIds: ids, startedAt: integer, finishedAt: integer,
      durationSec: integer, score: integer, total: integer,
      perSubject: (value: unknown) => arrayOf(value, subjectResult),
    },
    optional: { challengeId: isChallengeId, flaggedQuestionIds: uniqueIds, fiftyFiftyQuestionIds: uniqueIds },
  },
  answers: {
    key: null,
    label: 'backup.answers',
    fields: {
      attemptId: text, questionId: text, subject: text, selectedIndex: selection,
      correct: (value: unknown) => typeof value === 'boolean', timeSpentSec: integer,
    },
    optional: { timeSpentMs: integer, topic: text, mistakeTag: isMistakeTag, mistakeTaggedAt: timestamp, answeredAt: timestamp,
      studyContext: oneOf('practice', 'review'), guessed: (value) => value === true },
  },
  srsCards: {
    key: 'questionId',
    label: 'backup.cards',
    fields: {
      questionId: text, subject: text, intervalDays: integer, repetitions: integer,
      dueDate: integer, addedAt: integer,
      easiness: (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= MIN_EASINESS,
      lastQuality: (value: unknown) => typeof value === 'number' && integer(value) && value <= 5,
    },
    optional: { lastMistakeAt: timestamp },
  },
  activeExam: {
    key: 'attemptId',
    label: 'backup.activeExam',
    fields: {
      attemptId: text, mode, blueprint, questionIds: ids, startedAt: integer, deadline: integer,
      answers: (value: unknown) => mapOf(value, selection),
      flagged: ids, currentIndex: integer,
    },
    optional: {
      challengeId: isChallengeId,
      revision: (value) => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value),
      questionTimes: (value) => mapOf(value, seconds),
      timeSpentMsByQuestion: (value) => mapOf(value, integer),
      questionTimesMs: (value) => mapOf(value, integer),
      fiftyFiftyQuestionIds: uniqueIds,
    },
  },
};

const plannerTables: Record<'commitments' | 'planTasks', TableShape> = {
  commitments: {
    key: 'id',
    label: 'backup.commitments',
    fields: {
      id: text, targetField: text, targetProgramId: text, examDateIso: dateIso,
      dailyMinutes: positiveInteger, learnerStage: oneOf('grade10', 'grade11', 'grade12', 'graduate'),
      studyMode: oneOf('independent', 'course'), createdAt: timestamp, updatedAt: timestamp,
      active: (value) => typeof value === 'boolean',
    },
    optional: {
      diagnosticAttemptId: text,
      diagnosticScores: (value) => mapOf(value, scoreRatio),
    },
  },
  planTasks: {
    key: 'id',
    label: 'backup.tasks',
    fields: {
      id: text, commitmentId: text, dateIso, subject: text,
      activity: oneOf('study_practice', 'next_day_test', 'memorize_read', 'next_day_recall',
        'course_revision_test', 'srs_review', 'simulation', 'rapid_review', 'remediation', 'formula_review'),
      title: text, estMinutes: positiveInteger, status: oneOf('pending', 'done', 'rescheduled', 'dropped'),
      order: integer,
    },
    optional: { nodeId: text, completedAt: timestamp, originalDateIso: dateIso, reason: text },
  },
};

const isoTimestamp: Check = (value) => {
  if (typeof value !== 'string') return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
};

const bookmarkTable: TableShape = {
  key: 'questionId',
  label: 'bookmarks.title',
  fields: {
    questionId: text, bookmarked: (value) => value === 0 || value === 1,
    note: (value) => typeof value === 'string' && value === value.trim() && value.length <= MAX_QUESTION_NOTE,
    createdAt: isoTimestamp, updatedAt: isoTimestamp,
  },
};

const recallTable: TableShape = {
  key: 'id',
  label: 'recall.title',
  fields: {
    id: text, nodeId: text, title: text, dueAt: timestamp,
    questionIds: (value) => Array.isArray(value) && value.length === PRACTICE_RECALL_SIZE &&
      ids(value) && new Set(value).size === PRACTICE_RECALL_SIZE,
    selections: (value) => Array.isArray(value) && value.length === PRACTICE_RECALL_SIZE && arrayOf(value, selection),
  },
};

const backupPreferences: Check = value => shape(value, {}, {
  theme: isTheme, hapticsEnabled: enabled => typeof enabled === 'boolean', soundEnabled: enabled => typeof enabled === 'boolean',
  highContrast: enabled => typeof enabled === 'boolean', lineSpacing: isLineSpacing,
});

export function validateBackupPayload(raw: unknown): KankorBackupV3 {
  if (!isRecord(raw) || (raw.schemaVersion !== 1 && raw.schemaVersion !== 2 && raw.schemaVersion !== 3)) {
    throw new BackupValidationError('backup.invalidStructure');
  }
  const { schemaVersion } = raw;
  const tables = {
    ...legacyTables,
    ...(schemaVersion >= 2 ? plannerTables : {}),
    ...(raw.schemaVersion === 3 ? { practiceRecalls: recallTable } : {}),
  };
  if (!shape(raw, {
    format: (value) => value === 'kankor-backup',
    schemaVersion: (value) => value === 1 || value === 2 || value === 3,
    exportedAt: integer,
    bankVersion: integer,
    data: (value) => shape(value,
      Object.fromEntries(Object.keys(tables).map((table) => [table, Array.isArray])),
      schemaVersion >= 2 ? {
        studyActivity: (days) => arrayOf(days, (day) => shape(day, { dateIso: isStudyDate, count: isStudyCount })),
        questionBookmarks: Array.isArray,
        mistakeReflections: isMistakeReflectionList,
        ...(schemaVersion === 3 && { savedChoices: () => true, calcClubRecords: isCalcClubRecordList, lessonStars: Array.isArray }),
      } : {},
    ),
  }, {
    ownerCode: isBackupCode,
    ...(schemaVersion >= 2 && { preferences: backupPreferences }),
  })) {
    throw new BackupValidationError('backup.invalidStructure');
  }

  const data = raw.data as Record<string, unknown[]>;
  const presentTables = data.questionBookmarks ? { ...tables, questionBookmarks: bookmarkTable } : tables;
  for (const [table, { key, label, fields, optional }] of Object.entries(presentTables)) {
    const seen = new Set<unknown>();
    for (const [index, row] of data[table].entries()) {
      if (!isRecord(row) || !shape(row, fields, optional)) {
        throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
      }
      if (table === 'questionBookmarks' && row.bookmarked === 0 && row.note === '') {
        throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
      }
      if (table === 'answers' && (('mistakeTag' in row && (row.correct || row.selectedIndex === null)) ||
          ('mistakeTaggedAt' in row && !('mistakeTag' in row)) ||
          ('studyContext' in row && !('mistakeTag' in row) && !('answeredAt' in row)) ||
          ('guessed' in row && (row.studyContext !== 'practice' || !('answeredAt' in row))) ||
          ('answeredAt' in row && row.selectedIndex === null))) {
        throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
      }
      if (isRecord(row.blueprint) && (row.mode === 'weekly' || row.blueprint.mode === 'weekly' || 'challengeId' in row) &&
          (row.mode !== 'weekly' || row.blueprint.mode !== 'weekly' || row.challengeId !== row.blueprint.challengeId)) {
        throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
      }
      if (isRecord(row.blueprint) && (isSharedExam(row.mode) || isSharedExam(row.blueprint.mode)) &&
          !isValidSharedExamRow(row, row.blueprint)) {
        throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
      }
      if (Array.isArray(row.questionIds)) {
        const questionIds = new Set(row.questionIds);
        if (table === 'activeExam' && isRecord(row.questionTimesMs) &&
            !Object.keys(row.questionTimesMs).every((id) => questionIds.has(id))) {
          throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
        }
        for (const marked of [row.flaggedQuestionIds, row.fiftyFiftyQuestionIds]) {
          if (Array.isArray(marked) && !marked.every((id) => questionIds.has(id))) {
            throw new BackupValidationError('backup.invalidRecord', { label, index: index + 1 });
          }
        }
      }
      if (key !== null) {
        if (seen.has(row[key])) throw new BackupValidationError('backup.duplicateId', { label });
        seen.add(row[key]);
      }
    }
  }

  const backup = raw as unknown as KankorBackupV1 | KankorBackupV2 | KankorBackupV3;
  if (backup.schemaVersion === 1) {
    return { ...backup, schemaVersion: 3, data: { ...backup.data, commitments: [], planTasks: [], practiceRecalls: [] } };
  }
  const { commitments, planTasks, studyActivity = [] } = backup.data;
  if (new Set(studyActivity.map(({ dateIso }) => dateIso)).size !== studyActivity.length) {
    throw new BackupValidationError('backup.duplicateId', { label: 'dailyGoal.activity' });
  }
  if (commitments.filter(({ active }) => active).length > 1) {
    throw new BackupValidationError('backup.multipleActivePlans');
  }
  const commitmentIds = new Set(commitments.map(({ id }) => id));
  if (planTasks.some(({ commitmentId }) => !commitmentIds.has(commitmentId))) {
    throw new BackupValidationError('backup.missingTaskCommitment');
  }
  if (backup.schemaVersion !== 3) {
    return { ...backup, schemaVersion: 3, data: { ...backup.data, practiceRecalls: [] } };
  }
  const { savedChoices, lessonStars, ...progress } = backup.data;
  const choices = sanitizeSavedChoices(savedChoices);
  const stars = sanitizeLessonStars(lessonStars);
  return { ...backup, data: { ...progress,
    ...(choices.length && { savedChoices: choices }), ...(stars.length && { lessonStars: stars }),
  } };
}

// Device-local audio is managed separately from the JSON export, restore, and progress reset.
const progressTables = [db.attempts, db.answers, db.srsCards, db.activeExam, db.commitments, db.planTasks, db.questionBookmarks, db.practiceRecalls];

async function clearProgressTables(): Promise<void> {
  for (const table of progressTables) await table.clear();
  await clearPracticeDraft();
}

export async function clearAllProgress(): Promise<void> {
  await db.transaction('rw', [...progressTables, db.meta], async () => {
    await clearProgressTables();
    await replaceStudyActivity([]);
    await replaceSavedChoices([]);
    await replaceCalcClubRecords([]);
    await replaceLessonStars([]);
  });
  clearExamScratch();
  clearExamOptionElimination();
  replaceMistakeReflections([]);
}

export async function exportProgressBackup(): Promise<KankorBackupV3> {
  const data = await db.transaction('r', [...progressTables, db.meta], async () => {
    const studyActivity = await readStudyActivity();
    const questionBookmarks = await db.questionBookmarks.toArray();
    const savedChoices = await getSavedChoices();
    const calcClubRecords = await getCalcClubRecords();
    const lessonStars = await getLessonStars();
    return {
      attempts: await db.attempts.toArray(),
      answers: (await db.answers.toArray()).map(({ id: _id, ...answer }) => answer),
      srsCards: await db.srsCards.toArray(),
      activeExam: await db.activeExam.toArray(),
      commitments: await db.commitments.toArray(),
      planTasks: await db.planTasks.toArray(),
      practiceRecalls: await db.practiceRecalls.toArray(),
      ...(studyActivity.length > 0 ? { studyActivity } : {}),
      ...(questionBookmarks.length > 0 ? { questionBookmarks } : {}),
      ...(savedChoices.length > 0 ? { savedChoices } : {}),
      ...(calcClubRecords.length > 0 ? { calcClubRecords } : {}),
      ...(lessonStars.length > 0 ? { lessonStars } : {}),
    };
  });
  const theme = getSavedTheme();
  const mistakeReflections = getMistakeReflections();
  return {
    format: 'kankor-backup', schemaVersion: 3, ownerCode: backupCode(), exportedAt: Date.now(), bankVersion: BANK_VERSION,
    data: { ...data, ...(mistakeReflections.length > 0 && { mistakeReflections: [...mistakeReflections] }) },
    preferences: { ...(theme && { theme }), hapticsEnabled: getHapticsEnabled(), soundEnabled: getSoundEnabled(), ...getReadingPreferences() },
  };
}

export async function importProgressBackup(
  jsonText: string,
  approve?: (ownerCode?: string) => Promise<boolean>,
): Promise<void | false> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new BackupValidationError('backup.invalidJson');
  }
  const { data, preferences, ownerCode } = validateBackupPayload(raw);
  if (approve && !await approve(ownerCode)) return false;
  await db.transaction('rw', [...progressTables, db.meta], async () => {
    await clearProgressTables();
    await db.attempts.bulkAdd(data.attempts);
    await db.answers.bulkAdd(data.answers);
    await db.srsCards.bulkAdd(data.srsCards);
    await db.activeExam.bulkAdd(data.activeExam);
    await db.commitments.bulkAdd(data.commitments);
    await db.planTasks.bulkAdd(data.planTasks);
    await db.practiceRecalls.bulkAdd(data.practiceRecalls);
    await db.questionBookmarks.bulkAdd(data.questionBookmarks ?? []);
    await replaceStudyActivity(data.studyActivity ?? []);
    await replaceSavedChoices(data.savedChoices);
    await replaceCalcClubRecords(data.calcClubRecords ?? []);
    await replaceLessonStars(data.lessonStars ?? []);
  });
  clearExamScratch();
  clearExamOptionElimination();
  replaceMistakeReflections(data.mistakeReflections ?? []);
  if (preferences?.theme) applyTheme(preferences.theme);
  saveHapticsEnabled(preferences?.hapticsEnabled ?? DEFAULT_HAPTICS_ENABLED);
  saveSoundEnabled(preferences?.soundEnabled ?? DEFAULT_SOUND_ENABLED);
  applyReadingPreferences({ highContrast: preferences?.highContrast ?? DEFAULT_READING.highContrast,
    lineSpacing: preferences?.lineSpacing ?? DEFAULT_READING.lineSpacing });
}
