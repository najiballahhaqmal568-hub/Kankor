import { expect, test } from '@playwright/test';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`main tab taps start at the top and Home edits the daily goal offline in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-onboarding-complete', '1');
      localStorage.setItem('kankor-fontsize', 'lg');
    }, lang);
    await page.goto('/#/bank');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    const scrollDown = async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    };
    const openTab = async (path: string, selector: string) => {
      await page.locator(`.bottom-nav a[href="#/${path}"]`).tap();
      await expect(page.locator(selector).first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    };
    await expect(page.locator('.bank-subject-link')).toHaveCount(10);
    await scrollDown();
    await openTab('settings', '.settings-language');
    await scrollDown();
    await openTab('bank', '.bank-subject-link');
    await scrollDown();
    await openTab('bank', '.bank-subject-link');
    await page.locator('.bank-all-link').tap();
    await expect(page.locator('button.bank-row').first()).toBeVisible();
    await openTab('bank', '.bank-subject-link');
    await scrollDown();
    await openTab('forms', '.forms-empty');
    await openTab('bank', '.bank-subject-link');
    await scrollDown();
    const ring = page.locator('.home-mission [role=progressbar]');
    const goal = page.locator('[data-setting=goal] > summary');
    await openTab('', '.home-daily-label');
    await expect(page.getByRole('link', { name: t('dailyGoal.change', undefined, lang) })).toHaveAttribute('href', '#/settings#daily-goal');
    await page.locator('.home-daily-label').tap();
    await expect(goal).toBeFocused();
    await page.locator('.daily-goal-options button').last().tap();
    await openTab('', '.home-daily-label');
    await expect(ring).toHaveAttribute('aria-valuemax', '30');
    await ring.tap();
    await expect(goal).toBeFocused();
    await page.locator('.daily-goal-options button').first().tap();
    await openTab('', '.home-daily-label');
    await page.reload();
    await expect(ring).toHaveAttribute('aria-valuemax', '10');
  });

  test(`offline study flow keeps skipped questions separate from mistakes in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-onboarding-complete', '1');
    }, lang);
    await page.goto('/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.home-daily-label')).toHaveText(t('home.targetQuestions', { count: faNum(15, lang) }, lang));
    await expect(page.locator('a.home-study-primary')).toBeInViewport({ ratio: 1 });

    await page.goto('/#/forms');
    const mock = page.locator('.forms-empty .btn-primary');
    await expect(mock).toHaveAttribute('href', '#/exam');
    await mock.click();
    const modes = page.locator('.exam-mode');
    await expect(modes).toHaveCount(6);
    await expect(page.locator('.exam-mode[aria-pressed=true]')).toHaveText(t('exam.preset', undefined, lang));
    await expect(page.locator('.exam-presets')).toHaveCount(2);
    await modes.filter({ hasText: t('exam.subject', undefined, lang) }).click();
    await expect(page.locator('.exam-presets')).toHaveCount(0);
    await expect(page.locator('.exam-setup .filter-group')).toBeVisible();
    await modes.filter({ hasText: t('exam.preset', undefined, lang) }).click();
    await page.locator('.exam-launch button').click();
    await page.getByRole('button', { name: t('runner.submitEarly', undefined, lang) }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: t('runner.confirmSubmit', undefined, lang), exact: true }).click();
    await expect(page.locator('.report-tip')).toContainText(t('report.trySkipped', undefined, lang));
    await expect(page.locator('.report-snapshot')).not.toContainText(t('report.next', undefined, lang));
    await expect(page.locator('.report-retry')).toHaveText(t('report.retryMissed', { count: faNum(20, lang) }, lang));

    await page.goto('/#/settings#daily-goal');
    await expect(page.locator('[data-setting="goal"] > summary')).toBeFocused();
    await expect(page.locator('.settings-progress a')).toHaveCount(3);
  });
}
