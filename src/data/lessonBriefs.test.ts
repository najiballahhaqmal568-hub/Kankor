import { describe, expect, it } from 'vitest';
import rawBriefs from './lessonBriefs.json';
import { getCurriculumNode } from './curriculum';
import { LESSON_BRIEFS, getLessonBrief, getLessonFormula, readLessonBriefs } from './lessonBriefs';
import { faNum } from '../lib/format';
import { segmentMathText } from '../logic/mathText';

const fixture = () => structuredClone(rawBriefs[0]);

describe('the lesson content gate', () => {
  it('accepts every shipped record against its canonical curriculum ID', () => {
    expect(LESSON_BRIEFS).toHaveLength(rawBriefs.length);
    expect(LESSON_BRIEFS.length).toBeGreaterThan(0);
    for (const lesson of LESSON_BRIEFS) {
      expect(lesson.node).toBe(getCurriculumNode(lesson.nodeId));
      expect(getLessonBrief(lesson.nodeId)).toBe(lesson);
      for (const card of lesson.formulas) {
        expect(getLessonFormula(lesson.nodeId, card.id)).toBe(card);
        for (const expression of [card.expression, card.clozeExpression, card.answer, ...card.distractors.map(({ text }) => text)]) {
          const formatted = faNum(expression);
          expect(segmentMathText(`$${formatted}$`)).toEqual([{ text: formatted, isMath: true }]);
        }
      }
    }
  });

  it('rejects unpublished, unknown, repeated and empty lessons without affecting unrelated ones', () => {
    const row = fixture();
    expect(readLessonBriefs(null)).toEqual([]);
    expect(readLessonBriefs([
      { ...row, verified: false }, row,
      { ...row, nodeId: 'math-10-unknown' },
      { ...row, nodeId: 'math-10-logic', formulas: [], confusions: [] },
      rawBriefs[1],
    ]).map(({ nodeId }) => nodeId)).toEqual([rawBriefs[1].nodeId]);
    expect(readLessonBriefs([{ ...row, verified: 1 }])).toEqual([]);
  });

  it('requires both languages, unique card IDs and exactly one blank that reconstructs the full formula', () => {
    const row = fixture();
    expect(readLessonBriefs([{ ...row, summary: { fa: row.summary.fa } }])).toEqual([]);
    expect(readLessonBriefs([{ ...row, formulas: [row.formulas[0], row.formulas[0]] }])).toEqual([]);
    row.formulas[0].clozeExpression = 'D = [؟] − [؟]';
    expect(readLessonBriefs([row])).toEqual([]);
    row.formulas[0].clozeExpression = 'D = b² + [؟]';
    expect(readLessonBriefs([row])).toEqual([]);
  });

  it('rejects locale-equivalent choices and missing or repeated reasons', () => {
    const row = fixture();
    const [card] = row.formulas;
    card.distractors[0].text = faNum(card.answer);
    expect(readLessonBriefs([row])).toEqual([]);
    card.distractors[0].text = '2ac';
    card.distractors[0].whyWrong.ps = '';
    expect(readLessonBriefs([row])).toEqual([]);
    card.distractors[0].whyWrong = card.distractors[1].whyWrong;
    expect(readLessonBriefs([row])).toEqual([]);
    card.distractors.pop();
    expect(readLessonBriefs([row])).toEqual([]);
  });

  it('requires two separate points on each side and valid, distinct quiz statements', () => {
    const row = fixture();
    const [pair] = row.confusions;
    expect(readLessonBriefs([{ ...row, confusions: [{ ...pair, leftPoints: pair.leftPoints.slice(0, 1) }] }])).toEqual([]);
    expect(readLessonBriefs([{ ...row, confusions: [{ ...pair, quizItems: [pair.quizItems[0], pair.quizItems[0]] }] }])).toEqual([]);
    expect(readLessonBriefs([{ ...row, confusions: [{ ...pair, quizItems: [{ ...pair.quizItems[0], side: 'both' }] }] }])).toEqual([]);
  });
});
