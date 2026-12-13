import { normalize, sha } from './evidence.mjs';

// Thin converging lens in air. p, q, f and h are positive magnitudes in cm.
// Only the real-image cases covered by this pilot are supported.
const rules = {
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
  const numbers = (normalize(q.question).match(/\d+/g) ?? []).map(Number).sort((a,b)=>a-b);
  const inputs = keys.map(k=>spec.inputs?.[k]).sort((a,b)=>a-b);
  if (numbers.length !== keys.length ||
      inputs.some((x,i)=>!Number.isSafeInteger(x) || x<=0 || x!==numbers[i])) {
    return hold('داده‌های محاسبه با عددهای سؤال برابر نیستند.');
  }
  const result = solve(spec.inputs);
  if (!result || !Number.isSafeInteger(result[0])) return hold('این حالت در محدودهٔ نمونه نیست.');
  const [answer,equation,unit] = result;
  const options = q.options?.map(o=>normalize(o?.text ?? ''));
  if (options?.length!==4 || options.some(t=>!/^\d+$/.test(t)) ||
      new Set(options.map(Number)).size!==4 || q.options.filter(o=>o.correct).length!==1) {
    return hold('چهار عدد متفاوت با یک کلید لازم است.');
  }
  const index = options.findIndex(t=>Number(t)===answer);
  if (index<0 || !q.options[index].correct) return hold('محاسبه با کلید یکسان نیست.');
  return {status:'pass',detail:equation+' = '+answer+' '+unit};
}
