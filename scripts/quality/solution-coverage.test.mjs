import { describe, expect, it } from 'vitest';
import { normalizePass1, buildBlindAuditPayload } from '../factory-pipeline.mjs';
import { validateCanonicalQuestion } from '../merge-batch.mjs';
import { read } from './evidence.mjs';
import { questionErrors } from './gate.mjs';
import { solutionCoverage } from './solution-coverage.mjs';

const core = read('src/data/bank/questions.json').questions;
const example = core.find(q => q.id === 'rahnamoon-1405-q9');

describe('coverage for the offline catalog', () => {
  it('counts each enabled ID exactly once and distinguishes read-aloud from new steps', () => {
    const rows = solutionCoverage();
    expect(rows.filter(r => r.checks !== 'structure OK')).toEqual([]);
    expect(rows.filter(r => !r.enabled).map(r => r.id)).toEqual(['rahnamoon-1405-r1-q21']);
    const counts = {};
    for (const r of rows.filter(r => r.enabled)) counts[r.mode] = (counts[r.mode] ?? 0) + 1;
    expect(counts).toEqual({ calculation: 84, verbal: 51, explanation: 312, hold: 11 });
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'calculation')).toHaveLength(53);
    expect(rows.filter(r => ['rahnamoon-1405-q61', 'rahnamoon-1405-q64'].includes(r.id))
      .map(r => [r.mode, r.review])).toEqual([['calculation', ''], ['verbal', '']]);
    expect(rows.filter(r => r.mode === 'hold' && (r.steps || !r.review))).toEqual([]);
  });

  it('keeps reasoning through ingestion and removes it from blind review', () => {
    const { question, errors } = normalizePass1(example);
    expect(errors).toEqual([]);
    expect(question.verbal_steps).toEqual(example.verbal_steps);
    const { blindItems, promptText } = buildBlindAuditPayload([question]);
    expect(Object.keys(blindItems[0]).sort()).toEqual(['id', 'options', 'question', 'subject']);
    expect(promptText).not.toContain(question.verbal_steps[0]);
  });

  it.each([
    [['تنها یک قدم']], [['تکرار', 'تکرار']], [['<b>متن</b>', 'قدم دوم']], [['', 'قدم دوم']],
    [['یکی', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم']],
  ])('rejects invalid verbal steps at ingestion and review', verbal_steps => {
    const q = { ...example, verbal_steps };
    expect(questionErrors(q)).toContain('verbal_steps');
    expect(validateCanonicalQuestion(q).join(' ')).toContain('verbal_steps');
    expect(normalizePass1(q).question).toBeNull();
  });

  it('never accepts verbal steps as a substitute for a malformed calculation', () => {
    const q = { ...example, worked_solution: { answer: '0' } };
    expect(questionErrors(q)).toEqual(['worked_solution', 'verbal_steps']);
    const calculation = core.find(r => r.worked_solution);
    expect(questionErrors({ ...calculation, verbal_steps: example.verbal_steps })).toEqual(['verbal_steps']);
  });
});
