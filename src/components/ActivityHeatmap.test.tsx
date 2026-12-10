// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import ActivityHeatmap, { heatmapDays } from './ActivityHeatmap';

const now = new Date(2026, 2, 21, 12).getTime();
const activity = [
  { dateIso: '2026-03-19', count: 9 },
  { dateIso: '2026-03-20', count: 10 },
  { dateIso: '2026-03-21', count: 20 },
  { dateIso: '2026-03-22', count: 5 },
];

it('builds twelve Saturday-to-Friday columns, applies intensity buckets and uses Jalali day 1 on Nowruz', () => {
  const days = heatmapDays(activity, now);
  expect(days).toHaveLength(84);
  expect(days[0]).toMatchObject({ dateIso: '2026-01-03', week: 0, weekday: 0, level: 0 });
  expect(days[75]).toMatchObject({ dateIso: '2026-03-19', weekday: 5, level: 1 });
  expect(days[76]).toMatchObject({ weekday: 6, level: 2 });
  expect(days[77]).toMatchObject({ month: 1, day: 1, week: 11, weekday: 0, level: 3 });
  expect(days[78]).toMatchObject({ future: true, count: 0, level: 0 });
  expect(days[83]).toMatchObject({ week: 11, weekday: 6, future: true });
});

it('updates the live readout on tap or keyboard focus while preserving one tab stop in the grid', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ActivityHeatmap activity={activity} now={now} />));
    expect(host.querySelectorAll('svg[role=img] rect')).toHaveLength(84);
    expect(host.querySelector('output')?.textContent).toContain('۱ حمل · ۲۰ سؤال');
    const buttons = host.querySelectorAll<HTMLButtonElement>('.heatmap-targets button');
    await act(async () => buttons[76].click());
    expect(host.querySelector('output')?.textContent).toContain('۱۰ سؤال');
    expect(buttons[76].tabIndex).toBe(0);
    expect(host.querySelectorAll('.heatmap-targets button[tabindex="0"]')).toHaveLength(1);
    await act(async () => buttons[76].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowUp' })));
    expect(document.activeElement).toBe(buttons[75]);
    expect(host.querySelector('output')?.textContent).toContain('۹ سؤال');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
