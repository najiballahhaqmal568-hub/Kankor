import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Question, SrsCard } from '../src/data/schema';
import { selectEliminatedOptionIndices } from '../src/logic/hintLadder';

async function openQuestionOffline(page: Page) {
  await page.goto('/#/bank?view=all');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.locator('.bank-row').first().click();
  const stem = await page.locator('.question-stem').textContent();
  const data = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  const question = data.questions.find((item) => item.question.replace(/\$/g, '') === stem);
  if (!question) throw new Error('Practice question was not found in the base bank');
  return question;
}

async function openHints(page: Page) {
  await page.getByRole('button', { name: 'قدم ۱: یادآوری درس' }).click();
  await expect(page.locator('.hint-ladder')).toContainText('یادآوری درس');
  await page.getByRole('button', { name: 'قدم ۲: خط زدن ۲ جواب غلط' }).click();
  await expect(page.locator('.question-view .option:disabled')).toHaveCount(2);
}

async function readCard(page: Page, id: string) {
  return page.evaluate(async (questionId) => new Promise<SrsCard | undefined>((resolve, reject) => {
    const request = indexedDB.open('kankor');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction('srsCards');
      const get = transaction.objectStore('srsCards').get(questionId);
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
      transaction.oncomplete = () => database.close();
    };
  }), id);
}

async function hasInk(canvas: ReturnType<Page['locator']>) {
  return canvas.evaluate((item: HTMLCanvasElement) => {
    const colors = item.getContext('2d')!.getImageData(0, 0, item.width, item.height).data;
    return colors.some((alpha, offset) => offset % 4 === 3 && alpha !== 0);
  });
}

test('offline practice and review preserve both explanations, draw locally, and reschedule assisted recall early', async ({ page }) => {
  const question = await openQuestionOffline(page);
  const trigger = page.getByRole('button', { name: 'صفحهٔ چرک‌نویس' });
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'صفحهٔ چرک‌نویس' });
  await sheet.getByRole('button', { name: 'نیمه‌شفاف' }).click();
  const canvas = sheet.locator('canvas');
  await expect(canvas).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The scratchpad canvas is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 4 });
  await page.mouse.up();
  expect(await hasInk(canvas)).toBe(true);
  await page.setViewportSize({ width: 680, height: 320 });
  await expect.poll(() => hasInk(canvas)).toBe(true);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  expect(await hasInk(canvas)).toBe(true);
  await sheet.getByRole('button', { name: 'پاک‌کردن چرک‌نویس' }).click();
  expect(await hasInk(canvas)).toBe(false);
  await page.keyboard.press('Escape');

  await openHints(page);
  const eliminated = selectEliminatedOptionIndices(question);
  await page.keyboard.press(String(eliminated[0] + 1));
  await expect(page.locator('.explanation-callout')).toHaveCount(0);
  const wrong = question.options.findIndex((option, index) => !option.correct && !eliminated.includes(index));
  await page.locator('.question-view .option').nth(wrong).click();
  await expect(page.locator('.explanation-callout')).toContainText(question.explanation);
  await expect(page.locator('.is-wrong-selected')).toContainText(question.options[wrong].why_wrong!);
  await page.locator('[data-tool="reflection"] > button').click();
  await expect(page.getByRole('button', { name: 'اشتباه محاسبه', exact: true })).toBeVisible();
  await expect.poll(async () => (await readCard(page, question.id))?.lastMistakeAt).toBeGreaterThan(0);
  const before = await readCard(page, question.id);
  await page.goto('/#/review');
  await openHints(page);
  await page.locator('.question-view .option').nth(question.options.findIndex(({ correct }) => correct)).click();
  await expect(page.getByText('با راهنمایی جواب دادی.', { exact: false })).toBeVisible();
  const next = page.locator('.review-rating');
  await expect(next).toContainText('۱ روز');
  await next.click();
  await expect.poll(async () => (await readCard(page, question.id))?.lastQuality).toBe(2);
  expect((await readCard(page, question.id))?.lastMistakeAt).toBe(before?.lastMistakeAt);
  expect(await page.locator('html').evaluate((html) => html.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goto('/');
  await expect(page.locator('.home-mission [role=progressbar]')).toHaveAttribute('aria-valuenow', '2');
});

test('repair a mistake offline without losing the answer or adding to the daily goal', async ({ page }) => {
  const question = await openQuestionOffline(page);
  const wrong = question.options.findIndex((option) => !option.correct);
  await page.locator('.question-view .option').nth(wrong).click();
  await page.locator('[data-tool="reflection"] > button').click();
  await page.getByRole('button', { name: 'تردید بین دو گزینه', exact: true }).click();
  const compare = page.getByRole('button', { name: 'دو گزینه را مقایسه کنید' });
  await compare.click();
  const repair = page.getByRole('dialog');
  await expect(repair.locator('.is-wrong-selected')).toContainText(question.options[wrong].why_wrong!);
  await expect(repair.locator('.is-correct')).toContainText(question.explanation);
  await page.keyboard.press('Escape');
  await expect(compare).toBeFocused();
  await page.getByRole('button', { name: 'اشتباه محاسبه', exact: true }).click();
  await page.getByRole('button', { name: 'تمرین کوتاه محاسبه', exact: true }).click();
  await repair.locator('.calc-options button').first().click();
  await expect(repair.locator('.calc-feedback')).toBeVisible();
  expect(await repair.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(repair).toHaveCount(0);
  await expect(page.locator('.is-wrong-selected')).toContainText(question.options[wrong].why_wrong!);
  await page.goto('/');
  await expect(page.locator('.home-mission [role=progressbar]')).toHaveAttribute('aria-valuenow', '1');
});

test('a matched formula opens in recall mode and cancelling replacement keeps the saved answer', async ({ page, context }) => {
  const bank = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  const question = bank.questions.find(({ id }) => id === 'rahnamoon-1405-q30')!;
  await page.goto('/#/bank?' + new URLSearchParams({ subject: question.subject, topic: question.topic }));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.locator('.bank-row').filter({ hasText: question.question }).first().click();
  await page.locator('.question-view .option').nth(question.options.findIndex((option) => !option.correct)).click();
  await page.locator('[data-tool="reflection"] > button').click();
  await page.getByRole('button', { name: 'فراموشی فرمول/نکته', exact: true }).click();
  const practice = page.getByRole('button', { name: 'یادآوری فورمول' });
  await practice.click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.lesson-options button').first().click();
  await expect(dialog.locator('.lesson-wrong-options')).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(practice).toBeFocused();
  await page.goBack();
  await page.locator('button.bank-row').filter({ hasNotText: question.question }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'انصراف' }).click();
  await page.getByRole('link', { name: 'ادامهٔ تمرین' }).click();
  await expect(page.locator('.question-stem')).toHaveText(question.question);
  await page.locator('[data-tool="reflection"] > button').click();
  await expect(practice).toBeVisible();
});

test('seeing the full solution does not record an answer or start a scored recap', async ({ page }) => {
  await openQuestionOffline(page);
  await openHints(page);
  await page.getByRole('button', { name: 'قدم ۳: دیدن حل کامل' }).click();
  await expect(page.getByText('پاسخی برای این سؤال ثبت نشد.', { exact: false })).toBeVisible();
  await expect(page.locator('.explanation-callout')).toBeVisible();
  await expect(page.locator('.other-explanations li')).toHaveCount(3);
  await expect(page.locator('.question-view .option:disabled')).toHaveCount(4);
  await page.locator('.study-dock .btn-primary').click();
  await expect(page.locator('.practice-result')).toHaveCount(0);
});
