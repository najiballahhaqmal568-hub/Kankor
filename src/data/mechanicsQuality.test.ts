import { describe, expect, it } from 'vitest';
import pilot from '../../content/factory/inbox/phys-11-newton-pass1.json';
import { checkMechanics } from '../../scripts/quality/mechanics.mjs';

function replaceAnswer(number: number, text: string) {
  const question = pilot[number - 1];
  return {
    ...question,
    options: question.options.map((option) => option.correct ? { ...option, text } : option),
  };
}

describe('Newton pilot computational verification', () => {
  it.each(pilot)('checks $id', (question) => {
    expect(checkMechanics(question)).toMatchObject({ status: 'pass', reasons: [] });
  });

  it('holds changes to the stem even when the answer choices and key still agree', () => {
    const question = pilot[1];
    expect(checkMechanics({ ...question, question: question.question.replace('۶', '۸') })).toMatchObject({
      status: 'hold', reasons: ['mechanics_stem_changed'],
    });
  });

  it('uses the option content after options are reordered', () => {
    const question = pilot[1];
    const result = checkMechanics({ ...question, options: [...question.options].reverse() });
    expect(result).toMatchObject({ status: 'pass', reasons: [] });
    expect(result.detail).toContain('24 N');
    expect(result.detail).toContain('Matches option 1');
  });

  it('holds when only the key changes', () => {
    const question = pilot[1];
    const options = question.options.map((option, index) => ({ ...option, correct: index === 0 }));
    expect(checkMechanics({ ...question, options })).toMatchObject({
      status: 'hold', reasons: ['mechanics_key_mismatch'],
    });
  });

  it.each([
    [2, '۲۴ کیلوگرام'],
    [6, '۳ متر بر ثانیه به شرق'],
    [7, '۱۷ نیوتن به راست'],
    [10, '−۴'],
    [11, '۰٫۳ نیوتن'],
    [12, '۱٫۵ به پایین'],
  ] as const)('holds a wrong unit, sign or direction on question %i', (number, text) => {
    expect(checkMechanics(replaceAnswer(number, text)).status).toBe('hold');
  });

  it('accepts equivalent acceleration notation with Arabic digits', () => {
    expect(checkMechanics(replaceAnswer(12, '١٫٥ m/s² به بالا')).status).toBe('pass');
  });

  it('finds a duplicate computed answer using equivalent units and digit forms', () => {
    const question = pilot[2];
    const options = question.options.map((option, index) => index === 2 ? { ...option, text: '٧٠ N' } : option);
    expect(checkMechanics({ ...question, options })).toMatchObject({
      status: 'hold', reasons: ['mechanics_answer_ambiguous'],
    });
  });

  it('holds an unreadable distractor even if the marked answer is correct', () => {
    const question = pilot[1];
    const options = question.options.map((option, index) => index === 0 ? { ...option, text: '۲۴ نیوتن یا ۱۰ نیوتن' } : option);
    expect(checkMechanics({ ...question, options })).toMatchObject({
      status: 'hold', reasons: ['mechanics_option_unreadable'],
    });
  });

  it('reports questions outside the reviewed pilot as unsupported', () => {
    expect(checkMechanics({ ...pilot[0], id: 'another-question' })).toMatchObject({
      status: 'unsupported', reasons: ['mechanics_unsupported'],
    });
  });
});
