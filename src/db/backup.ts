import { BANK_VERSION } from '../data/bank';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type { ActiveExam, AnswerRecord, Attempt, SrsCard } from '../data/schema';
import { faNum } from '../lib/format';
import { MIN_EASINESS } from '../logic/sm2';
import { db } from './db';

export interface KankorBackupV1 {
  format: 'kankor-backup';
  schemaVersion: 1;
  exportedAt: number;
  bankVersion: number;
  data: {
    attempts: Attempt[];
    answers: Omit<AnswerRecord, 'id'>[];
    srsCards: SrsCard[];
    activeExam: ActiveExam[];
  };
}

export interface KankorBackupV2 extends Omit<KankorBackupV1, 'schemaVersion' | 'data'> {
  schemaVersion: 2;
  data: KankorBackupV1['data'] & {
    commitments: PlanCommitment[];
    planTasks: PlanTask[];
  };
}

export class BackupValidationError extends Error {}

type Check = (value: unknown) => boolean;
type Fields = Record<string, Check>;

interface TableShape {
  key: string | null;
  label: string;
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
const mode: Check = (value) => value === 'full' || value === 'subject' || value === 'custom';
const selection: Check = (value) => value === null || (typeof value === 'number' && integer(value) && value < 4);
const arrayOf = (value: unknown, check: Check): boolean =>
  Array.isArray(value) && Array.from(value).every(check);
const mapOf = (value: unknown, check: Check): boolean =>
  isRecord(value) && Object.entries(value).every(([key, item]) => text(key) && check(item));
const ids: Check = (value) => arrayOf(value, text);

const blueprint: Check = (value) => shape(value, {
  mode,
  counts: (counts) => mapOf(counts, seconds),
  durationSec: seconds,
});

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
    label: 'کارنامه‌ها',
    fields: {
      id: text, mode, blueprint, questionIds: ids, startedAt: integer, finishedAt: integer,
      durationSec: integer, score: integer, total: integer,
      perSubject: (value: unknown) => arrayOf(value, subjectResult),
    },
  },
  answers: {
    key: null,
    label: 'پاسخ‌ها',
    fields: {
      attemptId: text, questionId: text, subject: text, selectedIndex: selection,
      correct: (value: unknown) => typeof value === 'boolean', timeSpentSec: integer,
    },
  },
  srsCards: {
    key: 'questionId',
    label: 'کارت‌های مرور',
    fields: {
      questionId: text, subject: text, intervalDays: integer, repetitions: integer,
      dueDate: integer, addedAt: integer,
      easiness: (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= MIN_EASINESS,
      lastQuality: (value: unknown) => typeof value === 'number' && integer(value) && value <= 5,
    },
  },
  activeExam: {
    key: 'attemptId',
    label: 'آزمون نیمه‌کاره',
    fields: {
      attemptId: text, mode, blueprint, questionIds: ids, startedAt: integer, deadline: integer,
      answers: (value: unknown) => mapOf(value, selection),
      flagged: ids, currentIndex: integer,
    },
    optional: { questionTimes: (value) => mapOf(value, seconds) },
  },
};

const plannerTables: Record<'commitments' | 'planTasks', TableShape> = {
  commitments: {
    key: 'id',
    label: 'تعهدهای برنامهٔ مطالعه',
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
    label: 'وظیفه‌های برنامهٔ مطالعه',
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

export function validateBackupPayload(raw: unknown): KankorBackupV2 {
  if (!isRecord(raw) || (raw.schemaVersion !== 1 && raw.schemaVersion !== 2)) {
    throw new BackupValidationError('ساختار یا نسخهٔ فایل پشتیبان معتبر نیست.');
  }
  const tables = raw.schemaVersion === 1 ? legacyTables : { ...legacyTables, ...plannerTables };
  if (!shape(raw, {
    format: (value) => value === 'kankor-backup',
    schemaVersion: (value) => value === 1 || value === 2,
    exportedAt: integer,
    bankVersion: integer,
    data: (value) => shape(value, Object.fromEntries(Object.keys(tables).map((table) => [table, Array.isArray]))),
  })) {
    throw new BackupValidationError('ساختار یا نسخهٔ فایل پشتیبان معتبر نیست.');
  }

  const data = raw.data as Record<string, unknown[]>;
  for (const [table, { key, label, fields, optional }] of Object.entries(tables)) {
    const seen = new Set<unknown>();
    for (const [index, row] of data[table].entries()) {
      if (!isRecord(row) || !shape(row, fields, optional)) {
        throw new BackupValidationError(`رکورد ${faNum(index + 1)} در بخش «${label}» معتبر نیست.`);
      }
      if (key !== null) {
        if (seen.has(row[key])) throw new BackupValidationError(`شناسهٔ تکراری در بخش «${label}» وجود دارد.`);
        seen.add(row[key]);
      }
    }
  }

  const backup = raw as unknown as KankorBackupV1 | KankorBackupV2;
  if (backup.schemaVersion === 1) {
    return { ...backup, schemaVersion: 2, data: { ...backup.data, commitments: [], planTasks: [] } };
  }
  const { commitments, planTasks } = backup.data;
  if (commitments.filter(({ active }) => active).length > 1) {
    throw new BackupValidationError('فایل پشتیبان بیش از یک تعهد فعال دارد.');
  }
  const commitmentIds = new Set(commitments.map(({ id }) => id));
  if (planTasks.some(({ commitmentId }) => !commitmentIds.has(commitmentId))) {
    throw new BackupValidationError('تعهد یکی از وظیفه‌ها در فایل پشتیبان موجود نیست.');
  }
  return backup;
}

const progressTables = [db.attempts, db.answers, db.srsCards, db.activeExam, db.commitments, db.planTasks];

async function clearProgressTables(): Promise<void> {
  for (const table of progressTables) await table.clear();
}

export async function clearAllProgress(): Promise<void> {
  await db.transaction('rw', progressTables, clearProgressTables);
}

export async function exportProgressBackup(): Promise<KankorBackupV2> {
  const data = await db.transaction('r', progressTables, async () => ({
    attempts: await db.attempts.toArray(),
    answers: (await db.answers.toArray()).map(({ id: _id, ...answer }) => answer),
    srsCards: await db.srsCards.toArray(),
    activeExam: await db.activeExam.toArray(),
    commitments: await db.commitments.toArray(),
    planTasks: await db.planTasks.toArray(),
  }));
  return { format: 'kankor-backup', schemaVersion: 2, exportedAt: Date.now(), bankVersion: BANK_VERSION, data };
}

export async function importProgressBackup(jsonText: string): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new BackupValidationError('فایل پشتیبان JSON معتبر نیست.');
  }
  const { data } = validateBackupPayload(raw);
  await db.transaction('rw', progressTables, async () => {
    await clearProgressTables();
    await db.attempts.bulkAdd(data.attempts);
    await db.answers.bulkAdd(data.answers);
    await db.srsCards.bulkAdd(data.srsCards);
    await db.activeExam.bulkAdd(data.activeExam);
    await db.commitments.bulkAdd(data.commitments);
    await db.planTasks.bulkAdd(data.planTasks);
  });
}
