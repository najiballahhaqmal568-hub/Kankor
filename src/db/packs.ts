import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import type { InstalledPackRecord, PackManifest, QuestionPackMeta } from '../data/packSchema';
import { normalizeQuestionSource } from '../data/questionSource.mjs';
import type { Question } from '../data/schema';
import { resolvePackUrl } from '../platform/native';
import { db, type KankorDB } from './db';

export const PACK_CHUNK_SIZE = 500;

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

// Pack URLs are paths relative to the app, including when hosted under /Kankor/.
function isPackUrl(value: unknown): value is string {
  return typeof value === 'string' && /^\/?(?:[\w-]+\/)*[\w-]+\.json$/.test(value);
}

function isPackMeta(value: unknown): value is QuestionPackMeta {
  return isRecord(value) && isPackId(value.id) && typeof value.subject === 'string' &&
    (canonicalSubjects.has(value.subject) || value.subject === 'core') &&
    hasText(value.titleDari) && hasText(value.titlePashto) &&
    isInteger(value.version, 1) && isInteger(value.questionCount, 0) &&
    isInteger(value.verifiedCount, 0) && value.verifiedCount <= value.questionCount &&
    isInteger(value.sizeBytes, 0) && isPackUrl(value.url) && typeof value.bundled === 'boolean' &&
    ((value.id === 'core' && value.subject === 'core' && value.bundled) ||
      (value.id !== 'core' && value.subject !== 'core')) &&
    (value.shardIndex === undefined || isInteger(value.shardIndex, 1));
}

function isManifest(value: unknown): value is PackManifest {
  if (!isRecord(value) || value.schemaVersion !== 1 || typeof value.generatedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value.generatedAt) ||
      !Number.isFinite(Date.parse(value.generatedAt)) ||
      !new Date(value.generatedAt).toISOString().startsWith(value.generatedAt.slice(0, 19)) ||
      !Array.isArray(value.packs)) return false;

  const ids = new Set<string>();
  for (const meta of value.packs) {
    if (!isPackMeta(meta) || ids.has(meta.id)) return false;
    ids.add(meta.id);
  }
  return true;
}

function validateQuestions(meta: QuestionPackMeta, questions: readonly Question[], env: PackEnvironment): Question[] {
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
          typeof option.correct === 'boolean' && hasText(option.correct ? option.why_correct : option.why_wrong)) ||
        question.options.filter(({ correct }) => correct).length !== 1) {
      throw new Error(`Invalid or duplicate question at row ${index + 1} in pack ${meta.id}.`);
    }

    const secondary = question.secondary_node_ids;
    if (secondary !== undefined && (!Array.isArray(secondary) ||
        !Array.from(secondary).every((id) => getCurriculumNode(id) && id !== question.curriculum_node_id) ||
        new Set(secondary).size !== secondary.length)) {
      throw new Error(`Invalid secondary curriculum links at row ${index + 1} in pack ${meta.id}.`);
    }
    const { source_type, form_id, form_title, exam_year, exam_province, exam_round, form_question_number, ...content } = question;
    const { metadata, errors } = normalizeQuestionSource({
      source_type, form_id, form_title, exam_year, exam_province, exam_round, form_question_number,
    });
    if (errors.length) throw new Error(`Invalid question source at row ${index + 1} in pack ${meta.id}: ${errors.join('، ')}`);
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
    if (collision) throw new Error(`Question ${collision.id} already belongs to another pack.`);
    await database.questions.bulkPut(chunk);
    onProgress?.(offset + chunk.length, questions.length);
  }
}

export async function installQuestionPack(
  meta: QuestionPackMeta,
  rawQuestions: readonly Question[],
  { env = import.meta.env.DEV ? 'dev' : 'prod', database = db, onProgress }: InstallOptions = {},
): Promise<InstalledPackRecord> {
  if (!isPackMeta(meta)) throw new Error('Invalid question pack metadata.');
  if (meta.id === 'core') throw new Error('The core pack can only be installed by the bundled bank seeder.');
  if (!Array.isArray(rawQuestions)) throw new Error('Question pack must contain an array of questions.');

  const questions = validateQuestions(meta, rawQuestions, env);
  const record: InstalledPackRecord = {
    packId: meta.id,
    subject: meta.subject,
    version: meta.version,
    questionCount: questions.length,
    installedAt: Date.now(),
    bundled: meta.bundled,
  };
  return database.transaction('rw', database.questions, database.installedPacks, async () => {
    await database.questions.where('packId').equals(meta.id).delete();
    await writePackQuestions(database, questions, onProgress);
    await database.installedPacks.put(record);
    return record;
  });
}

export async function removeQuestionPack(packId: string, database = db): Promise<number> {
  if (packId === 'core') throw new Error('The core question pack cannot be removed.');
  return database.transaction('rw', database.questions, database.installedPacks, async () => {
    const removed = await database.questions.where('packId').equals(packId).delete();
    await database.installedPacks.delete(packId);
    return removed;
  });
}

export async function fetchPackManifest(
  manifestUrl = resolvePackUrl('packs/manifest.json'),
): Promise<PackManifest> {
  const response = await fetch(manifestUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Question pack manifest request failed (${response.status}).`);
  const value: unknown = await response.json();
  if (!isManifest(value)) throw new Error('Invalid question pack manifest.');
  return value;
}

export async function fetchAndInstallPack(
  meta: QuestionPackMeta,
  options?: Pick<InstallOptions, 'onProgress'>,
): Promise<InstalledPackRecord> {
  if (!isPackMeta(meta) || meta.id === 'core') throw new Error('Invalid downloadable question pack metadata.');
  const response = await fetch(resolvePackUrl(meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Question pack download failed (${response.status}).`);
  const questions: unknown = await response.json();
  if (!Array.isArray(questions) || questions.length !== meta.questionCount) {
    throw new Error('Downloaded question pack does not match its manifest.');
  }
  return installQuestionPack(meta, questions, options);
}
