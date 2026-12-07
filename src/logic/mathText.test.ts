import { describe, expect, it } from 'vitest';
import rawBank from '../data/bank/questions.json';
import { segmentMathText } from './mathText';

describe('automatic STEM isolation', () => {
  it.each([
    'y=(x−2)²+2',
    'y=x²+2',
    '(x−2)²+2',
    'h>0',
    'x²−4',
    '−5',
    '-12',
    '10⁻⁵',
    '0≤x≤4',
    'x ≠ −1',
    'y = x² + 2',
    'a + b = c',
    '∫₀¹ (x³ + ½x⁴) dx',
    'lim(x→0) (sinx+cosx)^(1/2)',
    'sin(x)',
    "f'(x)",
    'π',
    'ω = 8 rad/s',
    'ρ=m/V=2.5 kg/m³',
    'T=2π√(m/k)',
    '30°',
    'H₂SO₄',
    'HCl',
    'Cr₂O₇²⁻ + 14H⁺ + 6e⁻ → 2Cr³⁺ + 7H₂O',
    'A ⇌ B',
    'PQ = (x₂−x₁, y₂−y₁) = (−3, 1)',
    'S={e₁,e₂,e₃,...,eₙ}',
    'x = ±2',
  ])('keeps %s in one isolated span', (expression) => {
    expect(segmentMathText(`هرگاه ${expression} داده شود، پاسخ چیست؟`)).toEqual([
      { text: 'هرگاه ', isMath: false },
      { text: expression, isMath: true },
      { text: ' داده شود، پاسخ چیست؟', isMath: false },
    ]);
  });

  it('keeps surrounding parentheses and sentence punctuation with the prose', () => {
    expect(segmentMathText('اگر (شرط x>0)، آنگاه x²−4.')).toEqual([
      { text: 'اگر (شرط ', isMath: false },
      { text: 'x>0', isMath: true },
      { text: ')، آنگاه ', isMath: false },
      { text: 'x²−4', isMath: true },
      { text: '.', isMath: false },
    ]);
    expect(segmentMathText('نمره ۱۴۰۵. y = x')).toEqual([
      { text: 'نمره ۱۴۰۵. ', isMath: false },
      { text: 'y = x', isMath: true },
    ]);
  });

  it.each(['کتاب ریاضیات صنف ۱۲، درس چهارم؛ آماده‌اید؟', '«کیمیا، فزیک و بیولوژی»', '۱۲۳', '٤٥٦', '  \n\t '])(
    'leaves Dari prose and standalone numbers untouched (%j)',
    (text) => expect(segmentMathText(text)).toEqual([{ text, isMath: false }]),
  );
});

describe('explicit inline formulas', () => {
  it('removes just the delimiter pair and preserves inner whitespace and surrounding text', () => {
    expect(segmentMathText('اگر $ f(x) = x² $ و $H₂SO₄$ داده شود.')).toEqual([
      { text: 'اگر ', isMath: false },
      { text: ' f(x) = x² ', isMath: true },
      { text: ' و ', isMath: false },
      { text: 'H₂SO₄', isMath: true },
      { text: ' داده شود.', isMath: false },
    ]);
    expect(segmentMathText('$سلام$')).toEqual([{ text: 'سلام', isMath: true }]);
  });

  it.each(['$', '$$', '$  $', 'قیمت $۵ و $10 است.', 'قیمت $5-$10 است.', 'قیمت $۱۲ است', 'پول \\$5 است', '$x\n+ y$'])(
    'preserves empty, currency, escaped or multiline dollar markers (%j)',
    (text) => expect(segmentMathText(text).map((part) => part.text).join('')).toBe(text),
  );

  it('still finds a delimited expression after an unmatched price marker', () => {
    expect(segmentMathText('قیمت $5 است و $x−1$ را حل کن.')).toEqual([
      { text: 'قیمت $5 است و ', isMath: false },
      { text: 'x−1', isMath: true },
      { text: ' را حل کن.', isMath: false },
    ]);
  });

  it('keeps an English price marker when a real formula appears later in the line', () => {
    expect(segmentMathText('Price $5 and $x=1$')).toEqual([
      { text: 'Price $5 and ', isMath: false },
      { text: 'x=1', isMath: true },
    ]);
  });

  it('honors an explicit arithmetic formula next to an outside number', () => {
    expect(segmentMathText('$2+3$4')).toEqual([
      { text: '2+3', isMath: true },
      { text: '4', isMath: false },
    ]);
  });

  it('handles empty input', () => expect(segmentMathText('')).toEqual([]));
});

it('round-trips the stem, every option and explanation, and the chapter reference for all 116 questions', () => {
  expect(rawBank.questions).toHaveLength(116);
  for (const question of rawBank.questions) {
    const fields = [question.question, question.explanation, question.chapter_ref,
      ...question.options.flatMap((option) => [option.text, option.why_correct, option.why_wrong])];
    for (const value of fields) {
      if (value === undefined) continue;
      const segments = segmentMathText(value);
      expect(segments.map(({ text }) => text).join(''), question.id).toBe(value);
      expect(segments.every(({ text }) => text.length > 0), question.id).toBe(true);
    }
  }
});
