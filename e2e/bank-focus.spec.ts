import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';

const subjectPath = (subject: string) => '/#/bank?' + new URLSearchParams({ grade: '12', subject });

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`Bank shows questions immediately and keeps practice tools optional offline in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => localStorage.setItem('kankor-lang', locale), lang);
    await page.goto(subjectPath('بیولوژی'));
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const rows = page.locator('button.bank-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    const first = await rows.first().boundingBox();
    const dock = await page.locator('.bottom-nav').boundingBox();
    expect(first!.y + first!.height).toBeLessThan(dock!.y);

    const trigger = page.locator('.bank-filter-toggle');
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: t('bank.moreFilters', undefined, lang) });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: t('bank.saved', undefined, lang), exact: true }).click();
    await expect(sheet.locator('.btn-primary')).toContainText('۰');
    await sheet.getByRole('button', { name: t('empty.bankClear', undefined, lang) }).click();
    await expect(sheet.locator('.btn-primary')).toContainText('۴');
    await sheet.locator('.btn-primary').click();
    await expect(trigger).toBeFocused();
    await expect(rows).toHaveCount(4);

    await page.goto(subjectPath('فزیک'));
    await rows.filter({ hasText: 'نتایج نظریه نسبیت' }).first().click();
    await expect(page.locator('.practice-tool, .explanations')).toHaveCount(0);
    await page.locator('.option').filter({ hasText: 'انبساط طول' }).click();
    await expect(page.locator('.explanation-callout')).toContainText('اتساع زمان');
    await expect(page.locator('.is-wrong-selected')).toContainText('انقباض طول');
    const steps = page.locator('[data-tool="steps"] > button');
    const reflection = page.locator('[data-tool="reflection"] > button');
    await expect(steps).toHaveAttribute('aria-expanded', 'false');
    await expect(reflection).toHaveAttribute('aria-expanded', 'false');
    await steps.click();
    await expect(page.locator('.verbal-steps li')).toHaveCount(2);
    await steps.click();
    await reflection.click();
    await expect(page.locator('.mistake-picker')).toBeVisible();
    await expect(page.locator('.voice-controls')).toBeVisible();
    await reflection.click();
    await expect(page.locator('.mistake-picker, .voice-controls')).toHaveCount(0);
    await expect(page.locator('.is-wrong-selected')).toBeVisible();
    expect(await page.locator('html').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  });
}
