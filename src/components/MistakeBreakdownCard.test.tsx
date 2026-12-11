// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { expect, it } from 'vitest';
import type { MistakeReflection } from '../lib/mistakeReflection';
import MistakeBreakdownCard from './MistakeBreakdownCard';

function render(reflections: readonly MistakeReflection[]) {
  // A static router owns the link without needing browser navigation in this markup test.
  const html = renderToStaticMarkup(<StaticRouter location="/stats"><MistakeBreakdownCard reflections={reflections} /></StaticRouter>);
  return new DOMParser().parseFromString(html, 'text/html');
}

it('ranks causes, sizes the stacked segments by share, and links to the leading cause', () => {
  const make = (id: string, cause: MistakeReflection['cause']): MistakeReflection => (
    { questionId: id, subjectId: 'ریاضیات', cause, updatedAt: 1 }
  );
  const view = render([make('q1', 'misread'), make('q2', 'misread'), make('q3', 'careless'), make('q4', 'misread')]);
  expect([...view.querySelectorAll('svg rect')].map((rect) => rect.getAttribute('width'))).toEqual(['75', '25']);
  expect([...view.querySelectorAll('.mistake-ranking bdi')].map((row) => row.textContent)).toEqual(['۷۵٪', '۲۵٪']);
  expect(view.querySelector('a')?.getAttribute('href')).toBe('/bank?scope=recentMistakes&cause=misread&practice=1');
});

it('explains how to tag a mistake when the chart is empty', () => {
  const view = render([]);
  expect(view.body.textContent).toContain('در کارنامه یا تمرین نشان کن');
  expect(view.querySelector('svg, a')).toBeNull();
});
