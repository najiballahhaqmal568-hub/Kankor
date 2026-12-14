import { validateVerbalSteps, validateWorkedSolution } from '../../src/data/workedSolution.mjs';
import { lensSolution } from './lens-steps.mjs';
import { checkLenses } from './lenses.mjs';
import { read, digest, normalize, verifyCitations } from './evidence.mjs';
import { checkMechanics } from './mechanics.mjs';

export const sources = read('content/knowledge/sources.json');
const nonempty = t => typeof t === 'string' && normalize(t).length > 0;
const lookup = list => new Map(list.map(item => [item.id, item]));

export function questionErrors(q) {
  const errors = [];
  if (!nonempty(q.question) || !nonempty(q.explanation) || !Array.isArray(q.options) ||
      q.options.length !== 4 || q.options.filter(o => o?.correct === true).length !== 1 ||
      q.options.some(o => !nonempty(o?.text) || typeof o.correct !== 'boolean' ||
        !nonempty(o.correct ? o.why_correct : o.why_wrong))) return ['invalid'];
  if (validateWorkedSolution(q.worked_solution, q.options).length) errors.push('worked_solution');
  if (validateVerbalSteps(q).length) errors.push('verbal_steps');
  if (new Set(q.options.map(o => normalize(o.text))).size !== 4) errors.push('options');
  if ([q.question, ...q.options.map(o => o.text)].some(t => /افتاده در فایل|\[نامشخص\]|\[حذف شده\]|TODO|\uFFFD/u.test(t))) errors.push('missing');
  return errors;
}

export function lessonItems(lesson, notes) {
  return [
    { id:'summary', ...lesson.summary },
    ...lesson.formulas, ...lesson.confusions,
    ...notes.tips.map((t,i) => ({id:'tip-' + (i+1), ...t})),
  ];
}

export function validCard(card) {
  const bilingual = t => nonempty(t?.fa) && nonempty(t?.ps);
  if (card.id === 'summary' || card.id.startsWith('tip-')) return bilingual(card);
  if (card.expression) {
    return bilingual(card.title) && bilingual(card.note) && nonempty(card.answer) &&
      card.clozeExpression?.split('[؟]').length === 2 &&
      card.clozeExpression.replace('[؟]',card.answer) === card.expression &&
      card.distractors?.length === 3 &&
      card.distractors.every(d=>nonempty(d.text) && bilingual(d.whyWrong)) &&
      new Set([card.answer,...card.distractors.map(d=>d.text)].map(normalize)).size === 4;
  }
  return bilingual(card.leftTitle) && bilingual(card.rightTitle) &&
    [card.leftPoints,card.rightPoints].every(list=>list?.length && list.every(bilingual)) &&
    card.quizItems?.length > 0 && card.quizItems.every(q=>['left','right'].includes(q.side) &&
      bilingual(q.reason) && bilingual(q.statement));
}

export const pilots = [
  { name:'newton', batch:'phys-11-newton', sourceId:'moe-physics-11', node:'phys-11-dynamics',
    prefix:'phys-11-ch04-pilot-', receiptFile:'receipts.json', pdfFlag:'--pdf', hasLesson:true },
  { name:'lenses', batch:'phys-10-lenses', sourceId:'moe-physics-10', node:'phys-10-optics',
    prefix:'phys-10-lenses-pilot-', receiptFile:'lenses-receipts.json', pdfFlag:'--lenses-pdf' },
];

export function loadPilot(config = pilots[0]) {
  const {batch,name,sourceId,receiptFile,hasLesson} = config;
  const prefix = 'content/factory/inbox/'+batch+'-';
  const folder = 'content/pilots/'+batch+'/';
  const notes = read(folder+'notes.json');
  const [lesson] = hasLesson ? read(folder+'lessonBriefs.draft.json') : [];
  const report = read('content/factory/reports/'+batch+'.json');
  const items = report.autoVerifiedItems;
  const first = read(prefix+'pass1.json');
  const second = read(prefix+'pass2.json');
  const critic = read('content/knowledge/'+name+'-critic.json');
  const specs = read('content/knowledge/'+name+'-checks.json');
  const source = sources.find(s => s.id === sourceId);
  const cards = lesson ? lessonItems(lesson,notes) : [];
  const receipts = read('content/knowledge/'+receiptFile);
  const all = [...items,...cards];
  const ids = list => list.map(x=>x.id).sort().join('|');
  if (!source || !items.length || report.batchId !== batch ||
      items.some(item=>item.curriculum_node_id!==config.node || !item.id.startsWith(config.prefix)) ||
      new Set(all.map(x=>x.id)).size !== all.length || ids(first)!==ids(items) ||
      ids(second)!==ids(items) || ids(critic)!==ids(all) || ids(all)!==Object.keys(receipts).sort().join('|') ||
      report.quarantinedItems.length || report.gateRejected.length) throw Error('فهرست بررسی با محتوای بسته یکسان نیست.');
  const p1 = lookup(first), p2 = lookup(second), reviews = lookup(critic);
  const evidence = new Map(all.map(({id})=>[id, {
    source, critic:reviews.get(id), first:p1.get(id), second:p2.get(id), spec:specs[id],
    reference:notes.questionRefs[id] ?? notes.cardPrintPages?.[id] ?? null,
  }]));
  return {items, cards, source, receipts, evidence, lesson, notes};
}

// A receipt attests to one exact revision. Never regenerate it in the audit or publishing commands.
export function inspectItem(item, evidence, receipt, pages) {
  const {audit, ...question} = item;
  const reasons = questionErrors(question);
  const checks = {};
  const {critic,first,second,source} = evidence ?? {};
  if (!receipt || digest({item,evidence}) !== receipt) reasons.push('stale');
  if (critic?.verdict !== 'pass' || !nonempty(critic.note)) reasons.push('critic');
  else checks['نقد علمی'] = critic.note;
  const key = question.options?.findIndex?.(o=>o?.correct);
  if (!audit || question.verified !== true || audit.decision !== 'auto_verified' ||
      audit.quarantine_reasons?.length !== 0 || audit.pass1_index !== key ||
      audit.pass2_index !== key || (audit.form_key_index !== null && audit.form_key_index !== key) ||
      first?.pass1_confidence !== 'high' || second?.confidence !== 'high' ||
      second?.selected_index !== key || second?.ambiguous_or_flawed !== false ||
      first?.question !== question.question || digest(first?.options ?? null) !== digest(question.options ?? null) ||
      first?.explanation !== question.explanation) reasons.push('conflict');
  else checks['حل بدون کلید'] = second.reasoning_short;
  if (!source || !audit || [first,second].some((pass,i) => !pass ||
      pass.textbook_quote !== audit['pass'+(i+1)+'_quote'] ||
      pass.textbook_page !== audit['pass'+(i+1)+'_page'])) reasons.push('citation');
  else {
    checks['شاهد اول، صفحهٔ '+audit.pass1_page] = audit.pass1_quote;
    checks['شاهد دوم، صفحهٔ '+audit.pass2_page] = audit.pass2_quote;
    if (pages) {
      try { verifyCitations(item,source,pages); }
      catch { reasons.push('citation'); }
    }
  }
  const calculation = source?.id === 'moe-physics-10' ? checkLenses(question,evidence.spec) : checkMechanics(question);
  if (calculation.status !== 'pass') reasons.push('calculation');
  checks['محاسبه'] = calculation.detail.replace(/Matches option ([1-4])\./u,
    (_,n)=>'گزینهٔ '+new Intl.NumberFormat('fa-AF',{numberingSystem:'arabext'}).format(Number(n)))
    .replace(/\b(east|west|south|north|left|right|up|down|unchanged)\b/g, word=>({
      east:'شرق',west:'غرب',south:'جنوب',north:'شمال',left:'چپ',right:'راست',up:'بالا',down:'پایین',unchanged:'بدون تغییر'
    })[word]);
  return { reasons, checks, status:reasons.length ? 'quarantine' : 'eligible' };
}

const newtonSteps = read('content/pilots/phys-11-newton/worked-solutions.json');

export function solutionForPilot(config, id, spec) {
  if (config.name === 'lenses') return lensSolution(spec);
  if (config.name === 'newton') return structuredClone(newtonSteps[id]);
  throw Error('No solution source for ' + id);
}

// Restrict release to the exact reviewed questions of the registered unit.
// Other units retain the factory's own checks until they have an evidence adapter.
export function guardPublication(additions) {
  for (const q of additions) {
    if (questionErrors(q).length || (q.id === 'rahnamoon-1405-r1-q21' && q.verified)) {
      throw Error('ساختار یا کلید سؤال برای نشر معتبر نیست. ' + q.id);
    }
  }
  const loaded = new Map();
  for (const q of additions) {
    const config = pilots.find(c=>q.curriculum_node_id === c.node || q.id?.startsWith(c.prefix));
    if (!config) continue;
    if (!loaded.has(config.name)) loaded.set(config.name,loadPilot(config));
    const {items,evidence,receipts} = loaded.get(config.name);
    const item = items.find(t=>t.id === q.id);
    if (item) {
      const {audit, ...approved} = item;
      // Compare the solution separately, leaving the original question receipts intact.
      if (q.worked_solution !== undefined) {
        approved.worked_solution ??= solutionForPilot(config, q.id, evidence.get(q.id).spec);
      }
      if (digest(q) === digest(approved) &&
          inspectItem(item,evidence.get(q.id),receipts[q.id]).status === 'eligible') continue;
    }
    throw Error('نشر متوقف شد. شواهد بازبینی با این نسخهٔ سؤال سازگار نیست. '+q.id);
  }
}
