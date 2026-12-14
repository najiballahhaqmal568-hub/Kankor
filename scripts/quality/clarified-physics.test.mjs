import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { read, root } from './evidence.mjs';
import { questionErrors } from './gate.mjs';

const bank = read('src/data/bank/questions.json').questions;
const original = read('content/questions/batch0_core_57.json').questions;
const find = suffix => bank.find(q => q.id === 'rahnamoon-1405-' + suffix);
const key = q => q.options.findIndex(o => o.correct);

describe('clarified core physics questions', () => {
  it('preserves the inherited option order and retains the original source keys separately', () => {
    for (const suffix of ['q61', 'q64']) {
      const q = find(suffix);
      const old = original.find(row => row.id === q.id);
      expect(q.options.map(o => o.text)).toEqual(old.options.map(o => o.text));
      expect(q.verified).toBe(true);
      expect(q.source).toContain('اقتباس از رهنمون ۱۴۰۵');
      expect(questionErrors(q)).toEqual([]);
    }
    expect(key(original.find(q => q.id === find('q61').id))).toBe(1);
    expect(key(find('q61'))).toBe(1);
    expect(key(original.find(q => q.id === find('q64').id))).toBe(1);
    expect(key(find('q64'))).toBe(0);
    expect(find('q61').curriculum_node_id).toBe('phys-10-optics');
    expect(find('q64').curriculum_node_id).toBe('phys-12-magnetism');
    expect(find('r1-q21').verified).toBe(false);
  });

  it('binds the sum to a positive distance beyond the object-side focus and labels the example', () => {
    const q = find('q61');
    expect(q.question).toBe('جسمی روی محور اصلی یک عدسیهٔ محدب، دورتر از محراقِ طرف جسم قرار دارد. فاصلهٔ جسم تا این محراق x و فاصلهٔ محراق تا مرکز نوری عدسیه f است. فاصلهٔ جسم تا مرکز نوری عدسیه p چقدر است؟');
    expect(q.question).not.toMatch(/[0-9۰-۹]/u);
    const w = q.worked_solution;
    expect(w.answer).toBe('p = x + f');
    expect(w.givens).toContain('در اصل سؤال مقدار عددی داده نشده');
    expect(w.steps[0].text).toContain('جسم، محراق، مرکز نوری');
    expect(w.steps[1].text).toContain('فقط برای نمونهٔ آموزشی');
    expect(w.steps[1].math).toBe('f = 10 cm, x = 5 cm');
    // A focus at -f and an object x further away put the optical centre at zero.
    const f = 10, x = 5;
    const object = -f - x;
    expect(-object).toBe(15);
    expect(w.steps[2].math).toBe(`p = (${x} + ${f}) cm = ${-object} cm`);
    expect(w.trap).toContain('p = f − x');
    expect(w.trap).toContain('بدون بُعد');
    expect(w.trap).toContain('طول به توان سه');
    expect(w.narration).toContain('این عددها در اصل سؤال داده نشده‌اند');
    expect(w.narration).toContain('پانزده سانتی‌متر');
    expect(q.chapter_ref).toContain('۱۰۴، شکل ۵–۱۰');
    expect(q.chapter_ref).toContain('نه نقل مستقیم یا فورمول صریح');
    expect(q.verbal_steps).toBeUndefined();
  });

  it('names the north-seeking magnet end without confusing geography and physical polarity', () => {
    const q = find('q64');
    expect(q.question).toBe('یک مقناطیس میله‌ای را از وسط آویزان می‌کنیم تا در سطح افقی آزادانه بچرخد. وقتی آرام می‌گیرد، آن سر مقناطیس که تقریباً به سوی شمال جغرافیایی زمین است، چه نام دارد؟');
    expect(q.options[key(q)].text).toBe('قطب شمال مقناطیسی');
    expect(q.options[0].why_correct).toContain('N');
    expect(q.options[1].why_wrong).toContain('نام سرِ خود مقناطیس');
    expect(q.options[1].why_correct).toBeUndefined();
    expect(q.options[0].why_wrong).toBeUndefined();
    expect(q.explanation).toContain('نام سرِ مقناطیس را می‌خواهد، نه قطبیت فزیکی زمین');
    expect(q.explanation).toContain('شمال جغرافیایی و شمال مقناطیسی دقیقاً یکی نیستند');
    expect(q.verbal_steps.join(' ')).toContain('N و S یکدیگر را جذب می‌کنند');
    expect(q.verbal_steps.join(' ')).toContain('واژهٔ «تقریباً»');
    expect(q.worked_solution).toBeUndefined();
    expect(q.chapter_ref).toContain('۱۹۸');
    expect(q.chapter_ref).not.toContain('۲۰۲');
  });

  it('runs the coverage CLI without Object.groupBy, including on Node 20', () => {
    const script = new URL('./solution-coverage.mjs', import.meta.url);
    const bootstrap = `Object.groupBy = undefined; process.argv[1] = ${JSON.stringify(fileURLToPath(script))}; await import(${JSON.stringify(script.href)});`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', bootstrap], { cwd: root, encoding: 'utf8' });
    expect(output).toContain('core { calculation: 53, verbal: 51, hold: 11, disabled: 1 }');
    expect(output).toContain('history-001 { explanation: 312 }');
  });
});
