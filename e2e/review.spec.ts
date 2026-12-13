import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Question } from '../src/data/schema';

const { questions } = JSON.parse(readFileSync('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
const verified = questions.filter(q => q.verified);
const sample = verified.filter((q, index) => verified.findIndex(item => item.subject === q.subject) === index);

for (const lang of ['fa-AF', 'ps-AF']) {
  test(`offline daily review at 320px keeps both explanations clear of the ratings in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(language => {
      localStorage.setItem('kankor-lang', language);
      localStorage.setItem('kankor-theme', language === 'ps-AF' ? 'blackout' : 'light');
    }, lang);
    await page.goto('/#/review');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(page.locator('.actionable-empty')).toBeVisible();
    await context.setOffline(true);
    await page.evaluate(rows => new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('kankor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('srsCards', 'readwrite');
        const now = Date.now();
        rows.forEach(({ id, subject }, i) => tx.objectStore('srsCards').put({
          questionId: id, subject, easiness: 2.5, dueDate: now - rows.length + i,
          intervalDays: 6, repetitions: 2, lastQuality: 4, addedAt: now - 86400000,
        }));
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    }), sample);
    await page.reload();
    const options = page.locator('.question-view .option');
    await expect(options.last()).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator('.review-filter option')).toHaveCount(sample.length + 1);
    await page.locator('.scratchpad-trigger').tap();
    await expect(page.locator('.scratchpad-canvas')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.scratchpad-trigger')).toBeFocused();
    const wrong = sample[0].options.findIndex(o => !o.correct);
    await options.nth(wrong).tap();
    await expect(page.locator('.explanation-callout')).toContainText(sample[0].explanation);
    await expect(page.locator('.is-wrong-selected')).toContainText(sample[0].options[wrong].why_wrong!);
    await expect(page.locator('.mistake-picker')).toBeVisible();
    await expect(page.locator('.voice-controls')).toBeVisible();
    const grade = page.locator('.review-rating');
    await expect(grade).toBeInViewport({ ratio: 0.99 });
    const reading = page.locator('.review-reading');
    const dock = page.locator('.review-dock');
    await expect.poll(async () => (await reading.boundingBox())!.y + (await reading.boundingBox())!.height)
      .toBeLessThanOrEqual((await dock.boundingBox())!.y + 1);
    await reading.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await grade.tap();
    await expect(page.locator('.study-progress')).toHaveAttribute('aria-valuenow', '1');
    await expect(page.locator('.question-stem')).toBeInViewport();
    await page.reload();
    await expect(page.locator('.study-progress')).toHaveAttribute('aria-valuemax', String(sample.length - 1));
    await options.nth(sample[1].options.findIndex(o => o.correct)).tap();
    await expect(grade).toHaveCount(3);
    for (const button of await grade.all()) await expect(button).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.locator('.study-bar a[href="#/"]').tap();
    await expect(page).toHaveURL(/#\/$/);
  });
}
