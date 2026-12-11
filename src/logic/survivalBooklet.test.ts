import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { t } from '../lib/i18n';
import { computeSurvivalBooklet, formatSurvivalMarkdown } from './survivalBooklet';
import type { StudyEvidence } from './studyEvidence';

const question = { ...ALL_QUESTIONS[0], topic: 'مبحث آزمون', chapter_ref: 'ارجاع این درس', options: [
  { text: 'پاسخ درست', correct: true },
  { text: 'غلط اول', correct: false, why_wrong: 'دلیل گزینهٔ اول' },
  { text: 'غلط دوم', correct: false, why_wrong: 'دلیل گزینهٔ دوم' },
  { text: 'غلط سوم', correct: false, why_wrong: 'دلیل گزینهٔ سوم' },
] };
const otherQuestion = { ...question, id: 'another-one', chapter_ref: 'ارجاع دیگر' };
const answer = (selectedIndex: number, answeredAt: number, extra: Partial<StudyEvidence> = {}): StudyEvidence => ({
  questionId: question.id, correct: selectedIndex === 0, selectedIndex, answeredAt, ...extra,
});
const analyze = (answers: StudyEvidence[], srsCards: Parameters<typeof computeSurvivalBooklet>[0]['srsCards'] = []) =>
  computeSurvivalBooklet({ questions: [question, otherQuestion], answers, srsCards, nowMs: 100 });

describe('last-day survival booklet', () => {
  it('retains the exact latest wrong choice and graduates only after two consecutive correct answers', () => {
    const wrong = [answer(1, 10, { mistakeTag: 'rushed' }), answer(2, 20)];
    expect(analyze([wrong[1], answer(0, 30), wrong[0], answer(0, 40, { selectedIndex: null })]).stubbornItems[0])
      .toMatchObject({ wrongCount: 2, correctCount: 1, lastIsCorrect: true, lastWrongOptionIndex: 2,
        explanation: question.explanation, selectedWhyWrong: 'دلیل گزینهٔ دوم', mistakeTag: 'rushed' });
    expect(analyze([...wrong, answer(0, 30), answer(0, 40)]).stubbornItems).toEqual([]);
    expect(analyze([...wrong, answer(0, 30), answer(1, 40), answer(0, 50)]).stubbornItems).toHaveLength(1);
  });

  it('includes a single latest miss only if an existing card is difficult or lapsed', () => {
    const card = { questionId: question.id, easiness: 2.5, lastQuality: 0 };
    expect(analyze([answer(1, 10)], [card]).stubbornItems).toEqual([]);
    expect(analyze([answer(1, 10)], [{ ...card, lastQuality: 2 }]).stubbornItems).toHaveLength(1);
    expect(analyze([answer(1, 10)], [{ ...card, easiness: 2.1 }]).stubbornItems).toHaveLength(1);
    expect(analyze([answer(1, 10), answer(0, 20)], [{ ...card, easiness: 2.1 }]).stubbornItems).toEqual([]);
  });

  it('orders ties by newest wrong, groups by topic, and formats the same evidence in both languages', () => {
    const result = analyze([answer(1, 10, { mistakeTag: 'forgot' }), answer(2, 20),
      answer(3, 21, { questionId: otherQuestion.id, mistakeTag: 'concept' }), answer(2, 22, { questionId: otherQuestion.id })]);
    expect(result.stubbornItems.map(({ question }) => question.id)).toEqual([otherQuestion.id, question.id]);
    expect([...result.bySubject.get(question.subject)!.keys()]).toEqual([question.topic]);
    expect(result.personalTraps.map(({ tag }) => tag)).toEqual(['forgot', 'concept']);
    for (const lang of ['fa-AF', 'ps-AF'] as const) {
      const markdown = formatSurvivalMarkdown(result, lang);
      expect(markdown).toContain(`# ${t('survival.title', { hours: '۲۴' }, lang)}`);
      expect(markdown).toContain(`### ${question.topic}`);
      expect(markdown).not.toContain(`### ${question.chapter_ref}`);
      expect(markdown).toContain('دلیل گزینهٔ دوم');
      expect(markdown).not.toContain('دلیل گزینهٔ سوم');
      expect(markdown).toContain(t('dna.advice.forgot', undefined, lang));
      expect(formatSurvivalMarkdown(result, lang, 'no-such-subject')).not.toContain(question.question);
    }
  });
});
