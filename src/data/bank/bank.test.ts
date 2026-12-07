import { describe, expect, it, vi } from 'vitest';
import { normalizeQuestion, validateCanonicalQuestion } from '../../../scripts/merge-batch.mjs';
import { getCurriculumNode } from '../curriculum';
import { validateBank } from './index';
import rawBank from './questions.json';

const { questions } = rawBank;
const canonical = questions.find((question) => question.verified)!;
const unverifiedId = 'rahnamoon-1405-r1-q21';

describe('question bank', () => {
  it('has 116 unique IDs and complete, typed question and option records', () => {
    expect(questions).toHaveLength(116);
    expect(new Set(questions.map(({ id }) => id)).size).toBe(116);
    for (const question of questions) {
      // بررسی ساختار بانک شامل سؤال علامت‌خورده برای بازبینی هم می‌شود.
      expect(validateCanonicalQuestion({ ...question, verified: true }), question.id).toEqual([]);
      expect(typeof question.verified, question.id).toBe('boolean');
    }
  });

  it('uses the canonical title and a same-subject curriculum node for every row', () => {
    expect(rawBank.schema_version).toBe('0.5.0');
    expect(validateBank(questions)).toEqual([]);
    for (const question of questions) {
      expect(getCurriculumNode(question.curriculum_node_id), question.id).toMatchObject({
        subject: question.subject,
        title: question.topic,
      });
    }
  });

  it('flags mismatched primary or secondary references in development validation', () => {
    const nodeId = canonical.curriculum_node_id;
    expect(validateBank([{ ...canonical, curriculum_node_id: '' }])).toEqual([
      expect.stringContaining('curriculum_node_id'),
    ]);
    expect(validateBank([{ ...canonical, subject: 'کیمیا', secondary_node_ids: [nodeId, 'missing'] }])).toEqual([
      expect.stringContaining('مضمون'),
      expect.stringContaining('تکراری'),
      expect.stringContaining('موجود نیست'),
    ]);
  });

  it('uses the tested concept for assimilation and retains the derivative link for arc length', () => {
    expect(questions.find(({ id }) => id === 'rahnamoon-1405-q84')).toMatchObject({
      curriculum_node_id: 'bio-10-metabolism',
    });
    expect(questions.find(({ id }) => id === 'rahnamoon-1405-r1-q43')).toMatchObject({
      curriculum_node_id: 'math-12-integrals',
      secondary_node_ids: ['math-12-derivatives'],
    });
  });

  it('publishes the 115 verified questions and excludes only the question awaiting review', async () => {
    vi.stubEnv('PROD', true);
    vi.resetModules();
    try {
      const { ALL_QUESTIONS } = await import('./index');
      expect(ALL_QUESTIONS).toHaveLength(115);
      expect(ALL_QUESTIONS).toEqual(questions.filter(({ id }) => id !== unverifiedId));
      expect(ALL_QUESTIONS.every(({ verified }) => verified === true)).toBe(true);
      expect(questions.filter(({ verified }) => verified === false).map(({ id }) => id)).toEqual([unverifiedId]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe('merge-batch normalization', () => {
  it.each([
    null,
    false,
    'bad row',
    [],
    { ...canonical, options: { 0: canonical.options[0] } },
    { ...canonical, options: [null, ...canonical.options.slice(1)] },
    { ...canonical, options: [17, ...canonical.options.slice(1)] },
    { ...canonical, source: ' ' },
    { ...canonical, verified: 'true' },
    { ...canonical, options: [{ ...canonical.options[0], correct: 'true' }, ...canonical.options.slice(1)] },
  ].map((row) => ({ row })))('rejects malformed rows without throwing ($row)', ({ row }) => {
    const { question, errors } = normalizeQuestion(row);
    expect(question).toBeNull();
    expect(errors.length).toBeGreaterThan(0);
    expect(validateCanonicalQuestion(row).length).toBeGreaterThan(0);
  });

  it('projects only canonical question and option fields without mutating the input', () => {
    const raw = {
      ...canonical,
      note: 'extra',
      correct_index: 0,
      options: canonical.options.map((option) => ({ ...option, hint: 'extra' })),
    };
    expect(normalizeQuestion(raw)).toEqual({ question: canonical, errors: [] });
    expect(raw.note).toBe('extra');
    expect(raw.options.every(({ hint }) => hint === 'extra')).toBe(true);
  });

  const flat = {
    id: 'flat-fixture',
    subject: 'ریاضی',
    difficulty: 'سخت',
    topic: 'مشتق',
    chapter: 'مشتق توابع چندجمله‌ای',
    question: 'متن سؤال',
    options: ['الف', 'ب', 'ج', 'د'],
    correct_index: 1,
    why: 'دلیل درستی پاسخ',
    why_wrong: ['دلیل اول', '', 'دلیل سوم', 'دلیل چهارم'],
    source_form: 'رهنمون',
    verified: true,
  };

  it('preserves topic and chapter independently and normalizes aliases and explanations', () => {
    expect(normalizeQuestion(flat)).toEqual({
      errors: [],
      question: {
        id: flat.id,
        subject: 'ریاضیات',
        topic: 'مشتق و کاربردهای آن',
        curriculum_node_id: 'math-12-derivatives',
        difficulty: 'دشوار',
        question: flat.question,
        options: [
          { text: 'الف', correct: false, why_wrong: 'دلیل اول' },
          { text: 'ب', correct: true, why_correct: flat.why },
          { text: 'ج', correct: false, why_wrong: 'دلیل سوم' },
          { text: 'د', correct: false, why_wrong: 'دلیل چهارم' },
        ],
        explanation: flat.why,
        chapter_ref: flat.chapter,
        language: 'dari',
        source: flat.source_form,
        verified: true,
      },
    });
  });

  it('keeps a supplied chapter_ref when a flat row also has chapter', () => {
    const chapterRef = 'ارجاع بازبینی‌شده';
    expect(normalizeQuestion({ ...flat, chapter_ref: chapterRef }).question).toMatchObject({
      chapter_ref: chapterRef,
      curriculum_node_id: 'math-12-derivatives',
    });
  });

  it.each([
    { correct_index: '1' },
    { correct_index: 4 },
    { why_wrong: 'invalid' },
    { why_wrong: ['دلیل اول'] },
    { chapter: 42 },
    { topic: false },
  ])('rejects malformed flat fields without coercion (%j)', (patch) => {
    const { question, errors } = normalizeQuestion({ ...flat, ...patch });
    expect(question).toBeNull();
    expect(errors.length).toBeGreaterThan(0);
  });

  it('flags duplicate IDs without mutating the supplied set', () => {
    const known = new Set([canonical.id]);
    expect(validateCanonicalQuestion(canonical, known)).toEqual(['شناسهٔ سؤال تکراری است']);
    expect(validateCanonicalQuestion(canonical, new Set())).toEqual([]);
    expect(known).toEqual(new Set([canonical.id]));
  });
});

describe('Ingest Gate #3', () => {
  const { curriculum_node_id: primary, ...unmapped } = canonical;
  const derivative = 'math-12-derivatives';
  const integral = 'math-12-integrals';

  it('uses an explicit primary ID to synchronize topic and preserve chapter_ref', () => {
    const { question, errors } = normalizeQuestion({
      ...canonical,
      curriculum_node_id: derivative,
      topic: 'نگارش قدیمی',
    });
    expect(errors).toEqual([]);
    expect(question).toMatchObject({
      curriculum_node_id: derivative,
      topic: 'مشتق و کاربردهای آن',
      chapter_ref: canonical.chapter_ref,
    });
  });

  it.each(['مشتق و کاربردهای آن', '  كاربُرد   مشتق  '])('resolves a title or normalized alias (%s)', (topic) => {
    expect(normalizeQuestion({ ...unmapped, topic }).question).toMatchObject({
      curriculum_node_id: derivative,
      topic: 'مشتق و کاربردهای آن',
    });
  });

  it.each([
    ['تعلیمات اسلامی', 'islamic-11-fiqh', 'علوم دینی'],
    ['دینیات', 'islamic-11-fiqh', 'علوم دینی'],
    ['معارف اسلامی', 'islamic-11-fiqh', 'علوم دینی'],
    ['ادبیات دری', 'dari-10-grammar', 'دری'],
    ['لسان پشتو', 'pashto-10-grammar', 'پشتو'],
    ['لسان انگلیسی', 'english-12-conditionals', 'انگلیسی'],
    ['تاریخ افغانستان', 'hist-12-independence', 'تاریخ'],
    ['جغرافیا', 'geo-10-maps', 'جغرافیه'],
  ])('resolves subjects from their intake aliases (%s)', (subject, nodeId, canonicalSubject) => {
    const { title } = getCurriculumNode(nodeId)!;
    expect(normalizeQuestion({ ...unmapped, subject, topic: title }).question).toMatchObject({
      subject: canonicalSubject,
      curriculum_node_id: nodeId,
    });
  });

  it('rejects a missing ID with no matching title and refuses to replace an unknown explicit ID', () => {
    const noMatch = { ...unmapped, topic: 'نامعلوم' };
    const unknownId = { ...canonical, curriculum_node_id: 'missing' };
    for (const row of [noMatch, unknownId]) {
      expect(normalizeQuestion(row)).toMatchObject({
        question: null,
        errors: expect.arrayContaining([expect.stringContaining('curriculum_node_id')]),
      });
      expect(validateCanonicalQuestion(row)).toEqual([expect.stringContaining('curriculum_node_id')]);
    }
  });

  it('rejects a primary ID for another subject', () => {
    const row = { ...canonical, curriculum_node_id: 'phys-11-kinematics' };
    expect(normalizeQuestion(row)).toMatchObject({
      question: null,
      errors: expect.arrayContaining([expect.stringContaining('مضمون')]),
    });
    expect(validateCanonicalQuestion(row)).toEqual([expect.stringContaining('مضمون')]);
  });

  it('keeps only non-empty valid secondary arrays', () => {
    const main = { ...canonical, curriculum_node_id: derivative, topic: undefined };
    expect(normalizeQuestion({ ...main, secondary_node_ids: [integral] }).question).toMatchObject({
      secondary_node_ids: [integral],
    });
    expect(normalizeQuestion({ ...main, secondary_node_ids: [] }).question).not.toHaveProperty('secondary_node_ids');
  });

  it.each([
    { ids: null },
    { ids: 'math-12-integrals' },
    { ids: ['missing'] },
    { ids: [42] },
    { ids: ['math-12-integrals', 'math-12-integrals'] },
  ])('rejects invalid secondary IDs ($ids)', ({ ids }) => {
    expect(normalizeQuestion({ ...canonical, secondary_node_ids: ids })).toMatchObject({
      question: null,
      errors: expect.arrayContaining([expect.stringContaining('secondary_node_ids')]),
    });
  });

  it('rejects the primary ID in secondary_node_ids', () => {
    const row = { ...canonical, secondary_node_ids: [primary] };
    expect(normalizeQuestion(row)).toMatchObject({
      question: null,
      errors: expect.arrayContaining([expect.stringContaining('شناسهٔ گرهٔ اصلی')]),
    });
  });
});
