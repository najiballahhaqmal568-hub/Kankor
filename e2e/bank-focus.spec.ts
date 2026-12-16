import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';

const subjectPath = (subject: string) => '/#/bank?' + new URLSearchParams({ grade: '12', subject });

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`Blackout keeps the Math arrow clear of the label and count offline in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-theme', 'blackout');
      localStorage.setItem('kankor-fontsize', 'lg');
    }, lang);
    await page.goto('/#/bank');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'blackout');
    await expect(page.locator('html')).toHaveAttribute('data-font-scale', 'lg');
    const math = page.locator('.bank-subject-link[data-art="math"]');
    await expect(math).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const arrow = math.locator('.forward-badge');
    await expect(arrow).toBeVisible();
    const badge = (await arrow.boundingBox())!;
    for (const label of [math.locator('strong'), math.locator('.quiet-meta')]) {
      await expect(label).toBeVisible();
      const text = (await label.boundingBox())!;
      expect(badge.y + badge.height).toBeLessThanOrEqual(text.y);
    }
    await arrow.tap();
    await expect(page.locator('button.bank-row').first()).toBeVisible();
  });

  test(`Bank opens lists at the top and restores the shelf offline in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => localStorage.setItem('kankor-lang', locale), lang);
    await page.goto('/#/bank?grade=12');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    const all = page.locator('.bank-all-link');
    for (const link of [all, page.locator('.bank-subject-link[data-art="biology"]')]) {
      await expect(page.locator('.bank-subject-link')).toHaveCount(10);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await link.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const y = await page.evaluate(() => window.scrollY);
      expect(y).toBeGreaterThan(150);
      await link.tap();
      await expect(page.locator('button.bank-row').first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.bank-filter-toggle')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      if (link === all) await page.locator('.bank-browse-header .context-back').tap();
      else await page.goBack();
      await expect(page.locator('.bank-subject-link')).toHaveCount(10);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(y, 0);
    }
  });

  test(`Saved opens across grades in one tap and survives offline reload in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(locale => localStorage.setItem('kankor-lang', locale), lang);
    await page.goto(subjectPath('بیولوژی'));
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const rows = page.locator('.bank-results li');
    const first = rows.first();
    const stem = await first.locator('.bank-stem').innerText();
    await first.locator('.bookmark-toggle').tap();
    await expect(first.locator('.bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.bank-filter-toggle').tap();
    await page.getByRole('button', { name: t('bank.saved', undefined, lang), exact: true }).tap();
    await page.locator('.bank-filter-actions .btn-primary').tap();
    await expect(rows).toHaveCount(1);
    await page.reload();
    await expect(rows).toHaveCount(1);
    await expect(first.locator('.bank-stem')).toHaveText(stem);
    await page.locator('.bank-browse-header .context-back').tap();
    await page.locator('.bank-grade-tile[href*="grade=10"]').tap();
    const saved = page.getByRole('link', { name: t('bank.saved', undefined, lang), exact: true });
    await expect(saved).toBeInViewport({ ratio: 1 });
    expect((await saved.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await saved.tap();
    await expect(rows).toHaveCount(1);
    await expect(first.locator('.bank-stem')).toHaveText(stem);
    await page.reload();
    await expect(rows).toHaveCount(1);
    await page.locator('.bank-filter-toggle').tap();
    await page.locator('.bank-scope-filter button').first().tap();
    await page.locator('.bank-filter-actions .btn-primary').tap();
    await page.reload();
    await expect(rows).toHaveCount(20);
    await page.locator('.bank-browse-header .context-back').tap();
    await expect(page.locator('.bank-grade-tile[aria-current]')).toHaveAttribute('href', /grade=10$/);
  });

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
