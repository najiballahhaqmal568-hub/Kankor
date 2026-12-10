import { BANK_VERSION } from '../data/bank';
import type { Question } from '../data/schema';
import { db } from './db';

export const REPORT_REASONS = [
  'wrong-answer', 'typo-or-formula', 'unclear-explanation', 'wrong-curriculum-tag', 'other',
] as const;
export type ReportReason = typeof REPORT_REASONS[number];
export const MAX_REPORT_NOTE = 300;

export interface QuestionReport {
  id?: number;
  questionId: string;
  packId?: string;
  source?: string;
  reason: ReportReason;
  note?: string;
  appVersion: string;
  bankVersion: number;
  status: 'pending' | 'sent';
  createdAt: string;
  sentAt?: string;
}

export async function saveQuestionReport(
  question: Pick<Question, 'id' | 'packId' | 'source'>, reason: ReportReason, note: string,
): Promise<'saved' | 'duplicate'> {
  if (!REPORT_REASONS.includes(reason) || !question.id.trim()) throw new Error('Invalid question report.');
  const trimmed = Array.from(note.trim()).slice(0, MAX_REPORT_NOTE).join('').trimEnd();
  return db.transaction('rw', db.questionReports, async () => {
    const duplicate = await db.questionReports.where('questionId').equals(question.id)
      .and((row) => row.status === 'pending' && row.reason === reason).first();
    if (duplicate) return 'duplicate';
    await db.questionReports.add({
      questionId: question.id,
      ...(question.packId ? { packId: question.packId } : {}),
      ...(question.source ? { source: question.source } : {}),
      reason,
      ...(trimmed ? { note: trimmed } : {}),
      appVersion: import.meta.env.KANKOR_APP_VERSION,
      bankVersion: BANK_VERSION,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    return 'saved';
  });
}

export function getQuestionReportCounts() {
  return db.transaction('r', db.questionReports, async () => ({
    pending: await db.questionReports.where('status').equals('pending').count(),
    sent: await db.questionReports.where('status').equals('sent').count(),
  }));
}

export async function exportPendingReports() {
  const reports = await db.questionReports.where('status').equals('pending').sortBy('createdAt');
  return { schemaVersion: 1, exportedAt: new Date().toISOString(), reports } as const;
}

export function clearSentReports() {
  return db.questionReports.where('status').equals('sent').delete();
}

async function postPendingReports(endpoint: string): Promise<number> {
  const batch = await exportPendingReports();
  if (!batch.reports.length) return 0;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify(batch),
    });
    if (!response.ok) throw new Error(`Question report sync failed (${response.status}).`);
  } finally {
    clearTimeout(timeout);
  }
  const sentAt = new Date().toISOString();
  const ids = batch.reports.flatMap(({ id }) => id === undefined ? [] : [id]);
  return db.questionReports.where(':id').anyOf(ids).and((row) => row.status === 'pending')
    .modify({ status: 'sent', sentAt });
}

let inFlight: Promise<number> | undefined;
export async function syncPendingReports(endpoint: string): Promise<number> {
  if (inFlight) return inFlight;
  const url = new URL(endpoint, globalThis.location?.href);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid question report endpoint.');
  const locks = globalThis.navigator?.locks;
  const sync = () => postPendingReports(url.href);
  const withLock = async () => locks ? await locks.request('kankor-question-report-sync', sync) : sync();
  inFlight = withLock()
    .finally(() => { inFlight = undefined; });
  return inFlight;
}
