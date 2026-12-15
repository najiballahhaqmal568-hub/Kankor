import { expect, test } from '@playwright/test';
import { buildLensPack } from '../scripts/quality/export-lenses.mjs';
import core from '../src/data/bank/questions.json' with { type: 'json' };
import { faNum } from '../src/lib/format';

test('legacy torque steps work offline at 320px without a compatible local voice', async ({ page, context }) => {
  const row = core.questions.find(q => q.id === 'rahnamoon-1405-q65')!;
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto('/#/bank?' + new URLSearchParams({
    subject: row.subject, topic: row.topic, practice: '1', count: '1',
  }));
  const options = page.locator('.question-view .option');
  await expect(options).toHaveCount(4);
  await expect(page.locator('.worked')).toHaveCount(0);
  await options.first().click();
  await expect(page.locator('.explanation-callout')).toBeVisible();
  await expect(page.locator('.is-wrong-selected')).toContainText(row.options[0].why_wrong!);
  await page.locator('[data-tool="steps"] > button').click();
  await expect(page.locator('.worked-answer')).toContainText('۱۲N');
  await expect(page.locator('.worked-fraction')).toContainText('۰٫۵');
  await expect(page.locator('.worked-listen')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

async function mockLocalVoice(page: import('@playwright/test').Page) {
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
}

for (const suffix of ['q23', 'r1-q23', 'q34', 'r1-q34', 'q40', 'r1-q40']) {
  test('offline math feedback and narration for ' + suffix, async ({ page, context }) => {
    const q = core.questions.find(row => row.id === 'rahnamoon-1405-' + suffix)!;
    await mockLocalVoice(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await page.goto('/#/bank?' + new URLSearchParams({ subject: q.subject, topic: q.topic }));
    // Both IDs share the revised stem. The topic index orders them by primary key.
    const pair = page.locator('.bank-row').filter({ hasText: q.question });
    await expect(pair).toHaveCount(2);
    await pair.nth(suffix.startsWith('r1-') ? 1 : 0).click();
    const options = page.locator('.question-view .option');
    await expect(options.locator('.option-text')).toHaveText(q.options.map(o => o.text));
    await expect(page.locator('.explanations, .worked, .worked-listen')).toHaveCount(0);
    const wrong = q.options.findIndex(o => !o.correct);
    await options.nth(wrong).click();
    await expect(page.locator('.explanation-callout')).toContainText(q.explanation);
    await expect(page.locator('.is-wrong-selected')).toContainText(q.options[wrong].why_wrong!);
    await expect(page.locator('.option-correct .option-text')).toHaveText(q.options.find(o => o.correct)!.text);
    await page.locator('[data-tool="steps"] > button').click();
    if (q.worked_solution) {
      await expect(page.locator('.worked-equation')).toHaveCount(q.worked_solution.steps.length);
      await expect(page.locator('.worked-fraction').first()).toBeVisible();
      await expect(page.locator('.worked-answer')).toContainText(faNum(q.worked_solution.answer));
      await expect(page.locator('.worked-trap')).toBeVisible();
    } else {
      await expect(page.locator('.verbal-steps li')).toHaveCount(q.verbal_steps!.length);
    }
    await page.locator('.worked-listen').click();
    const words = q.worked_solution?.narration ?? q.verbal_steps!.join(' ');
    await expect(page.locator('body')).toHaveAttribute('data-spoken', faNum(words));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.goto('/#/settings');
    await expect(page.locator('body[data-spoken]')).toHaveCount(0);
  });
}

for (const subject of ['ریاضیات', 'تاریخ']) {
  test('offline verbal feedback only after grading for ' + subject, async ({ page, context }) => {
    const concept = subject === 'ریاضیات';
    await mockLocalVoice(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    if (!concept) {
      await page.goto('/#/settings#packs');
      const history = page.locator('#packs .pack-row').filter({ hasText: 'تاریخ' }).first();
      await history.locator('button.btn-primary').click();
      await expect(page.getByText('بسته برای استفادهٔ آفلاین آماده است.').first()).toBeVisible();
    }
    await context.setOffline(true);
    await page.reload();
    const params = new URLSearchParams({ subject, practice: '1', count: '2' });
    if (concept) params.set('topic', core.questions.find(q => q.id === 'rahnamoon-1405-q10')!.topic);
    await page.goto('/#/bank?' + params);
    const options = page.locator('.question-view .option');
    await expect(options).toHaveCount(4);
    await expect(page.locator('.worked-listen, .worked')).toHaveCount(0);
    await options.first().click();
    if (concept) await page.locator('[data-tool="steps"] > button').click();
    await expect(page.locator('.worked-listen')).toBeVisible();
    await expect(page.locator('.worked-equation')).toHaveCount(0);
    await expect(page.locator('.verbal-steps li')).toHaveCount(concept ? 2 : 0);
    await page.locator('.worked-listen').click();
    const spoken = await page.locator('body').getAttribute('data-spoken');
    expect(spoken).toBeTruthy();
    expect(spoken).not.toBe('network');
    if (concept) expect(spoken).toContain('درک شهودی');
    else await expect(page.locator('.worked-listen')).toContainText('توقف');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.goto('/#/settings');
    await expect(page.locator('body[data-spoken]')).toHaveCount(0);
  });
}

test('offline lens steps stay hidden until grading, keep both explanations and stop local speech', async ({
  page,
  context,
}) => {
  const pack = buildLensPack();
  await mockLocalVoice(page);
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
      await page.locator('[data-tool="steps"] > button').click();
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
  await page.locator('[data-tool="steps"] > button').click();
  await expect(page.locator('.worked-answer')).toBeVisible();
  await expect(page.locator('.worked-trap')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
