// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { haptics } from './haptics';
import { useRtlSwipe } from './useRtlSwipe';

vi.mock('./haptics', () => ({ haptics: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
const next = vi.fn();
const previous = vi.fn();

function Stage({ disabled = false, hasPrevious = true, dir = 'rtl' }: { disabled?: boolean; hasPrevious?: boolean; dir?: 'rtl' | 'ltr' }) {
  const swipe = useRtlSwipe({ disabled, onNext: next, onPrevious: hasPrevious ? previous : undefined });
  return (
    <div dir={dir} id="stage" data-x={swipe.dragOffsetX} data-commit={swipe.willCommit} data-direction={swipe.commitDirection} {...swipe.handlers}>
      <span id="text">Question text</span>
      <button id="button" type="button">Choice</button>
      <div id="overflow"><span id="formula">formula</span></div>
    </div>
  );
}

function touch(x: number, y: number, identifier = 1) {
  return { clientX: x, clientY: y, identifier };
}

type Finger = ReturnType<typeof touch>;
function emit(target: Element, type: string, touches: Finger[], changedTouches = touches) {
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches, changedTouches }));
}

async function swipe(id: string, dx: number, dy = 0) {
  const target = host.querySelector(`#${id}`)!;
  await act(async () => {
    emit(target, 'touchstart', [touch(100, 100)]);
    emit(target, 'touchend', [], [touch(100 + dx, 100 + dy)]);
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  document.getSelection()?.removeAllRanges();
  await act(async () => root.unmount());
  host.remove();
  next.mockClear();
  previous.mockClear();
  vi.mocked(haptics).mockClear();
  vi.unstubAllGlobals();
});

it('uses RTL right for next and left for previous, and reverses the directions in LTR', async () => {
  await act(async () => root.render(<Stage />));
  await swipe('text', 56);
  await swipe('text', -80);
  expect(next).toHaveBeenCalledTimes(1);
  expect(previous).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<Stage dir="ltr" />));
  await swipe('text', 70);
  expect(previous).toHaveBeenCalledTimes(2);
  await swipe('text', -70);
  expect(next).toHaveBeenCalledTimes(2);
});

it('ignores vertical, short, interactive and horizontally scrollable gestures', async () => {
  await act(async () => root.render(<Stage />));
  Object.defineProperties(host.querySelector('#overflow')!, { scrollWidth: { value: 500 }, clientWidth: { value: 200 } });
  await swipe('text', 80, 65);
  await swipe('text', 90, 60);
  await swipe('text', 55, 0);
  await swipe('formula', 85, 0);
  await swipe('button', 85, 0);
  expect(next).not.toHaveBeenCalled();
  expect(previous).not.toHaveBeenCalled();
});

it('allows swiping on inline math with rounding overflow but respects even a small scroll range', async () => {
  await act(async () => root.render(<Stage />));
  const inline = host.querySelector('#formula')!;
  Object.defineProperties(inline, { scrollWidth: { value: 48 }, clientWidth: { value: 0 } });
  const line = host.querySelector<HTMLElement>('#overflow')!;
  Object.defineProperties(line, { scrollWidth: { value: 297 }, clientWidth: { value: 296 } });
  line.style.overflowX = 'visible';
  await swipe('formula', 80);
  expect(next).toHaveBeenCalledTimes(1);
  line.style.overflowX = 'auto';
  await swipe('formula', 80);
  expect(next).toHaveBeenCalledTimes(1);
});

it('checks the disabled setting and blocks a gesture if a dialog opens before the swipe ends', async () => {
  await act(async () => root.render(<Stage disabled />));
  await swipe('text', 90, 0);
  await act(async () => root.render(<Stage />));
  const text = host.querySelector('#text')!;
  emit(text, 'touchstart', [touch(100, 100)]);
  const modal = document.createElement('dialog');
  modal.setAttribute('open', '');
  host.append(modal);
  try {
    emit(text, 'touchend', [], [touch(190, 100)]);
    await swipe('text', 90);
    expect(next).not.toHaveBeenCalled();
  } finally { modal.remove(); }
});

it('ignores text selections, cancelled gestures, and a pinch begun outside the stage', async () => {
  await act(async () => root.render(<Stage />));
  const text = host.querySelector('#text')!;
  document.getSelection()?.selectAllChildren(text);
  await swipe('text', 90);
  document.getSelection()?.removeAllRanges();
  const finger = touch(100, 100);
  emit(text, 'touchstart', [finger]);
  emit(document.body, 'touchstart', [finger, touch(108, 108, 2)]);
  emit(text, 'touchend', [], [touch(190, 100)]);
  emit(text, 'touchstart', [finger]);
  emit(text, 'touchcancel', [], [finger]);
  emit(text, 'touchend', [], [touch(190, 100)]);
  expect(next).not.toHaveBeenCalled();
});

async function move(target: Element, dx: number, dy = 0) {
  await act(async () => {
    emit(target, 'touchmove', [touch(100 + dx, 100 + dy)]);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
}

it('tracks the finger, ticks once in both directions across 56px, and resets on cancellation', async () => {
  await act(async () => root.render(<Stage />));
  const stage = host.querySelector<HTMLElement>('#stage')!;
  const text = host.querySelector('#text')!;
  await act(async () => emit(text, 'touchstart', [touch(100, 100)]));
  await move(text, 35, 7);
  expect(stage.dataset).toMatchObject({ x: '35', commit: 'false', direction: 'next' });
  await move(text, 59);
  await move(text, 77);
  expect(stage.dataset).toMatchObject({ x: '77', commit: 'true', direction: 'next' });
  expect(vi.mocked(haptics).mock.calls).toEqual([['swipeTick']]);
  await move(text, 43);
  await move(text, 24);
  expect(stage.dataset).toMatchObject({ x: '24', commit: 'false' });
  expect(haptics).toHaveBeenCalledTimes(2);
  await act(async () => emit(text, 'touchend', [], [touch(124, 100)]));
  expect(stage.dataset.x).toBe('0');
  expect(next).not.toHaveBeenCalled();
});

it('dampens pulls beyond a boundary and keeps reduced-motion navigation available without displacement', async () => {
  await act(async () => root.render(<Stage hasPrevious={false} />));
  const stage = host.querySelector<HTMLElement>('#stage')!;
  const text = host.querySelector('#text')!;
  await act(async () => emit(text, 'touchstart', [touch(100, 100)]));
  await move(text, -100);
  expect(stage.dataset).toMatchObject({ x: '-35', commit: 'false', direction: 'previous' });
  expect(haptics).not.toHaveBeenCalled();
  await act(async () => emit(text, 'touchend', [], [touch(0, 100)]));
  expect(previous).not.toHaveBeenCalled();

  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  await act(async () => emit(text, 'touchstart', [touch(100, 100)]));
  await move(text, 80);
  expect(stage.dataset).toMatchObject({ x: '0', commit: 'true', direction: 'next' });
  await act(async () => emit(text, 'touchend', [], [touch(180, 100)]));
  expect(next).toHaveBeenCalledOnce();
});
