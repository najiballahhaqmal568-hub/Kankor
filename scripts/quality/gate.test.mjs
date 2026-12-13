import { describe, expect, it } from 'vitest';
import { guardPublication, inspectItem, loadPilot, questionErrors, validCard } from './gate.mjs';
import { normalize, verifyCitations } from './evidence.mjs';

const {items,evidence,receipts,source} = loadPilot();
const raw = items.map(({audit,...q})=>q);

describe('Newton release gate', () => {
  it('accepts the exact reviewed batch offline', () => {
    expect(items).toHaveLength(15);
    expect(()=>guardPublication(raw)).not.toThrow();
  });
  it.each([
    ['stem', q=>{ q.question += ' صفر'; }],
    ['distractor', q=>{ q.options[0].why_wrong = 'اشتباه'; }],
    ['explanation', q=>{ q.explanation = 'نادرست'; }],
    ['page', q=>{ q.audit.pass1_page = '103'; }],
    ['quote', q=>{ q.audit.pass2_quote += ' غلط'; }],
    ['answer', q=>{ q.audit.pass2_index = 0; }],
    ['critic', (_,e)=>{ e.critic.verdict = 'hold'; }],
    ['source', (_,e)=>{ e.source.sha256 = 'a'.repeat(64); }],
    ['inputs', (_,e)=>{ e.spec.inputs.netForce=1; }],
  ])('invalidates a changed %s', (_,mutate)=>{
    const q=structuredClone(items[0]), e=structuredClone(evidence.get(q.id));
    mutate(q,e);
    expect(inspectItem(q,e,receipts[q.id]).status).toBe('quarantine');
  });
  it('does not release an edited question or unreviewed new ID',()=>{
    expect(()=>guardPublication([{...raw[0],explanation:'نادرست'}])).toThrow();
    expect(()=>guardPublication([{...raw[0],id:'new'}])).toThrow();
  });
  it('catches equivalent options, preserves mathematical distinctions',()=>{
    const q=structuredClone(raw[2]);
    q.options[0].text='۱۶ نیوتن';
    q.options[1].text='16 نيوتن';
    expect(questionErrors(q)).toContain('options');
    expect(normalize('x²')).not.toBe(normalize('x2'));
    expect(normalize('−۱٫۲')).toEqual('-1.2');
  });
  it('rejects a missing passage even with a valid-looking citation',()=>{
    expect(()=>verifyCitations(items[0],source,new Map([[102,'نامربوط']]))).toThrow();
  });
  it('holds placeholders and missing feedback',()=>{
    const q=structuredClone(raw[0]);
    q.options[0].text='[افتاده در فایل منبع]';
    expect(questionErrors(q)).toContain('missing');
    q.options[0].why_wrong=' ';
    expect(questionErrors(q)).toContain('invalid');
  });
});

describe('lesson pilot',()=>{
  const {cards}=loadPilot();
  it('checks both languages of all 15 lesson components',()=>{
    expect(cards).toHaveLength(15);
    expect(cards.every(validCard)).toBe(true);
  });
  it('rejects a changed cloze answer and incomplete Pashto feedback',()=>{
    const f=structuredClone(cards.find(c=>c.expression));
    expect(validCard({...f,answer:'m / a'})).toBe(false);
    f.distractors[0].whyWrong.ps='';
    expect(validCard(f)).toBe(false);
  });
  it('rejects an invalid comparison key',()=>{
    const c=structuredClone(cards.find(c=>c.quizItems));
    c.quizItems[0].side='both';
    expect(validCard(c)).toBe(false);
  });
});
