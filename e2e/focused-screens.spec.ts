import { expect, test } from '@playwright/test';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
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
