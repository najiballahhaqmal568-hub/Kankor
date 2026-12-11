import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MathText from '../components/MathText';
import { normalizeSearchText, searchHighlightRanges } from './searchNormalize';

describe('Afghan keyboard search', () => {
  it('folds Arabic, Dari and Pashto letter variants and strips joiners and marks', () => {
    expect(normalizeSearchText('  كِـيْميا\u200c\u200d  هوايي  اېړۍ  هٔ ۀ ة  أ إ آ ؤ ى ئ '))
      .toBe('کیمیا هوایی ایړی ه ه ه ا ا ا و ی ی');
    expect(normalizeSearchText('سؤالـمٰ')).toBe('سوالم');
  });

  it('matches either set of local digits, ASCII grades and Latin case', () => {
    expect(normalizeSearchText('صنف ۱۰')).toBe(normalizeSearchText('صنف 10'));
    expect(normalizeSearchText('صنف ١٠')).toBe('صنف 10');
    expect(normalizeSearchText('  ۰۱۲۳۴۵۶۷۸۹\n\t ABC')).toBe('0123456789 abc');
  });

  it('maps multi-word matches back to the original text, keeping diacritics and spacing intact', () => {
    const text = 'پیش: کِیمیا\u200c   صنف ۱۰ و کیمیا صنف ١٠.';
    const ranges = searchHighlightRanges(text, 'كيميا صنف 10');
    expect(ranges.map(({ start, end }) => text.slice(start, end))).toEqual(['کِیمیا\u200c   صنف ۱۰', 'کیمیا صنف ١٠']);
    expect(searchHighlightRanges(text, '\u200d  ')).toEqual([]);
  });

  it('merges ranges inside a compatibility ligature and keeps HTML-looking strings as original text', () => {
    const text = '😀 ﷲ <img src=x>';
    expect(searchHighlightRanges(text, 'ل')).toEqual([{ start: 3, end: 4 }]);
    const range = searchHighlightRanges(text, '<IMG SRC=X>')[0];
    expect(text.slice(range.start, range.end)).toBe('<img src=x>');
  });

  it('escapes markup in highlights and retains LTR isolation for formulas', () => {
    const markup = renderToStaticMarkup(createElement(MathText, { text: 'کیمیا <img src=x> و y=x²', search: '<img' }));
    expect(markup).toContain('<mark class="search-highlight">&lt;img</mark>');
    expect(markup).not.toContain('<img');
    expect(markup).toContain('<bdi dir="ltr" class="math-inline">y=x²</bdi>');
  });
});
