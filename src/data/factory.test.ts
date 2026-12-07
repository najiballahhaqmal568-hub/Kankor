import { describe, expect, it } from 'vitest';
import {
  buildBlindAuditPayload, evaluateConsensus, extractJsonFromGeminiText,
  isSafeReportFilename, publishAutoVerifiedToPack, runSanityChecks,
} from '../../scripts/factory-pipeline.mjs';
import { getCurriculumNode } from './curriculum';
import type { Pass1Record, Pass2BlindRecord } from './factorySchema';
import type { Question } from './schema';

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
const decide = (first: unknown = pass1, second: unknown = pass2) =>
  evaluateConsensus([first], [second], [], { batchId: 'math-a', sourceLabel: 'fixture' });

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
  });

  it('rejects invalid and ambiguous exports', () => {
    expect(() => extractJsonFromGeminiText('{"questions": invalid}')).toThrow();
    expect(() => extractJsonFromGeminiText('[{"id":1}]\n[{"id":2}]')).toThrow();
    expect(() => extractJsonFromGeminiText('{"questions":[],"items":[]}')).toThrow();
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
