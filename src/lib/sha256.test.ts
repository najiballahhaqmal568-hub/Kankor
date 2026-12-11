import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sha256, sha256Sync, utf8Bytes } from './sha256.mjs';

afterEach(() => vi.unstubAllGlobals());

describe('SHA-256', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('matches NIST vectors in both implementations', async (input, expected) => {
    expect(sha256Sync(input)).toBe(expected);
    expect(await sha256(input)).toBe(expected);
  });

  it('handles the million-letter NIST vector', () => {
    expect(sha256Sync('a'.repeat(1_000_000))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });

  it('uses subtle when available and matches fallback for UTF-8 and byte views around block boundaries', async () => {
    const digest = vi.fn(webcrypto.subtle.digest.bind(webcrypto.subtle));
    vi.stubGlobal('crypto', { subtle: { digest } });
    const text = 'تاریخ پښتو H₂SO₄ 🧪';
    expect(await sha256(text)).toBe(sha256Sync(text));
    for (const length of [55, 56, 63, 64, 65, 1024]) {
      const storage = Uint8Array.from({ length: length + 4 }, (_, n) => n % 256);
      const slice = storage.subarray(2, 2 + length);
      expect(await sha256(slice)).toBe(sha256Sync(slice));
    }
    expect(digest).toHaveBeenCalledTimes(7);
  });

  it('works when Web Crypto and TextEncoder are absent', async () => {
    const text = 'دری پښتو 🧪 \ud800';
    const bytes = new TextEncoder().encode(text);
    const expected = await sha256(bytes);
    vi.stubGlobal('crypto', undefined);
    vi.stubGlobal('TextEncoder', undefined);
    expect(utf8Bytes(text)).toEqual(bytes);
    expect(await sha256(text)).toBe(expected);
  });

  it('falls back when the browser exposes subtle but rejects digest', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockRejectedValue(new Error('Unavailable')) } });
    expect(await sha256('abc')).toBe(sha256Sync('abc'));
  });
});
