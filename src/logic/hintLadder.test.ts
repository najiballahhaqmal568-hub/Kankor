import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCorrectIndex } from '../data/schema';
import { adjustSm2QualityForHint, buildHintStepOne, selectEliminatedOptionIndices, topicBeforeAnswer } from './hintLadder';

const sample = { ...ALL_QUESTIONS[0], topic: 'مبحث آزمون', chapter_ref: 'ارجاع کتاب', options: [
  { text: 'مقدار دقیق', correct: true }, { text: 'غلط اول', correct: false },
  { text: 'غلط دوم', correct: false }, { text: 'غلط سوم', correct: false },
] };

describe('learning hints', () => {
  it('suppresses topics naming an option, including History pack cities and spelling variants', () => {
    const question = { ...sample, topic: 'مغولان و تیموریان هرات',
      options: ['بخارا', 'هرات', 'کابل', 'غزنی'].map(text => ({ text, correct: text === 'هرات' })) };
    expect(topicBeforeAnswer(question)).toBeNull();
    expect(topicBeforeAnswer({ ...question, topic: 'تاریخ كابل' })).toBeNull();
    expect(topicBeforeAnswer({ ...question, topic: 'تاریخ افغانستان' })).toBe('تاریخ افغانستان');
  });

  it('uses the first conceptual sentence without splitting decimals or reading the answer sentence', () => {
    expect(buildHintStepOne({ ...sample, explanation: 'نسبت 2.5 را بررسی کنید. حاصل مقدار دقیق است.' })).toEqual({
      conceptCue: 'نسبت 2.5 را بررسی کنید.',
    });
    expect(buildHintStepOne({ ...sample, explanation: 'در گام اول نسبت را پیدا کنید؟ در گام دوم محاسبه کنید.' }).conceptCue)
      .toBe('در گام اول نسبت را پیدا کنید؟');
  });

  it('withholds short explanations and first sentences that give the option away', () => {
    for (const explanation of ['نسبت را بررسی کنید.', 'به مقدار دقيق می‌رسیم. سپس آن را ساده کنید.',
      'گزینهٔ درست را در پایان پیدا کنید. جملهٔ دیگر.']) {
      expect(buildHintStepOne({ ...sample, explanation }).conceptCue).toBeNull();
    }
  });

  it('always selects two ordered, distinct wrong options for every existing question', () => {
    for (const question of ALL_QUESTIONS) {
      const output = selectEliminatedOptionIndices(question);
      expect(output).toHaveLength(2);
      expect(output[0]).toBeLessThan(output[1]);
      expect(output).not.toContain(getCorrectIndex(question));
      expect(selectEliminatedOptionIndices({ ...question })).toEqual(output);
    }
  });

  it('caps the recall quality only for correct answers aided by a hint', () => {
    expect(adjustSm2QualityForHint(5, 0, true)).toBe(5);
    expect(adjustSm2QualityForHint(5, 1, true)).toBe(3);
    expect(adjustSm2QualityForHint(5, 2, true)).toBe(2);
    expect(adjustSm2QualityForHint(1, 2, true)).toBe(1);
    expect(adjustSm2QualityForHint(4, 2, false)).toBe(4);
  });
});
