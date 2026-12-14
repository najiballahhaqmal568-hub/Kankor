import { traceVirtualImage } from './virtual-rays.mjs';
import { digest, normalize, sha } from './evidence.mjs';

// Original cases use positive distances. The virtual cases below use signed
// coordinates in cm for a real object, with f < 0 for a diverging lens.
const rules = {
  virtualDistance: { keys: ['p','f'], solve: ({p,f}) =>
    (f < 0 || f > p) && [p*f/(p-f), 'q = pf/(p−f)', 'cm'] },
  virtualFocal: { keys: ['p','q'], solve: ({p,q}) =>
    q < 0 && p !== -q && [p*q/(p+q), 'f = pq/(p+q)', 'cm'] },
  virtualHeight: { keys: ['p','q','h'], solve: ({p,q,h}) =>
    q < 0 && h > 0 && [-h*q/p, '|h′| = h|q|/p', 'cm'] },
  distance: { keys: ['p','f'], solve: ({p,f}) => p > f && [p*f/(p-f), 'q = pf/(p−f)', 'cm'] },
  magnification: { keys: ['q','p'], solve: ({p,q}) => [q/p, '|M| = q/p', ''] },
  height: { keys: ['h','q','p'], solve: ({h,p,q}) => [h*q/p, '|h′| = hq/p', 'cm'] },
  focal: { keys: ['p','q'], solve: ({p,q}) => [p*q/(p+q), 'f = pq/(p+q)', 'cm'] },
  power: { keys: ['f'], solve: ({f}) => [100/f, 'D = 100/f(cm)', 'D'] },
};

export function checkLenses(q, spec) {
  const hold = detail => ({status:'hold',detail});
  if (!spec || typeof q.question !== 'string' || spec.stemSha256 !== sha(q.question) ||
      !Object.hasOwn(rules,spec.law)) return hold('صورت یا الگوی سؤال تغییر کرده است.');
  const {keys,solve} = rules[spec.law];
  const virtual = spec.law.startsWith('virtual');
  if (!Array.isArray(q.options) || q.options.some(o=>typeof o?.text !== 'string')) {
    return hold('متن گزینه‌ها کامل نیست.');
  }
  if (virtual) {
    const rays = traceVirtualImage(q.question, q.options.map(o => o.text));
    if (!rays || rays.law !== spec.law || digest(rays.inputs) !== digest(spec.inputs) ||
        rays.value !== solve(rays.inputs)?.[0]) return hold('ترسیم شعاع‌ها با فورمول یا داده‌ها سازگار نیست.');
  }
  const numbers = (normalize(q.question).match(/\d+/g) ?? []).map(Number).sort((a,b)=>a-b);
  const inputs = keys.map(k=>virtual ? Math.abs(spec.inputs[k]) : spec.inputs?.[k]).sort((a,b)=>a-b);
  if (numbers.length !== keys.length ||
      inputs.some((x,i)=>!Number.isSafeInteger(x) || x<=0 || x!==numbers[i])) {
    return hold('داده‌های محاسبه با عددهای سؤال برابر نیستند.');
  }
  const result = solve(spec.inputs);
  if (!result || !Number.isSafeInteger(result[0])) return hold('این حالت در محدودهٔ نمونه نیست.');
  const [answer,equation,unit] = result;
  const options = q.options.map(o=>normalize(o.text));
  const integer = virtual ? /^-?[1-9]\d*$/u : /^\d+$/u;
  if (options.length!==4 || options.some(t=>!integer.test(t)) ||
      new Set(options.map(Number)).size!==4 || q.options.filter(o=>o.correct).length!==1) {
    return hold('چهار عدد متفاوت با یک کلید لازم است.');
  }
  const index = options.findIndex(t=>Number(t)===answer);
  if (index<0 || !q.options[index].correct) return hold('محاسبه با کلید یکسان نیست.');
  return {status:'pass',detail:equation+' = '+answer+' '+unit};
}
