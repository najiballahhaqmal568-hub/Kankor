import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const read = path => JSON.parse(readFileSync(root + path, 'utf8'));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const digest = value => sha(JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v));

export function normalize(text) {
  return text.normalize('NFC').replace(/[يى]/gu,'ی').replace(/ك/gu,'ک').replace(/[ةۀ]/gu,'ه')
    .replace(/[۰-۹٠-٩]/gu, c => String(c.charCodeAt(0) & 15))
    .replace(/[\s\p{Cf}\u0640\u064B-\u0654]/gu,'').replace(/−/gu,'-').replace(/٫/gu,'.');
}

// Ignore prose punctuation and PDF layout artifacts, preserving signs and decimal separators.
function prose(text) {
  return normalize(text.normalize('NFKC')).replace(/[،؛:«»()]/gu,'').replace(/(?<!\d)[.,]|[.,](?!\d)/gu,'');
}

export function extractPages(file, source) {
  if (sha(readFileSync(file)) !== source.sha256) throw Error('اثر انگشت فایل با منبع ثبت‌شده فرق دارد.');
  const [start, end] = source.printRange;
  const pages = execFileSync('pdftotext', ['-f', String(start + source.printOffset),
    '-l', String(end + source.printOffset), file, '-'], {encoding:'utf8'}).split('\f');
  // The embedded font drops the subscript and maps mu to M. Checked against
  // the page image (printed 114, equation a). Never apply this to any other PDF or page.
  if (source.sha256 === '4bb9203ce837da323ffb060f22a6dd4696404490df8f05a4f16a5c1e27c54ca0'
      && source.printOffset === 9 && start === 100) {
    pages[14] = prose(pages[14]).replace('وحداکثرMaximumآنبرابرباMNیعنی', 'وحداکثرMaximumآنبرابرباμsNیعنی');
  }
  // The Grade 10 magnification symbol in equation (5) is γ in the image.
  if (source.sha256 === '0ff0fdf14b4c63f0ce41cd3aab54113af4af978ed6712d05c6508169f2c06755'
      && source.printOffset === 9 && start === 95) {
    pages[11] = prose(pages[11]).replace('عدسیهراتوسطGنشاندهیم', 'عدسیهراتوسطγنشاندهیم');
  }
  return new Map(pages.slice(0, end-start+1).map((page, i) => [start+i, prose(page)]));
}

export function verifyCitations(item, source, pages) {
  for (const pass of ['pass1','pass2']) {
    const page = Number(item.audit[pass + '_page']);
    const quote = prose(item.audit[pass + '_quote']);
    if (quote.length < 20 || !pages.get(page)?.includes(quote)) {
      throw Error([item.id, pass, source.id, page, 'نقل با متن صفحه برابر نیست'].join(' · '));
    }
  }
}
