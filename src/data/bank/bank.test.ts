import { describe, expect, it, vi } from 'vitest';
import { normalizeQuestion, validateCanonicalQuestion } from '../../../scripts/merge-batch.mjs';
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
        topic: 'مشتق',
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
