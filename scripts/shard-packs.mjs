#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha256Sync } from '../src/lib/sha256.mjs';
import { createDuplicateIndex, normalizeQuestion, replaceFile } from './merge-batch.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const sourceDir = path.join(root, 'content/packs');
const outputDir = path.join(root, 'public/packs');
const manifestPath = path.join(outputDir, 'manifest.json');
const packNames = new Map([
  ['ریاضیات', ['math', 'ریاضیات', 'ریاضي']],
  ['فزیک', ['physics', 'فزیک', 'فزیک']],
  ['کیمیا', ['chemistry', 'کیمیا', 'کیمیا']],
  ['بیولوژی', ['biology', 'بیولوژی', 'بیولوژي']],
  ['دری', ['dari', 'دری', 'دري']],
  ['پشتو', ['pashto', 'پشتو', 'پښتو']],
  ['انگلیسی', ['english', 'انگلیسی', 'انګلیسي']],
  ['علوم دینی', ['islamic-studies', 'علوم دینی', 'دیني علوم']],
  ['تاریخ', ['history', 'تاریخ', 'تاریخ']],
  ['جغرافیه', ['geography', 'جغرافیه', 'جغرافیه']],
]);
const subjectForSlug = new Map([...packNames].map(([subject, [slug]]) => [slug, subject]));
const serialize = (questions) => JSON.stringify(questions) + '\n';
const gradeByNode = new Map(JSON.parse(readFileSync(path.join(root, 'src/data/curriculum.json'), 'utf8'))
  .nodes.map(node => [node.id, node.grade]));

function verifiedGradeCounts(questions) {
  const counts = { 10: 0, 11: 0, 12: 0 };
  for (const question of questions) {
    if (!question.verified) continue;
    const grade = gradeByNode.get(question.curriculum_node_id);
    if (!Object.hasOwn(counts, grade)) throw new Error('Unknown grade for ' + question.id);
    counts[grade]++;
  }
  return counts;
}

export function getPackSubjectSlug(subject) {
  return packNames.get(subject)?.[0];
}

export function shardQuestionsIntoPacks(subject, questions, { maxPerShard = 1000, version = 1 } = {}) {
  const name = packNames.get(subject);
  if (!name) throw new Error(`Unknown pack subject: ${subject}`);
  if (!Number.isSafeInteger(maxPerShard) || maxPerShard < 1 || !Number.isSafeInteger(version) || version < 1) {
    throw new Error('Pack size and version must be positive integers.');
  }
  const [slug, titleDari, titlePashto] = name;
  const shards = [];
  for (let offset = 0; offset < questions.length; offset += maxPerShard) {
    const shardIndex = shards.length + 1;
    const id = `${slug}-${String(shardIndex).padStart(3, '0')}`;
    const rows = questions.slice(offset, offset + maxPerShard);
    // Integrity covers the exact published UTF-8 bytes, including the final LF.
    const bytes = Buffer.from(serialize(rows), 'utf8');
    shards.push({
      meta: {
        id, subject, titleDari, titlePashto, version, shardIndex,
        questionCount: rows.length,
        verifiedCount: rows.filter(({ verified }) => verified === true).length,
        gradeCounts: verifiedGradeCounts(rows),
        sizeBytes: bytes.length,
        byteSize: bytes.length,
        sha256: sha256Sync(bytes),
        url: `packs/${id}.json`,
        bundled: false,
      },
      questions: rows,
    });
  }
  return shards;
}

function readSource(file, subject, ids, duplicates) {
  const raw = JSON.parse(readFileSync(path.join(sourceDir, file), 'utf8'));
  const rows = Array.isArray(raw) ? raw : raw?.questions;
  if (!Array.isArray(rows)) throw new Error(`${file}: expected an array of questions.`);

  return rows.map((row, index) => {
    const { question, errors } = normalizeQuestion(row);
    const where = `${file} row ${index + 1}`;
    if (!question) throw new Error(`${where}: ${errors.join('، ')}`);
    if (question.subject !== subject) throw new Error(`${where}: question subject must be ${subject}.`);
    if (ids.has(question.id)) throw new Error(`${where}: duplicate question ID ${question.id}.`);
    const duplicate = duplicates.find(question);
    if (duplicate) throw new Error(`${where}: Gate #4 (${duplicate.kind}) conflicts with ${duplicate.existingId}.`);
    ids.add(question.id);
    duplicates.add(question);
    return question;
  });
}

async function main() {
  if (process.argv.length > 2) throw new Error('Usage: node scripts/shard-packs.mjs');
  if (!existsSync(sourceDir)) {
    console.log('No content/packs directory. The published manifest is unchanged.');
    return;
  }

  const core = JSON.parse(readFileSync(path.join(root, 'src/data/bank/questions.json'), 'utf8')).questions;
  const ids = new Set(core.map(({ id }) => id));
  const duplicates = createDuplicateIndex(core);
  const sources = readdirSync(sourceDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('.'))
    .map(({ name }) => name).sort();
  const seenSubjects = new Set();
  const shards = [];
  for (const file of sources) {
    const name = path.basename(file, '.json');
    const subject = subjectForSlug.get(name) ?? name;
    if (!packNames.has(subject) || seenSubjects.has(subject)) throw new Error(`Invalid or repeated subject file: ${file}`);
    seenSubjects.add(subject);
    shards.push(...shardQuestionsIntoPacks(subject, readSource(file, subject, ids, duplicates)));
  }

  // Reuse portable pack IDs so an offline import can be upgraded in place.
  // Load only in the CLI: the factory itself imports getPackSubjectSlug.
  const { buildLensPack, buildNewtonPack } = await import('./quality/physics-packs.mjs');
  for (const build of [buildLensPack, buildNewtonPack]) {
    const { pack, questions } = build();
    for (const q of questions) {
      if (ids.has(q.id) || duplicates.find(q)) throw Error('Duplicate physics question: ' + q.id);
      ids.add(q.id);
      duplicates.add(q);
    }
    const { kind, ...labels } = pack;
    const bytes = Buffer.from(serialize(questions), 'utf8');
    shards.push({ questions, meta: {
      ...labels, gradeCounts: verifiedGradeCounts(questions), sizeBytes: bytes.length, byteSize: bytes.length,
      sha256: sha256Sync(bytes), url: 'packs/' + pack.id + '.json', bundled: false,
    } });
  }

  const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { packs: [] };
  const byId = new Map(previous.packs.map((meta) => [meta.id, meta]));
  const output = shards.map(({ meta, questions }) => {
    const file = path.join(outputDir, `${meta.id}.json`);
    const body = serialize(questions);
    const old = byId.get(meta.id);
    const changed = !existsSync(file) || readFileSync(file, 'utf8') !== body;
    if (!meta.shardIndex && old && (meta.version < old.version ||
        (meta.version === old.version && meta.sha256 !== old.sha256))) {
      throw Error('Bump the portable pack version before publishing changes: ' + meta.id);
    }
    const version = meta.shardIndex && old ? old.version + Number(changed) : meta.version;
    return { meta: { ...meta, version }, file, body, changed };
  });
  const packs = output.map(({ meta }) => meta);
  if (output.every(({ changed }) => !changed) && JSON.stringify(previous.packs) === JSON.stringify(packs)) {
    console.log(`${packs.length} pack shards are up to date.`);
    return;
  }

  mkdirSync(outputDir, { recursive: true });
  for (const { file, body, changed } of output) if (changed) replaceFile(file, body);
  replaceFile(manifestPath, JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), packs }, null, 2) + '\n');

  const currentIds = new Set(packs.map(({ id }) => id));
  for (const { id, url } of previous.packs) {
    if (!currentIds.has(id) && /^[a-z-]+-\d{3,}$/.test(id) && url === `packs/${id}.json`) {
      rmSync(path.join(outputDir, `${id}.json`), { force: true });
    }
  }
  console.log(`Published ${packs.length} question pack shards.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
