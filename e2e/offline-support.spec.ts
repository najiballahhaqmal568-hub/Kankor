import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { AnswerRecord, Question } from '../src/data/schema';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';
import { segmentMathText } from '../src/logic/mathText';
import { selectConfidenceQuestions, SOS_QUESTION_LIMIT } from '../src/logic/sosCalm';

const { questions } = JSON.parse(readFileSync('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
const familiar = questions.find(({ verified, difficulty }) => verified && difficulty === 'متوسط')!;
const selectedIndex = familiar.options.findIndex(({ correct }) => correct);

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`320px Blackout, Family Report and SOS work offline in ${lang}`, async ({ page, context }) => {
    const translate = (key: Parameters<typeof t>[0], args?: Parameters<typeof t>[1]) => t(key, args, lang);
    const errors: string[] = [];
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript((locale) => localStorage.setItem('kankor-lang', locale), lang);
    await page.goto('/');
    await page.getByRole('button', { name: lang === 'fa-AF' ? 'رد شدن' : 'تېرېدل', exact: true }).click();
    await expect(page.locator('.bottom-nav a')).toHaveCount(4);
    await expect(page.locator('main a[href="#/family-report"]')).toHaveCount(0);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

    const currentCount = 6;
    const records: AnswerRecord[] = Array.from({ length: 10 }, (_, index) => ({
      questionId: familiar.id, subject: familiar.subject, attemptId: `support-${index}`, selectedIndex,
      correct: true, studyContext: 'practice', timeSpentSec: 8, timeSpentMs: 8_000,
      answeredAt: Date.now() - (index < currentCount ? 1 : 8) * 86_400_000 - index * 60_000,
    }));
    const expected = selectConfidenceQuestions(questions, records);
    expect(expected).toHaveLength(SOS_QUESTION_LIMIT);
    expect(expected[0].id).toBe(familiar.id);
    await page.evaluate((rows) => new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('kankor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const tx = database.transaction('answers', 'readwrite');
        for (const row of rows) tx.objectStore('answers').add(row);
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onabort = () => { database.close(); reject(tx.error); };
      };
    }), records);

    const root = page.locator('html');
    const fits = () => expect(root.evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);
    await context.setOffline(true);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
    await page.locator('.bottom-nav a[href="#/settings"]').click();
    await page.locator('[data-setting="reading"] > summary').click();
    const blackout = page.getByRole('button', { name: translate('settings.blackout'), exact: true });
    await blackout.click();
    await expect(blackout).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveAttribute('data-theme', 'blackout');
    await expect(root).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(page.locator('.bottom-nav')).toHaveCSS('box-shadow', 'none');
    await expect(page.locator('.bottom-nav')).toHaveCSS('backdrop-filter', 'none');
    await fits();
    await page.reload();
    await page.locator('[data-setting="reading"] > summary').click();
    await expect(blackout).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveCSS('background-color', 'rgb(0, 0, 0)');

    const bottom = (route: string) => page.locator(`.bottom-nav a[href="#${route}"]`);
    const section = (name: string) => page.locator(`.context-navigation[data-section="${name}"]`);
    const checkSegments = (name: string) => expect(section(name).locator('a').evaluateAll((links) =>
      links.every((link) => link.getBoundingClientRect().height === 44 && link.scrollWidth === link.clientWidth),
    )).resolves.toBe(true);
    const link = (route: string) => page.locator(`main a[href="#${route}"]`);
    await bottom('/').click();
    await expect(page.getByRole('region', { name: translate('surface.today') }).locator('.btn-primary')).toHaveCount(1);
    await expect(page.locator('.home-surface > section')).toHaveCount(3);
    await expect(page.locator('.home-action-row a')).toHaveCount(3);
    await expect(page.locator('.home-action-row a').nth(1)).toHaveAttribute('href', '#/plan');
    await expect(page.locator('.home-survival')).toHaveCount(0);
    await fits();

    await page.locator('.home-goal a[href="#/plan"]').click();
    await expect(page).toHaveURL(/#\/plan$/);
    await expect(section('plan').locator('a[aria-current="page"]')).toHaveAttribute('href', '#/plan');
    await section('plan').locator('a[href="#/choices"]').click();
    await expect(page).toHaveURL(/#\/choices$/);
    await fits();
    await section('plan').locator('a[href="#/plan"]').click();
    await expect(page).toHaveURL(/#\/plan$/);

    await bottom('/bank').click();
    await expect(section('bank').locator('a[aria-current="page"]')).toHaveAttribute('href', '#/bank');
    await checkSegments('bank');
    await expect(section('bank').locator('.context-count')).toHaveCount(0);
    await section('bank').locator('a[href="#/mastery-map"]').click();
    await expect(page).toHaveURL(/#\/mastery-map$/);
    await fits();
    await section('bank').locator('a[href="#/bank"]').click();
    await section('bank').locator('a[href="#/survival"]').click();
    await expect(page).toHaveURL(/#\/survival$/);
    await page.locator('.context-back').click();
    await expect(page).toHaveURL(/#\/bank$/);
    await link('/calc-club').click();
    await expect(page).toHaveURL(/#\/calc-club$/);
    await fits();
    await page.locator('.context-back').click();
    await expect(page).toHaveURL(/#\/bank$/);

    await bottom('/forms').click();
    await section('forms').locator('a[href="#/duel"]').click();
    await expect(section('forms').locator('a[aria-current="page"]')).toHaveAttribute('href', '#/duel');
    await checkSegments('forms');
    await fits();
    await section('forms').locator('a[href="#/forms"]').click();
    await expect(page).toHaveURL(/#\/forms$/);

    await bottom('/settings').click();
    await link('/family-report').click();
    await expect(page).toHaveURL(/#\/family-report$/);
    await expect(page.getByRole('heading', { name: translate('family.title') })).toBeVisible();
    await expect(page.locator('.family-metrics dd')).toHaveCount(4);
    await expect(page.locator('.family-metrics dd').nth(1)).toHaveText(faNum(currentCount));
    await expect(page.locator('.family-metrics dd').nth(2)).toContainText('۴۸');
    await expect(page.locator('.family-metrics dd').nth(3)).toHaveText('۱۰۰٪');
    await expect(page.locator('.family-trend')).toHaveCount(0);
    await expect(page.locator('.family-subjects li')).toHaveCount(1);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
    await page.getByRole('button', { name: translate('share.family') }).click();
    await expect(page.locator('.family-actions [role="status"]')).toHaveText(translate('share.copied'));
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(translate('family.title'));
    expect(copied).toContain(translate('family.source'));
    expect(copied).toContain('۱۰۰٪');
    await fits();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.family-actions')).toBeHidden();
    await expect(page.locator('.app-header')).toBeHidden();
    await expect(page.locator('.family-sheet')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });

    await page.locator('.context-back').click();
    await expect(page).toHaveURL(/#\/settings$/);
    await bottom('/').click();
    await page.getByRole('link', { name: translate('surface.calm') }).click();
    await expect(page).toHaveURL(/#\/sos$/);
    await expect(page.getByRole('heading', { name: translate('sos.title') })).toBeVisible();
    await expect(page.locator('.sos-proofs')).toContainText(translate('sos.proofSolved', { count: faNum(records.length) }));
    if (lang === 'fa-AF') {
      await page.clock.install();
      await page.getByRole('button', { name: translate('sos.breathStart') }).click();
      const stage = page.locator('.sos-breath [role="status"]');
      await expect(stage).toHaveText(translate('sos.breathIn'));
      await page.clock.runFor(4500);
      await expect(stage).toHaveText(translate('sos.breathHold'));
      await page.clock.runFor(4000);
      await expect(stage).toHaveText(translate('sos.breathOut'));
      await page.clock.runFor(22000);
      await expect(stage).toHaveText(translate('sos.breathDone'));
    } else {
      await page.getByRole('button', { name: translate('sos.breathSkip') }).click();
      await expect(page.getByRole('heading', { name: translate('guide.stepTitle', { step: faNum(2, lang), title: translate('sos.proofTitle') }) })).toBeFocused();
    }
    await fits();

    await page.getByRole('button', { name: translate('sos.startPractice', { count: faNum(SOS_QUESTION_LIMIT) }) }).click();
    await expect(page.locator('.study-session')).toHaveAttribute('data-calm', 'true');
    await expect(page.getByRole('timer')).toHaveCount(0);
    for (const [index, question] of expected.entries()) {
      await expect(page.locator('.study-counter')).toHaveText(`${faNum(index + 1)} / ${faNum(SOS_QUESTION_LIMIT)}`);
      await expect(page.locator('.question-stem')).toContainText(segmentMathText(question.question).map(({ text }) => text).join(''));
      await fits();
      await page.locator('.study-session button.option').nth(question.options.findIndex(({ correct }) => correct)).click();
      await page.getByRole('button', { name: translate(index + 1 === expected.length ? 'bank.finish' : 'runner.next'), exact: true }).click();
    }
    await expect(page.getByText(translate('sos.practiceDone'))).toBeVisible();
    await expect(page.locator('.bottom-nav a')).toHaveCount(4);
    await page.locator('.context-back').click();
    await expect(page).toHaveURL(/#\/$/);
    await fits();
    expect(errors).toEqual([]);
  });
}
