import { describe, expect, it } from 'vitest';
import { validateWorkedSolution } from '../../src/data/workedSolution.mjs';
import { buildBlindAuditPayload, normalizePass1 } from '../factory-pipeline.mjs';
import { read, digest, normalize } from './evidence.mjs';
import { buildLensPack } from './export-lenses.mjs';
import { guardPublication, questionErrors } from './gate.mjs';
import { checkLenses } from './lenses.mjs';

const pack = buildLensPack();
const first = pack.questions[0];
const solution = first.worked_solution;

describe('optional numeric steps', () => {
  it('retains solutions in both input shapes but withholds them from the blind solver', () => {
    const flat = {
      ...first,
      options: first.options.map((o) => o.text),
      why: first.explanation,
      correct_index: first.options.findIndex((o) => o.correct),
      why_wrong: first.options.map((o) => o.why_wrong ?? ''),
    };
    for (const input of [first, flat]) {
      const { question, errors } = normalizePass1(input);
      expect(errors).toEqual([]);
      expect(question.worked_solution).toEqual(solution);
      const { blindItems, promptText } = buildBlindAuditPayload([question]);
      expect(Object.keys(blindItems[0]).sort()).toEqual(['id', 'options', 'question', 'subject']);
      expect(promptText).not.toContain(solution.narration);
    }
    const { worked_solution, ...legacy } = first;
    expect(normalizePass1(legacy).question).not.toHaveProperty('worked_solution');
    expect(() => guardPublication([legacy])).not.toThrow();
  });

  it.each([
    ['wrong answer', { answer: '۴۱' }],
    ['missing condition', { shortcut: { math: 'q = 42' } }],
    ['bad step count', { steps: solution.steps.slice(0, 1) }],
    ['markup', { trap: '<b>نکته</b>' }],
    ['no substitution', { steps: Array(2).fill({ text: 'فورمول', math: 'F = m × a' }) }],
    ['nested fraction', { steps: [...solution.steps, { text: 'کسر', math: '\\frac{1}{\\frac{2}{3}}' }] }],
    ['missing denominator', { steps: [...solution.steps, { text: 'کسر', math: '\\frac{1}{}' }] }],
    ['unexpected key', { other: true }],
  ])('rejects %s in ingestion and release checks', (_, changes) => {
    const q = { ...first, worked_solution: { ...solution, ...changes } };
    expect(normalizePass1(q).errors.join(' ')).toContain('worked_solution');
    expect(questionErrors(q)).toContain('worked_solution');
  });

  it('checks the selected core examples against independently computed values', () => {
    const bank = read('src/data/bank/questions.json').questions;
    const expected = {
      'r1-q2': 1 / 4 + 0.5 / 5,
      'r1-q15': 64 / (5 - 1),
      'r1-q25': (7 * 6) / 2,
      'r1-q37': (2 * 0 + 1) / (0 + 6),
      'r1-q48': 56 - 26,
      'r1-q57': (100 / 1000) * 10,
      'r1-q58': (4 * 36) / 18,
      q67: 32 * 30 * Math.cos(Math.PI / 3),
      q70: 50 / (10 * 2),
      q25: Array.from({ length: 7 }, (_, i) => i).reduce((a, b) => a + b),
      q37: 1 / 6,
      q48: 56 - 26,
      q57: 100 * 10 / 1000,
      q58: 36 / (18 / 4),
      q63: 32 / 8 ** 2,
      q65: 6 / Math.sin(Math.PI / 6),
      q66: 10 * Math.sqrt(2 * 20 / 10),
    };
    for (const [suffix, result] of Object.entries(expected)) {
      const q = bank.find((q) => q.id === 'rahnamoon-1405-' + suffix);
      expect(q.verified).toBe(true);
      const w = q.worked_solution;
      expect(validateWorkedSolution(w, q.options)).toEqual([]);
      const [, n, d] = normalize(w.answer).match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?/);
      expect(Number(n) / Number(d ?? 1)).toBeCloseTo(result);
      expect(w.narration).toBeTruthy();
    }
  });

  it('recomputes all lens questions and shows the common denominator for 14 and 21', () => {
    const specs = read('content/knowledge/lenses-checks.json');
    expect(pack.questions).toHaveLength(16);
    expect(pack.sha256).toBe(digest(pack.questions));
    for (const q of pack.questions) {
      expect(checkLenses(q, specs[q.id]).status).toBe('pass');
      expect(validateWorkedSolution(q.worked_solution, q.options)).toEqual([]);
    }
    expect(solution.steps[1].math).toContain('\\frac{3}{42} − \\frac{2}{42}');
    expect(solution.answer).toBe('۴۲');
  });

  it('holds even a syntactically valid lens solution if an intermediate step was changed', () => {
    const q = structuredClone(first);
    q.worked_solution.steps[1].math = '2 + 2 = 5';
    expect(questionErrors(q)).toEqual([]);
    expect(() => guardPublication([q])).toThrow();
  });
});
