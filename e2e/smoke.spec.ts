import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Question } from '../src/data/schema';

const apk = 'https://github.com/najiballahhaqmal568-hub/Kankor/releases/latest/download/kankor.apk';
const weeklyTitle = 'آزمون آزمایشی هفتگی';
const weeklyCard = (page: Page) => page.getByRole('region', { name: weeklyTitle });
const noOverflow = (page: Page) => expect(page.locator('html').evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);

async function switchLanguageInSettings(page: Page, lang: 'fa-AF' | 'ps-AF') {
  const returnTo = page.url();
  await page.locator('.bottom-nav a[href="#/settings"]').click();
  await page.locator(`.language-options button[lang="${lang}"]`).click();
  await page.goto(returnTo);
}


async function finishCurrentExam(page: Page, option = 0) {
  await page.locator('.question-view .option').nth(option).click();
  await page.getByRole('button', { name: 'ثبت زودهنگام آزمون' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'ثبت آزمون', exact: true }).click();
  await expect(page).toHaveURL(/#\/report\//);
}

test('standalone download page loads, switches language and links to APK and web app', async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => pageErrors.push(error));
  const response = await page.goto('/download.html');
  if (!response) throw new Error('Download page did not return a response');
  expect(response.ok()).toBe(true);
  expect((await response.body()).byteLength).toBeLessThan(30_000);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('link', { name: 'دانلود مستقیم APK اندروید' })).toHaveAttribute('href', apk);
  await expect(page.getByRole('link', { name: 'باز کردن نسخهٔ وب' })).toHaveAttribute('href', './');
  await noOverflow(page);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveCSS('--paper', '#111214');

  await page.getByRole('button', { name: 'پښتو' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ps-AF');
  await expect(page.getByRole('heading', { name: 'د افغانستان کانکور چمتووالی' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'د Android APK نېغ ښکته کول' })).toHaveAttribute('href', apk);
  await noOverflow(page);
  await page.getByRole('link', { name: 'وېب‌اپ پرانیستل' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ps-AF');
  await page.getByRole('button', { name: 'تېرېدل', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'د نن کار', exact: true })).toBeVisible();
  // A controlled tab must still get the standalone document at this URL.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto('/download.html');
  await expect(page.getByRole('link', { name: 'د Android APK نېغ ښکته کول' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('320px RTL weekly exam works offline with scratchpad, timing, and PNG fallback', async ({ page, context }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => pageErrors.push(error));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
  await page.locator('.home-action-row a[href="#/exam"]').click();
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await expect(weeklyCard(page)).toBeVisible();
  const start = page.getByRole('button', { name: 'شروع آزمون', exact: true });
  await expect(start).toBeEnabled();
  await context.setOffline(true);
  await start.click();
  await expect(page).toHaveURL(/#\/exam\/run$/);
  await noOverflow(page);
  const timer = page.locator('.exam-timer bdi');
  await expect(timer).toHaveCSS('font-variant-numeric', 'tabular-nums');
  await expect(timer).toHaveCSS('font-feature-settings', /"tnum"/);
  const digitWidths = await timer.evaluate(async (element) => {
    await document.fonts.ready;
    const sample = element.cloneNode(false) as HTMLElement;
    sample.removeAttribute('id');
    sample.style.display = 'inline-block';
    sample.style.position = 'absolute';
    sample.style.visibility = 'hidden';
    element.parentElement!.append(sample);
    const widths = Array.from('۰۱۲۳۴۵۶۷۸۹', (digit) => {
      sample.textContent = digit;
      return sample.getBoundingClientRect().width;
    });
    sample.remove();
    return widths;
  });
  expect(new Set(digitWidths).size).toBe(1);
  await page.getByRole('button', { name: 'جدول سؤالات' }).click();
  await expect(page.locator('.q-grid-cell').first()).toHaveCSS('font-variant-numeric', 'tabular-nums');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const scratch = page.getByRole('button', { name: 'صفحهٔ چرک‌نویس' });
  await scratch.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').locator('canvas')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(scratch).toBeFocused();
  await finishCurrentExam(page);
  await expect(page.getByRole('heading', { name: weeklyTitle })).toBeVisible();
  await page.locator('.report-fold > summary').filter({ hasText: 'وقت هر سؤال و سرعت حل' }).click();
  await expect(page.getByRole('heading', { name: 'تحلیل سرعت و دقت' })).toBeVisible();
  await expect(page.locator('.plain-stats dd').first()).toHaveCSS('font-variant-numeric', 'tabular-nums');
  await expect(page.locator('.report-list .progress-ring svg')).toBeVisible();
  const png = page.waitForEvent('download');
  await page.getByRole('button', { name: 'اشتراک کارنامه' }).click();
  const download = await png;
  expect(download.suggestedFilename()).toBe('kankor-result.png');
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350]);
  await expect(page.getByRole('textbox', { name: 'خلاصهٔ قابل اشتراک کارنامه' }))
    .toHaveValue(/https:\/\/najiballahhaqmal568-hub\.github\.io\/Kankor\/download\.html/);
  await noOverflow(page);
  expect(pageErrors).toEqual([]);
});

test('320px subject badges and reading surfaces fit Light, Dark and Sepia', async ({ page }) => {
  await page.goto('/#/bank?view=all');
  const cards = page.locator('.bank-results:not([aria-hidden])');
  for (const [label, theme] of [['روشن', 'light'], ['تاریک', 'dark'], ['کاغذ گرم', 'sepia']]) {
    await page.goto('/#/settings');
    await page.locator('[data-setting="reading"] > summary').click();
    await page.locator('.theme-options').getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.goto('/#/bank?view=all');
    const badge = cards.locator('.subject-badge').first();
    await expect(badge).toBeVisible();
    await expect(badge.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(await badge.evaluate((element) => {
      const { color, backgroundColor } = getComputedStyle(element);
      return color !== backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)';
    })).toBe(true);
    await noOverflow(page);
  }
  await page.goto('/#/exam');
  await page.getByRole('button', { name: /آزمون مضمونی/ }).click();
  const subjects = page.locator('.filter-group button');
  await expect(subjects.first().locator('.subject-badge')).toBeVisible();
  expect((await subjects.first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await noOverflow(page);
});

test('320px pending IndexedDB views reserve their loaded card geometry', async ({ page }) => {
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await finishCurrentExam(page);
  const reportUrl = page.url();
  // Hold Dexie's open callback so each view paints its pending state with real data still unread.
  await page.addInitScript(() => {
    localStorage.setItem('kankor-onboarding-complete', '1');
    const open = indexedDB.open.bind(indexedDB);
    const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
    const pending = new Promise<void>((resolve) => window.addEventListener('test:resume-db', () => resolve(), { once: true }));
    indexedDB.open = (name, version) => {
      const request = open(name, version);
      Object.defineProperty(request, 'onsuccess', {
        configurable: true,
        set(listener: EventListener) {
          success.set!.call(request, (event: Event) => { void pending.then(() => listener.call(request, event)); });
        },
      });
      return request;
    };
  });

  const fixtures = [
    { path: '/#/', pending: '.home-mission .skeleton-control', loaded: '.home-study-primary.btn' },
    { path: '/#/bank?view=all', pending: '[aria-hidden=true] .bank-row', loaded: '.bank-results .bank-row', keep: '.bank-header-search' },
    { path: '/#/stats', pending: '.plain-stats[aria-hidden=true]', loaded: '.plain-stats:not([aria-hidden])' },
    { path: reportUrl, pending: '.plain-stats[aria-hidden=true]', loaded: '.report-list .plain-stats' },
  ];
  for (const { path, pending, loaded, keep } of fixtures) {
    await page.goto(path);
    // Hash-only navigation preserves the loaded database, so force a new connection.
    await page.reload();
    const placeholder = page.locator(pending).first();
    await expect(placeholder).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(page.locator('[role=status][aria-busy=true] .skeleton-bar').first()).toHaveAttribute('aria-hidden', 'true');
    const staticShimmer = page.locator('.skeleton-shimmer').first();
    expect(await staticShimmer.evaluate((bar) => getComputedStyle(bar, '::after').animationName)).toBe('none');
    const before = await placeholder.boundingBox();
    const retained = keep && await page.locator(keep).boundingBox();
    const charts = path === '/#/stats' ? ['.heatmap-card', '.group-mastery', '.mistake-breakdown'] : [];
    // Open the same panels before and after the database resolves to compare full chart geometry.
    if (charts.length) {
      await page.locator('.stats-section').evaluateAll(rows => rows.forEach(row => row.setAttribute('open', '')));
    }
    const chartBounds = await Promise.all(charts.map((selector) => page.locator(selector).boundingBox()));
    await page.evaluate(() => window.dispatchEvent(new Event('test:resume-db')));
    await expect(page.locator('[role=status][aria-busy=true]')).toHaveCount(0);
    const after = await page.locator(loaded).first().boundingBox();
    expect(after?.y, path).toBeCloseTo(before!.y, 0);
    expect(after?.height, path).toBeCloseTo(before!.height, 0);
    if (retained) expect(await page.locator(keep!).boundingBox()).toEqual(retained);
    for (const [i, selector] of charts.entries()) {
      const bounds = await page.locator(selector).boundingBox();
      expect(bounds?.y, selector).toBeCloseTo(chartBounds[i]!.y, 0);
      expect(bounds?.height, selector).toBeCloseTo(chartBounds[i]!.height, 0);
    }
    await noOverflow(page);
  }
});

test('Settings backup export, reset and restore preserve weekly attempts', async ({ page }) => {
  await page.goto('/#/exam');
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await finishCurrentExam(page);
  const reportUrl = page.url();
  await page.getByRole('link', { name: 'تنظیمات', exact: true }).click();
  await page.locator('summary').getByText('پشتیبان‌گیری و بازیابی', { exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ذخیرهٔ پشتیبان' }).click();
  const backupPath = await (await downloaded).path();
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  expect(backup.schemaVersion).toBe(3);
  expect(backup.data.attempts).toEqual([expect.objectContaining({ mode: 'weekly', challengeId: expect.stringMatching(/^\d{4}-W\d{2}$/) })]);

  const reset = 'پاک‌کردن پیشرفت من';
  await page.locator('summary').getByText(reset, { exact: true }).click();
  await page.getByRole('button', { name: reset, exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: reset, exact: true }).click();
  await expect(page.getByText('پیشرفت پاک شد.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'خانه', exact: true }).click();
  await page.locator('.home-action-row a[href="#/exam"]').click();
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await expect(weeklyCard(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'شروع آزمون', exact: true })).toBeEnabled();

  await page.getByRole('link', { name: 'تنظیمات', exact: true }).click();
  await page.locator('summary').getByText('پشتیبان‌گیری و بازیابی', { exact: true }).click();
  await page.locator('input[accept=".json,application/json"]').setInputFiles(backupPath);
  await page.getByRole('alertdialog').getByRole('button', { name: 'بازیابی پشتیبان' }).click();
  await expect(page.getByText('پیشرفت شما از نسخهٔ پشتیبان بازیابی شد.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'خانه', exact: true }).click();
  await page.locator('.home-action-row a[href="#/exam"]').click();
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await weeklyCard(page).getByRole('link', { name: /کارنامهٔ این هفته/ }).click();
  await expect(page).toHaveURL(reportUrl);
  await expect(page.getByRole('heading', { name: weeklyTitle })).toBeVisible();
  await page.locator('.report-fold > summary').filter({ hasText: 'وقت هر سؤال و سرعت حل' }).click();
  await expect(page.getByRole('heading', { name: 'تحلیل سرعت و دقت' })).toBeVisible();
  await page.locator('.report-list a[href="#/family-report"]').click();
  await expect(page).toHaveURL(/#\/family-report$/);
  await expect(page.locator('.family-sheet')).toBeVisible();
  await noOverflow(page);
});

test('320px welcome and daily mission lead to practice, and Stats retains the daily goal', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const welcome = page.locator('.onboarding-flow');
  await expect(welcome.getByRole('button', { name: 'رد شدن', exact: true })).toBeVisible();
  await noOverflow(page);

  await welcome.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(welcome.getByRole('button', { name: 'رد شدن', exact: true })).toBeVisible();
  await welcome.getByRole('button', { name: '۱۰ سؤال در روز', exact: true }).click();
  await expect(welcome.getByRole('button', { name: '۱۰ سؤال در روز', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await welcome.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(welcome.getByRole('button', { name: 'رد شدن', exact: true })).toBeVisible();
  await welcome.getByRole('button', { name: 'ورود به خانه', exact: true }).click();
  await expect(welcome).toHaveCount(0);

  const mission = page.getByRole('region', { name: 'کار امروز' });
  await expect(mission.locator('.btn-primary')).toHaveCount(1);
  await expect(mission).toHaveAttribute('data-mission', 'starter_practice');
  const goal = page.getByRole('progressbar', { name: 'هدف روزانهٔ مطالعه' });
  await expect(goal).toHaveAttribute('aria-valuenow', '0');
  await expect(goal).toHaveAttribute('aria-valuemax', '10');
  await expect(page.locator('.home-week-caption, .home-weekly-momentum, .home-survival')).toHaveCount(0);
  await noOverflow(page);
  await page.getByRole('button', { name: 'تغییر به تم روشن', exact: true }).click();
  await expect(mission).toBeVisible();
  await noOverflow(page);

  await mission.getByRole('link', { name: 'شروع تمرین ۱۰ سؤاله' }).click();
  await expect(page.locator('.study-counter')).toHaveText('۱ / ۱۰');
  for (let index = 0; index < 10; index++) {
    await page.locator('.study-question .option').first().click();
    await page.getByRole('button', { name: index === 9 ? 'دیدن نتیجه' : 'بعدی ←', exact: true }).click();
  }
  await page.getByRole('link', { name: 'خانه', exact: true }).click();
  await expect(page.locator('.home-weekly-momentum')).toHaveText('این هفته به ۱۰ سؤال پاسخ دادید.');
  await expect(page.locator('.home-week-caption')).toContainText('شنبه تا جمعه');
  await expect(page.locator('.home-weekly-metrics dd')).toHaveCount(3);
  const dock = page.getByRole('navigation', { name: 'ناوبری اصلی' });
  await expect(dock.getByRole('link')).toHaveCount(4);
  await expect(dock.locator('[aria-current="page"] .dock-label')).not.toHaveCSS('clip-path', 'inset(50%)');
  for (const label of await dock.locator('a:not([aria-current="page"]) .dock-label').all()) {
    await expect(label).toHaveCSS('clip-path', 'none');
  }
  await page.locator('.bottom-nav a[href="#/settings"]').click();
  await page.locator('main a[href="#/stats"]').click();
  await expect(goal).toHaveAttribute('aria-valuemax', '10');
  await expect(goal).toHaveAttribute('aria-valuenow', '10');
  await expect(page.getByText('هدف امروز تکمیل شد')).toBeVisible();
  await expect(page.getByText('۱ روز پی‌درپی', { exact: true })).toBeVisible();
  await noOverflow(page);
  await page.reload();
  await expect(goal).toHaveAttribute('aria-valuenow', '10');
  await expect(welcome).toHaveCount(0);
});

test('320px Sepia persists and exam elimination, hidden timer and touch swipes coexist', async ({ page, context }) => {
  await page.goto('/#/settings');
  await page.locator('[data-setting="reading"] > summary').click();
  const sepia = page.getByRole('button', { name: 'کاغذ گرم', exact: true });
  await sepia.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(244, 236, 216)');
  await noOverflow(page);
  await page.reload();
  await page.locator('[data-setting="reading"] > summary').click();
  await expect(sepia).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#f4ecd8');

  await page.goto('/#/exam');
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const strike = page.getByRole('button', { name: 'خط زدن گزینهٔ ۱', exact: true });
  const firstOption = page.locator('.study-question .option').first();
  const timer = page.getByRole('button', { name: 'پنهان‌کردن زمان آزمون', exact: true });
  await strike.press('Space');
  await expect(strike).toHaveAttribute('aria-pressed', 'true');
  await expect(firstOption.locator('.option-text')).toHaveCSS('text-decoration-line', 'line-through');
  await expect(firstOption).toHaveAttribute('aria-pressed', 'false');
  await timer.click();
  await expect(timer).toHaveAttribute('aria-pressed', 'true');
  await expect(timer).toContainText('زمان پنهان');
  await noOverflow(page);

  for (const control of [strike, firstOption, timer, page.getByRole('button', { name: 'صفحهٔ چرک‌نویس' })]) {
    const rect = await control.boundingBox();
    expect(rect?.width).toBeGreaterThanOrEqual(44);
    expect(rect?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.locator('.study-bar-inner').evaluate((bar) => {
    const [exit, position, tools] = [...bar.children].map((element) => element.getBoundingClientRect());
    return tools.right <= position.left + 1 && position.right <= exit.left + 1;
  })).toBe(true);

  await page.getByRole('button', { name: 'جدول سؤالات', exact: true }).click();
  const tile = await page.locator('.study-map-grid .q-grid-cell').first().boundingBox();
  expect(tile?.width).toBeGreaterThanOrEqual(44);
  expect(tile?.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'صفحهٔ چرک‌نویس' }).click();
  await expect(page.locator('.scratchpad-canvas')).toHaveCSS('background-color', 'rgb(244, 236, 216)');
  await page.keyboard.press('Escape');

  const cdp = await context.newCDPSession(page);
  async function swipe(dx: number) {
    const stem = page.locator('.study-question .question-stem');
    await stem.scrollIntoViewIfNeeded();
    const rect = await stem.boundingBox();
    if (!rect) throw new Error('Question stem is missing');
    const x = Math.round(rect.x + rect.width / 2);
    const y = Math.round(rect.y + Math.min(rect.height / 2, 20));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx / 2, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await swipe(80);
  await expect(page.locator('.study-counter')).toHaveText('۲ / ۲۰');
  await expect(strike).toHaveAttribute('aria-pressed', 'false');
  await swipe(-80);
  await expect(page.locator('.study-counter')).toHaveText('۱ / ۲۰');
  await expect(strike).toHaveAttribute('aria-pressed', 'true');
  await firstOption.click();
  await expect(firstOption).toHaveAttribute('aria-pressed', 'true');
  await expect(strike).toHaveAttribute('aria-pressed', 'false');
  await noOverflow(page);
});

test('320px report opens a focused retry of missed exam questions', async ({ page }) => {
  await page.goto('/#/exam');
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const original = await page.locator('.study-question .question-stem').textContent();
  await page.getByRole('button', { name: 'ثبت زودهنگام آزمون' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'ثبت آزمون', exact: true }).click();
  await expect(page.locator('.report-list .plain-stats dd')).toHaveText(['۰', '۰', '۲۰']);
  await expect(page.locator('.report-tip')).toContainText('بی‌پاسخ');
  await expect(page.locator('.report-fold[open]')).toHaveCount(0);
  await noOverflow(page);
  await page.getByRole('link', { name: 'تمرین دوباره (۲۰ سؤال)', exact: true }).click();
  await expect(page).toHaveURL(/#\/bank\?retry=/);
  await expect(page.getByRole('heading', { name: 'تمرین دوبارهٔ سؤال‌ها', exact: true })).toBeVisible();
  await expect(page.locator('.study-counter')).toHaveText('۱ / ۲۰');
  await expect(page.locator('.study-question .question-stem')).toHaveText(original!);
  await expect(page.locator('.exam-timer')).toHaveCount(0);
  await page.locator('.study-question .option').first().click();
  await expect(page.locator('.explanation-callout')).toBeVisible();
  await noOverflow(page);
});

test('320px saved questions survive reload and Review previews the next intervals', async ({ page }) => {
  await page.goto('/#/bank?view=all');
  const first = page.locator('.bank-results li').first();
  const savedStem = await first.locator('.bank-stem').textContent();
  const bookmark = first.getByRole('button', { name: 'نشان‌کردن سؤال', exact: true });
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await first.getByRole('button', { name: 'یادداشت شخصی', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'یادداشت شخصی' });
  await sheet.getByRole('textbox').fill('مرور فورمول پیش از آزمون');
  await sheet.getByRole('button', { name: 'ذخیرهٔ یادداشت', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(first.getByText('مرور فورمول پیش از آزمون', { exact: true })).toBeVisible();
  await page.reload();
  await page.locator('.bank-filter-toggle').click();
  await page.getByRole('button', { name: 'ذخیره‌شده‌ها', exact: true }).click();
  await page.locator('.bank-filter-actions .btn-primary').click();
  await expect(page.locator('.bank-results li')).toHaveCount(1);
  await expect(first.locator('.bank-stem')).toHaveText(savedStem!);
  await expect(first.locator('.bookmark-note-summary')).toHaveText('مرور فورمول پیش از آزمون');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await noOverflow(page);

  await first.locator('.bank-row').click();
  await page.locator('.study-question .option').first().click();
  await expect(page.locator('.study-question .option-correct')).toBeVisible();
  const correct = await page.locator('.study-question .option').evaluateAll((buttons) =>
    buttons.findIndex((button) => button.classList.contains('option-correct')),
  );
  expect(correct).toBeGreaterThanOrEqual(0);
  if (correct === 0) await page.getByRole('button', { name: 'افزودن به مرور فاصله‌دار', exact: true }).click();
  await expect(page.getByText('در صف مرور فاصله‌دار است', { exact: true })).toBeVisible();
  await page.goto('/#/review');
  await expect(page.locator('.question-stem')).toHaveText(savedStem!);
  await page.locator('.question-view .option').nth(correct).click();
  const ratings = page.locator('.review-ratings .review-rating');
  await expect(ratings).toHaveCount(3);
  for (const rating of await ratings.all()) {
    await expect(rating).toContainText('مرور بعدی: ۱ روز');
    expect((await rating.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await noOverflow(page);
});

test('320px hardware Back closes the overlay, guards the exam, and saves before Home', async ({ page }) => {
  const back = () => page.evaluate(() => window.dispatchEvent(new Event('kankor:hardware-back')));
  await page.goto('/#/exam');
  await page.addStyleTag({ content: ':root { --safe-top: 20px; --safe-bottom: 24px; --safe-left: 12px; --safe-right: 14px; }' });
  await page.getByRole('button', { name: new RegExp(weeklyTitle) }).click();
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const option = page.locator('.study-question .option').first();
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.study-bar')).toHaveCSS('padding-top', '24px');
  await expect(page.locator('.study-dock')).toHaveCSS('bottom', '36px');

  const scratch = page.getByRole('button', { name: 'صفحهٔ چرک‌نویس' });
  await scratch.click();
  const scratchpad = page.getByRole('dialog');
  await expect(scratchpad).toBeVisible();
  await expect(scratchpad).toHaveCSS('padding-bottom', '24px');
  await expect(scratchpad).toHaveCSS('overscroll-behavior-y', 'contain');
  await noOverflow(page);
  await back();
  await expect(scratchpad).toHaveCount(0);
  await expect(scratch).toBeFocused();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  const guard = page.getByRole('alertdialog', { name: 'خروج از آزمون؟', exact: true });
  await back();
  await expect(guard).toBeVisible();
  await expect(guard).toHaveCSS('animation-name', 'none');
  await guard.getByRole('button', { name: 'ادامهٔ آزمون', exact: true }).click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await back();
  await guard.getByRole('button', { name: 'ذخیره و خروج به خانه', exact: true }).click();
  await expect(page).toHaveURL(/#\/$/);
  const resume = page.getByRole('link', { name: 'ادامه آزمون نیمه‌کاره', exact: true }).first();
  await expect(resume).toBeVisible();
  await back();
  const toast = page.locator('.back-exit-notice span');
  await expect(toast).toHaveText('برای خروج دوباره دکمهٔ بازگشت را بزنید');
  await expect(toast).toHaveCSS('animation-name', 'none');
  expect(await page.locator('.back-exit-notice').evaluate((notice) => {
    const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
    return notice.getBoundingClientRect().bottom < nav.top;
  })).toBe(true);
  await back();
  await expect(toast).toHaveCount(0);
  await resume.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
});

test('320px empty states have actionable touch targets and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const fixtures = [
    ['/stats', 'نخستین کارنامهٔ شما', '#/exam?mode=diagnostic'],
    ['/review', 'امروز مروری باقی نمانده', '#/bank?practice=1'],
    ['/forms', null, '#/exam'],
    ['/plan', null, '#/plan/setup'],
    ['/bank?scope=saved', 'سؤال ذخیره‌شده‌ای پیدا نشد', null],
    ['/bank?scope=recentMistakes', 'اشتباهی برای تمرین دوباره نیست', '#/exam'],
  ] as const;

  for (const [route, title, href] of fixtures) {
    await page.goto('/#' + route);
    const empty = page.locator('.actionable-empty');
    await expect(empty).toBeVisible();
    if (title) await expect(empty.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(empty).toHaveCSS('animation-name', 'none');
    const action = empty.locator('.btn-primary');
    const rect = await action.boundingBox();
    expect(rect?.height).toBeGreaterThanOrEqual(44);
    expect(rect?.width).toBeGreaterThanOrEqual(44);
    await expect(action).toHaveCSS('touch-action', 'manipulation');
    await noOverflow(page);
    if (href) {
      await expect(action).toHaveAttribute('href', href);
    } else {
      await action.click();
      await expect(page.locator('.bank-results li')).toHaveCount(20);
    }
  }

  for (const control of await page.locator('.app-header .brand, .header-actions button, .bottom-nav a').all()) {
    const rect = await control.boundingBox();
    expect(rect?.height).toBeGreaterThanOrEqual(44);
    expect(rect?.width).toBeGreaterThanOrEqual(44);
  }
  await page.goto('/#/stats');
  await page.locator('.actionable-empty .btn-primary').click();
  await expect(page).toHaveURL(/#\/exam\?mode=diagnostic$/);
  await expect(page.locator('.exam-mode[aria-pressed=true]')).toContainText('آزمون تعیین سطح سریع');
  await page.evaluate(() => window.dispatchEvent(new Event('kankor:hardware-back')));
  await expect(page).toHaveURL(/#\/stats$/);
});

test('320px feedback preferences stay quiet by default and persist after reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/#/settings');
  await page.locator('[data-setting="sound"] > summary').click();
  const haptics = page.getByRole('switch', { name: 'بازخورد لمسی (لرزش)', exact: true });
  const sound = page.getByRole('switch', { name: 'افکت صوتی آرام', exact: true });
  await expect(haptics).toHaveAttribute('aria-checked', 'true');
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  await haptics.click();
  await sound.click();
  await page.reload();
  await page.locator('[data-setting="sound"] > summary').click();
  await expect(haptics).toHaveAttribute('aria-checked', 'false');
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('320px modal grabber follows a downward pull and exam cards track an RTL swipe', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const map = page.getByRole('button', { name: 'جدول سؤالات', exact: true });
  await map.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  const grabber = await dialog.locator('.modal-sheet-grabber').boundingBox();
  if (!grabber) throw new Error('Sheet grabber is missing');
  const cdp = await context.newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  const grabX = Math.round(grabber.x + grabber.width / 2);
  const grabY = Math.round(grabber.y + grabber.height / 2);
  await finger('touchStart', grabX, grabY);
  await finger('touchMove', grabX, grabY + 105);
  await expect(dialog).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 105)');
  expect(await dialog.evaluate((sheet) => Number(getComputedStyle(sheet, '::backdrop').opacity))).toBeLessThan(1);
  await finger('touchEnd');
  await expect(dialog).toHaveCount(0);
  await expect(map).toBeFocused();

  const stem = page.locator('.study-question .question-stem');
  const card = page.locator('.swipe-stage');
  const rect = await stem.boundingBox();
  if (!rect) throw new Error('Question stem is missing');
  const x = Math.round(rect.x + rect.width / 2);
  const y = Math.round(rect.y + Math.min(rect.height / 2, 20));
  await finger('touchStart', x, y);
  await finger('touchMove', x + 36, y);
  await expect(card).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 36, 0)');
  await expect(page.locator('.study-counter')).toHaveText('۱ / ۲۰');
  await finger('touchMove', x + 82, y);
  await expect(card).toHaveAttribute('data-swipe-commit', 'true');
  await noOverflow(page);
  await finger('touchEnd');
  await expect(page.locator('.study-counter')).toHaveText('۲ / ۲۰');
  await noOverflow(page);
});

test('320px mistake reflection persists from Report through Stats and filtered Bank practice', async ({ page }) => {
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const stem = page.locator('.study-question .question-stem');
  await expect(stem).toBeVisible();
  const shown = (await stem.textContent())?.trim();
  const options = (await page.locator('.study-question .option-text').allTextContents()).map((value) => value.trim());
  const pack = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  const matches = pack.questions.filter((row) => row.question.trim() === shown &&
    row.options.every((option, i) => option.text.trim() === options[i]));
  const wrongIndex = options.findIndex((_, i) => matches.length > 0 && matches.every((row) => !row.options[i].correct));
  if (wrongIndex < 0) throw new Error('Could not identify a wrong option for the displayed weekly question');
  await finishCurrentExam(page, wrongIndex);

  const review = async () => {
    await page.getByRole('button', { name: 'مرور سؤال‌به‌سؤال با توضیح گزینه‌ها' }).click();
    await page.locator('[data-review-position="1"]').click();
  };
  await review();
  const rushed = page.getByRole('button', { name: 'عجله در خواندن', exact: true });
  await expect(rushed).toHaveAttribute('aria-pressed', 'false');
  expect((await rushed.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await rushed.click();
  await expect(rushed).toHaveAttribute('aria-pressed', 'true');
  await noOverflow(page);
  await page.reload();
  await review();
  await expect(rushed).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/#/stats');
  await page.locator('[data-stats=mistakes] > summary').click();
  const breakdown = page.locator('.mistake-breakdown');
  await expect(breakdown.locator('[data-cause="rushed"] bdi')).toHaveText('۱۰۰٪');
  await expect(page.locator('.group-mastery .chart-action')).toHaveAttribute('href', /\/bank\?group=\w+&practice=1/);
  await breakdown.getByRole('link', { name: 'تمرین سؤال‌های همین دسته' }).click();
  await expect(page).toHaveURL(/#\/bank\?scope=recentMistakes&cause=rushed&practice=1$/);
  await expect(page.locator('.study-question .question-stem')).toHaveText(shown!);
  await page.locator('.study-question .option').nth(wrongIndex).click();
  await page.locator('[data-tool="reflection"] > button').click();
  await expect(rushed).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'اشتباه محاسبه', exact: true }).click();
  await expect(page.getByRole('button', { name: 'اشتباه محاسبه', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '← پایان تمرین', exact: true }).click();
  await page.getByRole('button', { name: 'بازگشت به بانک', exact: true }).click();
  await page.locator('.bank-filter-toggle').click();
  const cause = page.getByRole('combobox', { name: 'دلیل اشتباه', exact: true });
  await expect(cause).toHaveValue('rushed');
  await cause.selectOption('calculation');
  await expect(page.locator('.bank-results li')).toHaveCount(1);
  await expect(page.locator('.bank-results .bank-stem')).toHaveText(shown!);
  await cause.selectOption('forgot');
  await page.locator('.bank-filter-actions .btn-primary').click();
  await expect(page.locator('.bank-results li')).toHaveCount(0);
  await noOverflow(page);
});

test('320px Light, Dark and Sepia show the Jalali heatmap and all four mastery charts without overflow', async ({ page }) => {
  for (const [label, theme] of [['روشن', 'light'], ['تاریک', 'dark'], ['کاغذ گرم', 'sepia']]) {
    await page.goto('/#/settings');
    await page.locator('[data-setting="reading"] > summary').click();
    await page.locator('.theme-options').getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.goto('/#/stats');
    await page.locator('[data-stats=calendar] > summary').click();
    await page.locator('[data-stats=groups] > summary').click();
    const heatmap = page.locator('.heatmap-card');
    const mastery = page.locator('.group-mastery');
    await expect(heatmap.getByRole('img')).toBeVisible();
    await expect(heatmap.locator('rect.heat-cell')).toHaveCount(84);
    await expect(mastery.getByRole('img')).toHaveCount(4);
    await expect(mastery.locator('.mastery-row-heading .num-tabular')).toHaveText([
      '۴۳ سؤال در کتابچه', '۴۲ سؤال در کتابچه', '۳۹ سؤال در کتابچه', '۳۶ سؤال در کتابچه',
    ]);
    const previous = heatmap.getByRole('button', { name: 'روز قبلی' });
    await expect(previous).toBeEnabled();
    const readout = heatmap.locator('output');
    const today = await readout.textContent();
    await previous.click();
    await expect(readout).not.toHaveText(today!);
    expect((await previous.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    expect((await previous.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await noOverflow(page);
  }
});

test('320px Bank folds Afghan keyboard variants and highlights the original text after debounce', async ({ page }) => {
  await page.goto('/#/bank?view=all');
  await expect(page.locator('.bank-results li')).toHaveCount(20);
  await page.getByRole('searchbox', { name: 'جست‌وجوی سؤالات' }).fill('كيميا');
  await expect(page.locator('.bank-results mark').filter({ hasText: 'کیمیا' }).first()).toBeVisible();
  await expect(page.locator('[data-study-announcer]')).toHaveText(/سؤال یافت شد/);
  const filters = page.locator('.bank-filter-toggle');
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await filters.press('Enter');
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#bank-advanced-filters')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#bank-advanced-filters')).toBeHidden();
  await expect(filters).toBeFocused();
  await expect(page.getByRole('searchbox', { name: 'جست‌وجوی سؤالات' })).toHaveValue('كيميا');
  expect(await page.locator('.bank-results li').count()).toBeLessThanOrEqual(20);
  await noOverflow(page);
});

test('320px booklet navigator distinguishes 50/50 marks and reports confidence accuracy', async ({ page }) => {
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const announcer = page.locator('[data-study-announcer]');
  await expect(announcer).toHaveAttribute('aria-live', 'polite');
  await expect(announcer).toHaveText('سؤال ۱ از ۲۰');
  const strike = page.locator('.option-strike').first();
  await strike.click();
  await expect(announcer).toHaveText('گزینهٔ ۱ خط خورد');
  await strike.click();
  await expect(announcer).toHaveText('گزینهٔ ۱ بازگردانده شد');

  const mark = page.getByRole('button', { name: 'شک ۵۰/۵۰', exact: true });
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  expect((await mark.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  expect((await mark.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.locator('button.flag-button').click();
  await page.getByRole('button', { name: 'جدول سؤالات', exact: true }).click();
  const map = page.getByRole('dialog', { name: 'جدول سؤالات' });
  await expect(map.locator('.q-grid-cell')).toHaveCount(20);
  await map.getByRole('button', { name: 'ورقهٔ حلقه‌زنی', exact: true }).click();
  await expect(map.locator('[data-booklet-section]')).toHaveCount(4);
  await expect(map.locator('.q-grid-cell')).toHaveCount(20);
  const markedTile = map.locator('.q-grid-cell.fifty-fifty.flagged');
  await expect(markedTile.locator('.map-fifty-mark')).toBeVisible();
  await expect(markedTile).toHaveCSS('border-top-style', 'dashed');
  await map.locator('.map-filters').getByRole('button', { name: /^۵۰\/۵۰/ }).click();
  await expect(map.locator('.q-grid-cell')).toHaveCount(1);
  await noOverflow(page);
  await page.keyboard.press('Escape');

  const shown = (await page.locator('.study-question .question-stem').textContent())?.trim();
  const options = (await page.locator('.study-question .option-text').allTextContents()).map((value) => value.trim());
  const bank = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  const matches = bank.questions.filter((row) => row.question.trim() === shown &&
    row.options.every((option, i) => option.text.trim() === options[i]));
  const correctIndex = options.findIndex((_, i) => matches.length > 0 && matches.every((row) => row.options[i].correct));
  if (correctIndex < 0) throw new Error('Could not identify the correct option for the displayed weekly question');
  await finishCurrentExam(page, correctIndex);
  const calibration = page.getByRole('region', { name: 'سنجش دقت حدس (۵۰/۵۰)' });
  await expect(calibration.locator('[data-confidence="fiftyFifty"] dd')).toHaveText('۱ پاسخ درست از ۱ پاسخ · ۱ نشان');
  await expect(calibration.locator('[data-confidence="flagged"] dd')).toHaveText('۱ پاسخ درست از ۱ پاسخ · ۱ نشان');
  await noOverflow(page);
});

test('320px outdoor contrast and relaxed reading spacing persist on reload in all themes', async ({ page }) => {
  await page.goto('/#/settings');
  const root = page.locator('html');
  await page.locator('[data-setting="reading"] > summary').click();
  const contrast = page.getByRole('switch', { name: 'تضاد بلند (فضای باز)' });
  const relaxed = page.getByRole('button', { name: 'بازتر', exact: true });
  const specimen = page.locator('.reading-specimen-text');
  await expect(specimen.locator('.math-inline')).toHaveText('x² - 9 = 0');
  await expect(specimen.locator('.math-inline')).toHaveAttribute('dir', 'ltr');
  const normalSize = await specimen.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const normalSpacing = await specimen.evaluate((node) => getComputedStyle(node).lineHeight);
  const specimenPanel = page.locator('.reading-specimen');
  const normalBorder = await specimenPanel.evaluate((node) => getComputedStyle(node).borderBlockStartColor);
  const large = page.getByRole('button', { name: 'بزرگ', exact: true });
  await large.click();
  expect(await specimen.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThan(normalSize);
  await page.getByRole('button', { name: 'متوسط', exact: true }).click();
  await expect(contrast).toHaveAttribute('aria-checked', 'false');
  await contrast.click();
  await expect(specimenPanel).not.toHaveCSS('border-block-start-color', normalBorder);
  await relaxed.click();
  await expect(specimen).not.toHaveCSS('line-height', normalSpacing);
  for (const [label, theme] of [['روشن', 'light'], ['تاریک', 'dark'], ['کاغذ گرم', 'sepia'], ['حالت بی‌برقی (ذخیرهٔ باتری)', 'blackout']]) {
    await page.locator('.theme-options').getByRole('button', { name: label, exact: true }).click();
    await page.reload();
    await expect(root).toHaveAttribute('data-theme', theme);
    const canvas = await root.evaluate((node) => getComputedStyle(node).getPropertyValue('--bg').trim());
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', canvas);
    await expect(root).toHaveAttribute('data-contrast', 'high');
    await expect(root).toHaveAttribute('data-line-spacing', 'relaxed');
    await page.locator('[data-setting="reading"] > summary').click();
    await expect(contrast).toHaveAttribute('aria-checked', 'true');
    await expect(relaxed).toHaveAttribute('aria-pressed', 'true');
    await noOverflow(page);
  }
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  const stem = page.locator('.study-question .question-stem');
  await expect(stem).toBeVisible();
  const readingRatio = await stem.evaluate((element) => {
    const style = getComputedStyle(element);
    return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
  });
  expect(readingRatio).toBeCloseTo(2);
  await noOverflow(page);
});

test('320px mastery repair and survival proof work offline in Dari and Pashto', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const data = JSON.parse(await readFile('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
  const installed = data.questions.filter(({ verified }) => verified);
  const repairQuestion = installed.find(({ curriculum_node_id }) =>
    installed.filter((row) => row.curriculum_node_id === curriculum_node_id).length === 1)!;
  const stubborn = data.questions.find((item) => item.verified && item.curriculum_node_id !== repairQuestion.curriculum_node_id)!;
  const correct = stubborn.options.findIndex(({ correct }) => correct);
  const [firstWrong, lastWrong] = stubborn.options.flatMap(({ correct }, index) => correct ? [] : [index]);
  await page.evaluate(async ({ repairQuestion, stubborn, firstWrong, lastWrong }) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('kankor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const tx = database.transaction(['answers', 'srsCards'], 'readwrite');
        const now = Date.now();
        const day = 86_400_000;
        const write = (q: Question, attemptId: string, selectedIndex: number, daysAgo: number) => {
          tx.objectStore('answers').add({ attemptId, questionId: q.id, subject: q.subject, selectedIndex,
            correct: q.options[selectedIndex].correct, timeSpentSec: 0, answeredAt: now - daysAgo * day, studyContext: 'practice' });
        };
        const right = repairQuestion.options.findIndex(({ correct }) => correct);
        write(repairQuestion, 'mastery-before-1', right, 25);
        write(repairQuestion, 'mastery-before-2', right, 24);
        write(stubborn, 'stubborn-before-1', firstWrong, 7);
        write(stubborn, 'stubborn-before-2', lastWrong, 6);
        tx.objectStore('srsCards').put({ questionId: repairQuestion.id, subject: repairQuestion.subject, easiness: 2.5,
          dueDate: now - day * 8, intervalDays: 6, repetitions: 2, lastQuality: 4, addedAt: now - day * 30 });
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onerror = () => { database.close(); reject(tx.error); };
      };
    });
  }, { repairQuestion, stubborn, firstWrong, lastWrong });

  await context.setOffline(true);
  await page.reload();
  const mission = page.getByRole('region', { name: 'کار امروز' });
  await expect(mission).toHaveAttribute('data-mission', 'due_review');
  await page.evaluate((id) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('kankor');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const tx = database.transaction('srsCards', 'readwrite');
      tx.objectStore('srsCards').delete(id);
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onerror = () => { database.close(); reject(tx.error); };
    };
  }), repairQuestion.id);
  await page.reload();
  await expect(mission).toHaveAttribute('data-mission', 'repair_rust');
  await mission.getByRole('link', { name: 'مرور ۳ دقیقه‌ای' }).click();
  await expect(page.locator('.question-stem')).toContainText(repairQuestion.question);
  await noOverflow(page);
  await page.locator('.study-bar').getByRole('button', { name: /پایان تمرین/ }).click();
  const action = page.getByRole('button', { name: /مرور ۳ دقیقه‌ای/ });
  await expect(page.getByRole('heading', { name: /پیشرفت درس‌های نصاب/ })).toBeVisible();
  await noOverflow(page);
  await page.getByLabel('وضعیت درس').selectOption('rusting');
  await expect(page.locator('.mastery-node')).toHaveCount(1);
  await action.click();
  await expect(page.locator('.question-stem')).toContainText(repairQuestion.question);
  await page.locator('.study-question .option').nth(repairQuestion.options.findIndex(({ correct }) => correct)).click();
  await expect(page.locator('.option-correct')).toBeVisible();
  await page.locator('.study-bar').getByRole('button', { name: /پایان تمرین/ }).click();
  await expect(action).toHaveCount(0);
  await expect(page.getByText('پاسخ‌ها ثبت شدند و پیشرفت درس‌ها به‌روز شد.')).toBeVisible();
  await switchLanguageInSettings(page, 'ps-AF');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ps-AF');
  await expect(page.getByRole('heading', { name: /د نصاب د درسونو پرمختګ/ })).toBeVisible();
  await noOverflow(page);

  await page.locator('.context-navigation a[href="#/bank"]').click();
  const stubbornLink = page.locator('.context-navigation a[href="#/survival"]');
  await expect(stubbornLink.locator('.context-count')).toHaveText('۱');
  await stubbornLink.click();
  await expect(page.getByRole('heading', { name: /زما د تېروتنو کتابچه/ })).toBeVisible();
  const card = page.locator('.survival-item');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.explanation-callout')).toContainText(stubborn.explanation);
  await expect(card.locator('.is-wrong-selected')).toContainText(stubborn.options[lastWrong].why_wrong!);
  await noOverflow(page);
  await switchLanguageInSettings(page, 'fa-AF');
  await expect(page.getByRole('heading', { name: 'دفترچهٔ اشتباهات من' })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.getByRole('button', { name: 'فرستادن متن کتابچه' }).click();
  await expect(page.locator('textarea')).toHaveValue(/دفترچهٔ اشتباهات من/);
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printRequested = 'true'; }; });
  await page.getByRole('button', { name: 'چاپ / ذخیره به PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.app-header')).toBeHidden();
  await expect(page.locator('.survival-toolbar')).toBeHidden();
  await expect(card).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'دوباره جواب بده', exact: true }).click();
    await expect(page.locator('.study-question .question-stem')).toContainText(stubborn.question);
    await page.locator('.study-question .option').nth(correct).click();
    await page.locator('.study-dock .btn-primary').click();
    await expect(page.getByRole('heading', { name: 'دفترچهٔ اشتباهات من' })).toBeVisible();
  }
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/فعلاً سؤالی در دفترچه نیست/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the daily dossier caps a large due queue at fifteen, then offers the remaining cards', async ({ page }) => {
  await page.goto('/#/bank?view=all');
  await expect(page.locator('.bank-results li').first()).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('kankor');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const tx = database.transaction(['questions', 'srsCards', 'meta'], 'readwrite');
      const now = new Date();
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value) => String(value).padStart(2, '0')).join('-');
      tx.objectStore('meta').put({ key: 'answered-day:' + date, value: 1 });
      const cursor = tx.objectStore('questions').openCursor();
      let queued = 0;
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current || queued === 16) return;
        const question = current.value as Question;
        if (question.verified) {
          tx.objectStore('srsCards').put({ questionId: question.id, subject: question.subject, easiness: 2.5,
            dueDate: now.getTime() - 1000, intervalDays: 1, repetitions: 1, lastQuality: 4, addedAt: now.getTime() });
          queued++;
        }
        current.continue();
      };
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onerror = () => { database.close(); reject(tx.error); };
    };
  }));
  await page.goto('/#/');
  const mission = page.getByRole('region', { name: 'کار امروز' });
  await expect(mission.getByText('۱۶ سؤال در صف مرور امروز')).toBeVisible();
  await expect(mission.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await mission.getByRole('link', { name: 'شروع مرور کوتاه (۱۵ سؤال)' }).click();
  await expect(page).toHaveURL(/#\/review\?batch=short$/);
  for (let count = 0; count < 15; count++) {
    await page.locator('.question-view .option').first().click();
    await page.locator('.review-rating').last().click();
  }
  await expect(page.getByRole('heading', { name: 'مرور کوتاه کامل شد' })).toBeVisible();
  await expect(page.getByText('۱ سؤال در صف مرور امروز')).toBeVisible();
  await page.getByRole('button', { name: 'ادامهٔ مرور' }).click();
  await expect(page).toHaveURL(/#\/review$/);
  await expect(page.locator('.question-view')).toBeVisible();
  await noOverflow(page);
});

test('320px offline progress switches periods and reopens the latest exam in both languages', async ({ page, context }) => {
  await page.goto('/#/exam?mode=weekly');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await finishCurrentExam(page);
  const report = page.url();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  for (const language of ['fa-AF', 'ps-AF']) {
    await page.evaluate(lang => localStorage.setItem('kankor-lang', lang), language);
    await page.goto('/#/stats');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    const trend = page.locator('.study-trend');
    await expect(trend.locator('h2 bdi')).toHaveText('۱');
    await expect(trend.locator('svg text')).toHaveText(['۰', '۰', '۰', '۰', '۰', '۰', '۱']);
    const weeks = trend.getByRole('button').last();
    await weeks.click();
    await expect(weeks).toHaveAttribute('aria-pressed', 'true');
    await expect(trend.locator('svg text')).toHaveText(['۰', '۰', '۰', '۱']);
    await expect(page.locator('.stats-exams dd').first()).toHaveText('۱');
    await noOverflow(page);
    await page.locator('[data-stats=reports] summary').click();
    await expect(page.locator('[data-stats=reports] a')).toBeVisible();
    await page.locator('.stats-last').click();
    await expect(page).toHaveURL(report);
    await expect(page.locator('.report-snapshot')).toBeVisible();
  }
});
