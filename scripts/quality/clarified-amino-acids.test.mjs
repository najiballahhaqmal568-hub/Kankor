import { describe, expect, it } from 'vitest';
import { read } from './evidence.mjs';
import { questionErrors } from './gate.mjs';
import { normalizePass1, buildBlindAuditPayload } from '../factory-pipeline.mjs';
import { validateCanonicalQuestion } from '../merge-batch.mjs';
import { holds, solutionCoverage } from './solution-coverage.mjs';

const bank = read('src/data/bank/questions.json').questions;
const originals = ['content/questions/batch0_core_57.json', 'content/questions/batch4_kimia_biology.json']
  .flatMap(file => { const rows = read(file); return Array.isArray(rows) ? rows : rows.questions; });

describe('textbook-scoped dietary amino-acid categories', () => {
  for (const [suffix, subject, node] of [
    ['q50', 'کیمیا', 'chem-12-amino-acids-proteins'],
    ['r1-q50', 'بیولوژی', 'bio-10-biomolecules'],
  ]) {
    const q = bank.find(q => q.id === 'rahnamoon-1405-' + suffix);
    it('preserves source, subject, option order and third key for ' + suffix, () => {
      const original = originals.find(row => row.id === q.id);
      expect(q.subject).toBe(subject);
      expect(q.curriculum_node_id).toBe(node);
      expect(q.verified).toBe(true);
      expect(q.options.map(o => o.text)).toEqual(original.options.map(o => typeof o === 'string' ? o : o.text));
      expect(original.correct_index ?? original.options.findIndex(o => o.correct)).toBe(2);
      expect(q.options.findIndex(o => o.correct)).toBe(2);
      expect(q.source).toContain('اقتباس از رهنمون ۱۴۰۵');
      expect(q.question).toContain('بیولوژی صنف دهم، بخش پروتین');
      expect(q.question).toMatch(/نیاز غذایی بدن|ضرورت غذایی/u);
      expect(q.chapter_ref).toBe('بیولوژی صنف دهم، بخش پروتین، صفحهٔ چاپی ۲۳؛ بازگویی تقسیم‌بندی غذایی، نه نقل مستقیم');
      expect(holds[suffix]).toBeUndefined();
    });

    it('teaches two categories without unsupported individual counts or a universal two-group claim for ' + suffix, () => {
      expect(q.verbal_steps).toHaveLength(4);
      expect(q.worked_solution).toBeUndefined();
      const steps = q.verbal_steps.join(' ');
      expect(steps).toContain('اساسی');
      expect(steps).toContain('غیراساسی');
      expect(steps).toContain('باید از غذا گرفته');
      expect(steps).toContain('به اندازهٔ کافی');
      expect(steps).toContain('بدن در حالت معمول');
      expect(steps).toContain('تعداد امینو اسیدهای هر دسته');
      expect(steps).toContain('دو دسته');
      expect(q.options[2].why_correct).toContain('به اندازهٔ کافی');
      expect(q.options[0].why_wrong).toContain('در بعضی منابع');
      expect(q.options[0].why_wrong).toContain('مشروطاً اساسی');
      expect(q.options[0].why_wrong).toContain('جدا');
      expect(q.options[1].why_wrong).toContain('اساسی و غیراساسی');
      expect(q.options[3].why_wrong).toMatch(/تعداد (?:تک‌تک )?امینو اسیدهای هر دسته|تعداد تک‌تک امینو اسیدها/u);
      expect(q.explanation).toContain('منابع دیگر');
      expect(q.explanation).toMatch(/نسبت داده نمی‌شود|نه ادعایی دربارهٔ متن کتاب/u);
      expect(JSON.stringify([q.question, q.explanation, q.verbal_steps, q.options]))
        .not.toMatch(/(?<![0-9۰-۹])(?:۵|۱۵|۲۰|5|15|20)(?![0-9۰-۹])|استاندارد|هیچ مبنای علمی/u);
      expect(questionErrors(q)).toEqual([]);
      expect(validateCanonicalQuestion(q)).toEqual([]);
      const normalized = normalizePass1(q);
      expect(normalized.errors).toEqual([]);
      expect(normalized.question.verbal_steps).toEqual(q.verbal_steps);
      const { blindItems, promptText } = buildBlindAuditPayload([normalized.question]);
      expect(Object.keys(blindItems[0]).sort()).toEqual(['id', 'options', 'question', 'subject']);
      expect(promptText).not.toContain(q.verbal_steps[1]);
    });
  }

  it('counts the two verbal additions and keeps exactly seven other held upgrades', () => {
    const rows = solutionCoverage();
    expect(rows.filter(r => r.checks !== 'structure OK')).toEqual([]);
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'calculation')).toHaveLength(55);
    expect(rows.filter(r => r.pack === 'core' && r.mode === 'verbal')).toHaveLength(53);
    expect(rows.filter(r => r.mode === 'hold').map(r => r.id).sort()).toEqual([
      'q51', 'q53', 'q71', 'q79', 'r1-q44', 'r1-q46', 'r1-q51',
    ].map(s => 'rahnamoon-1405-' + s).sort());
    expect(rows.filter(r => r.mode === 'disabled').map(r => r.id)).toEqual(['rahnamoon-1405-r1-q21']);
  });
});
