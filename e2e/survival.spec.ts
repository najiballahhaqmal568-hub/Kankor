import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Question } from '../src/data/schema';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';

const { questions } = JSON.parse(readFileSync('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
const eligible = questions.filter(q => q.verified && q.options.filter(o => !o.correct && o.why_wrong).length >= 2);
const first = eligible[0];
const target = eligible.find(q => q.subject !== first.subject)!;

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`320px ${lang} offline booklet filters the retry session and keeps collapsed advice in print`, async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(language => {
      localStorage.setItem('kankor-lang', language);
      localStorage.setItem('kankor-theme', language === 'ps-AF' ? 'blackout' : 'light');
    }, lang);
    await page.goto('/#/survival');
    await expect(page.getByText(t('survival.empty', undefined, lang))).toBeVisible();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.evaluate(rows => new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('kankor');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const tx = database.transaction('answers', 'readwrite');
        for (const q of rows) {
          const wrong = q.options.flatMap((o, i) => !o.correct && o.why_wrong ? [i] : []);
          wrong.slice(0, 2).forEach((selectedIndex, n) => tx.objectStore('answers').add({
            attemptId: 'booklet-' + n, questionId: q.id, subject: q.subject, selectedIndex,
            correct: false, timeSpentSec: 12, answeredAt: Date.now() - (2 - n) * 1000,
            mistakeTag: n ? 'forgot' : 'concept', studyContext: 'practice',
          }));
        }
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onabort = () => { database.close(); reject(tx.error); };
      };
    }), [first, target]);
    await page.reload();
    const retry = page.getByRole('button', { name: t('survival.proof', undefined, lang), exact: true });
    await expect(retry).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.booklet-count')).toContainText(faNum(2, lang));
    const causes = page.locator('#booklet-causes');
    const toggle = page.locator('[aria-controls="booklet-causes"]');
    await expect(causes).toBeHidden();
    await toggle.click();
    await expect(causes.locator('li')).toHaveCount(2);
    await expect(causes).toBeVisible();
    await toggle.click();
    await page.locator('.booklet-filter select').selectOption(target.subject);
    await expect(page.locator('.booklet-count')).toContainText(faNum(1, lang));
    const item = page.locator('.survival-item');
    await expect(item).toHaveCount(1);
    await expect(item.locator('.explanation-callout')).toContainText(target.explanation);
    await expect(item.locator('.is-wrong-selected')).toContainText(target.options.filter(o => !o.correct && o.why_wrong)[1].why_wrong!);
    await expect(item.locator('.is-wrong-selected + .voice-controls')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.emulateMedia({ media: 'print' });
    await expect(causes).toBeVisible();
    await expect(retry).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(causes).toBeHidden();
    await retry.click();
    await expect(page.locator('.study-question .question-stem')).toContainText(target.question);
    await expect(page.locator('.study-bar')).toHaveCount(1);
    await expect(page.locator('.app-header')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(errors).toEqual([]);
  });
}
