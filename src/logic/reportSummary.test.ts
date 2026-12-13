import { describe, expect, it } from 'vitest';
import { reportSummary } from './reportSummary';

describe('report summary', () => {
  const full = { subject: 'a', total: 5, correct: 5, wrong: 0, unanswered: 0 };
  const partial = { subject: 'b', total: 10, correct: 6, wrong: 3, unanswered: 1 };

  it('uses accuracy rather than raw points and separates wrong from blank', () => {
    const stats = reportSummary([partial, full]);
    expect(stats.strongest?.subject).toBe(full.subject);
    expect(stats.practice?.subject).toBe(partial.subject);
    expect(stats.wrong).toBe(3);
    expect(stats.unanswered).toBe(1);
  });

  it('does not split equal results into strong and weak subjects', () => {
    const stats = reportSummary([full, { ...full, subject: 'c', total: 8, correct: 8 }]);
    expect(stats.strongest).toBeUndefined();
    expect(stats.practice).toBeUndefined();
  });

  it('does not rank single subjects against missing data', () => {
    const stats = reportSummary([partial, { ...full, total: 0, correct: 0 }]);
    expect(stats.single?.ratio).toBe(0.6);
    expect(stats.practice).toBeUndefined();
    expect(reportSummary([]).strongest).toBeUndefined();
  });
});
