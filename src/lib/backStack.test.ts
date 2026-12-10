import { afterEach, expect, it, vi } from 'vitest';
import { createBackStack } from './backStack';

afterEach(() => vi.useRealTimers());

it('closes overlays in LIFO order ahead of the active exam and retains registration order', () => {
  const hint = vi.fn();
  const back = vi.fn();
  const home = vi.fn();
  const first = vi.fn();
  const second = vi.fn();
  const exam = vi.fn();
  const stack = createBackStack(hint);
  const removeFirst = stack.register('overlay', first);
  const removeExam = stack.register('exam', exam);
  const removeSecond = stack.register('overlay', second);
  const route = { pathname: '/exam/run', back, home };

  expect(stack.handle(route)).toBe('handled');
  expect(second).toHaveBeenCalledOnce();
  expect(first).not.toHaveBeenCalled();
  expect(exam).not.toHaveBeenCalled();
  removeSecond();
  stack.handle(route);
  expect(first).toHaveBeenCalledOnce();
  removeFirst();
  stack.handle(route);
  expect(exam).toHaveBeenCalledOnce();
  expect(back).not.toHaveBeenCalled();
  expect(home).not.toHaveBeenCalled();
  expect(hint).not.toHaveBeenCalled();
  removeExam();
  stack.handle(route);
  expect(back).toHaveBeenCalledOnce();
});

it('navigates within the app and falls back to Home for a direct non-Home route', () => {
  const hint = vi.fn();
  const home = vi.fn();
  const back = vi.fn();
  const stack = createBackStack(hint);
  expect(stack.handle({ pathname: '/report/1', home, back })).toBe('handled');
  expect(back).toHaveBeenCalledOnce();
  expect(home).not.toHaveBeenCalled();
  stack.handle({ pathname: '/settings', home });
  expect(home).toHaveBeenCalledOnce();
  expect(hint).not.toHaveBeenCalled();
});

it('requires a second Home press before two seconds elapse', () => {
  vi.useFakeTimers();
  const hint = vi.fn();
  const home = vi.fn();
  const stack = createBackStack(hint);
  const route = { pathname: '/', home };
  expect(stack.handle(route)).toBe('handled');
  expect(hint).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(1999);
  expect(stack.handle(route)).toBe('allowExit');
  expect(hint.mock.calls).toEqual([[true], [false]]);
  vi.advanceTimersByTime(1);
  expect(hint).toHaveBeenCalledTimes(2);
  expect(home).not.toHaveBeenCalled();
});

it('expires exactly at two seconds and resets pending exit on route changes or overlays', () => {
  vi.useFakeTimers();
  const hint = vi.fn();
  const home = vi.fn();
  const stack = createBackStack(hint);
  const route = { pathname: '/', home };
  stack.handle(route);
  vi.advanceTimersByTime(2000);
  expect(hint.mock.calls).toEqual([[true], [false]]);
  expect(stack.handle(route)).toBe('handled');
  stack.handle({ pathname: '/bank', home });
  expect(hint).toHaveBeenLastCalledWith(false);
  expect(stack.handle(route)).toBe('handled');
  const overlay = vi.fn();
  const remove = stack.register('overlay', overlay);
  expect(stack.handle(route)).toBe('handled');
  expect(hint).toHaveBeenLastCalledWith(false);
  expect(overlay).toHaveBeenCalledOnce();
  remove();
  expect(stack.handle(route)).toBe('handled');
  stack.resetExit();
});
