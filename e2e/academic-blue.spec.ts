import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`Academic Blue in ${lang}: offline subject search, compact feedback and mixed exam`, async ({ page, context }) => {
    await page.addInitScript(locale => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-onboarding-complete', '1');
    }, lang);
    const check = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      if (process.env.KANKOR_SCREENSHOTS) await page.screenshot({ path: `/tmp/kankor-${lang}-${name}.png` });
    };
    await page.goto('/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.home-mission')).toHaveCSS('background-image', /desk-.*webp/);
    await expect(page.locator('.home-study-primary.btn')).toBeVisible();
    await check('home');
    const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async cache =>
      (await (await caches.open(cache)).keys()).map(request => request.url)))).flat());
    for (const asset of ['desk', 'exam', 'math', 'physics', 'chemistry', 'biology', 'dari',
      'pashto', 'history', 'geography', 'english', 'religion']) {
      expect(cached.some(url => url.includes('/' + asset + '-') && url.includes('.webp'))).toBe(true);
    }
    await page.locator('.bottom-nav a[href="#/bank"]').click();
    await expect(page.locator('.bank-subject-link')).toHaveCount(10);
    await check('bank');
    await page.locator('.academic-search input').fill('كيميا');
    await expect(page.locator('.bank-subject-link[data-art="chemistry"]')).toBeVisible();
    await page.locator('.academic-search input').press('Enter');
    await expect(page.locator('.bank-search input')).toHaveValue('كيميا');
    await page.goto('/#/bank?practice=1&count=2');
    const options = page.locator('.question-view .option');
    await expect(options).toHaveCount(4);
    await check('practice');
    await options.first().click();
    await expect(page.locator('.explanation-callout')).toBeVisible();
    await expect(page.locator('.option:visible')).toHaveCount(await page.locator('.option-wrong').count() + 1);
    await check('answer');
    await page.locator('.option-disclosure').click();
    await expect(page.locator('.option:visible')).toHaveCount(4);
    await page.goto('/#/exam');
    await expect(page.locator('.exam-presets').first().getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#exam-summary')).toContainText('۲۵');
    await page.locator('.exam-presets').last().getByRole('button').nth(1).click();
    await expect(page.locator('#exam-summary')).toContainText('۲۰');
    await expect(page.locator('#exam-summary')).toContainText('۵۰');
    await page.evaluate(() => window.scrollTo(0, 0));
    await check('exam');
    await page.getByRole('button', { name: t('common.startExam', undefined, lang), exact: true }).click();
    await expect(page.locator('.study-counter')).toHaveText('۱ / ۲۰');
    await expect(page.locator('.exam-timer bdi')).toHaveText(/^(۵۰:۰۰|۴۹:۵[۰-۹])$/);
  });
}
