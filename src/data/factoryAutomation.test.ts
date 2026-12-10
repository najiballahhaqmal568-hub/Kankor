import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { geminiConfig, geminiRequest, runGeminiItems } from '../../scripts/factory-gemini.mjs';
import { evaluateConsensus, publishAutoVerifiedToPack, runStage3FactoryCommand } from '../../scripts/factory-pipeline.mjs';
import type { Pass1Record, Pass2BlindRecord } from './factorySchema';
import { getCurriculumNode } from './curriculum';

const node = getCurriculumNode('math-10-logic')!;
const quote = 'در گزارهٔ شرطی، مقدم شرط و تالی نتیجهٔ آن است.';
const textbook = `صفحهٔ چاپی ۲۸\n${quote}\n`;
const explanation = 'نشان مخفی توضیح پاسخ در پاس اول';
const candidate: Pass1Record = {
  id: 'stage3-logic-1', subject: node.subject, topic: node.title, curriculum_node_id: node.id,
  question: 'بخش نتیجه در یک گزارهٔ شرطی چه نام دارد؟',
  options: [
    { text: 'مقدم', correct: false, why_wrong: 'این بخش شرط گزاره است.' },
    { text: 'تالی', correct: true, why_correct: explanation },
    { text: 'نقیض مقدم', correct: false, why_wrong: 'این نفی شرط گزاره است.' },
    { text: 'عکس گزاره', correct: false, why_wrong: 'این ساختار جای مقدم و تالی را عوض می‌کند.' },
  ],
  explanation, difficulty: 'متوسط', language: 'dari', source: 'معارف افغانستان', chapter_ref: '',
  textbook_grade: 10, textbook_quote: quote, textbook_page: '۲۸', pass1_confidence: 'high', form_key_index: 1,
  math_check_steps: 'جزئیات محرمانهٔ پاس اول',
};
const key = 'fixture-api-key';
const deps = { env: { GEMINI_API_KEY: key }, envFile: false as const, now: () => 1_800_000_000_000 };
const audit = (id: string, selected = 1): Pass2BlindRecord => ({
  id, selected_index: selected, confidence: 'high', textbook_quote: quote, textbook_page: '۲۸',
  reasoning_short: 'تالی نتیجهٔ شرط است.', ambiguous_or_flawed: false,
});
const gemini = (value: unknown) => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }],
  usageMetadata: { promptTokenCount: 19, candidatesTokenCount: 7 } });
const response = (value: unknown) => Response.json(gemini(value));
let dir: string;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'kankor-stage3-test-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fixture(rows: Pass1Record[] = [candidate]) {
  const first = join(dir, 'pass1.json');
  const book = join(dir, 'textbook.txt');
  const out = join(dir, 'pass2.json');
  writeFileSync(first, JSON.stringify(rows));
  writeFileSync(book, textbook);
  return { first, book, out, args: ['--pass1', first, '--textbook', book, '--out', out, '--delay-ms', '0'] };
}

describe('Gemini requests and checkpoints', () => {
  it('backs off on 429 and 503, honors Retry-After, and records usage', async () => {
    let now = 0;
    const sleep = vi.fn(async (ms: number) => { now += ms; });
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(response({ id: 'item' }));
    const result = await runGeminiItems({
      items: [{ id: 'item', request: geminiRequest([{ text: 'question' }]) }],
      config: geminiConfig(1, deps), checkpointFile: join(dir, 'runner.jsonl'),
      validate: (value) => value, fetchImpl, now: () => now, sleep, random: () => 0.4,
    });
    expect(sleep.mock.calls).toEqual([[1000], [1100]]);
    expect(result.stats).toEqual({ total: 1, succeeded: 1, failed: 0, resumed: 0, retries: 2,
      elapsedMs: 2100, inputTokens: 19, outputTokens: 7 });
    expect(fetchImpl.mock.calls[0][1]?.headers).toMatchObject({ 'x-goog-api-key': key });
    expect(String(fetchImpl.mock.calls[0][0])).not.toContain(key);
  });

  it('requires a key in live mode and leaves dry-run free of requests and files', async () => {
    const { args, out } = fixture();
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(runStage3FactoryCommand('solve-blind', args, { env: {}, envFile: false, fetchImpl }))
      .rejects.toThrow('GEMINI_API_KEY');
    await expect(runStage3FactoryCommand('solve-blind', [...args, '--dry-run'], { env: {}, envFile: false, fetchImpl }))
      .resolves.toMatchObject({ dryRun: true, total: 1 });
    expect(fetchImpl).not.toHaveBeenCalled();
    for (const file of [out, `${out}.checkpoint.jsonl`, `${out}.run.json`]) expect(existsSync(file)).toBe(false);
  });

  it('sends only blind question fields and an independent textbook in each Pass 2 request', async () => {
    const { args, out } = fixture();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response([audit(candidate.id)]));
    await runStage3FactoryCommand('solve-blind', [...args, '--model', 'different-model'], { ...deps, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    const request = JSON.parse(String(init?.body));
    expect(String(url)).toContain('/different-model:generateContent');
    expect(request.generationConfig).toMatchObject({ responseMimeType: 'application/json' });
    expect(request.contents).toHaveLength(1);
    const parts = request.contents[0].parts;
    expect(parts).toHaveLength(2);
    expect(JSON.parse(parts[0].text.slice(parts[0].text.indexOf('[\n')))).toEqual([
      { id: candidate.id, question: candidate.question, subject: candidate.subject, options: candidate.options.map(({ text }) => text) },
    ]);
    expect(parts[1].text).toContain(textbook);
    for (const marker of ['correctIndex', 'form_key_index', 'why_correct', 'why_wrong', 'math_check_steps', explanation, candidate.math_check_steps!]) {
      expect(String(init?.body)).not.toContain(marker);
    }
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([audit(candidate.id)]);
  });

  it('resumes halfway, discards a torn record and never refetches completed IDs', async () => {
    const second = { ...candidate, id: 'second-question' };
    const { args, out } = fixture([candidate, second]);
    const sequential = [...args, '--concurrency', '1'];
    const firstFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(response(audit(candidate.id)))
      .mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(runStage3FactoryCommand('solve-blind', sequential, { ...deps, fetchImpl: firstFetch, maxRetries: 0 }))
      .rejects.toThrow('retry with --resume');
    expect(existsSync(out)).toBe(false);
    appendFileSync(`${out}.checkpoint.jsonl`, '{"id":"second-question"');
    const resumed = vi.fn<typeof fetch>().mockResolvedValueOnce(response(audit(second.id)));
    await expect(runStage3FactoryCommand('solve-blind', [...sequential, '--resume'], { ...deps, fetchImpl: resumed }))
      .resolves.toMatchObject({ total: 2, succeeded: 2, resumed: 1, failed: 0, retries: 0 });
    expect(resumed).toHaveBeenCalledOnce();
    expect(String(resumed.mock.calls[0][1]?.body)).not.toContain(candidate.id);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([audit(candidate.id), audit(second.id)]);
    expect(JSON.parse(readFileSync(`${out}.run.json`, 'utf8'))).toMatchObject({ inputTokens: 38, outputTokens: 14 });
    await expect(runStage3FactoryCommand('solve-blind', [...sequential, '--resume', '--model', 'other-model'], { ...deps, fetchImpl: resumed }))
      .rejects.toThrow('different inputs');
  });

  it('does not trust unfounded high confidence and rejects non-JSON candidates', async () => {
    const { first, out } = fixture();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(audit(candidate.id)));
    await runStage3FactoryCommand('solve-blind', ['--pass1', first, '--out', out], { ...deps, fetchImpl });
    expect(JSON.parse(readFileSync(out, 'utf8'))[0]).toMatchObject({ confidence: 'low', ambiguous_or_flawed: true });

    const bad = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Here is the JSON: []' }] } }],
    }));
    await expect(runStage3FactoryCommand('solve-blind', ['--pass1', first, '--out', join(dir, 'bad.json')], { ...deps, fetchImpl: bad }))
      .rejects.toThrow('1 request(s) failed');
    expect(bad).toHaveBeenCalledOnce();
  });

  it('uses the given excerpt and canonical mapping to validate Pass 1 output', async () => {
    const { book } = fixture();
    const out = join(dir, 'generated.json');
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({ ...candidate, id: 'gen-001' }));
    await runStage3FactoryCommand('generate', [
      '--source', book, '--subject', node.subject, '--grade', '10', '--node', node.id, '--count', '1',
      '--source-ref', 'کتاب منطق', '--batch-id', 'gen', '--lang', 'dari', '--out', out,
    ], { ...deps, fetchImpl, env: { ...deps.env, GEMINI_PASS1_MODEL: 'writer-model' } });
    expect(fetchImpl.mock.calls[0][0]).toContain('/writer-model:generateContent');
    expect(JSON.parse(readFileSync(out, 'utf8'))[0]).toMatchObject({
      id: 'gen-001', curriculum_node_id: node.id, topic: node.title, source: 'کتاب منطق', pass1_confidence: 'high',
    });
    expect(JSON.parse(readFileSync(out, 'utf8'))[0]).not.toHaveProperty('verified');
  });
});

describe('auto and Batch JSONL orchestration', () => {
  it('passes agreements to canonical publication and leaves disagreement in quarantine', async () => {
    const second = { ...candidate, id: 'divergent-question', question: 'نام دیگر شرط در منطق چیست؟', form_key_index: null };
    const { args } = fixture([candidate, second]);
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response(audit(candidate.id)))
      .mockResolvedValueOnce(response(audit(second.id, 0)));
    const verify = vi.fn((first, blind, options) => evaluateConsensus(first, blind, [], options));
    const publish = vi.fn((report, shard) => {
      expect(shard).toBe(true);
      const additions = publishAutoVerifiedToPack(report, [], []);
      expect(additions.map(({ id }) => id)).toEqual([candidate.id]);
      return { publishedCount: additions.length, skippedDuplicates: 0, totalPackCount: additions.length, shardCount: 1 };
    });
    const outcome = await runStage3FactoryCommand('auto', [...args, '--batch-id', 'fixture-auto', '--publish', '--shard'], {
      ...deps, fetchImpl, verify, publish, readReport: () => undefined,
    });
    expect(outcome.report?.quarantinedItems).toMatchObject([
      { id: second.id, audit: { quarantine_reasons: ['blind_answer_disagreement'] } },
    ]);
    expect(outcome.report?.provenance).toMatchObject({ runner: 'gemini-api', pass2Model: 'gemini-2.5-flash' });
    expect(outcome.publication).toMatchObject({ publishedCount: 1 });
  });

  it('round-trips JSONL through provider keys and restores Pass 1 order without network calls', async () => {
    const second = { ...candidate, id: 'batch-other' };
    const { first, book, out } = fixture([candidate, second]);
    const jsonl = join(dir, 'requests.jsonl');
    const results = join(dir, 'results.jsonl');
    const common = ['--pass1', first, '--textbook', book];
    const fetchImpl = vi.fn<typeof fetch>();
    await runStage3FactoryCommand('batch-export-blind', [...common, '--out', jsonl], { env: {}, envFile: false, fetchImpl });
    const requests = readFileSync(jsonl, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(requests[0].request.generationConfig.responseMimeType).toBe('application/json');
    expect(JSON.stringify(requests)).not.toContain(explanation);
    writeFileSync(results, [1, 0].map((i) => JSON.stringify({
      key: requests[i].key, response: gemini([audit(i === 0 ? candidate.id : second.id)]),
    })).join('\n') + '\n');
    await runStage3FactoryCommand('batch-import-blind', [...common, '--in', results, '--out', out], {
      env: {}, envFile: false, fetchImpl,
    });
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([audit(candidate.id), audit(second.id)]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

it('runs both passes from source with independent models and reuses an existing report on resume', async () => {
  const { book, out } = fixture();
  const args = ['--source', book, '--subject', node.subject, '--grade', '10', '--node', node.id, '--count', '1',
    '--source-ref', 'کتاب منطق', '--batch-id', 'dual', '--out', out, '--delay-ms', '0'];
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ ...candidate, id: 'dual-001' }))
    .mockResolvedValueOnce(response(audit('dual-001')));
  const verify = vi.fn((first, second, options) => evaluateConsensus(first, second, [], options));
  const options = { ...deps, fetchImpl, verify, env: { ...deps.env, GEMINI_PASS1_MODEL: 'writer', GEMINI_PASS2_MODEL: 'auditor' } };
  const initial = await runStage3FactoryCommand('auto', args, { ...options, readReport: () => undefined });
  expect(initial.report?.provenance).toMatchObject({ pass1Model: 'writer', pass2Model: 'auditor' });
  expect(initial.report?.summary.autoVerified).toBe(1);
  expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
    expect.stringContaining('/writer:generateContent'), expect.stringContaining('/auditor:generateContent'),
  ]);
  const resumed = await runStage3FactoryCommand('auto', [...args, '--resume'], { ...options, readReport: () => initial.report });
  expect(resumed.report).toEqual(initial.report);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(verify).toHaveBeenCalledOnce();
});

it('aborts a timed-out request and retries without using the network', async () => {
  vi.useFakeTimers();
  try {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })).mockResolvedValueOnce(response({ id: 'timed' }));
    const done = runGeminiItems({
      items: [{ id: 'timed', request: geminiRequest([{ text: 'request timeout' }]) }],
      config: geminiConfig(2, deps), checkpointFile: join(dir, 'timeout.jsonl'),
      validate: (value) => value, fetchImpl, timeoutMs: 100, delayMs: 0, random: () => 0,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    await vi.advanceTimersByTimeAsync(600);
    expect((await done).stats).toMatchObject({ retries: 1, succeeded: 1 });
    expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
