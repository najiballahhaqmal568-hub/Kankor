import { expect, test } from '@playwright/test';
import { MAX_CHOICES } from '../src/logic/choiceSimulator';

for (const lang of ['fa-AF', 'ps-AF']) {
  test(`offline shortlist in ${lang} at 320px preserves rank and compares only a chosen score`, async ({ page, context }) => {
    await page.addInitScript(language => {
      localStorage.setItem('kankor-lang', language);
      localStorage.setItem('kankor-theme', language === 'ps-AF' ? 'blackout' : 'light');
    }, lang);
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.goto('/#/choices');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const opener = page.locator('.choice-open');
    await expect(opener).toBeInViewport();
    await opener.tap();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('searchbox')).toBeInViewport();
    await sheet.getByRole('searchbox').fill('xxxxx');
    const results = sheet.locator('.choice-result');
    await expect(results).toHaveCount(0);
    await sheet.getByRole('searchbox').clear();
    await sheet.locator('select').selectOption({ index: 1 });
    await expect(results.first()).toBeVisible();
    await sheet.locator('select').selectOption({ index: 0 });
    await fits();
    const rows = page.locator('.choice-item');
    for (let i = 0; i < MAX_CHOICES; i++) {
      const add = results.nth(i).getByRole('button');
      await add.tap();
      await expect(rows).toHaveCount(i + 1);
      await expect(add).toBeDisabled();
    }
    await expect(results.nth(MAX_CHOICES).getByRole('button')).toBeDisabled();
    expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    const second = await rows.nth(1).locator('strong').innerText();
    await rows.nth(1).locator('summary').tap();
    await rows.nth(1).locator('.choice-order button').first().tap();
    await expect(rows.first().locator('strong')).toHaveText(second);
    await page.reload();
    await expect(rows.first().locator('strong')).toHaveText(second);
    await rows.last().locator('summary').tap();
    await rows.last().locator('.choice-order button').last().tap();
    await expect(rows).toHaveCount(MAX_CHOICES - 1);
    await page.locator('#choices-risk').tap();
    await expect(page.locator('.choice-fold[open] .choice-extra')).toBeVisible();
    await fits();
    await page.locator('#choices-what-if').tap();
    await expect(page.locator('.choice-score-counts')).toHaveCount(0);
    await page.getByRole('slider').press('End');
    await expect(page.locator('.choice-score-counts dd')).toHaveCount(3);
    await expect(page.locator('.choice-fold:last-of-type ol li')).toHaveCount(MAX_CHOICES - 1);
    await fits();
  });
}
