import { describe, expect, it } from 'vitest';
import {
  compareDuelResults, createDuelCode, decodeDuelCode, decodeDuelResultCode, DUEL_ALL, DUEL_MAX_ELAPSED_SEC,
  encodeDuelCode, encodeDuelResultCode, formatDuelShareMessage, resolveDuelPool,
} from './duelEngine';

const questions = Array.from({ length: 28 }, (_, index) => ({ id: `test-${index}`, verified: index !== 2,
  subject: index % 2 ? 'پښتو' : 'کیمیا' }));
const sample = { scopeHash: 0, countIndex: 0, durationIndex: 0, seed: 1, poolChecksum: 0 };
const corrupt = (code: string) => code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');

describe('offline duel codes', () => {
  it('round-trips the exact layout, tolerates Crockford aliases, and checks typing errors', () => {
    const code = encodeDuelCode(sample);
    expect(code).toMatch(/^K5-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    const mistyped = code.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l').replace(/-/g, '  ');
    expect(decodeDuelCode(mistyped)).toEqual({ ok: true, payload: { version: 1, ...sample } });
    expect(decodeDuelCode('K5-1234')).toEqual({ ok: false, error: 'invalid_format' });
    expect(decodeDuelCode(corrupt(code))).toEqual({ ok: false, error: 'checksum_mismatch' });
    expect(decodeDuelCode(encodeDuelCode({ ...sample, version: 2 }))).toEqual({ ok: false, error: 'unsupported_version' });
  });

  it('selects the same verified IDs in the same order across devices and detects a changed pool', () => {
    const code = createDuelCode({ scope: 'پښتو', countIndex: 1, durationIndex: 5, seed: 65535, questions });
    const parsed = decodeDuelCode(code);
    if (!parsed.ok) throw new Error('Duel code failed to decode');
    const match = resolveDuelPool(parsed.payload, questions);
    expect(match).toMatchObject({ scope: 'پښتو', exactPoolMatch: true, scopeFound: true, durationMin: 30, requestedCount: 10 });
    expect(match.questions).toHaveLength(10);
    expect(match.questions.every((row) => row.subject === 'پښتو' && row.verified)).toBe(true);
    expect(resolveDuelPool(parsed.payload, [...questions].reverse()).questions).toEqual(match.questions);
    expect(resolveDuelPool(parsed.payload, questions.filter(({ id }) => id !== match.questions[0].id)).exactPoolMatch).toBe(false);
    expect(resolveDuelPool(parsed.payload, questions.filter(({ subject }) => subject !== 'پښتو')).scopeFound).toBe(false);
  });

  it('reports an undersized pool even if the pool marker matches', () => {
    const small = questions.slice(0, 3);
    const parsed = decodeDuelCode(createDuelCode({ scope: DUEL_ALL, countIndex: 0, durationIndex: 0, seed: 0, questions: small }));
    if (!parsed.ok) throw new Error('Duel code failed to decode');
    const result = resolveDuelPool(parsed.payload, small);
    expect(result).toMatchObject({ exactPoolMatch: true, insufficientCount: true, poolSize: 2, requestedCount: 5 });
    expect(result.questions).toHaveLength(2);
  });

  it('keeps elapsed time and score in the result code and compares points before pace', () => {
    const result = { seed: 65535, correct: 3, total: 5, elapsedSec: DUEL_MAX_ELAPSED_SEC };
    const code = encodeDuelResultCode(result);
    expect(code).toMatch(/^R5-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(decodeDuelResultCode(code)).toEqual({ ok: true, result });
    expect(decodeDuelResultCode(corrupt(code))).toEqual({ ok: false, error: 'checksum_mismatch' });
    expect(() => encodeDuelResultCode({ ...result, correct: 6 })).toThrow();
    expect(() => encodeDuelResultCode({ ...result, elapsedSec: DUEL_MAX_ELAPSED_SEC + 1 })).toThrow();
    expect(compareDuelResults(result, { ...result, correct: 2, elapsedSec: 8 })).toEqual({
      ok: true, outcome: 'ahead', correctDiff: 1, elapsedSecDiff: DUEL_MAX_ELAPSED_SEC - 8,
    });
    expect(compareDuelResults(result, { ...result, elapsedSec: 8 })).toMatchObject({ outcome: 'behind' });
    expect(compareDuelResults(result, result)).toMatchObject({ outcome: 'tied' });
    expect(compareDuelResults(result, { ...result, seed: 1 })).toEqual({ ok: false, error: 'different_duel' });
    expect(compareDuelResults(result, { ...result, total: 6 })).toEqual({ ok: false, error: 'different_duel' });
  });

  it('includes both alphabetic codes and localized facts in each share message', () => {
    const code = encodeDuelCode(sample);
    const resultCode = encodeDuelResultCode({ ...sample, correct: 1, total: 5, elapsedSec: 16 });
    for (const locale of ['fa-AF', 'ps-AF'] as const) {
      const message = formatDuelShareMessage({ code, scopeLabel: 'کیمیا', count: 5, durationMin: 0,
        resultCode, correct: 1, total: 5, elapsedSec: 16, locale });
      expect(message.split('\n')).toContain(code);
      expect(message.split('\n')).toContain(resultCode);
      expect(message).toContain('۲۰٪');
      expect(message).toContain('۱۶');
    }
  });
});
