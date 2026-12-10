// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import QuestionMap from './QuestionMap';

const questions = [
  { id: 'm1', subject: 'ریاضیات' }, { id: 'n1', subject: 'کیمیا' }, { id: 'm2', subject: 'ریاضیات' },
  { id: 's1', subject: 'جغرافیه' }, { id: 'l1', subject: 'پشتو' },
];
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const select = vi.fn();
const dismiss = vi.fn();

function map(withOther = false, narrowed = true) {
  return <QuestionMap questions={withOther ? [...questions, { id: 'other', subject: 'ناشناخته' }] : questions}
    answers={{ m1: 0, n1: 1 }} flaggedIds={['m2', 's1']} fiftyFiftyIds={narrowed ? ['m2'] : undefined}
    index={0} busy={false} trigger={{ current: null }} onSelect={select} onClose={dismiss} />;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('keeps the original question numbers in canonical booklet sections and jumps to the first unanswered', async () => {
  await act(async () => root.render(map()));
  expect([...host.querySelectorAll('.q-grid-cell')].map((cell) => cell.textContent)).toEqual(['۱', '۲', '۳', '۴', '۵']);
  await act(async () => host.querySelectorAll<HTMLButtonElement>('.map-layout button')[1].click());
  expect([...host.querySelectorAll('[data-booklet-section]')].map((node) => node.getAttribute('data-booklet-section')))
    .toEqual(['mathematics', 'naturalSciences', 'socialSciences', 'languages']);
  const math = host.querySelector('[data-booklet-section=mathematics]')!;
  expect(math.querySelector('.booklet-count')?.textContent).toBe('۱ / ۲');
  expect(math.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('1');
  expect(math.querySelector('[role=progressbar]')?.getAttribute('aria-valuemax')).toBe('2');
  expect(host.querySelector<HTMLButtonElement>('[data-booklet-section=naturalSciences] .booklet-jump')?.disabled).toBe(true);
  await act(async () => math.querySelector<HTMLButtonElement>('.booklet-jump')!.click());
  expect(select).toHaveBeenCalledWith(2);
});

it('shows a distinct 50/50 shape and filter when marked, and adds a fallback only for uncategorized questions', async () => {
  await act(async () => root.render(map(true, false)));
  expect(host.querySelectorAll('.map-filters button')).toHaveLength(3);
  await act(async () => root.render(map(true)));
  expect(host.querySelectorAll('.map-filters button')).toHaveLength(4);
  expect(host.querySelector('.q-grid-cell.flagged.fifty-fifty .map-fifty-mark')).not.toBeNull();
  expect(host.querySelector('.q-grid-cell.fifty-fifty')?.getAttribute('aria-label')).toContain('شک ۵۰/۵۰');
  await act(async () => host.querySelectorAll<HTMLButtonElement>('.map-layout button')[1].click());
  expect(host.querySelector('[data-booklet-section=other] .q-grid-cell')?.textContent).toBe('۶');
  await act(async () => host.querySelectorAll<HTMLButtonElement>('.map-filters button')[3].click());
  expect([...host.querySelectorAll('.q-grid-cell')].map((cell) => cell.textContent)).toEqual(['۳']);
});
