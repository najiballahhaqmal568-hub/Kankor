import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, truncateSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleepDefault } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-2.5-flash';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export const factoryDigest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function geminiConfig(pass, { env = process.env, envFile = '.env.local', model, dryRun = false } = {}) {
  const local = envFile && existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const settings = { ...local, ...env };
  const apiKey = settings.GEMINI_API_KEY?.trim();
  if (!apiKey && !dryRun) throw new Error('GEMINI_API_KEY is missing. Set it in your shell or .env.local, or use --dry-run.');
  const chosen = (model ?? settings[`GEMINI_PASS${pass}_MODEL`] ?? DEFAULT_MODEL).trim().replace(/^models\//, '');
  if (!/^[\w.-]+$/.test(chosen)) throw new Error('Invalid Gemini model name.');
  try {
    const base = new URL(settings.GEMINI_API_BASE_URL?.trim() || DEFAULT_BASE);
    if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new Error();
    return { apiKey, model: chosen, baseUrl: base.href.replace(/\/+$/, '') };
  } catch {
    throw new Error('GEMINI_API_BASE_URL must be an HTTP(S) API base URL without credentials, query, or fragment.');
  }
}

export function geminiRequest(parts) {
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', candidateCount: 1 },
  };
}

export function decodeGeminiResponse(response) {
  const candidates = response?.candidates;
  if (!Array.isArray(candidates) || candidates.length !== 1) throw new Error('Gemini did not return one candidate.');
  const [candidate] = candidates;
  if (candidate?.finishReason && candidate.finishReason !== 'STOP') throw new Error('Gemini candidate was blocked or incomplete.');
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts) ? parts.filter((part) => !part?.thought && typeof part?.text === 'string').map(({ text }) => text).join('') : '';
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Gemini candidate is not valid JSON.');
  }
}

function tokens(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function readCheckpoint(file, signature, resume) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (!resume || !existsSync(file)) {
    try {
      appendFileSync(file, JSON.stringify({ schemaVersion: 1, signature }) + '\n', { flag: 'wx', mode: 0o600 });
      return new Map();
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('Checkpoint already exists. Use --resume or choose a new output file.');
      throw error;
    }
  }

  const bytes = readFileSync(file);
  const end = bytes.lastIndexOf(10) + 1;
  let rows;
  try {
    rows = bytes.subarray(0, end).toString('utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  } catch {
    throw new Error('Checkpoint is invalid.');
  }
  const header = rows.shift();
  if (header?.schemaVersion !== 1 || header.signature !== signature) {
    throw new Error('Checkpoint belongs to different inputs, model, or endpoint. Choose a new output file.');
  }
  const completed = new Map();
  for (const row of rows) {
    if (typeof row?.id !== 'string' || !Object.hasOwn(row, 'value') || completed.has(row.id)) {
      throw new Error('Invalid or duplicate checkpoint item.');
    }
    completed.set(row.id, row);
  }
  // An interrupted append can leave a partial final JSONL record.
  if (end < bytes.length) truncateSync(file, end);
  return completed;
}

function retryAfterMs(value, now) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  return Math.max(0, Date.parse(value) - now()) || 0;
}

async function request(config, body, { fetchImpl, timeoutMs, now }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetchImpl(`${config.baseUrl}/models/${config.model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
    } catch {
      return { retry: true, message: 'Gemini network request failed or timed out.' };
    }
    if (!response.ok) return {
      retry: RETRYABLE.has(response.status),
      wait: retryAfterMs(response.headers.get('retry-after'), now),
      message: `Gemini HTTP ${response.status}.${[401, 403].includes(response.status) ? ' Check GEMINI_API_KEY and model access.' : ''}`,
    };

    try {
      return { response: await response.json() };
    } catch (error) {
      if (error instanceof SyntaxError) return { retry: false, message: 'Gemini returned invalid response JSON.' };
      return { retry: true, message: 'Gemini response failed or timed out.' };
    }
  } finally {
    clearTimeout(timeout);
  }
}

/** Run independent requests. Callers project and validate model output before checkpointing. */
export async function runGeminiItems({
  items, config, validate, checkpointFile, resume = false, dryRun = false, concurrency = 2,
  delayMs = 250, maxRetries = 3, timeoutMs = 90_000, fetchImpl = globalThis.fetch,
  now = Date.now, sleep = sleepDefault, random = Math.random,
}) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || !Number.isSafeInteger(delayMs) || delayMs < 0 ||
      !Number.isSafeInteger(maxRetries) || maxRetries < 0 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error('Invalid concurrency, delay, retry, or timeout settings.');
  }
  const count = items.length;
  const ids = new Set(items.map(({ id }) => id));
  if (ids.size !== count) throw new Error('Request IDs must be unique.');
  const stats = { total: count, succeeded: 0, failed: 0, resumed: 0, retries: 0, inputTokens: 0, outputTokens: 0, elapsedMs: 0 };
  if (dryRun) return { items: [], failures: [], stats, dryRun };
  if (!config.apiKey) throw new Error('GEMINI_API_KEY is missing. Set it in your shell or .env.local.');
  const start = now();
  const signature = factoryDigest([config.model, config.baseUrl, items.map(({ id, request }) => [id, factoryDigest(request)])]);
  const completed = readCheckpoint(checkpointFile, signature, resume);
  for (const id of completed.keys()) if (!ids.has(id)) throw new Error('Checkpoint contains an unknown question ID.');
  const result = Array(count);
  const failures = Array(count);
  let cursor = 0;
  let pendingStart = Promise.resolve();
  let nextStart = start;

  function pace() {
    pendingStart = pendingStart.then(async () => {
      const remaining = nextStart - now();
      if (remaining > 0) await sleep(remaining);
      nextStart = now() + delayMs;
    });
    return pendingStart;
  }

  async function solve(item) {
    for (let attempt = 0; ; attempt++) {
      await pace();
      const reply = await request(config, item.request, { fetchImpl, timeoutMs, now });
      if (reply.response !== undefined) {
        const value = validate(decodeGeminiResponse(reply.response), item.id);
        const usage = reply.response?.usageMetadata;
        return { id: item.id, value, inputTokens: tokens(usage?.promptTokenCount), outputTokens: tokens(usage?.candidatesTokenCount) };
      }
      if (!reply.retry || attempt === maxRetries) throw new Error(reply.message);
      stats.retries++;
      const backoff = Math.min(8000, 500 * (2 ** attempt)) + Math.floor(random() * 250);
      await sleep(Math.max(backoff, reply.wait ?? 0));
    }
  }

  async function worker() {
    while (cursor < count) {
      const index = cursor++;
      const item = items[index];
      const saved = completed.get(item.id);
      if (saved) {
        validate(saved.value, item.id);
        result[index] = saved;
        stats.resumed++;
        continue;
      }
      let row;
      try {
        row = await solve(item);
      } catch (error) {
        failures[index] = { id: item.id, message: error.message };
        continue;
      }
      appendFileSync(checkpointFile, JSON.stringify(row) + '\n', { mode: 0o600 });
      result[index] = row;
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
  const finished = result.filter(Boolean);
  const failed = failures.filter(Boolean);
  stats.succeeded = finished.length;
  stats.failed = failed.length;
  stats.inputTokens = finished.reduce((sum, row) => sum + tokens(row.inputTokens), 0);
  stats.outputTokens = finished.reduce((sum, row) => sum + tokens(row.outputTokens), 0);
  stats.elapsedMs = Math.max(0, now() - start);
  return { items: finished.map(({ value }) => value), failures: failed, stats, dryRun };
}
