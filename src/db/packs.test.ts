import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import type { Question } from '../data/schema';
import { db } from './db';
import {
  exportInstalledPack, fetchAndInstallPack, fetchPackManifest, importPackFile, installQuestionPack, removeQuestionPack,
} from './packs';

const physics = ALL_QUESTIONS.find((item) => item.subject === 'فزیک' && item.verified)!;
const question: Question = {
  ...physics,
  id: 'physics-portable-1',
  diagram: { kind: 'svg', alt: 'بردار سرعت', svg: '<svg viewBox="0 0 100 50"><line x2="95" y2="10" stroke="currentColor"/></svg>' },
};
const packId = 'physics-001';
const url = `packs/${packId}.json`;
const remoteBase = 'https://cdn.example.test/kankor/packs/';
const localBase = `${import.meta.env.BASE_URL}packs/`;
const digest = (body: string) => createHash('sha256').update(body).digest('hex');

function shard(questions: Question[] = [question], version = 1) {
  const body = JSON.stringify(questions) + '\n';
  const byteSize = Buffer.byteLength(body);
  const meta = {
    id: packId, subject: physics.subject, titleDari: 'میکانیک', titlePashto: 'میخانیک', version,
    questionCount: questions.length, verifiedCount: questions.filter(({ verified }) => verified).length,
    sizeBytes: byteSize, byteSize, sha256: digest(body), url, bundled: false, shardIndex: 1,
  };
  return { body, meta };
}

function manifest(packs = [shard().meta]) {
  return { schemaVersion: 1, generatedAt: '2026-12-01T00:00:00.000Z', packs };
}

beforeEach(async () => {
  vi.stubEnv('VITE_PACKS_BASE_URL', '');
  await db.delete();
  await db.open();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.delete();
});

describe('verified catalog delivery', () => {
  it('loads remote manifest and payload under a normalized CDN base', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', '  https://cdn.example.test/kankor/packs///  ');
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(manifest()))
      .mockResolvedValueOnce(new Response(shard().body));
    vi.stubGlobal('fetch', fetch);

    const catalog = await fetchPackManifest();
    expect(catalog).toEqual({ ...manifest(), source: 'remote' });
    const saved = await fetchAndInstallPack(catalog.packs[0], { source: catalog.source });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([remoteBase + 'manifest.json', remoteBase + packId + '.json']);
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(saved).toMatchObject({ version: 1, questionCount: 1, titleDari: 'میکانیک' });
    expect(await db.questions.get(question.id)).toMatchObject({ packId, diagram: question.diagram });
  });

  it('falls back on remote network failure and uses the selected local manifest for the shard', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError('Network unavailable'))
      .mockResolvedValueOnce(Response.json(manifest()))
      .mockResolvedValueOnce(new Response(shard().body));
    vi.stubGlobal('fetch', fetch);
    const catalog = await fetchPackManifest();
    expect(catalog.source).toBe('local');
    await fetchAndInstallPack(catalog.packs[0], { source: catalog.source });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      remoteBase + 'manifest.json', localBase + 'manifest.json', localBase + packId + '.json',
    ]);
  });

  it('uses local bytes directly when offline', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    vi.stubGlobal('navigator', { onLine: false });
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(manifest()));
    vi.stubGlobal('fetch', fetch);
    expect((await fetchPackManifest()).source).toBe('local');
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(localBase + 'manifest.json', { cache: 'no-cache' });
  });

  it('times out a remote fetch and falls back without extending the timeout to local files', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const fetch = vi.fn()
      .mockImplementationOnce((_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
      }))
      .mockResolvedValueOnce(Response.json(manifest()));
    vi.stubGlobal('fetch', fetch);
    const catalog = fetchPackManifest();
    await vi.advanceTimersByTimeAsync(8_000);
    expect((await catalog).source).toBe('local');
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetch.mock.calls[1][1]).toEqual({ cache: 'no-cache' });
  });

  it('tries local shard bytes after remote HTTP failure and verifies those bytes', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    const { meta, body } = shard();
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(body));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchAndInstallPack(meta)).toMatchObject({ packId, questionCount: 1 });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([remoteBase + packId + '.json', localBase + packId + '.json']);
  });

  it('rejects a bad checksum without fallback or any database changes', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    const old = await installQuestionPack(shard().meta, [question]);
    const oldRow = await db.questions.get(question.id);
    const { body, meta } = shard([question], 2);
    // Same size and JSON value, with a different final byte.
    const fetch = vi.fn().mockResolvedValueOnce(new Response(body.trimEnd() + ' '));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchAndInstallPack(meta)).rejects.toMatchObject({ code: 'integrity' });
    expect(fetch).toHaveBeenCalledOnce();
    expect(await db.installedPacks.get(packId)).toEqual(old);
    expect(await db.questions.toArray()).toEqual([oldRow]);
  });

  it('rejects inconsistent byte sizes and unsigned remote manifests', async () => {
    vi.stubEnv('VITE_PACKS_BASE_URL', remoteBase);
    const { meta } = shard();
    const { sha256: _sha256, byteSize: _byteSize, ...legacy } = meta;
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...manifest(), packs: [legacy] }))
      .mockResolvedValueOnce(Response.json(manifest([{ ...meta, byteSize: meta.byteSize + 1 }])));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchPackManifest(undefined, { allowLegacy: true })).rejects.toMatchObject({ code: 'invalid-schema' });
    await expect(fetchPackManifest()).rejects.toMatchObject({ code: 'invalid-schema' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects an unsigned local download without explicit legacy compatibility', async () => {
    const { sha256: _sha256, byteSize: _byteSize, ...legacy } = shard().meta;
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(fetchAndInstallPack(legacy)).rejects.toMatchObject({ code: 'integrity' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rolls back earlier chunks if a verified update encounters an ownership conflict', async () => {
    const old = await installQuestionPack(shard().meta, [question]);
    await db.questions.add({ ...physics, packId: 'core' });
    const rows = Array.from({ length: 500 }, (_, i) => ({ ...question, id: `fresh-${i}` }));
    const { body, meta } = shard([...rows, physics], 2);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(body)));
    const write = vi.fn();
    await expect(fetchAndInstallPack(meta, { onProgress: write })).rejects.toMatchObject({ code: 'conflict' });
    expect(write.mock.calls).toEqual([[500, 501]]);
    expect(await db.questions.count()).toBe(2);
    expect(await db.installedPacks.get(packId)).toEqual(old);
    expect(await db.questions.get(question.id)).toMatchObject({ packId });
  });
});

async function portable(version = 1, rows = [question]) {
  await installQuestionPack(shard(rows, version).meta, rows);
  const file = await exportInstalledPack(packId);
  await removeQuestionPack(packId);
  return file;
}

describe('portable pack files', () => {
  it('round-trips an offline file with metadata, SVG, and local ownership restored', async () => {
    const file = await portable();
    expect(file.filename).toBe('physics-001-v1.kankorpack');
    const payload = JSON.parse(file.text);
    expect(payload).toMatchObject({
      format: 'kankor-pack', formatVersion: 1, exportedAt: expect.any(String),
      pack: { kind: 'subject', id: packId, titlePashto: 'میخانیک', questionCount: 1, version: 1 },
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      questions: [question],
    });
    expect(payload.questions[0]).not.toHaveProperty('packId');

    // Formatting and object key order do not affect the canonical digest.
    const reversed = Object.fromEntries(Object.entries(payload.questions[0]).reverse());
    const outcome = await importPackFile(JSON.stringify({ ...payload, questions: [reversed] }, null, 2));
    expect(outcome).toMatchObject({ status: 'installed', record: { questionCount: 1, titlePashto: 'میخانیک' } });
    expect(await db.questions.get(question.id)).toMatchObject({ ...question, packId });
  });

  it('rejects unreadable, unsupported, or altered files before replacing the installed pack', async () => {
    const file = await portable(2);
    const old = await installQuestionPack(shard().meta, [question]);
    const payload = JSON.parse(file.text);
    await expect(importPackFile('broken')).rejects.toMatchObject({ code: 'invalid-file' });
    await expect(importPackFile(JSON.stringify({ ...payload, formatVersion: 2 }))).rejects.toMatchObject({ code: 'invalid-schema' });
    payload.questions[0].question += '؟';
    await expect(importPackFile(JSON.stringify(payload))).rejects.toMatchObject({ code: 'integrity' });
    expect(await db.installedPacks.get(packId)).toEqual(old);
    expect(await db.questions.get(question.id)).toMatchObject({ question: question.question });
  });

  it('rejects unsafe SVG even if the altered file has a valid checksum', async () => {
    const file = await portable(2);
    const old = await installQuestionPack(shard().meta, [question]);
    const payload = JSON.parse(file.text);
    payload.questions[0].diagram.svg = '<svg width="4" height="4"><script>noop()</script></svg>';
    payload.sha256 = digest(JSON.stringify(payload.questions, (_, item: unknown) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item));
    await expect(importPackFile(JSON.stringify(payload))).rejects.toThrow(/Invalid question diagram/);
    expect(await db.installedPacks.get(packId)).toEqual(old);
  });

  it('upgrades newer versions and blocks same or older versions unless forced', async () => {
    const older = await portable();
    const newerQuestion = { ...question, question: 'جهت حرکت چگونه است؟' };
    const newer = await portable(2, [newerQuestion]);
    expect((await importPackFile(older.text)).status).toBe('installed');
    expect((await importPackFile(newer.text)).status).toBe('updated');
    expect((await importPackFile(newer.text)).status).toBe('up-to-date');
    expect((await importPackFile(older.text)).status).toBe('older-version');
    expect(await db.questions.get(question.id)).toMatchObject({ question: newerQuestion.question });
    expect((await importPackFile(older.text, { force: true })).status).toBe('updated');
    expect(await db.questions.get(question.id)).toMatchObject({ question: question.question });
    expect((await db.installedPacks.get(packId))?.version).toBe(1);
  });

  it('serializes competing same-version imports and preserves existing progress', async () => {
    const { text } = await portable();
    await db.meta.put({ key: 'unrelated', value: true });
    const results = await Promise.all([importPackFile(text), importPackFile(text)]);
    expect(results.map(({ status }) => status).sort()).toEqual(['installed', 'up-to-date']);
    expect(await db.questions.where('packId').equals(packId).count()).toBe(1);
    expect(await db.meta.get('unrelated')).toEqual({ key: 'unrelated', value: true });
  });
});
