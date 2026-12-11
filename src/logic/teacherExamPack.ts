import type { Question } from '../data/schema';

export const TEACHER_PACK_FORMAT = 'kankor-exam-pack-v1';
export const TEACHER_TITLE_MAX = 80;
export const TEACHER_MIN_QUESTIONS = 5;
export const TEACHER_MAX_QUESTIONS = 40;
export const TEACHER_MIN_DURATION_SEC = 60;
export const TEACHER_MAX_DURATION_SEC = 10_800;
export const TEACHER_MAX_INPUT = 96 * 1024;
const PACK_PREFIX = 'T5-';

export interface TeacherExamPack {
  format: typeof TEACHER_PACK_FORMAT;
  title: string;
  durationSec: number;
  questionIds: string[];
  createdAt: number;
}

export function isTeacherTitle(value: unknown): value is string {
  return typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= TEACHER_TITLE_MAX &&
    !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

export function isTeacherDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    (value === 0 || (value >= TEACHER_MIN_DURATION_SEC && value <= TEACHER_MAX_DURATION_SEC));
}

export function isTeacherQuestionIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= TEACHER_MIN_QUESTIONS && value.length <= TEACHER_MAX_QUESTIONS &&
    Array.from(value).every((id) => typeof id === 'string' && id.length > 0 && id === id.trim()) &&
    new Set(value).size === value.length;
}

export function validateTeacherExamPack(value: unknown): TeacherExamPack | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { format, title, durationSec, questionIds, createdAt } = value as Record<string, unknown>;
  if (format !== TEACHER_PACK_FORMAT || !isTeacherTitle(title) || !isTeacherDuration(durationSec) ||
    !isTeacherQuestionIds(questionIds) || typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt) ||
    createdAt < 0 || createdAt > 8.64e15) return;
  return { format, title, durationSec, questionIds: [...questionIds], createdAt };
}

export function encodeTeacherExamPack(pack: TeacherExamPack) {
  const valid = validateTeacherExamPack(pack);
  if (!valid) throw new TypeError('Invalid teacher exam pack');
  const bytes = new TextEncoder().encode(JSON.stringify(valid));
  const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  const code = PACK_PREFIX + base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (code.length > TEACHER_MAX_INPUT) throw new RangeError('Teacher exam pack exceeds maximum size');
  return code;
}

export function decodeTeacherExamPack(raw: string): TeacherExamPack | undefined {
  if (raw.length > TEACHER_MAX_INPUT) return;
  try {
    const input = raw.trim();
    let json = input;
    if (input.startsWith(PACK_PREFIX)) {
      const payload = input.slice(PACK_PREFIX.length).replace(/\s/g, '');
      if (!/^[\w-]+$/.test(payload)) return;
      const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
      json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    const pack = validateTeacherExamPack(JSON.parse(json));
    if (pack) encodeTeacherExamPack(pack);
    return pack;
  } catch { return undefined; }
}

export function resolveTeacherExamPack<Q extends Pick<Question, 'id' | 'verified'>>(pack: TeacherExamPack, installed: readonly Q[]) {
  const available = new Map(installed.filter(({ verified }) => verified).map((question) => [question.id, question]));
  const questions: Q[] = [];
  const missingIds: string[] = [];
  for (const id of pack.questionIds) {
    const question = available.get(id);
    if (question) questions.push(question);
    else missingIds.push(id);
  }
  return { questions, missingIds };
}
