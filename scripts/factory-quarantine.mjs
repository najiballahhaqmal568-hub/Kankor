import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { factoryDigest } from './factory-gemini.mjs';
import {
  isSafeReportFilename, loadFactoryItems, normalizePass1, parseOptions, publishReviewedQuestions,
  readFactoryReport, runSanityChecks, writeJson,
} from './factory-pipeline.mjs';
import { normalizeQuestion } from './merge-batch.mjs';

const factoryDir = fileURLToPath(new URL('../content/factory/', import.meta.url));
const resolutionDir = path.join(factoryDir, 'resolved-quarantine');
const actions = new Set(['approve-pass1', 'approve-pass2', 'reject']);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const optionIndex = (index) => Number.isInteger(index) && index >= 0 && index < 4;

function indexRows(rows) {
  const byId = new Map();
  for (const row of rows) {
    if (typeof row?.id === 'string') byId.set(row.id, byId.has(row.id) ? undefined : row);
  }
  return byId;
}

export function buildQuarantineItems(report, pass1 = [], pass2 = []) {
  const first = indexRows(pass1);
  const second = indexRows(pass2);
  return report.quarantinedItems.map((item) => {
    const { id, audit } = item;
    const pass1Raw = first.get(id);
    const pass2Raw = second.get(id);
    const { question: candidate } = normalizePass1(item.candidate ?? pass1Raw);
    const matches = candidate && candidate.subject === report.subject && candidate.id === id &&
      (!item.question || item.question === candidate.question) &&
      candidate.options.findIndex(({ correct }) => correct) === audit.pass1_index;
    const independent = pass2Raw?.selected_index === audit.pass2_index &&
      pass2Raw?.textbook_quote === audit.pass2_quote && pass2Raw?.textbook_page === audit.pass2_page;
    return {
      id, question: item.question, audit,
      ...(matches ? { candidate: { ...candidate, verified: false } } : {}),
      pass2Reasoning: item.pass2Reasoning ?? (independent ? pass2Raw?.reasoning_short : undefined),
      pass2Flaw: item.pass2Flaw ?? (independent ? pass2Raw?.flaw_reason : undefined),
    };
  });
}

function decisionInput(input) {
  if (!input || typeof input.id !== 'string' || !actions.has(input.action) ||
      (input.note !== undefined && typeof input.note !== 'string') ||
      (input.explanation !== undefined && !hasText(input.explanation)) ||
      (input.confirmExplanation !== undefined && typeof input.confirmExplanation !== 'boolean') ||
      (input.options !== undefined && (!Array.isArray(input.options) || input.options.length !== 4 ||
        !input.options.every((option) => hasText(option?.text) && hasText(option?.explanation))))) {
    throw new Error('ساختار تصمیم بازبینی معتبر نیست.');
  }
  return {
    id: input.id, action: input.action,
    ...(hasText(input.note) ? { note: input.note.trim() } : {}),
    ...(input.explanation === undefined ? {} : { explanation: input.explanation.trim() }),
    ...(input.confirmExplanation === undefined ? {} : { confirmExplanation: input.confirmExplanation }),
    ...(input.options === undefined ? {} : { options: input.options.map(({ text, explanation }) =>
      ({ text: text.trim(), explanation: explanation.trim() })) }),
  };
}

/** A decision can change option wording and reasons, but keeps the selected pass's answer in its original slot. */
export function resolveQuarantineItem(item, input, now = Date.now) {
  const decision = decisionInput(input);
  if (decision.id !== item.id) throw new Error('شناسهٔ سؤال با گزارش قرنطین هم‌خوان نیست.');
  const result = { ...decision, resolvedBy: 'human-review', resolvedAt: new Date(now()).toISOString() };
  if (decision.action === 'reject') return result;
  const candidate = item.candidate;
  const pass2 = decision.action === 'approve-pass2';
  const correct = pass2 ? item.audit.pass2_index : item.audit.pass1_index;
  if (!candidate || !optionIndex(correct)) throw new Error('سؤال اصلی یا پاسخ این پاس در دسترس نیست.');
  if (pass2 && !decision.confirmExplanation) throw new Error('هم‌خوانی توضیح‌ها با پاسخ پاس دوم را تأیید کنید.');
  if (correct !== item.audit.pass1_index && (!decision.explanation || !decision.options)) {
    throw new Error('برای تغییر پاسخ، توضیح جمع‌بندی و دلیل هر چهار گزینه را بازبینی و وارد کنید.');
  }
  const options = candidate.options.map((option, index) => {
    const edited = decision.options?.[index];
    const reason = edited?.explanation ?? (option.correct ? option.why_correct : option.why_wrong);
    return index === correct
      ? { text: edited?.text ?? option.text, correct: true, why_correct: reason }
      : { text: edited?.text ?? option.text, correct: false, why_wrong: reason };
  });
  const { question, errors } = normalizeQuestion({
    ...candidate, options,
    // Any answer or wording edit invalidates the worked steps supplied with the original.
    verbal_steps: decision.options || decision.explanation || correct !== item.audit.pass1_index
      ? undefined : candidate.verbal_steps,
    worked_solution: decision.options || decision.explanation || correct !== item.audit.pass1_index
      ? undefined : candidate.worked_solution,
    explanation: decision.explanation ?? candidate.explanation, verified: true,
  });
  const sanity = question ? runSanityChecks(question) : [];
  if (!question || sanity.length) throw new Error([...errors, ...sanity].join('، '));
  return { ...result, approvedQuestion: question };
}

function readOriginalRows(report, pass, override) {
  const file = override ?? path.join(factoryDir, 'inbox', `${report.batchId}-pass${pass}.json`);
  if (!override && !existsSync(file)) return [];
  return loadFactoryItems(file);
}

function openTriage(reportFile, { pass1File, pass2File, dir = resolutionDir, readReport = readFactoryReport } = {}) {
  if (!isSafeReportFilename(reportFile)) throw new Error('نام فایل گزارش معتبر نیست.');
  const report = readReport(reportFile);
  if (`${report.batchId}.json` !== reportFile) throw new Error('نام گزارش با شناسهٔ بچ هم‌خوان نیست.');
  const reportDigest = factoryDigest(report);
  const file = path.join(dir, reportFile);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error('مسیر بازبینی معتبر نیست.');
  const resolution = stat ? JSON.parse(readFileSync(file, 'utf8')) : {
    schemaVersion: 1, batchId: report.batchId, reportDigest, decisions: [],
  };
  if (resolution?.schemaVersion !== 1 || resolution.batchId !== report.batchId ||
      resolution.reportDigest !== reportDigest || !Array.isArray(resolution.decisions)) {
    throw new Error('تصمیم‌های بازبینی با نسخهٔ کنونی گزارش هم‌خوان نیست.');
  }
  const snapshots = new Map(resolution.decisions.filter((decision) => decision?.originalItem?.candidate)
    .map((decision) => [decision.id, decision.originalItem]));
  const enriched = report.quarantinedItems.map((item) => ({
    ...snapshots.get(item.id), ...item,
  }));
  const items = buildQuarantineItems({ ...report, quarantinedItems: enriched },
    readOriginalRows(report, 1, pass1File), readOriginalRows(report, 2, pass2File));
  return { report, resolution, file, items };
}

function latestDecisions(resolution) {
  return new Map(resolution.decisions.map((decision) => [decision.id, decision]));
}

export function loadQuarantineTriage(reportFile, options) {
  const { report, items, resolution } = openTriage(reportFile, options);
  const latest = latestDecisions(resolution);
  return { reportFile, batchId: report.batchId, items: items.map((item) => ({ ...item, resolution: latest.get(item.id) })) };
}

export function saveQuarantineDecisions(reportFile, decisions, options = {}) {
  if (!Array.isArray(decisions) || !decisions.length) throw new Error('حداقل یک تصمیم بازبینی لازم است.');
  const { report, file, items, resolution } = openTriage(reportFile, options);
  const byId = new Map(items.map((item) => [item.id, item]));
  const excluded = new Set([...report.gateRejected, ...report.autoVerifiedItems].map(({ id }) => id));
  const seen = new Set();
  const records = decisions.map((decision) => {
    const item = byId.get(decision?.id);
    if (!item || excluded.has(item.id) || seen.has(item.id)) throw new Error('شناسهٔ قرنطین تکراری یا نامعتبر است.');
    seen.add(item.id);
    return { ...resolveQuarantineItem(item, decision, options.now), originalItem: item };
  });
  resolution.decisions.push(...records);
  writeJson(file, resolution);
  return { file, saved: records.length };
}

export function publishQuarantineResolutions(reportFile, { rebuildShards = false, ...options } = {}) {
  const { report, items, resolution } = openTriage(reportFile, options);
  const latest = latestDecisions(resolution);
  const byId = new Map(items.map((item) => [item.id, item]));
  const approved = [];
  for (const decision of latest.values()) {
    const item = byId.get(decision.id);
    if (!item || decision.resolvedBy !== 'human-review' || !Number.isFinite(Date.parse(decision.resolvedAt))) {
      throw new Error('ساختار سابقهٔ بازبینی معتبر نیست.');
    }
    const result = resolveQuarantineItem(item, decision, () => Date.parse(decision.resolvedAt));
    if (result.approvedQuestion) approved.push(result.approvedQuestion);
  }
  if (!approved.length) throw new Error('سؤال تأیید‌شدهٔ انسانی برای نشر موجود نیست.');
  return (options.publishReviewed ?? publishReviewedQuestions)(report, approved, rebuildShards);
}

export function runQuarantineCli(args, deps = {}) {
  const flags = parseOptions(args, ['--report', '--decisions', '--pass1', '--pass2'], ['--publish', '--shard']);
  const reportFile = flags.get('--report');
  if (!reportFile) throw new Error('--report <batch.json> is required.');
  if (flags.has('--shard') && !flags.has('--publish')) throw new Error('--shard requires --publish.');
  const options = { ...deps, pass1File: flags.get('--pass1'), pass2File: flags.get('--pass2') };
  const saved = flags.has('--decisions')
    ? saveQuarantineDecisions(reportFile, JSON.parse(readFileSync(flags.get('--decisions'), 'utf8')), options) : undefined;
  const publication = flags.has('--publish')
    ? publishQuarantineResolutions(reportFile, { ...options, rebuildShards: flags.has('--shard') }) : undefined;
  return saved || publication ? { saved, publication } : loadQuarantineTriage(reportFile, options);
}
