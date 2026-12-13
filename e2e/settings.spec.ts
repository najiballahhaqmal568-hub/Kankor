import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';
import { faNum } from '../src/lib/format';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`settings show everyday actions and preserve direct links offline at 320px in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => localStorage.setItem('kankor-lang', locale), lang);
    await page.goto('/#/settings');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    const settings = page.locator('.settings-list');
    const trigger = (icon: string) => settings.locator(`[data-setting="${icon}"] > summary`);
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    };
    await expect(trigger('reading')).toBeVisible();
    await expect(settings.locator('details[open]')).toHaveCount(0);
    const dock = await page.locator('.bottom-nav').boundingBox();
    for (const icon of ['reading', 'goal', 'sound', 'packs', 'backup']) {
      const row = trigger(icon);
      await expect(row).toBeVisible();
      const bounds = await row.boundingBox();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(dock!.y);
    }
    await trigger('backup').click();
    const download = page.getByRole('button', { name: t('settings.downloadBackup', undefined, lang) });
    await expect(download).toBeVisible();
    await expect.poll(async () => (await download.boundingBox())!.y + (await download.boundingBox())!.height).toBeLessThanOrEqual(dock!.y);
    await expect(settings.locator('.btn-destructive')).toBeHidden();
    await fits();
    await page.goto('/#/settings#daily-goal');
    const count = faNum(30, lang);
    await expect(trigger('goal')).toBeFocused();
    await page.getByRole('button', { name: t('dailyGoal.questionsPerDay', { count }, lang) }).click();
    await trigger('goal').click();
    await expect(trigger('goal')).toContainText(count);
    await page.goto('/#/settings#packs');
    await expect(trigger('packs')).toBeFocused();
    await expect(page.locator('#packs .pack-heading')).toBeVisible();
    await fits();
    await page.reload();
    await expect(trigger('goal')).toContainText(count);
    await expect(page.locator('#packs .pack-heading')).toBeVisible();
    await fits();
  });
}
