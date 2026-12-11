import { describe, expect, it } from 'vitest';
import { CUTOFFS_1405, type CutoffProgram } from '../data/cutoffs';
import { analyzeChoicePortfolio, evaluateHypotheticalScore, suggestedSafetyPrograms } from './choiceSimulator';

function program(id: string, cutoff: number, field = 'field-a', count = 30): CutoffProgram {
  return { id, program: id, field, cutoff, avg: cutoff + 5, top: cutoff + 10, count };
}

describe('choice portfolio', () => {
  it('handles empty portfolios and keeps portfolios of two incomplete', () => {
    expect(analyzeChoicePortfolio([])).toEqual({ count: 0, minCutoff: undefined, maxCutoff: undefined,
      spread: 0, orderWarnings: [], safetyLevel: 'incomplete', narrowSeatIds: [] });
    expect(analyzeChoicePortfolio([program('a', 280), program('b', 275)]).safetyLevel).toBe('incomplete');
    expect(suggestedSafetyPrograms([program('a', 220)], [])).toEqual([]);
  });

  it.each([
    [[275, 268, 261], 'high_risk'], [[275, 268, 260], 'tight'], [[252, 240, 228], 'tight'],
    [[252, 240, 227], 'balanced'], [[264.9, 250, 239.9], 'balanced'],
    [[220, 218, 210], 'balanced'], [[310, 280, 250], 'balanced'],
  ])('uses the exact spread and historical floor for %j', (cutoffs, safetyLevel) => {
    expect(analyzeChoicePortfolio(cutoffs.map((cutoff, index) => program(String(index), cutoff))).safetyLevel).toBe(safetyLevel);
  });

  it('reports inverse priority as ordered pairs and flags historically small admissions', () => {
    const result = analyzeChoicePortfolio([
      program('a', 270, 'field-a', 20), program('b', 250), program('c', 280), program('d', 250, 'field-b', 21),
    ]);
    expect(result).toMatchObject({ minCutoff: 250, maxCutoff: 280, spread: 30,
      orderWarnings: [[0, 2], [1, 2]], narrowSeatIds: ['a'] });
  });

  it('prefers either of the first two fields and fills from alternatives within both bounds', () => {
    const selected = [program('a', 280), program('b', 260, 'field-b'), program('already', 250)];
    const all = [...selected, program('below-band', 199), program('far', 200, 'field-b'),
      program('close', 232, 'field-a'), program('alternative', 235, 'field-c'), program('too-close', 236, 'field-a')];
    expect(suggestedSafetyPrograms(all, selected).map(({ id }) => id)).toEqual(['close', 'far', 'alternative']);
    expect(suggestedSafetyPrograms(all, selected, 1).map(({ id }) => id)).toEqual(['close']);
  });
});

describe('hypothetical score', () => {
  it('uses inclusive boundaries for above and below and preserves choice order', () => {
    const a = program('above-edge', 258);
    const b = program('borderline', 270.2);
    const c = program('below-edge', 282);
    expect(evaluateHypotheticalScore(270, [a, b, c], [c, b, a])).toEqual({
      aboveCutoffCount: 1, borderlineCount: 1, belowCutoffCount: 1,
      choices: [
        { programId: c.id, difference: -12, status: 'below_1405' },
        { programId: b.id, difference: -0.2, status: 'borderline' },
        { programId: a.id, difference: 12, status: 'above_1405' },
      ],
    });
    expect(evaluateHypotheticalScore(269.99, [a], [a]).choices).toEqual([
      { programId: a.id, difference: 11.99, status: 'borderline' },
    ]);
  });

  it('counts each of the real programs exactly once and accepts empty choices', () => {
    const programs = CUTOFFS_1405.programs;
    const { aboveCutoffCount, borderlineCount, belowCutoffCount, choices } = evaluateHypotheticalScore(230, programs, []);
    expect(aboveCutoffCount + borderlineCount + belowCutoffCount).toBe(programs.length);
    expect(choices).toEqual([]);
    expect(evaluateHypotheticalScore(150, [], [])).toEqual({
      aboveCutoffCount: 0, borderlineCount: 0, belowCutoffCount: 0, choices: [],
    });
  });
});
