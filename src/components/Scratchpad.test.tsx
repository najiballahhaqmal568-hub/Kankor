// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { examScratchPages, clearExamScratch } from '../lib/examScratch';
import { setLang, t } from '../lib/i18n';
import Scratchpad from './Scratchpad';

let host: HTMLDivElement;
let root: Root;
let opener: HTMLButtonElement;
const open = (questionId: string) => act(async () => root.render(
  <Scratchpad key={questionId} questionId={questionId} pages={examScratchPages('active')}
    returnFocus={opener} onClose={() => root.render(null)} />,
));

function button(label: string) {
  const match = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  if (!match) throw new Error(`Missing button: ${label}`);
  return match;
}

async function draw(canvas: HTMLCanvasElement, pointerId: number) {
  for (const [type, x, y] of [['pointerdown', 10, 10], ['pointermove', 60, 30], ['pointerup', 60, 30]] as const) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    await act(async () => canvas.dispatchEvent(event));
  }
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setLang('fa-AF');
  host = document.createElement('div');
  opener = document.createElement('button');
  document.body.append(opener, host);
  root = createRoot(host);
  const ctx = {
    beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(), clearRect: vi.fn(),
    setTransform: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 200));
});

afterEach(async () => {
  await act(async () => root.unmount());
  opener.remove();
  host.remove();
  clearExamScratch();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens a native sheet, captures a stroke, and closes with Escape and focus restoration', async () => {
  opener.focus();
  await open('one');
  const dialog = host.querySelector('dialog[open]');
  expect(dialog).not.toBeNull();
  const close = button(t('scratch.close'));
  expect(document.activeElement).toBe(close);
  const canvas = host.querySelector('canvas')!;
  const capture = vi.fn();
  canvas.setPointerCapture = capture;
  await draw(canvas, 1);
  expect(capture).toHaveBeenCalledWith(1);
  expect(examScratchPages('active').get('one')?.strokes[0].points).toEqual([
    { x: 10 / 320, y: 10 / 200 }, { x: 60 / 320, y: 30 / 200 },
  ]);
  await act(async () => button(t('scratch.translucent')).click());
  expect(dialog?.classList.contains('scratchpad-translucent')).toBe(true);
  await act(async () => close.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })));
  expect(host.querySelector('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it('preserves per-question strokes, supports eraser undo and clear, and drops the notebook when the exam ends', async () => {
  await open('one');
  await draw(host.querySelector('canvas')!, 1);
  await act(async () => button(t('scratch.eraser')).click());
  await draw(host.querySelector('canvas')!, 2);
  expect(examScratchPages('active').get('one')?.strokes.map(({ tool }) => tool)).toEqual(['pen', 'eraser']);
  await act(async () => button(t('scratch.undo')).click());
  expect(examScratchPages('active').get('one')?.strokes).toHaveLength(1);
  await open('two');
  expect(button(t('scratch.undo')).disabled).toBe(true);
  await draw(host.querySelector('canvas')!, 3);
  await open('one');
  expect(button(t('scratch.undo')).disabled).toBe(false);
  await act(async () => button(t('scratch.clear')).click());
  expect(examScratchPages('active').has('one')).toBe(false);
  expect(examScratchPages('active').get('two')?.strokes).toHaveLength(1);
  clearExamScratch('active');
  expect(examScratchPages('active').size).toBe(0);
});
