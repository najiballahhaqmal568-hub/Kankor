import { readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { read, digest, normalize, root, extractPages } from './evidence.mjs';
import { sources, pilots, solutionForPilot, inspectItem, loadPilot, validCard, questionErrors } from './gate.mjs';
import { renderDashboard } from './dashboard.mjs';

const args = process.argv.slice(2);
const arg = key => args.includes(key) ? args[args.indexOf(key)+1] : undefined;
const registry = read('content/knowledge/errors.json');
const rows = [];
const numbers = new Intl.NumberFormat('fa-AF',{numberingSystem:'arabext'});
const summary = {};
const nf = i => numbers.format(i);
const checkedPdfs = [];
const published = read('public/packs/manifest.json').packs;
for (const config of pilots) {
  const {items,cards,source,evidence,receipts} = loadPilot(config);
  const meta = published.find(p => p.id === config.batch);
  const installed = meta ? read('public/' + meta.url) : [];
  if (meta && (installed.length !== items.length || meta.verifiedCount !== items.length)) {
    throw Error('Incomplete published physics pack: ' + config.batch);
  }
  const pdf = arg(config.pdfFlag);
  if (args.includes(config.pdfFlag) && (!pdf || pdf.startsWith('--'))) throw Error('مسیر کتاب را بدهید.');
  const pages = pdf ? extractPages(resolve(pdf),source) : null;
  if (pages) checkedPdfs.push(source.sha256);
  for (const item of items) {
    const {id,question,subject,topic} = item;
    const result = inspectItem(item,evidence.get(id),receipts[id],pages);
    result.checks['سند'] = source.file + (pages ? ' · تطبیق مستقیم با فایل' : ' · بررسی ثبت‌شدهٔ پیشین');
    const ref = evidence.get(id).reference;
    if (ref?.formula) result.checks['فورمول صفحهٔ '+nf(ref.formulaPage)] = ref.formula;
    result.checks['الگو'] = ref?.patternTag ?? 'نامعلوم';
    const publicItem = installed.find(q => q.id === id);
    if (meta) {
      const { audit, ...expected } = item;
      expected.worked_solution ??= solutionForPilot(config,id,evidence.get(id).spec);
      if (!publicItem || digest(publicItem) !== digest(expected)) {
        result.reasons.push('stale');
        result.status = 'quarantine';
      }
    }
    rows.push({id,question,subject,topic,group:'pilot',active:publicItem?.verified === true,...result});
  }
  for (const item of cards) {
    const e = evidence.get(item.id);
    const reasons = ['draft'];
    if (!validCard(item)) reasons.push('card');
    if (digest({item,evidence:e}) !== receipts[item.id]) reasons.push('stale');
    if (e.critic.verdict !== 'pass') reasons.push('critic');
    rows.push({id:item.id,group:'lesson',active:false,subject:'فزیک',topic:'نمونهٔ نیوتن',
      question:item.fa ?? item.title?.fa ?? (item.leftTitle?.fa ?? item.id)+' و '+(item.rightTitle?.fa ?? ''),
      status:reasons.length>1?'quarantine':'review', reasons,
      checks:{'نقد علمی':e.critic.note,'صفحه‌های چاپی':(e.reference ?? (item.page?[item.page]:[100,126])).map(nf).join('، ')}});
  }
}
const files = dir => readdirSync(root+dir).filter(f=>f.endsWith('.json')).sort().map(f=>read(join(dir,f)));
const oldReports = new Map();
for (const report of files('content/factory/reports')) {
  for (const item of report.autoVerifiedItems ?? []) oldReports.set(item.id,item);
}
const catalog = [...read('src/data/bank/questions.json').questions.map(q=>[q,'core']),
  ...files('content/packs').flatMap(pack=>(pack.questions ?? pack).map(q=>[q,'pack']))];
const stems = new Map();
for (const [q] of catalog) {
  const k=normalize(q.question);
  if (!stems.has(k)) stems.set(k,[]);
  stems.get(k).push(q.id);
}
for (const [q,group] of catalog) {
  const {id,topic,question,subject} = q;
  const active = q.verified === true;
  const reasons = questionErrors(q);
  const checks = {'منبع ثبت‌شده':q.source ?? 'نامعلوم'};
  const repeats = stems.get(normalize(question));
  const previous = oldReports.get(id);
  if (previous) {
    const {audit,...original} = previous;
    const {source:previousSource,source_type:previousType,...then} = original;
    const {source:currentSource,source_type:currentType,...now} = q;
    if (digest(then) !== digest(now)) reasons.push('stale');
    else {
      if (previousSource !== currentSource || previousType !== currentType) {
        reasons.push('attribution');
        checks['منبع در گزارش قبلی'] = previousSource;
      }
      checks['نشانی گزارش قبلی'] = [audit.pass1_page,audit.pass2_page].join(' / ');
      const key = q.options.findIndex(o=>o.correct);
      if (audit.pass1_index!==key || audit.pass2_index!==key ||
          (audit.form_key_index!=null && audit.form_key_index!==key)) reasons.push('conflict');
    }
  }
  if (!active) reasons.push('inactive');
  if (repeats.length>1) {
    reasons.push('duplicate');
    checks['موارد مشابه'] = repeats.filter(r=>r!==id).join(' / ');
    const answers = catalog.filter(([t])=>repeats.includes(t.id))
      .map(([t])=>normalize(t.options?.find(o=>o?.correct)?.text ?? ''));
    if (new Set(answers).size>1) reasons.push('conflict');
  }
  const status = reasons.includes('invalid') || reasons.includes('missing') ? 'reject' :
    reasons.some(r=>!['attribution','duplicate'].includes(r)) ? 'quarantine' : 'review';
  reasons.push('legacy');
  rows.push({id,group,active,topic,subject,question,status,reasons,checks});
}
for (const l of read('src/data/lessonBriefs.json')) {
  rows.push({id:l.nodeId,group:'lesson',active:l.verified===true,topic:l.nodeId,
    subject:'خلاصهٔ موجود',question:l.summary.fa,status:'review',reasons:['legacy'],checks:{}});
}
for (const row of rows) {
  const counts = summary[row.group] ??= {total:0,active:0,eligible:0,review:0,quarantine:0,reject:0};
  counts.total++; counts.active+=Number(row.active); counts[row.status]++;
}
const report={summary, sources, rows, registry, checkedPdfs};
console.log(JSON.stringify(summary));
const out = arg('--out');
if (out) {
  writeFileSync(out+'.json',JSON.stringify(report,null,2)+'\n');
  writeFileSync(out+'.html',renderDashboard(report));
}
if (rows.some(r=>(r.group==='pilot' && r.status!=='eligible') ||
  (r.group==='lesson' && r.status==='quarantine'))) process.exitCode=1;
