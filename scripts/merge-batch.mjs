#!/usr/bin/env node
/**
 * ادغام بچ‌های سؤال جدید در src/data/bank/questions.json — با اعتبارسنجی سخت‌گیرانه.
 *
 * استفاده:
 *   node scripts/merge-batch.mjs                    ← همه فایل‌های جدید content/questions را ادغام کن
 *   node scripts/merge-batch.mjs <path-to-batch>    ← فقط همین فایل را ادغام کن
 *   --strict                                      ← در صورت رد شدن سؤال، کد خروج ۱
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BANK_PATH = path.join(__dirname, '../src/data/bank/questions.json');
const BANK_INDEX_PATH = path.join(__dirname, '../src/data/bank/index.ts');
const CONTENT_DIR = path.join(__dirname, '../content/questions');
const MANIFEST_PATH = path.join(CONTENT_DIR, '.merged.json');
const PENDING_PATH = path.join(CONTENT_DIR, '.merge-pending.local');
const BANK_VERSION_PATTERN = /(export const BANK_VERSION = )(\d+)/;

const DIFFICULTY_ALIASES = new Map([['سخت', 'دشوار']]);
const SUBJECT_ALIASES = new Map([['ریاضی', 'ریاضیات']]);
const REQUIRED_OPTION_COUNT = 4;
const REQUIRED_TEXT_FIELDS = [
  'id', 'subject', 'topic', 'difficulty', 'question', 'explanation', 'chapter_ref', 'language', 'source',
];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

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
    chapter_ref: row.chapter || row.chapter_ref || row.topic,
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
  const question = {
    id: row.id,
    subject: SUBJECT_ALIASES.get(row.subject) ?? row.subject,
    topic: row.topic,
    difficulty: DIFFICULTY_ALIASES.get(row.difficulty) ?? row.difficulty,
    question: row.question,
    options: Array.from(row.options, projectOption),
    explanation: row.explanation,
    chapter_ref: row.chapter_ref,
    language: row.language,
    source: row.source,
    verified: row.verified,
  };
  errors.push(...validateCanonicalQuestion(question));
  return { question: errors.length ? null : question, errors };
}

/** دلایل رد سؤال را بدون تغییر ورودی، یا تغییر فهرست شناسه‌ها، برمی‌گرداند. */
export function validateCanonicalQuestion(question, existingIds) {
  if (!isObject(question)) return ['ردیف سؤال باید یک آبجکت باشد'];

  const errors = [];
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

function processBatch(contents, bank, existingIds) {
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
    bank.questions.push(question);
    existingIds.add(question.id);
    stats.added++;
  }
  return stats;
}

function replaceFile(filePath, contents) {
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
  const paths = args.filter((arg) => arg !== '--strict');
  if (paths.length > 1 || paths.some((arg) => arg.startsWith('--'))) {
    throw new Error('استفاده: node scripts/merge-batch.mjs [--strict] [path-to-batch]');
  }
  const [explicitPath] = paths;
  const bankSource = readFileSync(BANK_PATH, 'utf8');
  recoverBankVersion(bankSource);
  const bank = JSON.parse(bankSource);
  const existingIds = new Set(bank.questions.map((question) => question.id));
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
    if (!explicitPath && manifest[key]?.hash === hash) {
      if (strict && manifest[key].rejected?.length) {
        console.log(`❌ ${key}: ${manifest[key].rejected.join('، ')}`);
        totalRejected += manifest[key].rejected.length;
      }
      continue;
    }
    processed = true;
    console.log(`\n📄 ${key ?? path.basename(filePath)}`);
    const stats = processBatch(contents, bank, existingIds);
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
