import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';
import { MAX_CHOICES } from '../src/logic/choiceSimulator';
import { SOS_QUESTION_LIMIT } from '../src/logic/sosCalm';

const { year } = JSON.parse(readFileSync(new URL('../kankor_1405_cutoffs.json', import.meta.url), 'utf8')) as { year: number };

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`plain-language guides fit at 320px offline in Blackout and ${lang}`, async ({ page, context }) => {
    const translate = (key: Parameters<typeof t>[0], args?: Parameters<typeof t>[1]) => t(key, args, lang);
    const step = (index: number, title: string) => translate('guide.stepTitle', { step: faNum(index, lang), title });
    const checkWidth = () => expect(page.locator('html').evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);
    await page.addInitScript((locale) => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-theme', 'blackout');
    }, lang);
    await page.goto('/');
    await page.getByRole('button', { name: translate('onboarding.skip'), exact: true }).click();
    await expect(page.getByRole('heading', { name: translate('surface.today') })).toBeVisible();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.getByRole('link', { name: translate('surface.calm') }).click();
    await expect(page.getByText(translate('sos.guide', { count: faNum(SOS_QUESTION_LIMIT, lang) }))).toBeVisible();
    await expect(page.locator('.guide-step-heading')).toHaveText([
      step(1, translate('sos.breathTitle')),
      step(2, translate('sos.proofTitle')),
      step(3, translate('sos.practiceStep', { count: faNum(SOS_QUESTION_LIMIT, lang) })),
    ]);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'blackout');
    await checkWidth();

    await page.goto('/#/duel');
    const strip = page.locator('.step-guide-list');
    for (const [tab, reason, keys] of [
      ['duel.tab', 'duel.guide', ['duel.guide.code', 'duel.guide.send', 'duel.guide.compare']],
      ['teacher.title', 'teacher.guide', ['teacher.guide.select', 'teacher.guide.send', 'teacher.guide.solve']],
    ] as const) {
      await page.getByRole('button', { name: translate(tab), exact: true }).click();
      await expect(page.locator('.step-guide .guide-note')).toHaveText(translate(reason));
      await expect(strip.locator('.step-guide-number')).toHaveText([1, 2, 3].map((n) => faNum(n, lang)));
      await expect(strip.locator('li > span')).toHaveText(keys.map((key) => translate(key)));
      expect(await strip.evaluate((list) => Array.from(list.children).every((item) =>
        item.scrollWidth <= item.clientWidth))).toBe(true);
      await checkWidth();
    }

    await page.goto('/#/choices');
    const limit = faNum(MAX_CHOICES, lang);
    await expect(page.getByText(translate('choices.guide', { count: limit }))).toBeVisible();
    await expect(page.locator('.guide-step-heading')).toHaveText([
      step(1, translate('choices.savedTitle', { count: limit })),
      step(2, translate('choices.riskTitle')),
      step(3, translate('choices.whatIfTitle')),
    ]);
    await expect(page.locator('.choice-history')).toHaveText(translate('choices.historyNote', { year: faNum(year, lang) }));
    await checkWidth();

    await page.goto('/#/bank?practice=1&count=1');
    const hints = page.locator('.hint-ladder');
    await expect(hints.locator('.guide-note')).toHaveText(translate('hint.guide'));
    await hints.getByRole('button', { name: step(1, translate('hint.first')) }).click();
    await hints.getByRole('button', { name: step(2, translate('hint.second', { count: faNum(2, lang) })) }).click();
    await expect(hints.getByRole('button', { name: step(3, translate('hint.solve')) })).toBeVisible();
    await checkWidth();
  });
}
