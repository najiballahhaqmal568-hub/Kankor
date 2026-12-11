// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLang, t } from '../lib/i18n';
import ExamCountdown from './ExamCountdown';

let host: HTMLDivElement;
let root: Root;
const start = Date.UTC(2026, 11, 10, 9);
const expire = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(start);
  setLang('fa-AF');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  localStorage.removeItem('kankor-hide-exam-timer');
  sessionStorage.clear();
  expire.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const timer = () => host.querySelector('button')!;
const status = () => host.querySelector('[role=status]')?.textContent;
const reminder = (minutes: string) => t('runner.timeMilestone', { minutes });

async function show(attemptId: string, durationSec: number, key?: string) {
  await act(async () => root.render(<ExamCountdown key={key} attemptId={attemptId}
    deadline={start + durationSec * 1000} durationSec={durationSec} onExpire={expire} />));
}

async function reach(durationSec: number, remaining: number) {
  vi.setSystemTime(start + (durationSec - remaining - 1) * 1000);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
}

it('persists preferred visibility and surfaces the real countdown in the last minute', async () => {
  await show('timer-visibility', 3600);
  expect(timer().getAttribute('aria-pressed')).toBe('false');
  await act(async () => timer().click());
  expect(timer().getAttribute('aria-pressed')).toBe('true');
  expect(timer().textContent).toBe(t('runner.timeHidden'));
  expect(localStorage.getItem('kankor-hide-exam-timer')).toBe('1');
  await show('timer-visibility', 3600, 'remounted');
  expect(timer().textContent).toBe(t('runner.timeHidden'));
  await reach(3600, 60);
  expect(timer().textContent).toBe('۱:۰۰');
  expect(timer().className).toContain('warning');
  await reach(3600, 0);
  expect(expire).toHaveBeenCalledTimes(1);
});

it('delivers the 30, 10, and 5 minute reminders once at each threshold while hidden', async () => {
  localStorage.setItem('kankor-hide-exam-timer', '1');
  const duration = 3600;
  await show('timer-reminders', duration);
  for (const [seconds, minutes] of [[1800, '۳۰'], [600, '۱۰'], [300, '۵']] as const) {
    await reach(duration, seconds + 1);
    expect(status()).toBe('');
    await reach(duration, seconds);
    expect(status()).toBe(reminder(minutes));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(status()).toBe('');
    await show('timer-reminders', duration, `remount-${seconds}`);
    await reach(duration, seconds + 1);
    await reach(duration, seconds);
    expect(status()).toBe('');
  }
});

it('skips thresholds at or above the configured duration and skips reminders while visible', async () => {
  const duration = 600;
  localStorage.setItem('kankor-hide-exam-timer', '1');
  await show('timer-short', duration);
  expect(status()).toBe('');
  const delivered = sessionStorage.getItem('kankor-exam-milestones');
  await reach(duration, 599);
  expect(status()).toBe('');
  expect(sessionStorage.getItem('kankor-exam-milestones')).toBe(delivered);
  await act(async () => timer().click());
  expect(timer().getAttribute('aria-pressed')).toBe('false');
  await reach(duration, 300);
  expect(status()).toBe('');
  expect(timer().textContent).toBe('۵:۰۰');
});
