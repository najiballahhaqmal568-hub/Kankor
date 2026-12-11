import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBlindAuditPayload, buildChunkedBlindPrompts, evaluateConsensus,
  extractAllJsonItems, extractJsonFromGeminiText, isSafeReportFilename, loadFactoryItems,
  publishAutoVerifiedToPack, runSanityChecks, selectReviewedQuestions,
} from '../../scripts/factory-pipeline.mjs';
import { normalizeQuestion, validateCanonicalQuestion } from '../../scripts/merge-batch.mjs';
import {
  buildQuarantineItems, loadQuarantineTriage, publishQuarantineResolutions,
  resolveQuarantineItem, saveQuarantineDecisions,
} from '../../scripts/factory-quarantine.mjs';
import { getCurriculumNode } from './curriculum';
import type { Pass1Record, Pass2BlindRecord } from './factorySchema';
import type { Question, QuestionSourceMetadata } from './schema';

const node = getCurriculumNode('math-10-logic')!;
const quote = 'در گزارهٔ شرطی، مقدم شرط و تالی نتیجهٔ آن است.';
const secondQuote = 'گزارهٔ شامل شرط از دو بخش مقدم و تالی ساخته می‌شود.';
const pass1: Pass1Record = {
  id: 'factory-logic-1',
  subject: node.subject,
  topic: node.title,
  curriculum_node_id: node.id,
  difficulty: 'متوسط',
  question: 'در ساختار یک گزارهٔ شرطی، کدام بخش نتیجه را بیان می‌کند؟',
  options: [
    { text: 'مقدم', correct: false, why_wrong: 'مقدم شرط گزاره را بیان می‌کند.' },
    { text: 'تالی', correct: true, why_correct: 'تالی نتیجهٔ گزاره را بیان می‌کند.' },
    { text: 'نقیض مقدم', correct: false, why_wrong: 'این نفی شرط است.' },
    { text: 'عکس گزاره', correct: false, why_wrong: 'عکس با جابه‌جایی مقدم و تالی ساخته می‌شود.' },
  ],
  explanation: 'نتیجهٔ شرط در بخش تالی بیان شده است.',
  chapter_ref: '',
  language: 'dari',
  source: 'نمونهٔ تست فصل منطق',
  form_key_index: 1,
  pass1_confidence: 'high',
  textbook_quote: quote,
  textbook_page: '۲۸',
  textbook_grade: 10,
  math_check_steps: 'یادداشت خصوصی پاس اول',
};

const pass2: Pass2BlindRecord = {
  id: pass1.id,
  selected_index: 1,
  confidence: 'high',
  textbook_quote: secondQuote,
  textbook_page: '۲۹',
  reasoning_short: 'تالی همان نتیجه است.',
  ambiguous_or_flawed: false,
};

const canonical: Question = { ...pass1, chapter_ref: 'صنف ۱۰، صفحهٔ ۲۸', verified: true };
const formMetadata = {
  source_type: 'kankor_form', form_id: 'kankor-1403-kabul-r1', form_title: 'فورم اول کابل ۱۴۰۳',
  exam_year: 1403, exam_province: 'کابل', exam_round: 'دور اول', form_question_number: 16,
} satisfies QuestionSourceMetadata;
const decide = (first: unknown = pass1, second: unknown = pass2) =>
  evaluateConsensus([first], [second], [], { batchId: 'math-a', sourceLabel: 'fixture' });

describe('question source metadata', () => {
  it('defaults legacy rows to bank, strips empty form metadata, and keeps supplied provenance', () => {
    const { question, errors } = normalizeQuestion({
      ...canonical, form_id: ' ', form_title: '', exam_year: null,
      exam_province: '  کابل  ', exam_round: '', form_question_number: '',
    });
    expect(errors).toEqual([]);
    expect(question).toEqual(expect.objectContaining({ source_type: 'bank', exam_province: 'کابل' }));
    for (const field of ['form_id', 'form_title', 'exam_year', 'exam_round', 'form_question_number']) {
      expect(question).not.toHaveProperty(field);
    }
  });

  it('accepts all canonical form metadata and keeps it out of the blind prompt', () => {
    expect(normalizeQuestion({ ...canonical, ...formMetadata }).question).toMatchObject(formMetadata);
    expect(buildBlindAuditPayload([{ ...pass1, ...formMetadata }]).promptText)
      .toBe(buildBlindAuditPayload([pass1]).promptText);
  });

  it.each([
    ['form_id', undefined], ['form_id', 'Bad Slug'], ['exam_year', undefined], ['exam_year', 1379],
    ['form_question_number', 0], ['form_question_number', 161], ['source_type', 'other'],
  ])('rejects invalid form metadata at Gate #1 (%s = %s)', (field, value) => {
    const row = { ...formMetadata, [field]: value };
    const report = decide({ ...pass1, ...row });
    expect(report.summary).toMatchObject({ autoVerified: 0, quarantined: 0, gateRejected: 1 });
    expect(report.gateRejected[0].reasons).toEqual([expect.stringContaining(field)]);
  });

  it('preserves form metadata through defaults, per-item overrides, and publication', () => {
    const first = {
      ...pass1, form_id: formMetadata.form_id, exam_year: formMetadata.exam_year,
      form_question_number: formMetadata.form_question_number,
    };
    const report = evaluateConsensus([first], [pass2], [], {
      sourceType: 'kankor_form', formId: 'default-form-id', formTitle: formMetadata.form_title,
      examYear: 1402, examProvince: formMetadata.exam_province, examRound: formMetadata.exam_round,
    });
    expect(report.summary.tripleConsensus).toBe(1);
    expect(report.autoVerifiedItems[0]).toMatchObject(formMetadata);
    expect(publishAutoVerifiedToPack(report, [], [])[0]).toMatchObject(formMetadata);
    expect(evaluateConsensus([{ ...pass1, source_type: 'bank' }], [pass2], [], { sourceType: 'kankor_form' })
      .autoVerifiedItems[0]?.source_type).toBe('bank');
  });

  it('blocks duplicate stems across bank and exam forms at both ingest and publication', () => {
    const bank = { ...canonical, id: 'existing-bank-question', source_type: 'bank' } as const;
    const first = { ...pass1, ...formMetadata };
    expect(evaluateConsensus([first], [pass2], [bank]).gateRejected[0].reasons[0]).toContain('Gate #4');
    expect(publishAutoVerifiedToPack(decide(first), [bank], [])).toEqual([]);
  });
});

describe('Gemini text and blind auditing', () => {
  it('extracts an array from a Markdown JSON fence', () => {
    expect(extractJsonFromGeminiText('نتیجه:\n```json\n[{"id":"a"}]\n```\nتمام')).toEqual([{ id: 'a' }]);
  });

  it('extracts a prose-wrapped array without splitting delimiters inside strings', () => {
    const rows = [{ text: 'پرانتز ] و نقل "درون متن"' }];
    expect(extractJsonFromGeminiText(`پاسخ مدل:\n${JSON.stringify(rows)}\nپایان.`)).toEqual(rows);
  });

  it('accepts question and item wrappers', () => {
    expect(extractJsonFromGeminiText('متن\n{"questions":[{"id":"a"}]} تمام')).toEqual({ questions: [{ id: 'a' }] });
    expect(extractJsonFromGeminiText('{"items":[]}')).toEqual({ items: [] });
    expect(extractAllJsonItems('{"items":[{"id":"a"}]}')).toEqual([{ id: 'a' }]);
  });

  it('concatenates three pasted Gemini responses in their original order', () => {
    const raw = [
      'پاسخ نخست [نتیجهٔ تمرین]', '```json', '[{"id":"a"},{"id":"b"}]', '```',
      'در ادامه پاسخ دوم.', '```JSON', '{"questions":[{"id":"c","text":"نویسه‌های ] و } در متن"}]}', '```',
      'پاسخ سوم بدون حصار:', '[{"id":"d"}]', 'پایان پاسخ‌ها.',
    ].join('\n');
    const expected = [{ id: 'a' }, { id: 'b' }, { id: 'c', text: 'نویسه‌های ] و } در متن' }, { id: 'd' }];
    expect(extractAllJsonItems(raw)).toEqual(expected);
    expect(extractJsonFromGeminiText(raw)).toEqual(expected);
  });

  it('accepts consecutive top-level arrays without separators', () => {
    expect(extractAllJsonItems('[{"id":1}][{"id":2}]')).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('rejects invalid and ambiguous exports', () => {
    expect(() => extractJsonFromGeminiText('{"questions": invalid}')).toThrow();
    expect(() => extractJsonFromGeminiText('{"questions":[],"items":[]}')).toThrow();
  });

  it('loads sorted JSON and TXT files directly inside an input directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kankor-factory-test-'));
    try {
      const laterFile = join(dir, '02.TXT');
      writeFileSync(laterFile, 'پاسخ دوم\n```json\n[{"id":"b"}]\n```\n[{"id":"c"}]');
      writeFileSync(join(dir, '01.json'), '{"items":[{"id":"a"}]}');
      writeFileSync(join(dir, '00.md'), '[{"id":"ignored"}]');
      const subdir = join(dir, 'subdir.json');
      mkdirSync(subdir);
      writeFileSync(join(subdir, 'ignored.txt'), '[{"id":"nested"}]');
      expect(loadFactoryItems(dir)).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
      expect(loadFactoryItems(laterFile)).toEqual([{ id: 'b' }, { id: 'c' }]);
      writeFileSync(join(dir, '03.txt'), 'پاسخ بدون JSON');
      expect(() => loadFactoryItems(dir)).toThrow('03.txt');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('projects only four blind fields and never serializes answer or evidence metadata', () => {
    const { blindItems, promptText } = buildBlindAuditPayload([{ ...pass1, audit: { secret: true } }]);
    expect(blindItems).toEqual([{
      id: pass1.id, subject: pass1.subject, question: pass1.question,
      options: pass1.options.map(({ text }) => text),
    }]);
    for (const secret of [
      'correct', 'form_key_index', 'explanation', 'why_correct', 'why_wrong',
      'curriculum_node_id', pass1.explanation, pass1.textbook_quote, pass1.math_check_steps!,
    ]) {
      expect(promptText).not.toContain(secret);
    }
    // The instructions name the auditor's output fields. Only the JSON is Pass 1 data.
    expect(extractJsonFromGeminiText(promptText)).toEqual(blindItems);
    expect(JSON.stringify(blindItems)).not.toContain('textbook_quote');
  });

  it('creates three self-contained blind prompts for 200 items without metadata or fences', () => {
    const items = Array.from({ length: 200 }, (_, index) => ({
      ...pass1, id: `bulk-${index}`, question: `${pass1.question} [${index}] \`\`\``,
      audit: { secret: 'private-audit' }, correct_index: 1,
    }));
    const prompts = buildChunkedBlindPrompts(items, { chunkSize: 85 });
    expect(buildChunkedBlindPrompts(items)).toEqual(prompts);
    const chunks = prompts.map(extractAllJsonItems);
    expect(chunks.map(({ length }) => length)).toEqual([85, 85, 30]);
    expect(chunks.flat()).toEqual(items.map(({ id, subject, question, options }) => ({
      id, subject, question, options: options.map(({ text }) => text),
    })));
    for (const prompt of prompts) {
      expect(prompt).toContain('شما ممیز مستقل');
      for (const secret of [
        '```', '"correct"', '"correct_index"', '"form_key_index"', '"explanation"',
        '"why_correct"', '"why_wrong"', '"textbook_quote"', 'private-audit',
        pass1.explanation, pass1.textbook_quote, pass1.math_check_steps!,
      ]) {
        expect(prompt).not.toContain(secret);
      }
    }
  });

  it('validates chunk size and rejects duplicate IDs even across chunk boundaries', () => {
    for (const chunkSize of [0, -1, 1.5, Infinity, NaN]) {
      expect(() => buildChunkedBlindPrompts([pass1], { chunkSize })).toThrow('--chunk-size');
    }
    expect(() => buildChunkedBlindPrompts([pass1, pass1], { chunkSize: 1 })).toThrow();
    expect(buildChunkedBlindPrompts([])).toEqual([]);
  });

  it('blocks answer markings embedded in the stem or option text', () => {
    const marked = {
      ...pass1,
      options: pass1.options.map((option) => option.correct ? { ...option, text: `${option.text} ✓` } : option),
    };
    expect(() => buildBlindAuditPayload([marked])).toThrow();
    expect(decide(marked).quarantinedItems[0].audit.quarantine_reasons)
      .toContain('sanity_inline_answer_annotation');
  });

  it('accepts flat options and fails closed on malformed or repeated IDs', () => {
    const flat = { ...pass1, options: ['الف', 'ب', 'ج', 'د'], correct_index: 1, why: 'PRIVATE' };
    expect(buildBlindAuditPayload([flat]).promptText).not.toContain('PRIVATE');
    expect(() => buildBlindAuditPayload([pass1, pass1])).toThrow();
    expect(() => buildBlindAuditPayload([{ ...pass1, options: [null, 'الف', 'ب', 'ج'] }])).toThrow();
  });
});

describe('deterministic sanity checks', () => {
  it('finds equal and near-identical options after canonicalizing letters and digits', () => {
    const options = canonical.options.map((option, i) => ({
      ...option, text: ['كتاب ۱۲', 'کتاب ١٢', 'یک عبارت با نه واژه برای نمونه تعداد مناسب', 'یک عبارت با نه واژه برای نمونه تعداد مناسب دیگر'][i],
    }));
    expect(runSanityChecks({ ...canonical, options })).toEqual(expect.arrayContaining([
      'sanity_duplicate_options_1_2', 'sanity_duplicate_options_3_4',
    ]));
  });

  it('flags placeholders, mismatched explanations, and unbalanced parentheses', () => {
    const options = canonical.options.map((option, index) => {
      if (index === 0) return { ...option, text: 'گزینه ۱' };
      if (index === 1) return { ...option, why_wrong: 'دلیل ناسازگار' };
      if (index === 2) return { ...option, text: 'نمونه ( توضیح' };
      return { ...option, why_wrong: '...' };
    });
    expect(runSanityChecks({ ...canonical, question: 'TODO (', options })).toEqual(expect.arrayContaining([
      'sanity_stem_short_or_placeholder', 'sanity_unbalanced_stem_parentheses',
      'sanity_option_1_short_or_placeholder', 'sanity_option_2_explanation',
      'sanity_option_3_unbalanced_parentheses', 'sanity_option_4_explanation',
    ]));
  });

  it('keeps distinct numeric signs and decimals apart', () => {
    const options = canonical.options.map((option, i) => ({ ...option, text: ['-۳', '۳', '۰٫۵', '۰٫۶'][i] }));
    expect(runSanityChecks({ ...canonical, options })).toEqual([]);
  });
});

describe('automated consensus', () => {
  it('accepts three agreeing answers and fills in the reference from grade and page', () => {
    const report = decide();
    expect(report).toMatchObject({
      schemaVersion: 1, batchId: 'math-a', subject: node.subject, sourceLabel: 'fixture',
      summary: { totalInput: 1, autoVerified: 1, tripleConsensus: 1, doubleBlind: 0, quarantined: 0, gateRejected: 0 },
    });
    expect(report.autoVerifiedItems[0]).toMatchObject({
      verified: true,
      chapter_ref: 'صنف 10، صفحهٔ ۲۸',
      audit: {
        decision: 'auto_verified', tier: 'triple_consensus', form_key_index: 1, pass1_index: 1, pass2_index: 1,
        pass1_quote: quote, pass2_quote: secondQuote, quarantine_reasons: [],
      },
    });
  });

  it('accepts double-blind agreement for a missing key unless policy disables it', () => {
    const first = { ...pass1, form_key_index: null };
    expect(decide(first).autoVerifiedItems[0].audit.tier).toBe('double_blind');
    expect(evaluateConsensus([first], [pass2], [], { allowDoubleBlind: false }).quarantinedItems[0]
      .audit.quarantine_reasons).toContain('double_blind_disabled');
  });

  it.each([
    [{}, { selected_index: 2 }, 'blind_answer_disagreement'],
    [{ form_key_index: 0 }, {}, 'form_key_conflict'],
    [{ form_key_index: 8 }, {}, 'invalid_form_key_index'],
    [{}, { ambiguous_or_flawed: true, flaw_reason: 'شاهد کافی نیست.' }, 'pass2_flagged_ambiguity_or_flaw'],
    [{ pass1_confidence: 'medium' }, {}, 'pass1_confidence_not_high'],
    [{}, { confidence: 'low' }, 'pass2_confidence_not_high'],
    [{ textbook_quote: 'ک و ت ا ه' }, {}, 'pass1_textbook_evidence_missing'],
    [{ textbook_quote: undefined }, {}, 'pass1_textbook_evidence_missing'],
    [{}, { textbook_quote: '' }, 'pass2_textbook_evidence_missing'],
    [{}, { textbook_page: ' ' }, 'pass2_textbook_evidence_missing'],
    [{ textbook_page: '', chapter_ref: '' }, {}, 'pass1_textbook_evidence_missing'],
    [{}, { reasoning_short: '' }, 'invalid_pass2_record'],
    [{}, { selected_index: '1' }, 'invalid_pass2_record'],
    [{ question: 'TODO (موضوع)' }, {}, 'sanity_stem_short_or_placeholder'],
  ])('quarantines unsafe input (%j, %j, %s)', (firstPatch, secondPatch, reason) => {
    const report = decide({ ...pass1, ...firstPatch }, { ...pass2, ...secondPatch });
    expect(report.summary).toMatchObject({ autoVerified: 0, quarantined: 1, gateRejected: 0 });
    expect(report.quarantinedItems[0].audit.quarantine_reasons).toContain(reason);
  });

  it('keeps printed-key conflicts blocked even when a caller disables the optional policy setting', () => {
    const report = evaluateConsensus([{ ...pass1, form_key_index: 2 }], [pass2], [],
      { requireTripleForKeyed: false });
    expect(report.quarantinedItems[0].audit.quarantine_reasons).toContain('form_key_conflict');
  });

  it('quarantines missing or duplicate blind records even when one matches', () => {
    const missing = evaluateConsensus([pass1], [], []);
    expect(missing.quarantinedItems[0].audit.quarantine_reasons).toContain('missing_pass2');
    const duplicate = evaluateConsensus([pass1], [pass2, { ...pass2, selected_index: 0 }], []);
    expect(duplicate.quarantinedItems[0].audit.quarantine_reasons).toContain('duplicate_pass2_id');
  });

  it('rejects an invalid curriculum ID, missing explanations, or duplicate Pass 1 IDs', () => {
    for (const first of [
      { ...pass1, curriculum_node_id: 'invalid-node' },
      { ...pass1, options: pass1.options.map(({ text, correct }) => ({ text, correct })) },
      null,
    ]) {
      expect(decide(first).summary).toMatchObject({ autoVerified: 0, gateRejected: 1 });
    }
    const duplicateIds = evaluateConsensus([pass1, pass1], [pass2], []);
    expect(duplicateIds.summary).toMatchObject({ autoVerified: 0, gateRejected: 2 });
  });

  it('rejects normalized and near duplicates against existing packs and within the batch', () => {
    const existing = { ...canonical, id: 'prior-pack-q' };
    const conflict = evaluateConsensus([pass1], [pass2], [existing]);
    expect(conflict.gateRejected[0].reasons.join()).toContain('Gate #4');
    expect(conflict.gateRejected[0].reasons.join()).toContain('prior-pack-q');

    const second = { ...pass1, id: 'next', question: pass1.question.replace('؟', '، لطفاً؟') };
    const intraBatch = evaluateConsensus([pass1, second], [pass2, { ...pass2, id: second.id }], []);
    expect(intraBatch.summary).toMatchObject({ autoVerified: 1, gateRejected: 1 });
    expect(intraBatch.gateRejected[0].reasons.join()).toContain('near_duplicate');
  });

  it('rejects a mixed-subject batch instead of permitting an ambiguous pack destination', () => {
    const physics = getCurriculumNode('phys-10-optics')!;
    const second = { ...pass1, id: 'physics-2', subject: physics.subject, topic: physics.title,
      curriculum_node_id: physics.id };
    expect(evaluateConsensus([pass1, second], [pass2], []).summary)
      .toMatchObject({ autoVerified: 0, gateRejected: 2 });
  });
});

describe('canonical publication', () => {
  it('writes approved canonical rows and drops quarantined, rejected and private fields', () => {
    const quarantined = { ...pass1, id: 'quarantine-2', question: 'تالی چه پیوندی با شرط مطرح‌شده دارد؟' };
    const rejected = { ...pass1, id: 'invalid-3', curriculum_node_id: 'invalid' };
    const report = evaluateConsensus([pass1, quarantined, rejected], [pass2], []);
    const additions = publishAutoVerifiedToPack(report, [], []);
    expect(additions).toHaveLength(1);
    expect(additions[0]).toMatchObject({ id: pass1.id, verified: true, options: pass1.options });
    for (const key of ['audit', 'textbook_quote', 'textbook_page', 'form_key_index', 'pass1_confidence', 'math_check_steps']) {
      expect(additions[0]).not.toHaveProperty(key);
    }
    expect(report.quarantinedItems.map(({ id }) => id)).toEqual([quarantined.id]);
    expect(report.gateRejected.map(({ id }) => id)).toEqual([rejected.id]);
  });

  it('rechecks the bank, packs, audit metadata and canonical fields at publication time', () => {
    const report = decide();
    expect(publishAutoVerifiedToPack(report, [canonical], [])).toEqual([]);
    expect(publishAutoVerifiedToPack(report, [], [{ ...canonical, id: 'bank-duplicate' }])).toEqual([]);
    const [item] = report.autoVerifiedItems;
    for (const changed of [
      { ...item, audit: { ...item.audit, pass2_index: 0 } },
      { ...item, audit: { ...item.audit, decision: 'quarantined' as const } },
      { ...item, curriculum_node_id: 'bad-node' },
      { ...item, verified: false },
    ]) {
      expect(publishAutoVerifiedToPack({ ...report, autoVerifiedItems: [changed] }, [], [])).toEqual([]);
    }
    expect(publishAutoVerifiedToPack({
      ...report, gateRejected: [{ index: 0, id: item.id, reasons: ['blocked'] }],
    }, [], [])).toEqual([]);
  });
});


describe('saved report filenames', () => {
  it('accepts a safe single .json basename', () => {
    expect(isSafeReportFilename('batch-math_1405.json')).toBe(true);
    expect(isSafeReportFilename('1.json')).toBe(true);
  });

  it.each([
    '../batch.json', 'nested/batch.json', 'nested\\batch.json', '/batch.json',
    '..\\batch.json', 'file.txt', 'file.json.bak', 'file.JSON',
    '%2e%2e%2fbatch.json', 'file.json?other=true', 'file.json\n', '', null,
  ])('rejects unsafe input %j', (filename) => {
    expect(isSafeReportFilename(filename)).toBe(false);
  });
});

describe('human quarantine review', () => {
  const opposing = { ...pass2, selected_index: 0, reasoning_short: 'داور مقدم را انتخاب کرده است.' };
  const makeReport = () => decide(pass1, opposing);

  it('recovers candidates and both reasoning paths from old saved reports', () => {
    const report = makeReport();
    report.quarantinedItems = report.quarantinedItems.map(({ id, question, audit }) => ({ id, question, audit }));
    const [item] = buildQuarantineItems(report, [pass1], [opposing]);
    expect(item.candidate).toMatchObject({ options: pass1.options, explanation: pass1.explanation, verified: false });
    expect(item.pass2Reasoning).toBe(opposing.reasoning_short);
    expect(buildQuarantineItems(report)[0].candidate).toBeUndefined();
  });

  it('approves Pass 1 and drops private data when using the canonical merge gates', () => {
    const report = makeReport();
    const [item] = buildQuarantineItems(report);
    const record = resolveQuarantineItem(item, { id: item.id, action: 'approve-pass1', note: ' بررسی شد ' }, () => 0);
    expect(record).toMatchObject({ resolvedAt: '1970-01-01T00:00:00.000Z', resolvedBy: 'human-review', note: 'بررسی شد' });
    const approved = record.approvedQuestion!;
    expect(approved.options[1].correct).toBe(true);
    expect(validateCanonicalQuestion(approved)).toEqual([]);
    expect(selectReviewedQuestions(report, [approved], []).additions).toEqual([approved]);
    expect(selectReviewedQuestions(report, [approved], [approved]).skippedDuplicates).toBe(1);
    expect(publishAutoVerifiedToPack(report, [], [])).toEqual([]);
  });

  it('requires explicit explanation review and aligns the four options for Pass 2', () => {
    const [item] = buildQuarantineItems(makeReport());
    const base = { id: item.id, action: 'approve-pass2' as const };
    expect(() => resolveQuarantineItem(item, base)).toThrow('هم‌خوانی توضیح‌ها');
    expect(() => resolveQuarantineItem(item, { ...base, confirmExplanation: true })).toThrow('برای تغییر پاسخ');
    const repaired = {
      ...base, confirmExplanation: true, explanation: 'در صورت بازنویسی سؤال، مقدم پاسخ مورد نظر است.',
      options: pass1.options.map(({ text }, i) => ({
        text, explanation: i === 0 ? 'مقدم شرط گزاره را بیان می‌کند.' : 'این گزینه شرط اصلی گزاره نیست.',
      })),
    };
    const approved = resolveQuarantineItem(item, repaired).approvedQuestion!;
    expect(approved.options.map(({ correct }) => correct)).toEqual([true, false, false, false]);
    expect(approved.options[0]).toHaveProperty('why_correct');
    expect(approved.options[0]).not.toHaveProperty('why_wrong');
    expect(approved.options[1]).toHaveProperty('why_wrong');
    expect(validateCanonicalQuestion(approved)).toEqual([]);
  });

  it('requires human confirmation even when Pass 2 keeps the original answer', () => {
    const report = decide(pass1, { ...pass2, confidence: 'medium' });
    const [item] = buildQuarantineItems(report);
    expect(resolveQuarantineItem(item, {
      id: item.id, action: 'approve-pass2', confirmExplanation: true,
    }).approvedQuestion?.options[1].correct).toBe(true);
  });

  it('persists an append-only audit, validates publication, and excludes the latest rejection', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kankor-quarantine-'));
    const report = makeReport();
    const reportFile = `${report.batchId}.json`;
    const options = { dir, readReport: () => report, now: () => 0 };
    const id = pass1.id;
    try {
      const { file } = saveQuarantineDecisions(reportFile, [{ id, action: 'approve-pass1' }], options);
      expect(loadQuarantineTriage(reportFile, options).items[0].resolution?.action).toBe('approve-pass1');
      expect(publishQuarantineResolutions(reportFile, {
        ...options,
        rebuildShards: true,
        publishReviewed: (source, approved, shards) => {
          expect(shards).toBe(true);
          expect(selectReviewedQuestions(source, approved, []).additions.map(({ id }) => id)).toEqual([pass1.id]);
          return { publishedCount: 1, totalPackCount: 1, shardCount: 1, skippedDuplicates: 0 };
        },
      }).publishedCount).toBe(1);
      saveQuarantineDecisions(reportFile, [{ id, action: 'reject', note: 'شاهد کافی نیست.' }], options);
      const artifact = JSON.parse(readFileSync(file, 'utf8'));
      expect(artifact.decisions).toMatchObject([
        { id, action: 'approve-pass1', resolvedBy: 'human-review' },
        { id, action: 'reject', resolvedBy: 'human-review', note: 'شاهد کافی نیست.' },
      ]);
      expect(artifact.decisions[1]).not.toHaveProperty('approvedQuestion');
      expect(() => publishQuarantineResolutions(reportFile, options)).toThrow('سؤال تأیید‌شده');
      expect(() => loadQuarantineTriage(reportFile, {
        ...options, readReport: () => ({ ...report, sourceLabel: 'different report' }),
      })).toThrow('نسخهٔ کنونی گزارش');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
