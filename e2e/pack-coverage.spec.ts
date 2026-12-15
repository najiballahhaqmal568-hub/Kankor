import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`grade preview precedes a single pack download in ${lang}`, async ({ page, context }) => {
    const requested: string[] = [];
    page.on('request', request => {
      if (/packs\/(phys-|history-)/.test(request.url())) requested.push(request.url());
    });
    await page.addInitScript(locale => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-onboarding-complete', '1');
    }, lang);
    await page.goto('/#/bank?grade=12');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const sheet = page.locator('.bank-pack-sheet');
    await page.locator('.bank-subject-tile:has([data-art="history"]) button').click();
    await expect(sheet).toContainText(t('packs.noGrade', { grade: '۱۲' }, lang));
    await expect(sheet.locator('dd')).toHaveText(['۸۶', '۲۲۶', '۰'].map(count => t('packs.count', { count }, lang)));
    await expect(sheet.locator('a')).toHaveCount(0);
    await sheet.getByRole('button', { name: t('packs.close', undefined, lang) }).click();
    await page.locator('.bank-subject-tile:has([data-art="physics"]) button').click();
    await expect(sheet.locator('article')).toHaveCount(2);
    expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(requested).toEqual([]);
    await sheet.locator('article').first().getByRole('button').click();
    const link = sheet.getByRole('link', { name: t('packs.openGrade', { grade: '۱۰' }, lang) });
    await expect(link).toBeVisible();
    expect(requested).toHaveLength(1);
    expect(requested[0]).toContain('phys-10-lenses.json');
    await context.setOffline(true);
    await link.click();
    await expect(page).toHaveURL(/grade=10&subject=/);
    await page.reload();
    await expect(page.locator('.bank-row').first()).toBeVisible();
  });
}
