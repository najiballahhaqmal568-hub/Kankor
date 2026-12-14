import { describe, expect, it } from 'vitest';
import { read, normalize } from './evidence.mjs';
import { questionErrors } from './gate.mjs';

const bank = read('src/data/bank/questions.json').questions;
const find = id => bank.find(q => q.id === 'rahnamoon-1405-' + id);
const checks = [
  ['q1 r1-q1', 'y=(x−2)²+2', '2 − 2'],
  ['q8', 'به طرف چپ', '−2 − 0'],
  ['r1-q8', 'به طرف راست', '0 − (−2)'],
  ['q21', 'به طرف بالا', '0 + 2'],
  ['q14 r1-q14', String((2 * 3 + 1) - (2 * 2 + 1)), '3 − 1'],
  ['q19 r1-q19', (3 * 1 + 3 * 2) + '/2', '12 − 3'],
  ['q22 r1-q22', (2 * 4) + 'x−3', '4 × 2x'],
  ['q24 r1-q24', '8n+' + (30 - 2 * 8), '30 − 8'],
  ['q26 r1-q26', (360 * 100 / 400) + '°', '360° ÷ 4'],
  ['q30 r1-q30', (3 * 180 / 4) + '°', '3 × 45°'],
  ['q33 r1-q33', (5 - 2) + 'i+j', '7 − 6 = 1'],
  ['q34 r1-q34', '√(' + (1 + 4 + 9 - 3 * 2 ** 2) + '/3)', '√(2 ÷ 3)'],
  ['q39 r1-q39', '2/29 − 5/29 i', '4 + 25 = 29'],
  ['q41 r1-q41', '1', '3 − 2'],
  ['q47 r1-q47', 'Cr', '2 × (6 − 3) = 6'],
  ['r1-q13', 'محور y', 'y² = 25'],
  ['r1-q16', 'm(1+n)+1', '2 − 1 = 1'],
  ['r1-q18', '10³', '10 × 10 × 10'],
  ['r1-q20', String(5 ** 2), '5 × 5'],
  ['r1-q27', '√' + (4 + 25) + '/' + Math.sqrt(4), '4 + 25'],
  ['r1-q35', String((1 - 9) + (3 * 9 - 1)), '2 × 9'],
  ['r1-q42', String(Math.sqrt(Math.sin(0) + Math.cos(0))), '√(0 + 1)'],
  ['r1-q43', '(1/4)∫₀⁴ √(16+9x⁴) dx', '3 × 3'],
];

describe('existing math and chemistry variants', () => {
  for (const [ids, expected, intermediate] of checks) {
    for (const id of ids.split(' ')) {
      it('checks the keyed expression and an intermediate result for ' + id, () => {
        const q = find(id);
        expect(questionErrors(q)).toEqual([]);
        const w = q.worked_solution;
        const clean = s => normalize(s.replace(/^PQ = |^2\/3 زیر رادیکال \((.+)\)$/u, '$1'));
        expect(q.options.filter(o => clean(o.text) === clean(expected))).toEqual([q.options.find(o => o.correct)]);
        expect(w.steps.some(s => s.math.includes(intermediate))).toBe(true);
        expect(w.trap).toBeTruthy();
        expect(w.narration).toBeTruthy();
      });
    }
  }
  it('cross-checks the complex reciprocal, oxidation balance and arc-length factor', () => {
    const [a, b] = find('q39').worked_solution.answer.split(' − ').map(part => {
      const [n, d] = part.replace(' i', '').split('/').map(Number);
      return n / d;
    });
    expect(2 * a + 5 * b).toBeCloseTo(1);
    expect(5 * a - 2 * b).toBeCloseTo(0);
    const initial = (-2 - 7 * (-2)) / 2;
    expect(2 * (initial - 3)).toBe(6);
    for (const x of [0, 0.5, 1, 3, 4]) {
      expect(Math.hypot(1, 0.75 * x ** 2)).toBeCloseTo(Math.sqrt(16 + 9 * x ** 4) / 4);
    }
  });
});
