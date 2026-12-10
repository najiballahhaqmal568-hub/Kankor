/** @vitest-environment jsdom */
import { expect, it, vi } from 'vitest';
import type { Attempt } from '../data/schema';
import { PUBLIC_DOWNLOAD_URL } from './appShare';
import { renderResultCard, resultCardDetails, resultCardSummary } from './resultCard';

const attempt: Attempt = {
  id: 'private-id', mode: 'form',
  blueprint: { mode: 'form', counts: {}, durationSec: 900, form: { id: 'private-form', title: 'Private Person 0700123456' } },
  questionIds: ['private-question'], startedAt: 0, finishedAt: 900, durationSec: 0,
  score: 15, total: 20,
  perSubject: [
    { subject: 'Private subject', total: 1, correct: 1, wrong: 0, unanswered: 0 },
    { subject: 'فزیک', total: 5, correct: 4, wrong: 1, unanswered: 0 },
  ],
};

it('builds a localized summary exclusively from safe report fields', () => {
  const card = resultCardDetails(attempt, 'fa-AF', 47);
  const summary = resultCardSummary(card);
  expect(card.percent).toBe('۷۵٪');
  expect(summary).toContain('۱۵ پاسخ درست از ۲۰');
  expect(summary).toContain('۴۷ ثانیه');
  expect(summary).toContain('فزیک');
  expect(summary).toContain(PUBLIC_DOWNLOAD_URL);
  expect(summary).not.toMatch(/private|0700123456/i);
  const weekly = resultCardDetails({ ...attempt, mode: 'weekly', challengeId: '2026-W01' }, 'ps-AF');
  expect(weekly.title).toBe('اونیزه تمریني ازموینه');
  expect(weekly.edition).toContain(' – ');
  expect(weekly.pace).toBe('');
});

it('renders a 1080 × 1350 PNG with RTL text and the public download footer', async () => {
  const canvas = document.createElement('canvas');
  const directions: CanvasDirection[] = [];
  const ctx = {
    direction: 'inherit' as CanvasDirection,
    fillRect: vi.fn(),
    fillText: vi.fn(() => directions.push(ctx.direction)),
  };
  vi.spyOn(canvas, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const blob = new Blob(['mock-png'], { type: 'image/png' });
  vi.spyOn(canvas, 'toBlob').mockImplementation((callback) => callback(blob));
  await expect(renderResultCard(resultCardDetails(attempt, 'ps-AF'), canvas)).resolves.toBe(blob);
  expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
  expect(directions.slice(0, -1)).toEqual(Array(directions.length - 1).fill('rtl'));
  expect(directions.at(-1)).toBe('ltr');
  expect(ctx.fillText).toHaveBeenLastCalledWith(PUBLIC_DOWNLOAD_URL, 540, 1235, 912);
  expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
});
