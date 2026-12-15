import { sha256 } from '../lib/sha256.mjs';
import { validateVerbalSteps, validateWorkedSolution } from '../data/workedSolution.mjs';
import { validateQuestionDiagram } from '../lib/sanitizeSvg.mjs';
import { ALL_CURRICULUM_NODES, CURRICULUM_GRADES, getCurriculumNode } from '../data/curriculum';
import type { InstalledPackRecord, PackCatalog, PackManifest, PortablePackMeta, QuestionPackMeta } from '../data/packSchema';
import { normalizeQuestionSource } from '../data/questionSource.mjs';
import type { Question } from '../data/schema';
import { resolvePackUrl } from '../platform/native';
import { db, type KankorDB } from './db';

export const PACK_CHUNK_SIZE = 500;
export const HAS_LOCAL_PACK_PAYLOADS = !import.meta.env.KANKOR_SLIM_PACKS;
const REMOTE_TIMEOUT_MS = 8_000;
const MANIFEST_PATH = 'packs/manifest.json';

type PackErrorCode = 'integrity' | 'invalid-file' | 'invalid-schema' | 'unavailable' | 'conflict';

export class PackError extends Error {
  constructor(readonly code: PackErrorCode, message: string) {
    super(message);
  }
}

type PackEnvironment = 'dev' | 'prod';
interface InstallOptions {
  env?: PackEnvironment;
  database?: KankorDB;
  onProgress?: (written: number, total: number) => void;
}

const canonicalSubjects = new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject));
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isInteger = (value: unknown, minimum: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
const isPackId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);

const isHash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value.slice(0, 19));
}

// Pack URLs are app-relative so the same manifest works under /Kankor/ and on Android.
function isPackUrl(value: unknown): value is string {
  return typeof value === 'string' && /^\/?packs\/(?:[\w-]+\/)*[\w-]+\.json$/.test(value);
}

function hasPackFields(value: Record<string, unknown>): boolean {
  return isPackId(value.id) && hasText(value.subject) && hasText(value.titleDari) && hasText(value.titlePashto) &&
    isInteger(value.version, 1) && isInteger(value.questionCount, 0) &&
    isInteger(value.verifiedCount, 0) && typeof value.questionCount === 'number' && value.verifiedCount <= value.questionCount &&
    (value.shardIndex === undefined || isInteger(value.shardIndex, 1));
}

function validGradeCounts(counts: unknown, total: unknown): boolean {
  if (counts === undefined) return true;
  if (!isRecord(counts) || Object.keys(counts).length !== CURRICULUM_GRADES.length) return false;
  let sum = 0;
  for (const grade of CURRICULUM_GRADES) {
    const count = counts[grade];
    if (!isInteger(count, 0)) return false;
    sum += count;
  }
  return sum === total;
}

function isPackMeta(value: unknown): value is QuestionPackMeta {
  return isRecord(value) && hasPackFields(value) && typeof value.subject === 'string' &&
    validGradeCounts(value.gradeCounts, value.verifiedCount) &&
    isInteger(value.sizeBytes, 0) && isPackUrl(value.url) && typeof value.bundled === 'boolean' &&
    ((value.sha256 === undefined && value.byteSize === undefined) ||
      (isHash(value.sha256) && isInteger(value.byteSize, 1) && value.sizeBytes === value.byteSize)) &&
    ((value.id === 'core' && value.subject === 'core' && value.bundled) ||
      (value.id !== 'core' && canonicalSubjects.has(value.subject)));
}

function isPortablePackMeta(value: unknown): value is PortablePackMeta {
  return isRecord(value) && hasPackFields(value) && value.id !== 'core' && value.kind === 'subject' &&
    typeof value.subject === 'string' && canonicalSubjects.has(value.subject);
}

function isManifest(value: unknown, allowLegacy: boolean): value is PackManifest {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isIsoTimestamp(value.generatedAt) ||
      !Array.isArray(value.packs)) return false;

  const ids = new Set<string>();
  for (const meta of value.packs) {
    if (!isPackMeta(meta) || (!allowLegacy && !meta.sha256) || ids.has(meta.id)) return false;
    ids.add(meta.id);
  }
  return true;
}

function validateQuestions(meta: Pick<QuestionPackMeta, 'id' | 'subject'>, questions: readonly Question[], env: PackEnvironment): Question[] {
  const result: Question[] = [];
  const ids = new Set<string>();
  for (const [index, question] of questions.entries()) {
    const node = question && getCurriculumNode(question.curriculum_node_id);
    if (!question || !hasText(question.id) || /[\s\p{C}]/u.test(question.id) || ids.has(question.id) ||
        question.subject !== meta.subject || node?.subject !== question.subject || node.title !== question.topic ||
        !hasText(question.question) || !hasText(question.difficulty) || !hasText(question.explanation) ||
        !hasText(question.chapter_ref) || !hasText(question.language) || !hasText(question.source) ||
        (question.verified !== undefined && typeof question.verified !== 'boolean') ||
        !Array.isArray(question.options) || question.options.length !== 4 ||
        !Array.from(question.options).every((option) => option && hasText(option.text) &&
          typeof option.correct === 'boolean' && hasText(option.correct ? option.why_correct : option.why_wrong) &&
          (option.why_correct === undefined || typeof option.why_correct === 'string') &&
          (option.why_wrong === undefined || typeof option.why_wrong === 'string')) ||
        question.options.filter(({ correct }) => correct).length !== 1) {
      throw new PackError('invalid-schema', `Invalid or duplicate question at row ${index + 1} in pack ${meta.id}.`);
    }

    const secondary = question.secondary_node_ids;
    if (secondary !== undefined && (!Array.isArray(secondary) ||
        !Array.from(secondary).every((id) => getCurriculumNode(id) && id !== question.curriculum_node_id) ||
        new Set(secondary).size !== secondary.length)) {
      throw new PackError('invalid-schema', `Invalid secondary curriculum links at row ${index + 1} in pack ${meta.id}.`);
    }
    const { source_type, form_id, form_title, exam_year, exam_province, exam_round, form_question_number, ...content } = question;
    const { metadata, errors } = normalizeQuestionSource({
      source_type, form_id, form_title, exam_year, exam_province, exam_round, form_question_number,
    });
    if (errors.length) throw new PackError('invalid-schema', `Invalid question source at row ${index + 1} in pack ${meta.id}: ${errors.join('، ')}`);
    if (validateWorkedSolution(question.worked_solution, question.options).length || validateVerbalSteps(question).length) {
      throw new PackError('invalid-schema', 'Invalid worked solution at question ' + question.id);
    }
    const diagramErrors = validateQuestionDiagram(question.diagram);
    if (diagramErrors.length) throw new PackError('invalid-schema', `Invalid question diagram at row ${index + 1} in pack ${meta.id}: ${diagramErrors.join('، ')}`);
    ids.add(question.id);
    if (env !== 'prod' || question.verified !== false) {
      result.push({ ...content, ...metadata, verified: question.verified ?? true, packId: meta.id });
    }
  }
  return result;
}

export function getInstalledPacks(database = db): Promise<InstalledPackRecord[]> {
  return database.installedPacks.toArray();
}

/** Called inside the owner transaction, after deleting only that pack's rows. */
export async function writePackQuestions(
  database: KankorDB,
  questions: readonly Question[],
  onProgress?: InstallOptions['onProgress'],
): Promise<void> {
  for (let offset = 0; offset < questions.length; offset += PACK_CHUNK_SIZE) {
    const chunk = questions.slice(offset, offset + PACK_CHUNK_SIZE);
    const collision = await database.questions.where('id').anyOf(chunk.map(({ id }) => id)).first();
    if (collision) throw new PackError('conflict', `Question ${collision.id} already belongs to another pack.`);
    await database.questions.bulkPut(chunk);
    onProgress?.(offset + chunk.length, questions.length);
  }
}

export type PackInstallResult = {
  status: 'installed' | 'updated' | 'up-to-date' | 'older-version';
  record: InstalledPackRecord;
};

type InstallMeta = Pick<QuestionPackMeta, 'id' | 'subject' | 'version' | 'bundled' | 'titleDari' | 'titlePashto' | 'shardIndex' | 'gradeCounts'>;

async function replacePack(
  meta: InstallMeta,
  rawQuestions: readonly Question[],
  { env = import.meta.env.DEV ? 'dev' : 'prod', database = db, onProgress }: InstallOptions,
  force: boolean,
): Promise<PackInstallResult> {
  const questions = validateQuestions(meta, rawQuestions, env);
  if (meta.gradeCounts) {
    const counts = { 10: 0, 11: 0, 12: 0 };
    for (const question of questions) {
      if (question.verified) counts[getCurriculumNode(question.curriculum_node_id)!.grade]++;
    }
    for (const grade of CURRICULUM_GRADES) {
      if (counts[grade] !== meta.gradeCounts[grade]) {
        throw new PackError('invalid-schema', 'Downloaded questions do not match the advertised grades.');
      }
    }
  }
  return database.transaction('rw', database.questions, database.installedPacks, async () => {
    const current = await database.installedPacks.get(meta.id);
    if (current && current.subject !== meta.subject) {
      throw new PackError('conflict', 'Pack subject differs from the installed pack.');
    }
    if (current && !force && current.version >= meta.version) {
      return { status: current.version === meta.version ? 'up-to-date' : 'older-version', record: current };
    }
    const record: InstalledPackRecord = {
      packId: meta.id,
      subject: meta.subject,
      version: meta.version,
      questionCount: questions.length,
      installedAt: Date.now(),
      bundled: meta.bundled,
      titleDari: meta.titleDari,
      titlePashto: meta.titlePashto,
      ...(meta.shardIndex === undefined ? {} : { shardIndex: meta.shardIndex }),
    };
    await database.questions.where('packId').equals(meta.id).delete();
    await writePackQuestions(database, questions, onProgress);
    await database.installedPacks.put(record);
    return { status: current ? 'updated' : 'installed', record };
  });
}

// Internal caller already owns the payload. Remote and portable paths verify their inputs first.
export async function installQuestionPack(
  meta: QuestionPackMeta,
  rawQuestions: readonly Question[],
  options: InstallOptions = {},
): Promise<InstalledPackRecord> {
  if (!isPackMeta(meta) || meta.id === 'core') throw new PackError('invalid-schema', 'Invalid question pack metadata.');
  if (!Array.isArray(rawQuestions)) throw new PackError('invalid-schema', 'Question pack must contain an array of questions.');
  return (await replacePack(meta, rawQuestions, options, true)).record;
}

export async function removeQuestionPack(packId: string, database = db): Promise<number> {
  if (packId === 'core') throw new Error('The core question pack cannot be removed.');
  return database.transaction('rw', database.questions, database.installedPacks, async () => {
    const removed = await database.questions.where('packId').equals(packId).delete();
    await database.installedPacks.delete(packId);
    return removed;
  });
}

function remoteBase(): URL | undefined {
  const raw = import.meta.env.VITE_PACKS_BASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const base = new URL(raw);
    if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return;
    base.pathname = base.pathname.replace(/\/+$/, '') + '/';
    return base;
  } catch {
    return undefined;
  }
}

async function remoteBytes(path: string): Promise<Uint8Array | undefined> {
  const base = remoteBase();
  if (!base || globalThis.navigator?.onLine === false) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
  try {
    const relative = path.replace(/^\/?packs\//, '');
    const response = await fetch(new URL(relative, base).href, {
      cache: 'no-cache', credentials: 'omit', signal: controller.signal,
    });
    if (response.ok) return new Uint8Array(await response.arrayBuffer());
  } catch {
    // Network errors and timeouts allow the local copy to be tried.
  } finally {
    clearTimeout(timeout);
  }
}

async function localBytes(path: string) {
  try {
    const response = await fetch(path, { cache: 'no-cache' });
    if (response.ok) return new Uint8Array(await response.arrayBuffer());
  } catch {
    // Local fetch can fail in a slim APK or an offline web session.
  }
  throw new PackError('unavailable', 'Local question pack request failed.');
}

function decodeJson(bytes: Uint8Array, message: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new PackError('invalid-schema', message);
  }
}

export async function fetchPackManifest(
  manifestUrl?: string,
  { allowLegacy = false }: { allowLegacy?: boolean } = {},
): Promise<PackCatalog> {
  const remote = manifestUrl === undefined ? await remoteBytes(MANIFEST_PATH) : undefined;
  const bytes = remote ?? await localBytes(manifestUrl ?? resolvePackUrl(MANIFEST_PATH));
  const value = decodeJson(bytes, 'Invalid question pack manifest.');
  if (!isManifest(value, allowLegacy && !remote)) throw new PackError('invalid-schema', 'Invalid question pack manifest.');
  return { ...value, source: remote ? 'remote' : 'local' };
}

export async function fetchAndInstallPack(
  meta: QuestionPackMeta,
  options: InstallOptions & { source?: PackCatalog['source']; allowLegacy?: boolean } = {},
): Promise<InstalledPackRecord> {
  if (!isPackMeta(meta) || meta.id === 'core') throw new PackError('invalid-schema', 'Invalid downloadable question pack metadata.');
  const remote = options.source === 'local' ? undefined : await remoteBytes(meta.url);
  if (!meta.sha256 && (remote || !options.allowLegacy)) {
    throw new PackError('integrity', 'Question pack has no SHA-256 checksum.');
  }
  const bytes = remote ?? await localBytes(resolvePackUrl(meta.url));
  if (meta.sha256 && (bytes.byteLength !== meta.byteSize || await sha256(bytes) !== meta.sha256)) {
    throw new PackError('integrity', 'Question pack integrity check failed.');
  }
  const questions = decodeJson(bytes, 'Invalid downloaded question pack.');
  if (!Array.isArray(questions) || questions.length !== meta.questionCount) {
    throw new PackError('invalid-schema', 'Downloaded question pack does not match its manifest.');
  }
  return (await replacePack(meta, questions, options, false)).record;
}

// Canonical JSON recursively orders object keys and preserves array order.
function canonicalQuestions(questions: readonly unknown[]): string {
  return JSON.stringify(questions, (_, value: unknown) => isRecord(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value);
}

export async function exportInstalledPack(packId: string, database = db) {
  if (!isPackId(packId) || packId === 'core') throw new PackError('invalid-schema', 'Only subject packs can be exported.');
  const { record, rows } = await database.transaction('r', database.installedPacks, database.questions, async () => ({
    record: await database.installedPacks.get(packId),
    rows: await database.questions.where('packId').equals(packId).toArray(),
  }));
  if (!record || rows.length !== record.questionCount) throw new PackError('unavailable', 'Installed pack is unavailable.');
  const questions = rows.map(({ packId: _owner, ...question }) => question);
  const pack: PortablePackMeta = {
    id: packId,
    subject: record.subject,
    titleDari: record.titleDari ?? record.subject,
    titlePashto: record.titlePashto ?? record.subject,
    kind: 'subject',
    version: record.version,
    questionCount: questions.length,
    verifiedCount: questions.filter(({ verified }) => verified === true).length,
    ...(record.shardIndex === undefined ? {} : { shardIndex: record.shardIndex }),
  };
  const checksum = await sha256(canonicalQuestions(questions));
  return {
    filename: `${packId}-v${record.version}.kankorpack`,
    text: JSON.stringify({ format: 'kankor-pack', formatVersion: 1, exportedAt: new Date().toISOString(),
      pack, sha256: checksum, questions }),
  };
}

export async function importPackFile(
  rawText: string,
  { force = false, ...options }: InstallOptions & { force?: boolean } = {},
): Promise<PackInstallResult> {
  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new PackError('invalid-file', 'Unreadable portable pack.');
  }
  if (!isRecord(payload) || payload.format !== 'kankor-pack' || payload.formatVersion !== 1 ||
      !isIsoTimestamp(payload.exportedAt) || !isPortablePackMeta(payload.pack) ||
      !isHash(payload.sha256) || !Array.isArray(payload.questions) || payload.questions.length !== payload.pack.questionCount) {
    throw new PackError('invalid-schema', 'Invalid portable pack metadata.');
  }
  let canonical: string;
  try {
    canonical = canonicalQuestions(payload.questions);
  } catch {
    throw new PackError('invalid-schema', 'Invalid portable pack questions.');
  }
  if (await sha256(canonical) !== payload.sha256) throw new PackError('integrity', 'Portable pack checksum mismatch.');
  if (payload.questions.filter((question) => isRecord(question) && question.verified === true).length !== payload.pack.verifiedCount) {
    throw new PackError('invalid-schema', 'Portable pack verified count does not match its questions.');
  }
  return replacePack({ ...payload.pack, bundled: false }, payload.questions, options, force);
}
