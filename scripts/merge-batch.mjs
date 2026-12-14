#!/usr/bin/env node
/**
 * ادغام بچ‌های سؤال جدید در src/data/bank/questions.json — با اعتبارسنجی سخت‌گیرانه.
 *
 * استفاده:
 *   node scripts/merge-batch.mjs                    ← همه فایل‌های جدید content/questions را ادغام کن
 *   node scripts/merge-batch.mjs <path-to-batch>    ← فقط همین فایل را ادغام کن
 *   --strict                                      ← در صورت رد شدن سؤال، کد خروج ۱
 *   --allow-similar                               ← گذر صریح از دروازهٔ چهارم پس از بازبینی
 *
 * جریان کاری پیشنهادی: فایل خام بچ را در content/questions/ بگذار و اسکریپت را
 * بدون آرگومان اجرا کن. فایل‌های قبلاً پردازش‌شده (بر اساس هش محتوا در
 * content/questions/.merged.json) خودکار رد می‌شوند؛ اگر محتوای فایلی تغییر کند
 * دوباره پردازش می‌شود (تکراری‌ها بر اساس id رد می‌شوند، پس ادغام idempotent است).
 *
 * شکل‌های خام شناخته‌شده:
 *   A) { schema_version, questions: [...] } — options آبجکتی { text, correct, why_correct?, why_wrong? }
 *   B) [ ... ] — options رشته‌ای + correct_index + why + why_wrong[]
 * اگر بچی با شکل سوم رسید، فقط یک تابع normalize دیگر به همین فایل اضافه شود؛ کد اپ ثابت می‌ماند.
 *
 * اعتبارسنجی (خط دفاع دوم کیفیت — هر سؤالی که رد شود گزارش می‌شود و وارد بانک نمی‌شود):
 *   - جواب درست مشخص: شکل B باید correct_index عددیِ غیر null و در محدوده گزینه‌ها داشته باشد؛
 *     شکل A باید دقیقاً یک گزینه correct=true داشته باشد
 *   - دقیقاً ۴ گزینه
 *   - verified === true (سؤال تأییدنشده اصلاً وارد بانک نمی‌شود)
 *   - فیلدهای id / subject / topic / question / explanation / chapter_ref خالی نباشند
 *   - گرهٔ اصلی نصاب معتبر و هم‌مضمون، با عنوان canonical در topic
 *   - هر گزینه غلط why_wrong و گزینه درست why_correct داشته باشد
 *   - در شکل B طول why_wrong با تعداد گزینه‌ها برابر باشد (وگرنه توضیح‌ها یک خانه جابه‌جا می‌چسبند)
 *
 * topic در برابر chapter_ref: topic دستهٔ درشت است (کارنامه و فیلتر بانک با آن گروه می‌شوند)
 * و chapter_ref زیرمبحث ریز برای «پیشنهاد مطالعه». این دو هرگز نباید یکی شوند.
 *
 * نگاشت نام‌های هم‌معنی (برای یکدست ماندن فیلترهای UI):
 *   سختی: «سخت» → «دشوار» · مضمون: «ریاضی» → «ریاضیات»
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { guardPublication } from './quality/gate.mjs';
import { validateVerbalSteps, validateWorkedSolution } from '../src/data/workedSolution.mjs';
import { validateQuestionDiagram } from '../src/lib/sanitizeSvg.mjs';
import { normalizeQuestionSource } from '../src/data/questionSource.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BANK_PATH = path.join(__dirname, '../src/data/bank/questions.json');
const BANK_INDEX_PATH = path.join(__dirname, '../src/data/bank/index.ts');
const CONTENT_DIR = path.join(__dirname, '../content/questions');
const MANIFEST_PATH = path.join(CONTENT_DIR, '.merged.json');
const PUBLIC_DIR = path.join(__dirname, '../public');
const PACK_MANIFEST_PATH = path.join(PUBLIC_DIR, 'packs/manifest.json');
const PENDING_PATH = path.join(CONTENT_DIR, '.merge-pending.local');
const BANK_VERSION_PATTERN = /(export const BANK_VERSION = )(\d+)/;

const DIFFICULTY_ALIASES = new Map([['سخت', 'دشوار']]);
const SUBJECT_ALIASES = new Map([
  ['ریاضی', 'ریاضیات'],
  ['تعلیمات اسلامی', 'علوم دینی'],
  ['دینیات', 'علوم دینی'],
  ['معارف اسلامی', 'علوم دینی'],
  ['ادبیات دری', 'دری'],
  ['لسان دری', 'دری'],
  ['ادبیات پشتو', 'پشتو'],
  ['لسان پشتو', 'پشتو'],
  ['لسان انگلیسی', 'انگلیسی'],
  ['زبان انگلیسی', 'انگلیسی'],
  ['تاریخ افغانستان', 'تاریخ'],
  ['جغرافیا', 'جغرافیه'],
]);
const REQUIRED_OPTION_COUNT = 4;
const REQUIRED_TEXT_FIELDS = [
  'id', 'subject', 'topic', 'difficulty', 'question', 'explanation', 'chapter_ref', 'language', 'source',
];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

const { nodes: curriculumNodes } = JSON.parse(
  readFileSync(new URL('../src/data/curriculum.json', import.meta.url), 'utf8'),
);
const nodesById = new Map(curriculumNodes.map((node) => [node.id, node]));
const nodesByTitle = new Map();
const nodesByAlias = new Map();

// با resolveCurriculumNodeId در src/data/curriculum.ts هم‌خوان بماند.
function normalizeTopic(topic) {
  return topic
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ـ\u064B-\u065F\u0670]/g, '')
    .replace(/[\u200C\u200D\s]+/g, ' ')
    .trim();
}

function lookupKey(subject, topic) {
  return JSON.stringify([subject, normalizeTopic(topic)]);
}

function indexTopic(index, node, topic) {
  const key = lookupKey(node.subject, topic);
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(node);
}

for (const node of curriculumNodes) {
  indexTopic(nodesByTitle, node, node.title);
  for (const alias of node.aliases ?? []) indexTopic(nodesByAlias, node, alias);
}

function resolveNodeByTopic(subject, topic) {
  if (typeof subject !== 'string' || !hasText(topic)) return undefined;
  const key = lookupKey(subject, topic);
  const titles = nodesByTitle.get(key) ?? [];
  const exact = [...titles].filter((node) => node.title === topic.trim());
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;

  const matches = new Set([...titles, ...(nodesByAlias.get(key) ?? [])]);
  if (matches.size === 1) return matches.values().next().value;
}

function validateCurriculumReferences(question) {
  const errors = [];
  if (!hasText(question.curriculum_node_id)) {
    errors.push('curriculum_node_id لازم است؛ عنوان یا نام هم‌معنی یکتای فصل را هم می‌توان وارد کرد');
  } else {
    const node = nodesById.get(question.curriculum_node_id);
    if (!node) errors.push('curriculum_node_id در نصاب موجود نیست');
    else if (node.subject !== question.subject) errors.push('مضمون گرهٔ نصاب با سؤال هم‌خوان نیست');
    else if (node.title !== question.topic) errors.push('topic باید برابر عنوان گرهٔ اصلی نصاب باشد');
  }

  const secondary = question.secondary_node_ids;
  if (secondary === undefined) return errors;
  if (!Array.isArray(secondary)) return [...errors, 'secondary_node_ids باید آرایه باشد'];
  const seen = new Set([question.curriculum_node_id]);
  for (const id of secondary) {
    if (!nodesById.has(id)) errors.push('secondary_node_ids دارای شناسه‌ای است که در نصاب موجود نیست');
    if (seen.has(id)) errors.push('secondary_node_ids دارای شناسهٔ تکراری یا شناسهٔ گرهٔ اصلی است');
    seen.add(id);
  }
  return errors;
}

function projectOption(option) {
  if (!isObject(option)) return option;
  const { text, correct, why_correct, why_wrong } = option;
  return {
    text,
    correct,
    ...(why_correct === undefined ? {} : { why_correct }),
    ...(why_wrong === undefined ? {} : { why_wrong }),
  };
}

function normalizeFlatShape(row, errors) {
  const { options, correct_index: correctIndex, why, why_wrong: wrongReasons } = row;
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
    errors.push('correct_index باید اندیس عددی معتبر یکی از گزینه‌ها باشد');
  }
  if (!Array.isArray(wrongReasons) || wrongReasons.length !== options.length ||
      !Array.from(wrongReasons).every((reason) => typeof reason === 'string')) {
    errors.push('why_wrong باید به تعداد گزینه‌ها توضیح متنی داشته باشد');
  }
  for (const field of ['topic', 'chapter', 'chapter_ref', 'language', 'source_form', 'source']) {
    if (row[field] !== undefined && typeof row[field] !== 'string') {
      errors.push(`${field} باید متن باشد`);
    }
  }

  return {
    ...row,
    // topic برای گروه‌بندی است و chapter زیرمبحث ریز را نگه می‌دارد.
    topic: row.topic || row.chapter,
    chapter_ref: row.chapter_ref ?? (row.chapter || row.topic),
    language: row.language ?? 'dari',
    source: row.source_form || row.source,
    explanation: why,
    options: Array.from(options, (text, index) => {
      const correct = index === correctIndex;
      return {
        text,
        correct,
        ...(correct ? { why_correct: why } : { why_wrong: wrongReasons?.[index] }),
      };
    }),
  };
}

/** شکل خام را به فیلدهای شناخته‌شده تبدیل و دلیل رد را جدا می‌کند. */
export function normalizeQuestion(raw) {
  if (!isObject(raw)) return { question: null, errors: ['ردیف سؤال باید یک آبجکت باشد'] };
  if (!Array.isArray(raw.options)) return { question: null, errors: ['options باید آرایه باشد'] };

  const errors = [];
  const flat = !raw.options.some(isObject) &&
    (Object.hasOwn(raw, 'correct_index') || raw.options.some((option) => typeof option === 'string'));
  const row = flat ? normalizeFlatShape(raw, errors) : raw;
  const rawSubject = typeof row.subject === 'string' ? normalizeTopic(row.subject) : row.subject;
  const subject = SUBJECT_ALIASES.get(rawSubject) ?? rawSubject;
  const hasPrimary = Object.hasOwn(row, 'curriculum_node_id');
  const node = hasPrimary
    ? nodesById.get(row.curriculum_node_id)
    : resolveNodeByTopic(subject, row.topic);
  if (row.topic !== undefined && typeof row.topic !== 'string') errors.push('topic باید متن باشد');
  const source = normalizeQuestionSource(row);

  const question = {
    id: row.id,
    subject,
    topic: node && node.subject === subject ? node.title : row.topic,
    curriculum_node_id: hasPrimary ? row.curriculum_node_id : node?.id,
    ...(Object.hasOwn(row, 'secondary_node_ids') ? { secondary_node_ids: row.secondary_node_ids } : {}),
    difficulty: DIFFICULTY_ALIASES.get(row.difficulty) ?? row.difficulty,
    question: row.question,
    ...(row.diagram === undefined ? {} : { diagram: row.diagram }),
    options: Array.from(row.options, projectOption),
    explanation: row.explanation,
    ...(row.worked_solution === undefined ? {} : { worked_solution: row.worked_solution }),
    ...(row.verbal_steps === undefined ? {} : { verbal_steps: row.verbal_steps }),
    chapter_ref: row.chapter_ref,
    language: row.language,
    source: row.source,
    ...source.metadata,
    verified: row.verified,
  };
  errors.push(...source.errors, ...validateQuestionFields(question));
  if (errors.length) return { question: null, errors };
  if (question.secondary_node_ids?.length) {
    question.secondary_node_ids = [...question.secondary_node_ids];
  } else {
    delete question.secondary_node_ids;
  }
  if (question.diagram) {
    const { kind, svg, alt, caption, placement } = question.diagram;
    question.diagram = {
      kind, svg, alt: alt.trim(),
      ...(caption === undefined ? {} : { caption: caption.trim() }),
      ...(placement === undefined ? {} : { placement }),
    };
  }
  return { question, errors };
}

/** دلایل رد سؤال را بدون تغییر ورودی، یا تغییر فهرست شناسه‌ها، برمی‌گرداند. */
export function validateCanonicalQuestion(question, existingIds) {
  if (!isObject(question)) return ['ردیف سؤال باید یک آبجکت باشد'];
  return [...normalizeQuestionSource(question).errors, ...validateQuestionFields(question, existingIds)];
}

function validateQuestionFields(question, existingIds) {
  const errors = [...validateCurriculumReferences(question), ...validateQuestionDiagram(question.diagram),
    ...validateWorkedSolution(question.worked_solution, question.options), ...validateVerbalSteps(question)];
  for (const field of REQUIRED_TEXT_FIELDS) {
    if (!hasText(question[field])) errors.push(`${field} باید متن غیرخالی باشد`);
  }
  if (question.verified !== true) errors.push('verified برابر true نیست');
  if (existingIds?.has(question.id)) errors.push('شناسهٔ سؤال تکراری است');

  if (!Array.isArray(question.options)) return [...errors, 'options باید آرایه باشد'];
  if (question.options.length !== REQUIRED_OPTION_COUNT) {
    errors.push(`باید دقیقاً ${REQUIRED_OPTION_COUNT} گزینه داشته باشد`);
  }
  let correctCount = 0;
  for (const [index, option] of question.options.entries()) {
    const number = index + 1;
    if (!isObject(option)) {
      errors.push(`گزینه ${number} باید یک آبجکت باشد`);
      continue;
    }
    if (!hasText(option.text)) errors.push(`گزینه ${number} متن معتبر ندارد`);
    if (typeof option.correct !== 'boolean') errors.push(`correct گزینه ${number} باید بولی باشد`);
    if (option.correct === true) correctCount++;
    for (const field of ['why_correct', 'why_wrong']) {
      if (option[field] !== undefined && typeof option[field] !== 'string') {
        errors.push(`${field} گزینه ${number} باید متن باشد`);
      }
    }
    if (option.correct === true && !hasText(option.why_correct)) {
      errors.push(`گزینه درست (${number}) توضیح why_correct ندارد`);
    }
    if (option.correct === false && !hasText(option.why_wrong)) {
      errors.push(`گزینه غلط (${number}) توضیح why_wrong ندارد`);
    }
  }
  if (correctCount !== 1) errors.push(`باید دقیقاً یک گزینه درست داشته باشد (دارد: ${correctCount})`);
  return errors;
}

export function normalizeForDedup(text) {
  return text.normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[ـ\p{M}]/gu, '')
    .replace(/[٠-٩۰-۹]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
    .replace(/[\p{P}\p{Z}\s\u200C\u200D]+/gu, ' ')
    .trim()
    .toLowerCase();
}

function tokensIn(normalized) {
  return normalized ? normalized.split(' ') : [];
}

export function stemSimilarity(a, b) {
  const first = new Set(tokensIn(normalizeForDedup(a)));
  const second = new Set(tokensIn(normalizeForDedup(b)));
  let overlap = 0;
  for (const token of first) if (second.has(token)) overlap++;
  const union = first.size + second.size - overlap;
  return union === 0 ? 1 : overlap / union;
}

export function createDuplicateIndex(existing = []) {
  const bySubject = new Map();

  function add(question) {
    const stem = normalizeForDedup(question.question);
    if (!stem) return;
    if (!bySubject.has(question.subject)) bySubject.set(question.subject, { exact: new Map(), words: new Map() });
    const { exact, words } = bySubject.get(question.subject);
    if (!exact.has(stem)) exact.set(stem, question.id);

    const tokens = tokensIn(stem);
    if (tokens.length < 4) return;
    const unique = new Set(tokens);
    const entry = { id: question.id, tokenCount: unique.size };
    for (const token of unique) {
      if (!words.has(token)) words.set(token, []);
      words.get(token).push(entry);
    }
  }

  function find(candidate, threshold = 0.88) {
    const subject = bySubject.get(candidate.subject);
    if (!subject) return null;
    const stem = normalizeForDedup(candidate.question);
    const existingId = subject.exact.get(stem);
    if (existingId !== undefined) return { kind: 'exact_stem', existingId, similarity: 1 };
    const tokens = tokensIn(stem);
    if (tokens.length < 4) return null;

    const unique = new Set(tokens);
    const overlaps = new Map();
    for (const token of unique) {
      for (const entry of subject.words.get(token) ?? []) {
        overlaps.set(entry, (overlaps.get(entry) ?? 0) + 1);
      }
    }

    let best = null;
    for (const [entry, overlap] of overlaps) {
      const similarity = overlap / (unique.size + entry.tokenCount - overlap);
      if (similarity >= threshold && (!best || similarity > best.similarity)) {
        best = { kind: 'near_duplicate', existingId: entry.id, similarity };
      }
    }
    return best;
  }

  for (const question of existing) add(question);
  return { add, find };
}

export function findDuplicateQuestion(candidate, existing, threshold = 0.88) {
  return createDuplicateIndex(existing).find(candidate, threshold);
}

export function readPublishedQuestions() {
  if (!existsSync(PACK_MANIFEST_PATH)) return [];
  const { packs } = JSON.parse(readFileSync(PACK_MANIFEST_PATH, 'utf8'));
  return packs.flatMap(({ url, bundled }) => {
    if (bundled) return [];
    if (typeof url !== 'string' || !/^packs\/(?:[a-z-]+-\d{3,}|phys-10-lenses|phys-11-newton)\.json$/.test(url)) {
      throw new Error('مسیر بسته در manifest معتبر نیست');
    }
    const questions = JSON.parse(readFileSync(path.join(PUBLIC_DIR, url), 'utf8'));
    if (!Array.isArray(questions)) throw new Error(`بسته باید آرایهٔ سؤالات باشد: ${url}`);
    return questions;
  });
}

function sha256(contents) {
  return createHash('sha256').update(contents).digest('hex');
}

function manifestKey(filePath) {
  const relative = path.relative(CONTENT_DIR, path.resolve(filePath));
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return undefined;
  }
  return relative.split(path.sep).join('/');
}

function processBatch(contents, bank, existingIds, duplicates) {
  const stats = { added: 0, duplicates: 0, rejected: [] };
  let raw;
  try {
    raw = JSON.parse(contents);
  } catch {
    stats.rejected.push({ id: '(فایل بچ)', reasons: ['فایل JSON معتبر نیست'] });
    return stats;
  }
  const items = Array.isArray(raw) ? raw : raw?.questions;
  if (!Array.isArray(items)) {
    stats.rejected.push({ id: '(فایل بچ)', reasons: ['فایل باید آرایه یا دارای آرایهٔ questions باشد'] });
    return stats;
  }
  for (const row of items) {
    const { question, errors } = normalizeQuestion(row);
    if (!question) {
      stats.rejected.push({ id: hasText(row?.id) ? row.id : '(بدون id)', reasons: errors });
      continue;
    }
    if (existingIds.has(question.id)) {
      stats.duplicates++;
      continue;
    }
    const duplicate = duplicates?.find(question);
    if (duplicate) {
      stats.rejected.push({
        id: question.id,
        reasons: [`دروازهٔ ۴ (${duplicate.kind}): متن سؤال با ${duplicate.existingId} تکراری یا خیلی شبیه است`],
      });
      continue;
    }
    bank.questions.push(question);
    duplicates?.add(question);
    existingIds.add(question.id);
    stats.added++;
  }
  return stats;
}

export function replaceFile(filePath, contents) {
  const temporary = `${filePath}.${randomUUID()}.local`;
  try {
    writeFileSync(temporary, contents, { flag: 'wx' });
    renameSync(temporary, filePath);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function readBankIndex() {
  const source = readFileSync(BANK_INDEX_PATH, 'utf8');
  const match = source.match(BANK_VERSION_PATTERN);
  if (!match) throw new Error(`BANK_VERSION در ${BANK_INDEX_PATH} پیدا نشد`);
  return { source, version: Number(match[2]) };
}

function bumpBankVersion(source, version) {
  replaceFile(BANK_INDEX_PATH, source.replace(BANK_VERSION_PATTERN, (_match, prefix) => prefix + version));
}

/** اگر نوشتن بانک انجام شده باشد، اجرای بعدی ابتدا نسخهٔ همان بانک را کامل می‌کند. */
function recoverBankVersion(bankSource) {
  if (!existsSync(PENDING_PATH)) return;
  const pending = JSON.parse(readFileSync(PENDING_PATH, 'utf8'));
  const hash = sha256(bankSource);
  const index = readBankIndex();
  if (hash === pending.after && index.version === pending.version - 1) {
    bumpBankVersion(index.source, pending.version);
  } else if (!(hash === pending.after && index.version === pending.version) &&
             !(hash === pending.before && index.version === pending.version - 1)) {
    throw new Error('هماهنگی بانک و نسخه پس از ادغام ناتمام ممکن نشد. فایل‌های بانک را بررسی کنید.');
  }
  rmSync(PENDING_PATH);
}

function main(args) {
  const strict = args.includes('--strict');
  const allowSimilar = args.includes('--allow-similar');
  const paths = args.filter((arg) => arg !== '--strict' && arg !== '--allow-similar');
  if (paths.length > 1 || paths.some((arg) => arg.startsWith('--'))) {
    throw new Error('استفاده: node scripts/merge-batch.mjs [--strict] [--allow-similar] [path-to-batch]');
  }
  const [explicitPath] = paths;
  const bankSource = readFileSync(BANK_PATH, 'utf8');
  recoverBankVersion(bankSource);
  const bank = JSON.parse(bankSource);
  const existing = [...bank.questions, ...readPublishedQuestions()];
  const existingIds = new Set(existing.map((question) => question.id));
  const duplicates = allowSimilar ? undefined : createDuplicateIndex(existing);
  const manifest = Object.assign(
    Object.create(null),
    existsSync(MANIFEST_PATH) ? JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) : {},
  );
  const targets = explicitPath
    ? [path.resolve(explicitPath)]
    : readdirSync(CONTENT_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('.'))
      .map((entry) => path.join(CONTENT_DIR, entry.name))
      .sort();

  let totalAdded = 0;
  let totalRejected = 0;
  let manifestChanged = false;
  let processed = false;

  for (const filePath of targets) {
    const key = manifestKey(filePath);
    const contents = readFileSync(filePath, 'utf8');
    const hash = sha256(contents);
    if (!explicitPath && manifest[key]?.hash === hash && !(allowSimilar && manifest[key].rejected?.length)) {
      if (strict && manifest[key].rejected?.length) {
        console.log(`❌ ${key}: ${manifest[key].rejected.join('، ')}`);
        totalRejected += manifest[key].rejected.length;
      }
      continue;
    }
    processed = true;
    console.log(`\n📄 ${key ?? path.basename(filePath)}`);
    const stats = processBatch(contents, bank, existingIds, duplicates);
    totalAdded += stats.added;
    totalRejected += stats.rejected.length;
    console.log(`   افزوده: ${stats.added} · تکراری (قبلاً در بانک): ${stats.duplicates} · ردشده: ${stats.rejected.length}`);
    for (const rejection of stats.rejected) {
      console.log(`   ❌ ${rejection.id}:`);
      for (const reason of rejection.reasons) console.log(`      - ${reason}`);
    }
    if (key !== undefined) {
      manifest[key] = {
        hash,
        mergedAt: new Date().toISOString(),
        added: stats.added,
        duplicates: stats.duplicates,
        rejected: stats.rejected.map(({ id }) => id),
      };
      manifestChanged = true;
    }
  }

  if (totalAdded > 0) {
    guardPublication(bank.questions.slice(-totalAdded));
    const index = readBankIndex();
    const version = index.version + 1;
    const updatedBank = JSON.stringify(bank, null, 2) + '\n';
    replaceFile(PENDING_PATH, JSON.stringify({
      before: sha256(bankSource), after: sha256(updatedBank), version,
    }));
    replaceFile(BANK_PATH, updatedBank);
    bumpBankVersion(index.source, version);
    console.log(`🔖 BANK_VERSION خودکار به ${version} ارتقا یافت (seed دوباره اجرا می‌شود).`);
  }
  if (manifestChanged) replaceFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
  if (totalAdded > 0) rmSync(PENDING_PATH);

  if (processed || totalRejected > 0) {
    console.log('\n──────── جمع‌بندی ────────');
    console.log(`افزوده‌شده: ${totalAdded} · ردشده: ${totalRejected}`);
    console.log(`مجموع سؤالات بانک اکنون: ${bank.questions.length}`);
  } else {
    console.log('✅ فایل جدید یا تغییرکرده‌ای در content/questions نیست — بانک به‌روز است.');
  }
  if (strict && totalRejected > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`❌ ادغام انجام نشد: ${error.message}`);
    process.exitCode = 1;
  }
}
