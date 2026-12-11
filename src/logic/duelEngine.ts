import type { Question } from '../data/schema';
import { faDuration, faNum, faPercent } from '../lib/format';
import { t, type AppLang } from '../lib/i18n';
import { pickRandom } from './examEngine';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const VERSION = 1;
const DUEL_LAYOUT = [2, 12, 2, 3, 16, 10] as const;
const RESULT_LAYOUT = [16, 5, 5, 14] as const;
const CRC_WIDTH = 5;
export const DUEL_COUNTS = [5, 10, 15, 20] as const;
export const DUEL_DURATIONS = [0, 5, 10, 15, 20, 30] as const;
export const DUEL_ALL = 'ALL';
export const DUEL_MAX_ELAPSED_SEC = (1 << RESULT_LAYOUT[3]) - 1;

type DecodeError = 'invalid_format' | 'checksum_mismatch' | 'unsupported_version';
type DuelQuestion = Pick<Question, 'id' | 'verified' | 'subject'>;

export interface DuelPayload {
  version: number;
  scopeHash: number;
  countIndex: number;
  durationIndex: number;
  seed: number;
  poolChecksum: number;
}

export interface DuelResult {
  seed: number;
  correct: number;
  total: number;
  elapsedSec: number;
}

function pack(values: readonly number[], widths: readonly number[]) {
  return widths.reduce((bits, width, index) => {
    const value = values[index];
    const base = 2 ** width;
    if (!Number.isInteger(value) || value < 0 || value >= base) throw new RangeError('Code field is out of range');
    return bits * base + value;
  }, 0);
}

function unpack(bits: number, widths: readonly number[]) {
  const fields: number[] = [];
  for (const width of [...widths].reverse()) {
    const base = 2 ** width;
    fields.push(bits % base);
    bits = Math.floor(bits / base);
  }
  return fields.reverse();
}

// CRC-5, polynomial x^5 + x^2 + 1, initial remainder 0, MSB first, no reflection or XOR.
function crc5(bits: number, width: number) {
  let remainder = 0;
  for (let shift = width - 1; shift >= 0; shift--) {
    const feedback = ((remainder >> 4) ^ Math.floor(bits / 2 ** shift)) & 1;
    remainder = (remainder << 1) & 31;
    if (feedback) remainder ^= 0b00101;
  }
  return remainder;
}

function encode(prefix: string, widths: readonly number[], values: readonly number[]) {
  const width = widths.reduce((sum, size) => sum + size, 0);
  let bits = pack(values, widths);
  bits = bits * 2 ** CRC_WIDTH + crc5(bits, width);
  const length = (width + CRC_WIDTH) / 5;
  let output = '';
  for (let i = 0; i < length; i++) {
    output = ALPHABET[bits % 32] + output;
    bits = Math.floor(bits / 32);
  }
  return `${prefix}-${output.slice(0, 5)}-${output.slice(5)}`;
}

function decode(rawInput: string, prefix: string, widths: readonly number[]): { fields: number[] } | { error: DecodeError } {
  const width = widths.reduce((sum, size) => sum + size, 0);
  const normalized = rawInput.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const digits = normalized.slice(prefix.length);
  if (!normalized.startsWith(prefix) || digits.length !== (width + CRC_WIDTH) / 5) return { error: 'invalid_format' };
  let bits = 0;
  for (const char of digits) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) return { error: 'invalid_format' };
    bits = bits * 32 + digit;
  }
  const data = Math.floor(bits / 32);
  return bits % 32 === crc5(data, width) ? { fields: unpack(data, widths) } : { error: 'checksum_mismatch' };
}

export function encodeDuelCode({ version = VERSION, scopeHash, countIndex, durationIndex, seed, poolChecksum }:
  Omit<DuelPayload, 'version'> & { version?: number }): string {
  if (!(countIndex in DUEL_COUNTS) || !(durationIndex in DUEL_DURATIONS)) throw new RangeError('Unknown duel preset');
  return encode('K5', DUEL_LAYOUT, [version, scopeHash, countIndex, durationIndex, seed, poolChecksum]);
}

export function decodeDuelCode(rawInput: string): { ok: true; payload: DuelPayload } | { ok: false; error: DecodeError } {
  const parsed = decode(rawInput, 'K5', DUEL_LAYOUT);
  if ('error' in parsed) return { ok: false, error: parsed.error };
  const [version, scopeHash, countIndex, durationIndex, seed, poolChecksum] = parsed.fields;
  if (version !== VERSION) return { ok: false, error: 'unsupported_version' };
  if (!(countIndex in DUEL_COUNTS) || !(durationIndex in DUEL_DURATIONS)) return { ok: false, error: 'invalid_format' };
  return { ok: true, payload: { version, scopeHash, countIndex, durationIndex, seed, poolChecksum } };
}

function hash(text: string) {
  let value = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) value = Math.imul(value ^ byte, 0x01000193);
  return value >>> 0;
}

function poolInScope<Q extends DuelQuestion>(questions: readonly Q[], scope: string) {
  return questions.filter((row) => row.verified && (scope === DUEL_ALL || scope === row.subject))
    .sort((a, b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
}

function checksum(ordered: readonly DuelQuestion[]) {
  return hash(JSON.stringify(ordered.map(({ id }) => id))) & 0x3ff;
}

const scopeHashOf = (scope: string) => hash(scope) & 0xfff;

export function createDuelCode({ scope, countIndex, durationIndex, seed, questions }: {
  scope: string; countIndex: number; durationIndex: number; seed: number; questions: readonly DuelQuestion[];
}) {
  return encodeDuelCode({ scopeHash: scopeHashOf(scope), countIndex, durationIndex, seed,
    poolChecksum: checksum(poolInScope(questions, scope)) });
}

export function resolveDuelPool<Q extends DuelQuestion>(payload: DuelPayload, allVerifiedQuestions: readonly Q[]) {
  const scopes = new Set([DUEL_ALL]);
  for (const { verified, subject } of allVerifiedQuestions) if (verified) scopes.add(subject);
  const candidates = [...scopes].filter((scope) => scopeHashOf(scope) === payload.scopeHash);
  const scope = candidates.length === 1 ? candidates[0] : undefined;
  const pool = scope === undefined ? [] : poolInScope(allVerifiedQuestions, scope);
  const requestedCount = DUEL_COUNTS[payload.countIndex];
  const durationMin = DUEL_DURATIONS[payload.durationIndex];
  let state = payload.seed;
  const rng = () => {
    state = (state + 0x6d2b79f5) | 0;
    let next = Math.imul(state ^ (state >>> 15), state | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 2 ** 32;
  };
  const exactPoolMatch = scope !== undefined && checksum(pool) === payload.poolChecksum;
  return { scope, scopeFound: scope !== undefined, ambiguousScope: candidates.length > 1, exactPoolMatch,
    requestedCount, poolSize: pool.length, insufficientCount: pool.length < requestedCount, durationMin,
    questions: pickRandom(pool, requestedCount, rng) };
}

export function encodeDuelResultCode({ seed, correct, total, elapsedSec }: DuelResult) {
  if (total < 1 || correct > total) throw new RangeError('Invalid duel score');
  return encode('R5', RESULT_LAYOUT, [seed, correct, total, elapsedSec]);
}

export function decodeDuelResultCode(rawInput: string): { ok: true; result: DuelResult } | { ok: false; error: DecodeError } {
  const parsed = decode(rawInput, 'R5', RESULT_LAYOUT);
  if ('error' in parsed) return { ok: false, error: parsed.error };
  const [seed, correct, total, elapsedSec] = parsed.fields;
  if (total < 1 || correct > total) return { ok: false, error: 'invalid_format' };
  return { ok: true, result: { seed, correct, total, elapsedSec } };
}

export function compareDuelResults(myResult: DuelResult, peerResult: DuelResult) {
  if (myResult.seed !== peerResult.seed || myResult.total !== peerResult.total) {
    return { ok: false as const, error: 'different_duel' as const };
  }
  const correctDiff = myResult.correct - peerResult.correct;
  const elapsedSecDiff = myResult.elapsedSec - peerResult.elapsedSec;
  const order = correctDiff || -elapsedSecDiff;
  const outcome = order === 0 ? 'tied' as const : order > 0 ? 'ahead' as const : 'behind' as const;
  return { ok: true as const, outcome, correctDiff, elapsedSecDiff };
}

export function formatDuelShareMessage({ code, scopeLabel, count, durationMin, resultCode, correct, total, elapsedSec, locale }: {
  code: string; scopeLabel: string; count: number; durationMin: number; resultCode?: string;
  correct?: number; total?: number; elapsedSec?: number; locale: AppLang;
}) {
  const time = durationMin ? faDuration(durationMin * 60, locale) : t('duel.untimed', undefined, locale);
  const result = resultCode && correct !== undefined && total && elapsedSec !== undefined
    ? t('duel.shareResult', { correct: faNum(correct), total: faNum(total), accuracy: faPercent(correct / total, locale),
      time: faDuration(elapsedSec, locale) }, locale) : undefined;
  return [t('duel.shareChallenge', { scope: scopeLabel, count: faNum(count), time }, locale), code,
    ...(resultCode ? ['', ...(result ? [result] : []), resultCode] : [])].join('\n');
}
