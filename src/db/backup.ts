import { BANK_VERSION } from '../data/bank';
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

export class BackupValidationError extends Error {}

type Check = (value: unknown) => boolean;
type Fields = Record<string, Check>;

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

const tables = {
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
  },
};

export function validateBackupPayload(raw: unknown): KankorBackupV1 {
  if (!isRecord(raw) || !shape(raw, {
    format: (value) => value === 'kankor-backup',
    schemaVersion: (value) => value === 1,
    exportedAt: integer,
    bankVersion: integer,
    data: (value) => shape(value, {
      attempts: Array.isArray, answers: Array.isArray, srsCards: Array.isArray, activeExam: Array.isArray,
    }),
  })) {
    throw new BackupValidationError('ساختار یا نسخهٔ فایل پشتیبان معتبر نیست.');
  }

  const data = raw.data as Record<string, unknown[]>;
  for (const [table, { key, label, fields }] of Object.entries(tables)) {
    const seen = new Set<unknown>();
    const optional: Fields = table === 'activeExam' ? {
      questionTimes: (value) => mapOf(value, seconds),
    } : {};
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

  return raw as unknown as KankorBackupV1;
}

export async function exportProgressBackup(): Promise<KankorBackupV1> {
  const data = await db.transaction('r', db.attempts, db.answers, db.srsCards, db.activeExam, async () => ({
    attempts: await db.attempts.toArray(),
    answers: (await db.answers.toArray()).map(({ id: _id, ...answer }) => answer),
    srsCards: await db.srsCards.toArray(),
    activeExam: await db.activeExam.toArray(),
  }));
  return { format: 'kankor-backup', schemaVersion: 1, exportedAt: Date.now(), bankVersion: BANK_VERSION, data };
}

export async function importProgressBackup(jsonText: string): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new BackupValidationError('فایل پشتیبان JSON معتبر نیست.');
  }
  const { data } = validateBackupPayload(raw);
  await db.transaction('rw', db.attempts, db.answers, db.srsCards, db.activeExam, async () => {
    await db.attempts.clear();
    await db.answers.clear();
    await db.srsCards.clear();
    await db.activeExam.clear();
    await db.attempts.bulkAdd(data.attempts);
    await db.answers.bulkAdd(data.answers);
    await db.srsCards.bulkAdd(data.srsCards);
    await db.activeExam.bulkAdd(data.activeExam);
  });
}
