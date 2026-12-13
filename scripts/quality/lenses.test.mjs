import { describe, expect, it } from 'vitest';
import { checkLenses } from './lenses.mjs';
import { guardPublication, inspectItem, loadPilot, pilots, questionErrors } from './gate.mjs';
import { read } from './evidence.mjs';

const {items, evidence, receipts} = loadPilot(pilots.find(p=>p.name==='lenses'));
const batch = items.map(({audit,...question})=>question);
describe('Grade 10 thin lenses',()=>{
  it('checks all five problem types and binds the release to the reviewed texts',()=>{
    expect(new Set(items.map(q=>evidence.get(q.id).spec.law))).toEqual(
      new Set(['distance','height','magnification','power','focal']));
    expect(batch).toHaveLength(10);
    expect(()=>guardPublication(batch)).not.toThrow();
    expect(()=>guardPublication([{...batch[0],explanation:'تغییر'}])).toThrow();
  });
  it.each(items)('verifies $id independently of option order',item=>{
    const e=evidence.get(item.id);
    expect(inspectItem(item,e,receipts[item.id]).status).toBe('eligible');
    const options=[...item.options].reverse();
    expect(checkLenses({...item,options},e.spec).status).toBe('pass');
    const wrong=options.map((option,i)=>({...option,correct:options[(i+1)%4].correct}));
    expect(checkLenses({...item,options:wrong},e.spec).status).toBe('hold');
  });
  it('holds unsupported inputs, a virtual image and a changed stem',()=>{
    const q=batch[0], spec=evidence.get(q.id).spec;
    expect(checkLenses(q,{...spec,inputs:{p:14,f:21}}).status).toBe('hold');
    expect(checkLenses(q,{...spec,inputs:{p:21,f:10}}).status).toBe('hold');
    expect(checkLenses({...q,question:q.question.replace('محدب','مقعر')},spec).status).toBe('hold');
  });
  it('rejects mixed units, repeated answers and unreadable choices',()=>{
    const q=batch[0], spec=evidence.get(q.id).spec;
    for (const text of ['42','۴۲ متر','۴٫۲','']) {
      const options=[{...q.options[0],text},...q.options.slice(1)];
      expect(checkLenses({...q,options},spec).status).toBe('hold');
    }
  });
});

describe('edited Rahnamoon exercises',()=>{
  const core=read('src/data/bank/questions.json').questions;
  it.each([[11,1,'cosB = (a²+c²−b²)/(2ac)'],[27,2,'√29/2']])(
    'preserves the original key and discloses editing of q%i',(n,index,answer)=>{
      const q=core.find(t=>t.id==='rahnamoon-1405-r1-q'+n);
      expect(questionErrors(q)).toEqual([]);
      expect(q.options[index]).toMatchObject({text:answer,correct:true});
      expect(q.source).toContain('بازنویسی');
    });
  it('keeps q21 disabled and all enabled options distinct',()=>{
    expect(core.find(t=>t.id==='rahnamoon-1405-r1-q21').verified).toBe(false);
    expect(core.filter(q=>q.verified && questionErrors(q).includes('options'))).toEqual([]);
  });
});
