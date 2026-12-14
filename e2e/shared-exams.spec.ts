import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { ActiveExam, Question } from '../src/data/schema';
import { createDuelCode, decodeDuelCode, DUEL_ALL, encodeDuelResultCode, resolveDuelPool } from '../src/logic/duelEngine';
import { decodeTeacherExamPack, TEACHER_PACK_FORMAT } from '../src/logic/teacherExamPack';

const verifiedBank = async () => {
  const data = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  return data.questions.filter(({ verified }) => verified);
};

async function openOffline(page: Page) {
  await page.goto('/#/exam');
  await page.getByRole('link', { name: 'مسابقه با رفیق', exact: true }).waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.getByRole('link', { name: 'مسابقه با رفیق', exact: true }).click();
}

async function activeIds(page: Page) {
  return page.evaluate(async () => new Promise<readonly string[]>((resolve, reject) => {
    const request = indexedDB.open('kankor');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction('activeExam');
      const cursor = transaction.objectStore('activeExam').openCursor();
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => resolve((cursor.result?.value as ActiveExam | undefined)?.questionIds ?? []);
      transaction.oncomplete = () => database.close();
    };
  }));
}

async function finishWrong(page: Page, question: Question) {
  await expect(page.locator('.hint-ladder')).toHaveCount(0);
  const wrong = question.options.findIndex((option) => !option.correct);
  await page.locator('.study-question .option').nth(wrong).click();
  await page.getByRole('button', { name: 'ثبت زودهنگام آزمون' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'ثبت آزمون', exact: true }).click();
  await expect(page).toHaveURL(/#\/report\//);
  await page.locator('.report-review > button').click();
  await page.locator('.report-question-row > button').first().click();
  await expect(page.locator('.explanation-callout')).toContainText(question.explanation);
  await expect(page.locator('.is-wrong-selected')).toContainText(question.options[wrong].why_wrong!);
  await expect(page.getByRole('button', { name: 'اشتباه محاسبه', exact: true })).toBeVisible();
  await expect(page.locator('.report-question-body .voice-controls')).toBeVisible();
}

test('mobile duel works from an offline first visit through exact order, dual review and peer comparison', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
  await openOffline(page);
  await page.getByRole('combobox', { name: 'تعداد سؤال', exact: true }).selectOption('0');
  await page.getByRole('button', { name: 'ساخت کد مسابقه' }).click();
  const outgoing = page.getByLabel('کد مسابقه', { exact: true });
  await expect(outgoing).toHaveAttribute('dir', 'ltr');
  const code = await outgoing.inputValue();
  await page.locator('.shared-exam-actions button').last().click();
  await expect(page.getByText('متن کپی شد.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(code);
  const decoded = decodeDuelCode(code);
  if (!decoded.ok) throw new Error('Duel failed to decode');
  const bank = await verifiedBank();
  const resolved = resolveDuelPool(decoded.payload, bank);
  await page.reload();
  const mismatch = createDuelCode({ scope: DUEL_ALL, countIndex: 0, durationIndex: 0, seed: 1, questions: [] });
  await page.getByLabel('کد مسابقهٔ دریافتی').fill(mismatch);
  await page.getByRole('button', { name: 'بررسی کد مسابقه' }).click();
  await expect(page.getByText('سؤال‌های نصب‌شده با سؤال‌های رفیقت فرق دارد.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'شروع آزمون', exact: true })).toHaveCount(0);
  await page.getByLabel('کد مسابقهٔ دریافتی').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'بررسی کد مسابقه' }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await expect(page.locator('.study-question .option')).toHaveCount(4);
  expect(await activeIds(page)).toEqual(resolved.questions.map(({ id }) => id));
  await expect(page.locator('.exam-timer')).toHaveCount(0);
  await finishWrong(page, resolved.questions[0]);
  await page.getByRole('link', { name: 'کد نتیجه و مقایسه با هم‌صنفی' }).click();
  const result = page.getByLabel('کد نتیجهٔ شما', { exact: true });
  await expect(result).toHaveValue(/^R5-[A-Z0-9]{5}-[A-Z0-9]{4}$/);
  await expect(result).toHaveAttribute('dir', 'ltr');
  await page.locator('#duel-result-heading + p + .stack .shared-exam-actions button').last().click();
  await expect(page.getByText('متن کپی شد.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(await result.inputValue());
  const peer = encodeDuelResultCode({ seed: decoded.payload.seed, total: resolved.requestedCount, correct: 1, elapsedSec: 60 });
  await page.getByLabel('کد نتیجهٔ هم‌صنفی').fill(peer);
  await page.getByRole('button', { name: 'مقایسهٔ نتیجه‌ها' }).click();
  await expect(page.getByText('این دور هم‌صنفی‌تان پیش بود.', { exact: false })).toBeVisible();
  const duelUrl = page.url();
  await page.locator('.bottom-nav a[href="#/settings"]').click();
  await page.locator('.language-options button[lang="ps-AF"]').click();
  await page.goto(duelUrl);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ps-AF');
  expect(await page.locator('html').evaluate((html) => html.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors).toEqual([]);
});

test('teacher pack preserves exact selected order and blocks an unavailable ID before starting offline', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openOffline(page);
  await page.getByRole('button', { name: 'امتحان صنفی (استاد)', exact: true }).click();
  const bank = await verifiedBank();
  const title = 'آزمون هفتم کورس';
  const importField = page.getByLabel('کد یا متن امتحان');
  await importField.fill(JSON.stringify({ format: TEACHER_PACK_FORMAT, title, createdAt: Date.now(), durationSec: 0,
    questionIds: [...bank.slice(0, 4).map(({ id }) => id), 'missing-teacher-question'] }));
  await page.getByRole('button', { name: 'بررسی امتحان', exact: true }).click();
  await expect(page.getByText('برای این امتحان ۱ سؤال روی گوشی نصب نیست.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'بسته‌های آفلاین مضامین', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'شروع آزمون', exact: true })).toHaveCount(0);
  await page.getByLabel('عنوان آزمون').fill(title);
  const picker = page.locator('.choice-result');
  for (let index = 0; index < 5; index++) await picker.nth(index).getByRole('button').click();
  await page.getByRole('button', { name: 'بالا بردن انتخاب ۲', exact: true }).click();
  await page.getByRole('button', { name: 'آماده‌کردن امتحان', exact: true }).click();
  const output = page.getByLabel('کد امتحان', { exact: true });
  await expect(output).toHaveAttribute('dir', 'ltr');
  const code = await output.inputValue();
  const saved = decodeTeacherExamPack(code)!;
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'فرستادن یا ذخیرهٔ فایل امتحان' }).click();
  const download = await downloadEvent;
  const file = await download.path();
  expect(file && JSON.parse(await readFile(file, 'utf8'))).toEqual(saved);
  const previous = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
  expect(previous).toBe('rtl');
  await page.reload();
  await page.getByRole('button', { name: 'امتحان صنفی (استاد)', exact: true }).click();
  if (!file) throw new Error('Teacher exam export is not a local file');
  await page.getByLabel('باز کردن فایل امتحان').setInputFiles(file);
  await expect(page.getByLabel('کد امتحان', { exact: true })).toHaveValue(code);
  await importField.fill(code);
  await page.getByRole('button', { name: 'بررسی امتحان', exact: true }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  expect(await activeIds(page)).toEqual(saved.questionIds);
  expect(saved.questionIds).toHaveLength(5);
  expect(await page.locator('html').evaluate((html) => html.scrollWidth)).toBeLessThanOrEqual(320);
  await finishWrong(page, bank.find(({ id }) => id === saved.questionIds[0])!);
  expect(errors).toEqual([]);
});

for (const lang of ['fa-AF', 'ps-AF']) {
  test(`offline exam desk fits installed forms and peer codes at 320px in ${lang}`, async ({ page }) => {
    await page.addInitScript((language) => {
      localStorage.setItem('kankor-theme', 'blackout');
      localStorage.setItem('kankor-lang', language);
    }, lang);
    await page.goto('/#/forms');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.locator('.forms-empty')).toBeVisible();
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      for (const action of await page.locator('.exam-desk :is(.btn, button, select, .context-navigation a):visible').all()) {
        const box = await action.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
    };
    await fits();
    // Only this test's disposable browser profile receives the sample form.
    await page.evaluate((question) => new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('kankor');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction('questions', 'readwrite');
        transaction.objectStore('questions').add({ ...question, id: 'demo-slot', form_id: 'demo',
          source_type: 'kankor_form', form_title: 'نمونهٔ آزمایشی', exam_year: 1403, form_question_number: 1 });
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onabort = () => reject(transaction.error);
      };
    }), (await verifiedBank())[0]);
    await page.reload();
    await expect(page.locator('.form-card h2')).toHaveText('نمونهٔ آزمایشی');
    await fits();
    await page.getByRole('searchbox').fill('xyz');
    await page.locator('.form-count button').click();
    await expect(page.locator('.form-card')).toHaveCount(1);
    await page.locator('.context-navigation a[href="#/duel"]').click();
    await expect(page.locator('.match-entry input')).toBeInViewport();
    await page.locator('.match-create button').click();
    await expect(page.locator('#duel-ready')).toBeVisible();
    await fits();
    await page.locator('.match-create select').nth(1).selectOption('0');
    await expect(page.locator('#duel-ready')).toHaveCount(0);
    await page.locator('.match-mode button').last().click();
    await expect(page.locator('.teacher-file')).toBeVisible();
    await fits();
  });
}
