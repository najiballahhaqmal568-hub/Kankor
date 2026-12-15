import { describe, expect, it } from 'vitest';
import { read } from './evidence.mjs';
import { questionErrors } from './gate.mjs';
import { normalizePass1, buildBlindAuditPayload } from '../factory-pipeline.mjs';
import { validateCanonicalQuestion } from '../merge-batch.mjs';
import { validateWorkedSolution } from '../../src/data/workedSolution.mjs';
import { holds, solutionCoverage } from './solution-coverage.mjs';

const bank = read('src/data/bank/questions.json').questions;
const originals = ['content/questions/batch0_core_57.json', 'content/questions/batch5_kimia_fizik.json']
  .flatMap(file => { const rows = read(file); return Array.isArray(rows) ? rows : rows.questions; });

describe('pure straight-chain heptadecane at specified temperature and pressure', () => {
  for (const suffix of ['q51', 'r1-q51']) {
    const q = bank.find(q => q.id === 'rahnamoon-1405-' + suffix);
    it('scopes the original third answer to a pure equilibrium sample for ' + suffix, () => {
      const original = originals.find(row => row.id === q.id);
      expect(q.options.map(o => o.text)).toEqual(original.options.map(o => typeof o === 'string' ? o : o.text));
      expect(q.options.map(o => o.text)).toEqual(['گاز', 'مایع', 'جامد', 'پلازما']);
      expect(original.correct_index ?? original.options.findIndex(o => o.correct)).toBe(2);
      expect(q.options.findIndex(o => o.correct)).toBe(2);
      expect(q.subject).toBe('کیمیا');
      expect(q.curriculum_node_id).toBe('chem-12-organic-hydrocarbons');
      expect(q.verified).toBe(true);
      for (const condition of ['نخستین الکان زنجیرمستقیم', 'بیشتر از ۱۶', 'n-هپتادیکان',
        'خالص', 'تعادل پایدار', '۲۰ درجهٔ سانتی‌گراد', '۱ اتموسفیر', 'تقریباً ۲۲']) {
        expect(q.question).toContain(condition);
      }
      expect(q.source).toContain('اقتباس از رهنمون ۱۴۰۵');
      expect(q.chapter_ref).toContain('NIST Chemistry WebBook');
      expect(q.chapter_ref).toContain('بدون ادعای صفحه یا نقل کتاب درسی');
      expect(holds[suffix]).toBeUndefined();
    });

    it('calculates the 17-carbon boundary and 2-degree gap without a universal phase rule for ' + suffix, () => {
      const first = 16 + 1;
      expect(first).toBe(17);
      // NIST Chemistry WebBook, CAS629-78-7, average fusion295.1K.
      const meltingC = 295.1 - 273.15;
      expect(meltingC).toBeCloseTo(22, 1);
      expect(20).toBeLessThan(meltingC);
      expect(25).toBeGreaterThan(meltingC);
      // The lowest listed atmospheric boiling value also remains far above25°C.
      expect(25).toBeLessThan(561.65 - 273.15);
      const w = q.worked_solution;
      expect(w.steps.map(s => s.math)).toEqual([
        `16 + 1 = ${first}`, `22 − 20 = ${22 - 20} °C`, 'T − Tm = 20 − 22 = −2 °C',
      ]);
      expect(w.answer).toBe('جامد');
      expect(w.answer).toBe(q.options[2].text);
      expect(q.verbal_steps).toBeUndefined();
      expect(q.options[0].why_wrong).toContain('پایین‌تر');
      expect(q.options[1].why_wrong).toContain('۲۵ درجه');
      expect(q.options[1].why_wrong).toContain('مایع');
      expect(q.options[1].why_wrong).toContain('۱ اتموسفیر');
      expect(q.options[2].why_correct).toContain('جامد');
      expect(q.options[3].why_wrong).toContain('۲۰ درجه');
      expect(q.explanation).toContain('شاخه‌داربودن می‌تواند نقطهٔ ذوب را تغییر دهد');
      expect(q.explanation).toContain('۲۵ درجه');
      expect(w.narration).toContain('شانزده به اضافهٔ یک');
      expect(w.narration).toContain('بیست‌ودو منهای بیست');
      expect(w.narration).toContain('تعادل پایدار');
      expect(w.narration).toContain('یک اتموسفیر');
      expect(w.narration).toContain('جامد');
      expect(w.narration).toContain('مایع');
      const prose = JSON.stringify([q.question, q.explanation, q.options, w]);
      expect(prose).not.toMatch(/C₁[–−-]C₄|C₅[–−-]C₁₆|از C₁₆ به بعد/u);
      expect(validateWorkedSolution(w, q.options)).toEqual([]);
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

  it('counts two new calculations while keeping five other holds and the disabled row', () => {
    const rows = solutionCoverage();
    expect(rows.filter(r => r.checks !== 'structure OK')).toEqual([]);
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'calculation')).toHaveLength(57);
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'verbal')).toHaveLength(53);
    expect(rows.filter(r => r.mode === 'hold').map(r => r.id).sort()).toEqual([
      'q53', 'q71', 'q79', 'r1-q44', 'r1-q46',
    ].map(s => 'rahnamoon-1405-' + s).sort());
    expect(rows.filter(r => r.mode === 'disabled').map(r => r.id)).toEqual(['rahnamoon-1405-r1-q21']);
  });
});
