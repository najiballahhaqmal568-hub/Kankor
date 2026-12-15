import { describe, expect, it } from 'vitest';
import { read } from './evidence.mjs';
import { questionErrors } from './gate.mjs';
import { normalizePass1, buildBlindAuditPayload } from '../factory-pipeline.mjs';
import { validateCanonicalQuestion } from '../merge-batch.mjs';
import { validateVerbalSteps, validateWorkedSolution } from '../../src/data/workedSolution.mjs';

const bank = read('src/data/bank/questions.json').questions;
const originals = ['content/questions/batch0_core_57.json', 'content/questions/batch1_riazi.json', 'content/questions/batch2_riazi.json', 'content/questions/batch3_riazi.json']
  .flatMap(file => { const rows = read(file); return Array.isArray(rows) ? rows : rows.questions; });
const stems = {
  23: 'اگر مشتق اول یک تابع در هر نقطۀ یک انتروال باز مثبت باشد، تابع در همان انتروال چه خاصیتی دارد؟',
  34: 'داده‌های ۱، ۲ و ۳ تمام اعضای یک جامعهٔ آماری‌اند. انحراف معیاری این جامعه چند است؟',
  40: 'در معادلۀ ax² + bx + c = 0، ضرایب a، b و c اعداد حقیقی‌اند و a ≠ 0 است. در کدام حالت این معادله در ساحۀ اعداد حقیقی حل ندارد؟',
};

describe('clarified derivative, population and quadratic conditions', () => {
  for (const round of ['', 'r1-']) for (const number of [23, 34, 40]) {
    const suffix = round + 'q' + number;
    const q = bank.find(row => row.id === 'rahnamoon-1405-' + suffix);
    it('preserves source option order and key with an explicit adapted stem for ' + suffix, () => {
      const original = originals.find(row => row.id === q.id);
      expect(original).toBeDefined();
      const sourceTexts = original.options.map(o => typeof o === 'string' ? o : o.text);
      if (suffix === 'q34') {
        // Preserve the historical notation and compare mathematical meaning separately.
        expect(sourceTexts).toEqual(['2/3 زیر رادیکال (√(2/3))', '5/3 زیر رادیکال', '1/√3', '7/3 زیر رادیکال']);
        const canonicalTexts = ['√(2/3)', '√(5/3)', '1/√3', '√(7/3)'];
        expect(q.options.map(o => o.text)).toEqual(canonicalTexts);
        const radicands = sourceTexts.map(text => text.match(/^(\d)\/3 زیر رادیکال/u)?.[1]);
        expect(radicands).toEqual(['2', '5', undefined, '7']);
        for (const i of [0, 1, 3]) expect(canonicalTexts[i]).toBe('√(' + radicands[i] + '/3)');
        expect(q.options[2].text).toBe(sourceTexts[2]);
      } else {
        expect(q.options.map(o => o.text)).toEqual(sourceTexts);
      }
      expect(q.options.findIndex(o => o.correct)).toBe(original.correct_index ?? original.options.findIndex(o => o.correct));
      expect(q.question).toBe(stems[number]);
      expect(q.source).toContain('اقتباس از رهنمون ۱۴۰۵');
      expect(q.chapter_ref).toBe({ 23: 'ریاضی — مشتق و کاربردهای آن', 34: 'ریاضی — احصائیه', 40: 'ریاضی — معادلات درجه دوم' }[number]);
      expect(q.verified).toBe(true);
      expect(questionErrors(q)).toEqual([]);
      expect(validateCanonicalQuestion(q)).toEqual([]);
      expect(validateVerbalSteps(q)).toEqual([]);
      expect(validateWorkedSolution(q.worked_solution, q.options)).toEqual([]);
      const normalized = normalizePass1(q);
      expect(normalized.errors).toEqual([]);
      expect(normalized.question.verbal_steps).toEqual(q.verbal_steps);
      expect(normalized.question.worked_solution).toEqual(q.worked_solution);
      const { blindItems, promptText } = buildBlindAuditPayload([normalized.question]);
      expect(Object.keys(blindItems[0]).sort()).toEqual(['id', 'options', 'question', 'subject']);
      expect(promptText).not.toContain(q.explanation);
    });

    if (number === 23) it('teaches a whole-interval increase without asserting a false converse for ' + suffix, () => {
      expect(q.worked_solution).toBeUndefined();
      const steps = q.verbal_steps.join(' ');
      for (const phrase of ['هر نقطۀ انتروال باز', 'فقط در یک نقطه', 'قضیۀ قیمت متوسط', 'نقطۀ میان', 'فرق اکس‌ها مثبت', 'اکیداً متزاید']) expect(steps).toContain(phrase);
      const decreasing = q.options.find(o => o.text === 'تابع متناقص است').why_wrong;
      expect(decreasing).toContain('مشتق صفر');
      expect(decreasing).toContain('منفی اکس به توان سه');
      expect(q.options.find(o => o.text === 'تابع ثابت است').why_wrong).toContain('مشتق آن صفر');
      // Positive derivative at one point does not force interval increase: x - x³.
      const f = x => x - x ** 3;
      expect(1 - 3 * 0 ** 2).toBeGreaterThan(0);
      expect(f(2)).toBeLessThan(f(1));
      // Strict decrease can coexist with zero derivative at zero: -x³.
      const g = x => -(x ** 3);
      expect(-3 * 0 ** 2).toEqual(-0);
      expect(g(1)).toBeLessThan(g(0));
      expect(g(0)).toBeLessThan(g(-1));
    });

    if (number === 34) it('recomputes each population step and distinguishes every distractor for ' + suffix, () => {
      const data = [1, 2, 3];
      const mean = data.reduce((a, b) => a + b, 0) / data.length;
      const deviations = data.map(x => x - mean);
      const sum = deviations.reduce((a, b) => a + b ** 2, 0);
      const variance = sum / data.length;
      expect(mean).toBe(2);
      expect(deviations).toEqual([-1, 0, 1]);
      expect(sum).toBe(2);
      expect(variance).toBeCloseTo(2 / 3);
      expect(Math.sqrt(variance)).toBeCloseTo(0.8164965809);
      expect(Math.sqrt(sum / (data.length - 1))).toBe(1);
      const w = q.worked_solution;
      expect(q.verbal_steps).toBeUndefined();
      expect(w.answer).toBe(q.options[0].text);
      expect(w.steps.map(s => s.math)).toEqual([
        'σ² = Σ(x − μ)² / n',
        `μ = \\frac{1 + 2 + 3}{3} = ${mean}`,
        'x − μ = −1 , 0 , 1',
        `(−1)² + 0² + 1² = ${sum}`,
        'σ² = \\frac{2}{3}', 'σ = √(2 ÷ 3) ≈ 0.816',
      ]);
      expect(w.givens).toContain('تمام جامعه');
      expect(w.trap).toContain('n − 1 = ۲');
      for (const phrase of ['شش تقسیم سه', 'منفی یک', 'مجموع مربع‌ها دو', 'دو را بر تعداد اعضا', 'جذر دو سوم', 'بر دو تقسیم نمی‌کنیم']) expect(w.narration).toContain(phrase);
      expect(q.options[1].why_wrong).toContain('۵');
      expect(q.options[2].why_wrong).toContain('مربع 1/√3 برابر ۱/۳');
      expect(q.options[3].why_wrong).toContain('۷');
      for (const wrongVariance of [5 / 3, 1 / 3, 7 / 3]) expect(wrongVariance).not.toBeCloseTo(variance);
    });

    if (number === 40) it('distinguishes negative, zero, positive and the false plus sign for ' + suffix, () => {
      const delta = (a, b, c) => b ** 2 - 4 * a * c;
      expect(delta(1, 0, 1)).toBe(-4); // x² + 1: no real roots.
      expect(delta(1, -2, 1)).toBe(0); // (x - 1)²: repeated real root.
      expect(delta(1, 0, -1)).toBe(4); // x² - 1: two real roots.
      expect(0 ** 2 + 4 * 1 * -1).toBe(-4);
      for (const x of [-1, 1]) expect(x ** 2 - 1).toBe(0);
      const plus = q.options[0].why_wrong;
      for (const phrase of ['b² + 4ac = −4', 'x = 1', 'x = −1']) expect(plus).toContain(phrase);
      expect(q.explanation).toContain('x = (−b ± √(b² − 4ac)) / (2a)');
      expect(q.options[1].why_correct).toContain('هیچ حل حقیقی');
      expect(q.options[2].why_wrong).toContain('دو حل حقیقی متفاوت');
      expect(q.options[3].why_wrong).toContain('x = −b / (2a)');
      expect(q.verbal_steps.join(' ')).toContain('صفر نمی‌شود');
      expect(q.verbal_steps.join(' ')).toContain('صفر یک حل حقیقی تکراری');
      expect(q.worked_solution).toBeUndefined();
    });
  }

  it('keeps the quarantined item disabled', () => {
    expect(bank.find(q => q.id === 'rahnamoon-1405-r1-q21').verified).toBe(false);
  });
});
