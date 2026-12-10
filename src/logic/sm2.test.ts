import { describe, expect, it } from 'vitest';
import type { SrsCard } from '../data/schema';
import { countDueBySubject, filterDueCardsBySubject, MIN_EASINESS, previewSm2Intervals, reviewCard } from './sm2';

import { formatSm2Interval } from '../lib/sm2Interval';

const DAY = 24 * 60 * 60 * 1000;
const base = { easiness: 2.5, intervalDays: 0, repetitions: 0 };

describe('reviewCard — پاسخ موفق (q>=3)', () => {
  it('اولین مرور موفق فاصله را ۱ روز می‌کند', () => {
    const r = reviewCard(base, 4, 0);
    expect(r.repetitions).toBe(1);
    expect(r.intervalDays).toBe(1);
    expect(r.dueDate).toBe(DAY);
  });

  it('دومین مرور موفق فاصله را ۶ روز می‌کند', () => {
    const r = reviewCard({ easiness: 2.5, intervalDays: 1, repetitions: 1 }, 4, 0);
    expect(r.repetitions).toBe(2);
    expect(r.intervalDays).toBe(6);
  });

  it('مرورهای بعدی فاصله را در ضریب آسانی ضرب می‌کند', () => {
    const r = reviewCard({ easiness: 2.5, intervalDays: 6, repetitions: 2 }, 5, 0);
    expect(r.repetitions).toBe(3);
    // 6 * EF(جدید) ≈ 6 * 2.6 = 15.6 → 16
    expect(r.intervalDays).toBe(16);
  });
});

describe('reviewCard — پاسخ ناموفق (q<3)', () => {
  it('تکرار را صفر و فاصله را به ۱ روز برمی‌گرداند', () => {
    const r = reviewCard({ easiness: 2.5, intervalDays: 16, repetitions: 3 }, 1, 0);
    expect(r.repetitions).toBe(0);
    expect(r.intervalDays).toBe(1);
  });
});

describe('reviewCard — ضریب آسانی', () => {
  it('با کیفیت بالا افزایش می‌یابد', () => {
    expect(reviewCard(base, 5, 0).easiness).toBeGreaterThan(2.5);
  });

  it('با کیفیت پایین کاهش می‌یابد', () => {
    expect(reviewCard(base, 3, 0).easiness).toBeLessThan(2.5);
  });

  it('هرگز زیر کف ۱٫۳ نمی‌رود', () => {
    let card = { ...base };
    for (let i = 0; i < 10; i++) {
      const r = reviewCard(card, 0, 0);
      card = { easiness: r.easiness, intervalDays: r.intervalDays, repetitions: r.repetitions };
    }
    expect(card.easiness).toBeGreaterThanOrEqual(MIN_EASINESS);
  });
});

describe('due cards by subject', () => {
  const first = { ...base, questionId: 'a', subject: 'ریاضیات', dueDate: 0, lastQuality: 0, addedAt: 0 };
  const second = { ...first, questionId: 'b', subject: 'کیمیا' };
  const third = { ...first, questionId: 'c' };
  const cards: readonly SrsCard[] = Object.freeze([first, second, third]);

  it('counts cards with their canonical subject keys', () => {
    expect(countDueBySubject(cards)).toEqual({ ریاضیات: 2, کیمیا: 1 });
    expect(Object.keys(countDueBySubject([]))).toEqual([]);
  });

  it('returns all due cards in order as a new array', () => {
    const filtered = filterDueCardsBySubject(cards, 'all');
    expect(filtered).toEqual(cards);
    expect(filtered).not.toBe(cards);
  });

  it('preserves due order when selecting only one subject', () => {
    expect(filterDueCardsBySubject(cards, 'ریاضیات')).toEqual([first, third]);
  });

  it('returns an empty array for subjects without due cards', () => {
    expect(filterDueCardsBySubject(cards, 'علوم دینی')).toEqual([]);
  });
});

it.each([
  { ...base },
  { easiness: 1.8, intervalDays: 1, repetitions: 1 },
  { easiness: 2.45, intervalDays: 28, repetitions: 7 },
])('previews every rating with the exact persisted interval and due date for %o', (example) => {
  const card = Object.freeze({ ...example });
  const now = 1_700_000_000_000;
  expect(previewSm2Intervals(card, now)).toEqual([0, 1, 2, 3, 4, 5].map((quality) => reviewCard(card, quality, now)));
  expect(card).toEqual(example);
});

it('localizes today, hours, exact days and exact weeks', () => {
  expect(formatSm2Interval(0, 'fa-AF')).toBe('امروز');
  expect(formatSm2Interval(3_600_000, 'fa-AF')).toBe('۱ ساعت');
  expect(formatSm2Interval(DAY, 'fa-AF')).toBe('۱ روز');
  expect(formatSm2Interval(DAY, 'ps-AF')).toBe('۱ ورځ');
  expect(formatSm2Interval(30 * DAY, 'fa-AF')).toBe('۳۰ روز');
  expect(formatSm2Interval(14 * DAY, 'ps-AF')).toBe('۲ اونۍ');
});
