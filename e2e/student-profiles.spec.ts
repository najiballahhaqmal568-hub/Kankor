import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`two learners can share a phone offline without mixing progress in ${lang}`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const button = (key: Parameters<typeof t>[0]) => page.getByRole('button', { name: t(key, undefined, lang), exact: true });
    const mission = page.locator('.home-mission');
    const goal = mission.getByRole('progressbar');
    const stem = page.locator('.question-stem');
    const learner = page.locator('.home-learner bdi');
    const profiles = page.locator('#student-profiles');
    const action = (name: string) => profiles.locator(`[data-profile-action="${name}"]`);
    const openProfiles = async () => {
      await page.goto('/#/settings');
      await profiles.locator('summary').click();
    };
    const submitName = async (name: string) => {
      await profiles.locator('input').fill(name);
      await action('submit').click();
    };
    await page.addInitScript((locale) => {
      if (!localStorage.getItem('kankor-lang')) localStorage.setItem('kankor-lang', locale);
    }, lang);
    await page.goto('/');
    await button('onboarding.skip').click();
    await expect(mission).toHaveAttribute('data-mission', 'starter_practice');
    await expect(learner).toHaveCount(0);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await mission.locator('.home-study-primary').click();
    await page.locator('.question-view .option').first().click();
    await expect(page.locator('.explanation-callout')).toBeVisible();
    await button('runner.next').click();
    const nextQuestion = await stem.innerText();
    await button('back.saveHome').click();
    await expect(goal).toHaveAttribute('aria-valuenow', '1');
    await openProfiles();
    await action('rename').click();
    await submitName('مریم');
    await expect(profiles.locator('summary')).toContainText('مریم');
    await action('create').click();
    await submitName(' مریم ');
    await expect(profiles).toContainText(t('profiles.duplicate', undefined, lang));
    await submitName('احمد');
    await button('onboarding.skip').click();
    await expect(learner).toHaveText('احمد');
    await expect(mission).toHaveAttribute('data-mission', 'starter_practice');
    await expect(goal).toHaveAttribute('aria-valuenow', '0');
    await mission.locator('.home-study-primary').click();
    await page.locator('.question-view .option').last().click();
    await expect(page.locator('.explanation-callout')).toBeVisible();
    await button('back.saveHome').click();
    await expect(goal).toHaveAttribute('aria-valuenow', '1');
    await openProfiles();
    expect(await page.locator('html').evaluate((html) => html.scrollWidth)).toBeLessThanOrEqual(320);
    await button('settings.sepia').click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
    await expect(profiles.locator('summary')).toContainText('احمد');
    const reset = t('settings.clearProgress', undefined, lang);
    await page.locator('.settings-advanced > summary').click();
    await page.locator('.settings-disclosure > summary').filter({ hasText: reset }).click();
    await button('settings.clearProgress').click();
    await page.getByRole('alertdialog').getByRole('button', { name: reset }).click();
    await expect(page.locator('.settings-feedback')).toHaveText(t('settings.resetDone', undefined, lang));
    await page.goto('/#/');
    await expect(goal).toHaveAttribute('aria-valuenow', '0');
    await expect(mission).toHaveAttribute('data-mission', 'starter_practice');
    await openProfiles();
    await profiles.locator('[data-profile-id="default"]').click();
    await expect(learner).toHaveText('مریم');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(mission).toHaveAttribute('data-mission', 'resume_practice');
    await expect(goal).toHaveAttribute('aria-valuenow', '1');
    await mission.locator('.home-study-primary').click();
    await expect(stem).toHaveText(nextQuestion);
  });
}

test('Back stays within the current learner even after a switch from a direct hash link', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: t('onboarding.skip'), exact: true }).click();
  await page.goto('/#/stats');
  await expect(page.locator('.actionable-empty')).toBeVisible();
  await page.goto('/#/settings');
  await page.locator('#student-profiles > summary').click();
  await page.locator('[data-profile-action="create"]').click();
  await page.locator('#student-profile-name').fill('سارا');
  await page.locator('[data-profile-action="submit"]').click();
  await page.getByRole('button', { name: t('onboarding.skip'), exact: true }).click();
  await expect(page.locator('.home-learner bdi')).toHaveText('سارا');
  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.home-learner bdi')).toHaveText('سارا');
});

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`offline backup names and restore confirmation distinguish two learners in ${lang}`, async ({ page, context }) => {
    const profiles = page.locator('#student-profiles');
    const nameProfile = async (action: 'rename' | 'create', value: string) => {
      await profiles.locator(`[data-profile-action="${action}"]`).click();
      await profiles.locator('input').fill(value);
      await profiles.locator('[data-profile-action="submit"]').click();
    };
    const download = async () => {
      await page.locator('.settings-advanced > summary').click();
      await page.locator('summary').getByText(t('settings.backupRestore', undefined, lang), { exact: true }).click();
      const result = page.waitForEvent('download');
      await page.getByRole('button', { name: t('settings.downloadBackup', undefined, lang) }).click();
      return result;
    };
    await page.addInitScript((locale) => {
      if (!localStorage.getItem('kankor-lang')) localStorage.setItem('kankor-lang', locale);
    }, lang);
    await page.goto('/#/settings');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await profiles.locator('summary').click();
    await nameProfile('rename', 'مریم');
    await expect(profiles.locator('summary')).toContainText('مریم');
    const first = await download();
    await nameProfile('create', 'احمد');
    await page.getByRole('button', { name: t('onboarding.skip', undefined, lang), exact: true }).click();
    await expect(page.locator('.home-learner bdi')).toHaveText('احمد');
    await page.goto('/#/settings');
    const second = await download();
    expect(first.suggestedFilename()).not.toBe(second.suggestedFilename());
    expect(first.suggestedFilename()).not.toContain('مریم');
    expect(second.suggestedFilename()).not.toContain('احمد');
    await page.locator('input[accept=".json,application/json"]').setInputFiles(await first.path());
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('مریم');
    await expect(dialog).toContainText('احمد');
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    await dialog.getByRole('button', { name: t('common.cancel', undefined, lang), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const legacy = JSON.parse(await readFile(await first.path(), 'utf8'));
    delete legacy.ownerCode;
    await page.locator('input[accept=".json,application/json"]').setInputFiles({
      name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)),
    });
    await expect(dialog).toContainText(t('settings.unknownOwner', undefined, lang));
    await expect(dialog).toContainText('احمد');
    await dialog.getByRole('button', { name: t('common.cancel', undefined, lang), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(profiles.locator('summary')).toContainText('احمد');
  });
}
