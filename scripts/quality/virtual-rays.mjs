import { normalize } from './evidence.mjs';

// A second calculation for the six reviewed Dari wordings. Never read a key,
// explanation, solution or metadata here. Test each candidate by ray geometry.
export function traceVirtualImage(question, choices) {
  const text = normalize(question);
  const convex = text.includes('عدسیهمحدب');
  if (convex === text.includes('عدسیهمقعر') || !text.includes('تصویرمجازی')) return null;
  const p = Number(text.match(/فاصلهجسم(?:حقیقی|ازعدسیه|ازمرکزنوری|تامرکزنوری)?(\d+)سانتیمتر/u)?.[1]);
  const image = text.match(/فاصلهتصویرمجازی(?:ازعدسیه|تامرکزنوری|ازمرکزنوری)(\d+)سانتیمتر/u);
  const focal = text.match(/فاصلهمحراقی(\d+)سانتیمتر/u);
  const height = text.match(/(?:باطول|طولجسم)(\d+)سانتیمتر/u);
  const h = height ? Number(height[1]) : 1;
  if (!p || !h || Boolean(image) === Boolean(focal) || (height && !image)) return null;
  const law = height ? 'virtualHeight' : focal ? 'virtualDistance' : 'virtualFocal';
  const inputs = { p };
  if (image) inputs.q = -Number(image[1]);
  if (focal) inputs.f = (convex ? 1 : -1) * Number(focal[1]);
  if (height) inputs.h = h;
  const values = choices.map(t => normalize(t));
  if (values.length !== 4 || !values.every(t => /^-?[1-9]\d*$/u.test(t) && Number.isSafeInteger(Number(t)))
      || new Set(values).size !== 4) return null;

  const hits = [];
  for (const [index, candidate] of values.map(Number).entries()) {
    const q = inputs.q ?? candidate;
    if (q >= 0 || (convex ? -q <= p : -q >= p)) continue;
    // The central ray passes through (−p,h) and (0,0). At x=q its
    // height is −qh/p. The parallel ray through (0,h),(f,0) has
    // height h(f−q)/f. Cross multiply to avoid rounding.
    if (height) {
      if (candidate * p !== -q * h) continue;
    } else {
      const f = inputs.f ?? candidate;
      if ((convex ? f <= p : f >= 0) || -q * f !== p * (f - q)) continue;
    }
    hits.push({ index, law, inputs, value: candidate });
  }
  return hits.length === 1 ? hits[0] : null;
}
