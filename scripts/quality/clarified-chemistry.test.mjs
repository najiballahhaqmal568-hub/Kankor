import { describe, expect, it } from 'vitest';
import { read } from './evidence.mjs';
import { questionErrors } from './gate.mjs';
import { normalizePass1, buildBlindAuditPayload } from '../factory-pipeline.mjs';
import { validateCanonicalQuestion } from '../merge-batch.mjs';
import { holds, solutionCoverage } from './solution-coverage.mjs';

const core = read('src/data/bank/questions.json').questions;
const batches = ['content/questions/batch0_core_57.json', 'content/questions/batch4_kimia_biology.json']
  .flatMap(file => { const batch = read(file); return Array.isArray(batch) ? batch : batch.questions; });
const equation = 'FeS₂ + 2HCl → FeCl₂ + S + H₂S';

describe('hypothetical pyrite oxidation-number accounting', () => {
  for (const suffix of ['q49', 'r1-q49']) {
    const q = core.find(q => q.id === 'rahnamoon-1405-' + suffix);
    it('keeps the original source separate and corrects only the adapted key for ' + suffix, () => {
      const original = batches.find(row => row.id === q.id);
      expect(original.correct_index ?? original.options.findIndex(o => o.correct)).toBe(3);
      expect(q.options.map(o => o.text)).toEqual(original.options.map(o => typeof o === 'string' ? o : o.text));
      expect(q.options.map(o => o.text)).toEqual(['Cl', 'H', 'S', 'Fe']);
      expect(q.options.findIndex(o => o.correct)).toBe(2);
      expect(q.curriculum_node_id).toBe('chem-11-redox');
      expect(q.verified).toBe(true);
      expect(q.question).toContain(equation);
      expect(q.question).toContain('فرضی');
      expect(q.question).toContain('S₂²⁻');
      expect(q.question).toContain('ریداکشن');
      expect(q.question).toContain('ارجاع');
      expect(q.question).toContain('ادعای وقوع تعامل معمول پیریت با HCl نیست');
      expect(q.source).toContain('اقتباس آموزشی');
      expect(q.chapter_ref).toContain('بدون ادعای نقل یا تأیید کتاب درسی');
      expect(q.options[2].why_wrong).toBeUndefined();
      expect(q.options[3].why_correct).toBeUndefined();
      expect(holds[suffix]).toBeUndefined();
    });

    it('derives both sulfur changes and all unchanged oxidation numbers for ' + suffix, () => {
      // Atom counts in the explicitly hypothetical balanced equation.
      const left = { Fe: 1, S: 2, H: 2, Cl: 2 };
      const right = { Fe: 1, S: 1 + 1, H: 2, Cl: 2 };
      expect(right).toEqual(left);
      const initialS = -2 / 2;
      const initialFe = -2 * initialS;
      const productFe = -2 * (-1);
      const productS = -2 * (+1);
      const elementalS = 0;
      expect(initialFe).toBe(productFe);
      expect(productS - initialS).toBe(-1);
      expect(elementalS - initialS).toBe(+1);
      const w = q.worked_solution;
      expect(w.answer).toBe(q.options[2].text);
      expect(w.steps.map(s => s.math)).toEqual([
        `s = −2 / 2 = −1`,
        `Fe = 0 − 2 × (−1) = +${initialFe}`,
        `2 × (+1) + s = 0 → s = −2`,
        `Δs = −2 − (−1) = −1`,
        `S = ${elementalS}, Δs = 0 − (−1) = +1`,
        'Fe: +2 → +2, H: +1 → +1, Cl: −1 → −1',
      ]);
      expect(w.narration).toContain('منفی یک');
      expect(w.narration).toContain('منفی دو');
      expect(w.narration).toContain('اکسیدیشن');
      expect(w.narration).toContain('ارجاع');
      expect(w.narration).toContain('پاسخ سلفر است');
      expect(w.narration).toContain('وقوع تعامل معمول');
      expect(w.narration).toContain('تأیید نمی‌کند');
      expect(q.options[0].why_wrong).toContain('−۱');
      expect(q.options[1].why_wrong).toContain('+۱');
      expect(q.options[2].why_correct).toContain('−۲');
      expect(q.options[2].why_correct).toContain('صفر');
      expect(q.options[3].why_wrong).toContain('+۲');
      expect(q.options[3].why_wrong).toContain('+۴');
      expect(q.verbal_steps).toBeUndefined();
      expect(questionErrors(q)).toEqual([]);
      expect(validateCanonicalQuestion(q)).toEqual([]);
      const normalized = normalizePass1(q);
      expect(normalized.errors).toEqual([]);
      expect(normalized.question.worked_solution).toEqual(w);
      const { blindItems, promptText } = buildBlindAuditPayload([normalized.question]);
      expect(Object.keys(blindItems[0]).sort()).toEqual(['id', 'options', 'question', 'subject']);
      expect(promptText).not.toContain(w.narration);
    });
  }

  it('adds two calculations while preserving the other hold classifications and disabled row', () => {
    const rows = solutionCoverage();
    expect(rows.filter(r => r.checks !== 'structure OK')).toEqual([]);
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'calculation')).toHaveLength(55);
    expect(rows.filter(r => r.mode === 'hold').map(r => r.id).sort()).toEqual([
      'q50', 'q51', 'q53', 'q71', 'q79', 'r1-q44', 'r1-q46', 'r1-q50', 'r1-q51',
    ].map(s => 'rahnamoon-1405-' + s).sort());
    expect(rows.filter(r => r.mode === 'disabled').map(r => r.id)).toEqual(['rahnamoon-1405-r1-q21']);
  });
});
