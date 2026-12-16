import { expect, test, type Page } from '@playwright/test';
import type { ActiveExam } from '../src/data/schema';
import { t } from '../src/lib/i18n';

// Wait for the actual transaction, not just the optimistic option highlight.
function savedAnswers(page: Page) {
  return page.evaluate(() => new Promise<(number | null)[] | undefined>((resolve, reject) => {
    const request = indexedDB.open('kankor');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('activeExam').objectStore('activeExam').getAll();
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const exam: ActiveExam | undefined = read.result[0];
        resolve(exam?.questionIds.slice(0, 2).map(id => exam.answers[id] ?? null));
      };
      db.close();
    };
  }));
}

for (const action of ['next', 'submit'] as const) {
  test(`a stale offline tab cannot erase another tab's answer on ${action}`, async ({ page, context }) => {
    await page.goto('/#/exam');
    await page.getByRole('button', { name: new RegExp(t('weekly.title')) }).click();
    await expect(page.getByRole('region', { name: t('weekly.title') })).toBeVisible();
    await page.getByRole('button', { name: t('common.startExam'), exact: true }).click();
    const first = page.locator('.question-view .option').first();
    await expect(first).toBeVisible();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const other = await context.newPage();
    await other.goto('/#/exam/run');
    const otherOptions = other.locator('.question-view .option');
    await expect(otherOptions.first()).toHaveAttribute('aria-pressed', 'false');
    await first.click();
    await expect.poll(() => savedAnswers(page)).toEqual([0, null]);

    if (action === 'next') {
      await other.getByRole('button', { name: t('runner.next'), exact: true }).click();
    } else {
      await other.getByRole('button', { name: t('runner.submitEarly') }).click();
      await other.getByRole('alertdialog').getByRole('button', { name: t('runner.confirmSubmit'), exact: true }).click();
    }
    await expect(other.locator('.study-reading [role=alert]')).toBeVisible();
    await expect(otherOptions.first()).toHaveAttribute('aria-pressed', 'true');
    expect(await savedAnswers(other)).toEqual([0, null]);
    await other.getByRole('button', { name: t('runner.next'), exact: true }).click();
    await expect(otherOptions.first()).toHaveAttribute('aria-pressed', 'false');
    await otherOptions.nth(1).click();
    await expect.poll(() => savedAnswers(other)).toEqual([0, 1]);
  });
}
