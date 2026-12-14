import { expect, test } from '@playwright/test';
import { buildLensPack } from '../scripts/quality/export-lenses.mjs';

test('offline lens steps stay hidden until grading, keep both explanations and stop local speech', async ({
  page,
  context,
}) => {
  const pack = buildLensPack();
  await page.addInitScript(() => {
    const synth = new EventTarget();
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(synth, {
        getVoices: () => [
          { lang: 'fa-AF', localService: false },
          { lang: 'prs', localService: true },
        ],
        speak: (u: SpeechSynthesisUtterance) => {
          document.body.dataset.spoken = u.voice?.localService ? u.text : 'network';
        },
        cancel: () => {
          delete document.body.dataset.spoken;
        },
      }),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto('/#/settings#packs');
  await page.locator('#packs input[type=file]').setInputFiles({
    name: 'lenses.kankorpack',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(pack)),
  });
  await expect(page.getByText(/عدسیه‌های باریک با ۱۶ سؤال نصب شد/).first()).toBeVisible();
  await page.reload();
  await expect(page.locator('#packs .pack-row').filter({ hasText: 'عدسیه‌های باریک' })).toBeVisible();
  const params = new URLSearchParams({
    subject: 'فزیک',
    grade: '10',
    topic: pack.questions[0].topic,
    practice: '1',
    count: '19',
  });
  await page.goto('/#/bank?' + params);
  const stem = page.locator('.question-stem');
  const worked = page.locator('.worked');
  const heard = page.locator('body[data-spoken]');
  for (let i = 0; i < 19; i++) {
    const text = await stem.innerText();
    const q = pack.questions.find((item) => text.includes(item.question));
    await expect(worked).toHaveCount(0);
    const options = page.locator('.question-view .option');
    if (q) {
      const index = q.options.findIndex((o) => !o.correct);
      await options.nth(index).click();
      await expect(page.locator('body')).toContainText(q.explanation);
      await expect(page.locator('body')).toContainText(q.options[index].why_wrong);
      await expect(worked.locator('li')).toHaveCount(q.worked_solution.steps.length);
      await expect(worked.locator('.worked-answer')).toContainText(q.worked_solution.answer);
      await expect(worked.locator('.worked-fraction').first()).toBeVisible();
      if (q.worked_solution.shortcut) await worked.locator('summary').click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      await worked.locator('.worked-listen').click();
      await expect(heard).toHaveAttribute('data-spoken', q.worked_solution.narration);
      await page.getByRole('button', { name: /بعدی/ }).last().click();
      await expect(stem).not.toHaveText(text);
      await expect(heard).toHaveCount(0);
      return;
    }
    await options.first().click();
    await page.getByRole('button', { name: /بعدی/ }).last().click();
    await expect(stem).not.toHaveText(text);
  }
  throw new Error('No installed lens question found');
});

test('both physics downloads survive offline reload and reveal Newton steps after answering', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto('/#/settings#packs');
  const rows = page.locator('#packs .pack-row');
  const titles = ['قوه و قوانین نیوتن', 'عدسیه‌های باریک'];
  for (const title of titles) {
    const row = rows.filter({ hasText: title });
    await row.locator('button.btn-primary').click();
    await expect(row).toContainText('نصب‌شده');
  }
  await context.setOffline(true);
  await page.reload();
  for (const title of titles) await expect(rows.filter({hasText:title})).toContainText('نصب‌شده');
  const params = new URLSearchParams({subject:'فزیک',grade:'11',topic:titles[0],practice:'1',count:'15'});
  await page.goto('/#/bank?' + params);
  await expect(page.locator('.worked')).toHaveCount(0);
  await page.locator('.question-view .option').first().click();
  await expect(page.locator('.worked-answer')).toBeVisible();
  await expect(page.locator('.worked-trap')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
