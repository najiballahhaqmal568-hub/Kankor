import { describe, expect, it } from 'vitest';
import { t } from '../lib/i18n';
import { CALC_CATEGORIES, CALC_ROUND_SIZE, generateCalcDrill, type CalcDrillQuestion } from './calcClubEngine';
import { segmentMathText } from './mathText';

const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sub = '₀₁₂₃₄₅₆₇₈₉';
const decode = (value: string, digits: string) => Number([...value]
  .map((digit) => digit === '⁻' ? '-' : digits.indexOf(digit)).join(''));
const numeric = (value: string) => Number(value.replace('−', '-'));

function evaluated(text: string): number {
  const sci = text.match(/^([\d.]+) × 10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/u);
  if (sci) return Number(sci[1]) * 10 ** decode(sci[2], sup);
  const number = text.replace(/ (?:km\/h|m\/s|mol\/L|K|°C|m²|L)$/u, '').replace(/%$/u, '');
  return number.split(' + ').reduce((sum, term) => {
    const [numerator, denominator = '1'] = term.split('/');
    const radical = numerator.match(/^(−?)√(\d+)$/u);
    const value = radical ? (radical[1] ? -1 : 1) * Math.sqrt(Number(radical[2])) : numeric(numerator);
    return sum + value / Number(denominator);
  }, 0);
}

function trig(term: string) {
  const [, fn, angle] = term.match(/^(sin|cos|tan) (.+)$/u)!;
  const radians = angle.match(/^\((\d*)π\/(\d+)\)$/u);
  const value = radians ? Number(radians[1] || 1) * Math.PI / Number(radians[2]) : Number(angle.slice(0, -1)) * Math.PI / 180;
  if (fn === 'sin') return Math.sin(value);
  return fn === 'cos' ? Math.cos(value) : Math.tan(value);
}

// Independent numerical checks for the bounded templates. Production uses exact arithmetic.
function expected({ category, expression, promptKey }: CalcDrillQuestion): number {
  switch (category) {
    case 'decimal_roots':
      if (expression.startsWith('√')) return Math.sqrt(Number(expression.slice(2, -1)));
      if (expression.startsWith('∛')) return Math.cbrt(Number(expression.slice(2, -1)));
      return Number(expression.slice(1, -2)) ** 2;
    case 'powers_of_ten': {
      const [a, b] = [...expression.matchAll(/\(([^()]+)\)/gu)].map((match) => evaluated(match[1]));
      return expression.includes(' / ') ? a / b : a * b;
    }
    case 'logs_exponents': {
      const log = expression.match(/^log([₀₁₂₃₄₅₆₇₈₉]+)\((.+)\)$/u);
      if (log) return Math.log(evaluated(log[2])) / Math.log(decode(log[1], sub));
      return expression.split(' × ').reduce((product, term) => {
        const [, base, exponent] = term.match(/^(\d+)([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/u)!;
        return product * Number(base) ** decode(exponent, sup);
      }, 1);
    }
    case 'trig_angles':
      return expression.split(' + ').reduce((sum, term) => sum + trig(term), 0);
    case 'units_chem': {
      const molarity = expression.match(/^n = ([\d.]+) mol, V = (\d+) mL$/u);
      if (molarity) return 1000 * Number(molarity[1]) / Number(molarity[2]);
      const [amount, from] = expression.split(' ');
      const source = numeric(amount);
      switch (from) {
        case 'km/h': return source / 3.6;
        case 'm/s': return source * 3.6;
        case '°C': return source + 273;
        case 'K': return source - 273;
        case 'cm²': return source / 10_000;
        default: return source / 1000;
      }
    }
    case 'fast_percent_digits': {
      if (promptKey === 'calc.prompt.powerDigit') {
        const [, base, exponent] = expression.match(/^(\d+)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/u)!;
        return Number(BigInt(base) ** BigInt(decode(exponent, sup)) % 10n);
      }
      if (promptKey === 'calc.prompt.asPercent') return 100 * evaluated(expression);
      const [a, b] = expression.split(' × ');
      return evaluated(a) * Number(b) / (a.endsWith('%') ? 100 : 1);
    }
  }
}

describe('calculator-free drills', () => {
  it('replays a seed exactly and changes the results with another seed', () => {
    for (const category of CALC_CATEGORIES) {
      expect(generateCalcDrill(category)).toEqual(generateCalcDrill(category));
      expect(generateCalcDrill(category, 2026)).toEqual(generateCalcDrill(category, 2026));
      expect(generateCalcDrill(category, 1)).not.toEqual(generateCalcDrill(category, 2));
    }
  });

  it.each(CALC_CATEGORIES)('generates exact, unique and bilingual items in %s', (category) => {
    for (let seed = 0; seed < 80; seed++) {
      const round = generateCalcDrill(category, seed);
      expect(round).toHaveLength(CALC_ROUND_SIZE);
      expect(new Set(round.map(({ expression }) => expression)).size).toBe(round.length);
      expect(new Set(round.map(({ id }) => id)).size).toBe(round.length);
      for (const question of round) {
        expect(question.category).toBe(category);
        expect(question.options).toHaveLength(4);
        const correct = question.options.filter((option) => option.correct);
        expect(correct).toHaveLength(1);
        const renderedNumbers = question.options.map((option) => evaluated(option.text));
        expect(renderedNumbers.every(Number.isFinite), question.options.map(({ text }) => text).join(' | ')).toBe(true);
        expect(new Set(renderedNumbers.map((value) => value.toPrecision(12))).size).toBe(4);
        const actual = evaluated(correct[0].text);
        expect(Math.abs(actual - expected(question)) / Math.max(Math.abs(actual), 1e-12)).toBeLessThan(1e-9);
        const reasons = question.options.filter((option) => !option.correct).map((option) => option.whyWrongKey!);
        expect(new Set(reasons).size).toBe(3);
        expect(reasons.every(Boolean)).toBe(true);
        for (const lang of ['fa-AF', 'ps-AF'] as const) {
          expect(t(question.promptKey, undefined, lang)).toBeTruthy();
          expect(t(question.shortcutKey, question.shortcutParams, lang)).toBeTruthy();
          for (const key of reasons) expect(t(key, undefined, lang)).toBeTruthy();
        }
        for (const expression of [question.expression, question.shortcutExpression!, ...question.options.map(({ text }) => text)]) {
          expect(expression).not.toMatch(/\d\.\d{12,}/u);
          expect(segmentMathText('$' + expression + '$')).toEqual([{ text: expression, isMath: true }]);
        }
      }
    }
  });
});
