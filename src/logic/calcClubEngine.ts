import { CALC_ROUND_SIZE, type CalcCategory } from '../data/calcClub';

import type { TranslationKey } from '../lib/i18n';

export { CALC_CATEGORIES, CALC_ROUND_SIZE, type CalcCategory } from '../data/calcClub';

const DEFAULT_SEED = 0x4b414e4b;

type PromptKey = Extract<TranslationKey, `calc.prompt.${string}`>;
type ShortcutKey = Extract<TranslationKey, `calc.short.${string}`>;
type WrongKey = Extract<TranslationKey, `calc.wrong.${string}`>;
type WrongReason = WrongKey extends `calc.wrong.${infer Reason}` ? Reason : never;

type Params = Record<string, string | number>;
export interface CalcDrillOption {
  text: string;
  correct: boolean;
  whyWrongKey?: WrongKey;
  whyWrongParams?: Params;
}

export interface CalcDrillQuestion {
  id: string;
  category: CalcCategory;
  promptKey: PromptKey;
  expression: string;
  options: CalcDrillOption[];
  shortcutKey: ShortcutKey;
  shortcutParams?: Params;
  shortcutExpression?: string;
}

type Integer = (min: number, max: number) => number;
type Fraction = { n: bigint; d: bigint };
type Exact = Fraction | string;
type Trap = readonly [answer: Exact, reason: WrongReason, params?: Params];
type Draft = Omit<CalcDrillQuestion, 'id' | 'category' | 'options'> & {
  answer: Exact;
  traps: readonly [Trap, Trap, Trap];
  format?: (answer: Exact) => string;
};

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b;
  while (y) [x, y] = [y, x % y];
  return x;
}

function fraction(n: number | bigint, d: number | bigint = 1): Fraction {
  const num = BigInt(n);
  const den = BigInt(d);
  const common = gcd(num, den);
  return { n: num / common, d: den / common };
}

const multiply = (a: Fraction, b: Fraction) => fraction(a.n * b.n, a.d * b.d);
const divide = (a: Fraction, b: Fraction) => fraction(a.n * b.d, a.d * b.n);
const negate = (a: Fraction) => fraction(-a.n, a.d);
const shift = (a: Fraction, places: number) => places < 0
  ? fraction(a.n, a.d * 10n ** BigInt(-places))
  : fraction(a.n * 10n ** BigInt(places), a.d);

// Use integer long division for terminating decimals. Preserve other values as reduced fractions.
function numberText(value: Fraction): string {
  const { n, d } = value;
  const sign = n < 0n ? '−' : '';
  const abs = n < 0n ? -n : n;
  let factors = d;
  for (const factor of [2n, 5n]) while (factors % factor === 0n) factors /= factor;
  if (factors !== 1n) return `${sign}${abs}/${d}`;
  let remainder = abs % d;
  let digits = '';
  while (remainder) {
    remainder *= 10n;
    digits += String(remainder / d);
    remainder %= d;
  }
  return `${sign}${abs / d}${digits ? '.' + digits : ''}`;
}

function text(value: Exact): string {
  return typeof value === 'string' ? value : numberText(value);
}

function scientificText(value: Exact): string {
  if (typeof value === 'string') return value;
  let exponent = 0;
  let coeff = value;
  // Every scientific exercise has a positive, nonzero coefficient.
  while (coeff.n >= 10n * coeff.d) { coeff = shift(coeff, -1); exponent++; }
  while (coeff.n < coeff.d) { coeff = shift(coeff, 1); exponent--; }
  return scientific(numberText(coeff), exponent);
}

const superscripts: Readonly<Record<string, string>> = {
  '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};
const subscripts: Readonly<Record<string, string>> = { '2': '₂', '3': '₃', '5': '₅', '1': '₁', '0': '₀' };
const power = (base: number, exponent: number) => String(base) + [...String(exponent)].map((s) => superscripts[s]).join('');
const scientific = (coeff: string, exponent: number) => `${coeff} × ${power(10, exponent)}`;
const pick = <T>(next: Integer, values: readonly T[]): T => values[next(0, values.length - 1)];

function decimalRoots(next: Integer): Draft {
  const variant = next(0, 2);
  const degree = variant === 2 ? 3 : 2;
  const places = variant === 1 ? 2 : next(1, 3);
  const coefficient = variant === 0 ? next(11, 39) : next(2, 9);
  const base = shift(fraction(coefficient), -places);
  const powered = shift(fraction(BigInt(coefficient) ** BigInt(degree)), -places * degree);
  if (variant === 1) {
    const expression = `(${numberText(base)})²`;
    return {
      promptKey: 'calc.prompt.value', expression, answer: powered, shortcutKey: 'calc.short.square',
      shortcutExpression: `${expression} = ${numberText(powered)}`,
      traps: [[shift(powered, 1), 'decimalHigh'], [shift(powered, -1), 'decimalLow'], [multiply(base, fraction(2)), 'double']],
    };
  }
  const expression = `${degree === 3 ? '∛' : '√'}(${numberText(powered)})`;
  return {
    promptKey: 'calc.prompt.value', expression, answer: base,
    shortcutKey: degree === 3 ? 'calc.short.cubeRoot' : 'calc.short.squareRoot',
    shortcutExpression: `(${numberText(base)})${degree === 3 ? '³' : '²'} = ${numberText(powered)}`,
    traps: [[shift(base, 1), 'decimalHigh'], [shift(base, -1), 'decimalLow'],
      places * (degree - 1) > 1 ? [shift(fraction(coefficient), -places * degree), 'keptRootPlaces'] : [powered, 'noRoot']],
  };
}

function powersOfTen(next: Integer): Draft {
  if (next(0, 1) === 0) {
    const a = fraction(next(25, 49), 10);
    const b = fraction(next(4, 9));
    const first = next(2, 7);
    const second = -next(2, 7);
    const exp = first + second;
    const product = multiply(a, b);
    const answer = shift(product, exp);
    const expression = `(${scientific(numberText(a), first)}) × (${scientific(numberText(b), second)})`;
    return {
      promptKey: 'calc.prompt.scientific', expression, answer, format: scientificText, shortcutKey: 'calc.short.sciProduct',
      shortcutExpression: `${scientific(numberText(product), exp)} = ${scientificText(answer)}`,
      traps: [[shift(product, first - second), 'subtractInProduct'],
        [shift(product, exp - 1), 'noCarry'], [shift(product, exp - 2), 'carryDown']],
    };
  }
  const b = fraction(next(11, 19), 10);
  const factor = pick(next, [2, 4, 5]);
  const a = multiply(b, fraction(factor));
  const first = -next(2, 5);
  const second = -next(6, 9);
  const exp = first - second;
  const answer = shift(fraction(factor), exp);
  const expression = `(${scientific(numberText(a), first)}) / (${scientific(numberText(b), second)})`;
  return {
    promptKey: 'calc.prompt.scientific', expression, answer, format: scientificText, shortcutKey: 'calc.short.sciDivision',
    shortcutExpression: `${numberText(a)} ÷ ${numberText(b)} = ${factor},   ${first} − (${second}) = ${exp}`
      .replace(/-/g, '−'),
    traps: [[shift(fraction(factor), first + second), 'addInDivision'],
      [shift(fraction(factor), -exp), 'reverseExponents'], [shift(fraction(1, factor), exp), 'reverseCoefficients']],
  };
}

function logsExponents(next: Integer): Draft {
  const variant = next(0, 3);
  if (variant === 3) {
    const first = -next(2, 4);
    const second = next(5, 7);
    const exponent = first + second;
    const expression = `${power(10, first)} × ${power(10, second)}`;
    return {
      promptKey: 'calc.prompt.value', expression, answer: shift(fraction(1), exponent),
      shortcutKey: 'calc.short.sameBase', shortcutExpression: `${expression} = ${power(10, exponent)}`,
      traps: [[shift(fraction(1), -first + second), 'sameBaseIgnoredSign'],
        [shift(fraction(1), first - second), 'subtractInProduct'], [fraction(exponent), 'exponentAsResult']],
    };
  }
  const base = pick(next, [2, 3, 5, 10]);
  const exponent = next(3, 6);
  const whole = BigInt(base) ** BigInt(exponent);
  const log = 'log' + [...String(base)].map((digit) => subscripts[digit]).join('');
  if (variant === 0) {
    return {
      promptKey: 'calc.prompt.value', expression: `${log}(${whole})`, answer: fraction(exponent),
      shortcutKey: 'calc.short.logPositive', shortcutExpression: `${power(base, exponent)} = ${whole}`,
      traps: [[fraction(-exponent), 'logSign'], [fraction(whole, base), 'logDivide'], [fraction(exponent - 1), 'onePowerShort']],
    };
  }
  const reciprocal = fraction(1, whole);
  const reciprocalText = base === 10 ? numberText(reciprocal) : `1/${whole}`;
  if (variant === 1) {
    return {
      promptKey: 'calc.prompt.value', expression: `${log}(${reciprocalText})`, answer: fraction(-exponent),
      shortcutKey: 'calc.short.logReciprocal', shortcutExpression: `${power(base, -exponent)} = ${reciprocalText}`,
      traps: [[fraction(exponent), 'logReciprocalSign'], [fraction(-whole), 'logDenominator'], [fraction(1 - exponent), 'reciprocalShort']],
    };
  }
  return {
    promptKey: 'calc.prompt.value', expression: power(base, -exponent), answer: reciprocal,
    shortcutKey: 'calc.short.negativePower', shortcutExpression: `${power(base, -exponent)} = 1/${power(base, exponent)} = ${reciprocalText}`,
    traps: [[fraction(whole), 'powerIgnoredSign'], [fraction(-whole), 'powerNegativeBase'], [negate(reciprocal), 'powerNegativeReciprocal']],
  };
}

function trigAngles(next: Integer): Draft {
  switch (next(0, 3)) {
    case 0: {
      const angle = pick(next, ['30°', '150°', '(π/6)', '(5π/6)', '390°']);
      return {
        promptKey: 'calc.prompt.exact', expression: `sin ${angle}`, answer: '1/2',
        shortcutKey: 'calc.short.sine', shortcutExpression: `sin ${angle} = sin 30° = 1/2`,
        traps: [['√3/2', 'sineComplement'], ['−1/2', 'sineQuadrant'], ['1', 'sineNinety']],
      };
    }
    case 1: {
      const angle = pick(next, ['120°', '240°', '(2π/3)', '(4π/3)']);
      return {
        promptKey: 'calc.prompt.exact', expression: `cos ${angle}`, answer: '−1/2',
        shortcutKey: 'calc.short.cosine', shortcutExpression: `cos ${angle} = −cos 60° = −1/2`,
        traps: [['1/2', 'cosineQuadrant'], ['−√3/2', 'cosineComplement'], ['−1', 'cosineStraight']],
      };
    }
    case 2: {
      const sine = pick(next, ['30°', '(π/6)', '150°']);
      const cosine = pick(next, ['60°', '(π/3)']);
      return {
        promptKey: 'calc.prompt.exact', expression: `sin ${sine} + cos ${cosine}`, answer: '1',
        shortcutKey: 'calc.short.trigSum', shortcutExpression: '1/2 + 1/2 = 1',
        traps: [['√3', 'bothComplements'], ['1/2', 'oneTerm'], ['1/4', 'multiplyHalves']],
      };
    }
    default: {
      const angle = pick(next, ['45°', '225°', '(π/4)', '(5π/4)']);
      return {
        promptKey: 'calc.prompt.exact', expression: `tan ${angle} + cos 0°`, answer: '2',
        shortcutKey: 'calc.short.tangent', shortcutExpression: 'tan 45° + cos 0° = 1 + 1 = 2',
        traps: [['1', 'cosineZero'], ['1 + √2/2', 'tangentAsSine'], ['0', 'subtractInstead']],
      };
    }
  }
}

function unitsChem(next: Integer): Draft {
  const variant = next(0, 6);
  if (variant <= 1) {
    const reverse = variant === 1;
    const source = fraction(next(2, 14) * (reverse ? 5 : 18));
    const factor = reverse ? fraction(18, 5) : fraction(5, 18);
    const answer = multiply(source, factor);
    const expression = `${numberText(source)} ${reverse ? 'm/s → km/h' : 'km/h → m/s'}`;
    return {
      promptKey: 'calc.prompt.convert', expression, answer,
      format: (value) => `${text(value)} ${reverse ? 'km/h' : 'm/s'}`,
      shortcutKey: reverse ? 'calc.short.speedUp' : 'calc.short.speedDown',
      shortcutExpression: `${numberText(source)} × ${factor.n}/${factor.d} = ${numberText(answer)}`,
      traps: [[divide(source, factor), 'speedInverse'], [source, 'skipUnit'], [shift(answer, -1), 'speedDecimal']],
    };
  }
  if (variant <= 3) {
    const reverse = variant === 3;
    const celsius = 5 * next(-6, 20);
    const source = reverse ? celsius + 273 : celsius;
    const offset = reverse ? -273 : 273;
    const answer = fraction(source + offset);
    const expression = `${numberText(fraction(source))} ${reverse ? 'K → °C' : '°C → K'}`;
    return {
      promptKey: 'calc.prompt.temperature', expression, answer,
      format: (value) => `${text(value)} ${reverse ? '°C' : 'K'}`,
      shortcutKey: reverse ? 'calc.short.kelvinDown' : 'calc.short.kelvinUp',
      shortcutExpression: `${numberText(fraction(source))} ${reverse ? '−' : '+'} 273 = ${numberText(answer)}`,
      traps: [[fraction(source - offset), 'temperatureSign'], [fraction(source), 'skipUnit'],
        [fraction(10 * source + offset, 10), 'temperatureDecimal']],
    };
  }
  if (variant <= 5) {
    const area = variant === 4;
    const source = fraction(next(2, 40) * (area ? 250 : 125));
    const places = area ? 4 : 3;
    const unit = area ? 'm²' : 'L';
    const answer = shift(source, -places);
    return {
      promptKey: 'calc.prompt.convert', expression: `${numberText(source)} ${area ? 'cm²' : 'mL'} → ${unit}`, answer,
      format: (value) => `${text(value)} ${unit}`,
      shortcutKey: area ? 'calc.short.area' : 'calc.short.volume',
      shortcutExpression: `${numberText(source)} ÷ ${power(10, places)} = ${numberText(answer)} ${unit}`,
      traps: [[shift(source, -2), area ? 'squareFactor' : 'millilitresHundred'],
        [shift(source, -(places + 1)), 'unitTooFar'], [shift(source, places), 'unitDirection']],
    };
  }
  const mol = fraction(next(1, 9), 4);
  const ml = pick(next, [125, 250, 500]);
  const litres = fraction(ml, 1000);
  const answer = divide(mol, litres);
  return {
    promptKey: 'calc.prompt.molarity', expression: `n = ${numberText(mol)} mol, V = ${ml} mL`, answer,
    format: (value) => `${text(value)} mol/L`,
    shortcutKey: 'calc.short.molarity', shortcutExpression: `M = ${numberText(mol)} / ${numberText(litres)} = ${numberText(answer)} mol/L`,
    traps: [[divide(mol, fraction(ml)), 'molarityRaw'], [shift(answer, -1), 'molarityHundred'], [multiply(mol, litres), 'molarityMultiply']],
  };
}

function fastPercentDigits(next: Integer): Draft {
  const variant = next(0, 3);
  if (variant === 0) {
    const factor = pick(next, [fraction(3, 20), fraction(1, 4), fraction(1, 8)]);
    const percent = shift(factor, 2);
    const amount = Number(factor.d) * next(5, 26);
    const answer = multiply(fraction(amount), factor);
    return {
      promptKey: 'calc.prompt.percentOf', expression: `${numberText(percent)}% × ${amount}`, answer,
      shortcutKey: 'calc.short.percentOf',
      shortcutExpression: `${numberText(percent)}% = ${factor.n}/${factor.d} → ${amount} × ${factor.n}/${factor.d} = ${numberText(answer)}`,
      traps: [[shift(answer, 1), 'decimalHigh'], [shift(answer, -1), 'decimalLow'],
        [fraction(BigInt(amount) * (factor.d - factor.n), factor.d), 'complement']],
    };
  }
  if (variant === 1) {
    const part = pick(next, [fraction(3, 8), fraction(5, 8), fraction(3, 20), fraction(7, 25), fraction(9, 20), fraction(11, 25)]);
    const answer = shift(part, 2);
    return {
      promptKey: 'calc.prompt.asPercent', expression: `${part.n}/${part.d}`, answer,
      format: (value) => `${text(value)}%`,
      shortcutKey: 'calc.short.fractionPercent',
      shortcutExpression: `${part.n}/${part.d} × 100% = ${numberText(answer)}%`,
      traps: [[shift(answer, 1), 'decimalHigh'], [shift(answer, -1), 'decimalLow'],
        [shift(fraction(part.d - part.n, part.d), 2), 'complement']],
    };
  }
  if (variant === 2) {
    const [oneA, oneB] = pick(next, [[7, 9], [8, 7], [3, 4], [6, 9], [2, 9]]);
    const a = 10 * next(2, 8) + oneA;
    const b = 10 * next(2, 8) + oneB;
    const product = a * b;
    const digit = product % 10;
    return {
      promptKey: 'calc.prompt.productDigit', expression: `${a} × ${b}`, answer: fraction(product),
      shortcutKey: 'calc.short.productDigit', shortcutExpression: `${oneA} × ${oneB} = ${oneA * oneB} → ${digit}`,
      traps: [[fraction(product - digit + (oneA + oneB) % 10), 'addDigits'],
        [fraction(product * 10), 'decimalHigh'], [fraction(a * (b - oneB)), 'dropOnes']],
    };
  }
  const base = pick(next, [2, 3, 7, 8]);
  const exponent = next(11, 39);
  const cycle = [1, 2, 3, 4].map((e) => Number(BigInt(base) ** BigInt(e) % 10n));
  const index = (exponent - 1) % cycle.length;
  return {
    promptKey: 'calc.prompt.powerDigit', expression: power(base, exponent), answer: fraction(cycle[index]),
    shortcutKey: 'calc.short.powerDigit',
    shortcutExpression: `(${cycle.join(', ')}) → ${exponent} = 4 × ${Math.floor(exponent / 4)} + ${exponent % 4} → ${cycle[index]}`,
    traps: [[fraction(cycle[(index + 3) % 4]), 'cycleBefore'], [fraction(cycle[(index + 1) % 4]), 'cycleAfter'],
      [fraction(cycle[(index + 2) % 4]), 'cycleOpposite']],
  };
}

const builders: Record<CalcCategory, (next: Integer) => Draft> = {
  decimal_roots: decimalRoots, powers_of_ten: powersOfTen, logs_exponents: logsExponents,
  trig_angles: trigAngles, units_chem: unitsChem, fast_percent_digits: fastPercentDigits,
};

/** Mulberry32 is used only to choose integers. All answer arithmetic is exact. */
function seededIntegers(seed: number): Integer {
  let state = seed >>> 0;
  return (min, max) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ state >>> 15, state | 1);
    bits ^= bits + Math.imul(bits ^ bits >>> 7, bits | 61);
    const sample = (bits ^ bits >>> 14) >>> 0;
    return min + sample % (max - min + 1);
  };
}

export function generateCalcDrill(category: CalcCategory, seed = DEFAULT_SEED): CalcDrillQuestion[] {
  const integer = seededIntegers(seed);
  const seen = new Set<string>();
  return Array.from({ length: CALC_ROUND_SIZE }, (_, index) => {
    let draft = builders[category](integer);
    for (let retry = 0; retry < 100 && seen.has(draft.expression); retry++) draft = builders[category](integer);
    seen.add(draft.expression);
    const { answer, traps, format = text, ...copy } = draft;
    const options: CalcDrillOption[] = [
      { text: format(answer), correct: true },
      ...traps.map<CalcDrillOption>(([wrong, reason, params]) => ({ text: format(wrong), correct: false, whyWrongKey: `calc.wrong.${reason}`,
        ...(params && { whyWrongParams: params }) })),
    ];
    for (let position = options.length - 1; position > 0; position--) {
      const other = integer(0, position);
      [options[position], options[other]] = [options[other], options[position]];
    }
    return { id: `${category}:${seed >>> 0}:${index}`, category, ...copy, options };
  });
}
