import { expect, test } from '@playwright/test';
import { t } from '../src/lib/i18n';
import { CALC_CATEGORIES, generateCalcDrill, type CalcCategory } from '../src/logic/calcClubEngine';

const seed = 77;

for (const [lang, theme, category] of [
  ['fa-AF', 'light', 'powers_of_ten'],
  ['ps-AF', 'dark', 'units_chem'],
] as const) {
  test(`calculator-free club stays offline at 320px in ${lang} ${theme}`, async ({ page, context }) => {
    const translate = (key: Parameters<typeof t>[0], args?: Parameters<typeof t>[1]) => t(key, args, lang);
    const pageErrors: Error[] = [];
    await page.addInitScript(({ lang, theme, seed }) => {
      localStorage.setItem('kankor-lang', lang);
      localStorage.setItem('kankor-theme', theme);
      const random = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (value) => {
        if (value instanceof Uint32Array && value.length === 1) {
          value[0] = seed;
          return value;
        }
        return random(value);
      };
    }, { lang, theme, seed });
    page.on('pageerror', (error) => pageErrors.push(error));
    const fits = () => expect(page.locator('html').evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);
    await page.goto('/');
    await page.getByRole('button', { name: lang === 'fa-AF' ? 'رد شدن' : 'تېرېدل', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('.bottom-nav a')).toHaveCount(4);
    await expect(page.locator('main a[href="#/calc-club"]')).toHaveCount(0);
    await page.locator('.bottom-nav a[href="#/bank"]').click();
    await expect(page.locator('.context-calc-label')).toHaveText(translate('context.calculationTitle'));
    await expect(page.locator('.context-calc-time')).toHaveText(`۶۰ ${translate('common.second')}`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.locator('main a[href="#/calc-club"]').click();
    await expect(page).toHaveURL(/#\/calc-club$/);
    await expect(page.getByRole('heading', { name: translate('calc.title') })).toBeVisible();
    await expect(page.locator('.calc-category')).toHaveCount(CALC_CATEGORIES.length);
    await page.evaluate(() => document.fonts.ready);
    const tabs = await page.locator('.bottom-nav').boundingBox();
    const tiles = await page.locator('.calc-category').evaluateAll(nodes => nodes.map(node => {
      const { width, height, bottom } = node.getBoundingClientRect();
      return { width, height, bottom };
    }));
    for (const tile of tiles) {
      expect(tile.width).toBeGreaterThanOrEqual(44);
      expect(tile.height).toBeGreaterThanOrEqual(44);
      expect(tile.bottom).toBeLessThanOrEqual(tabs!.y);
    }
    await fits();

    const categoryButton = (key: CalcCategory) => page.locator(`.calc-category[data-category="${key}"]`);
    for (const other of CALC_CATEGORIES.filter((key) => key !== category)) {
      await categoryButton(other).click();
      await expect(page.locator('.calc-expression bdi[dir=ltr]')).toBeVisible();
      await expect(page.locator('.calc-options button')).toHaveCount(4);
      await fits();
      await page.getByRole('button', { name: translate('calc.end') }).click();
    }

    await page.clock.install();
    await categoryButton(category).click();
    await page.clock.runFor(2500);
    await expect(page.getByRole('timer')).toHaveText('۰:۰۲');
    const round = generateCalcDrill(category, seed);
    for (const [index, question] of round.entries()) {
      await expect(page.locator('.calc-expression bdi[dir=ltr]')).toHaveText(question.expression);
      const options = page.locator('.calc-options button');
      await expect(options).toHaveCount(4);
      const selected = question.options.findIndex((option) => index > 0 ? option.correct : !option.correct);
      await options.nth(selected).click();
      await expect(page.getByRole('heading', { name: translate('calc.shortcut') })).toBeVisible();
      if (index === 0) {
        const trap = question.options[selected].whyWrongKey!;
        await expect(page.locator('.calc-feedback .is-wrong-selected')).toContainText(translate(trap));
        await fits();
        const solution = page.locator('.calc-feedback .explanation-callout');
        const wrong = page.locator('.calc-feedback .is-wrong-selected');
        await expect(solution.locator('.calc-value bdi[dir=ltr]')).toHaveText(question.options.find(o => o.correct)!.text);
        await expect(wrong.locator('.calc-value bdi[dir=ltr]')).toHaveText(question.options[selected].text);
        const bar = await page.locator('.study-bar').boundingBox();
        const dock = await page.locator('.study-dock').boundingBox();
        expect((await solution.boundingBox())!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
        const wrongBox = await wrong.boundingBox();
        expect(wrongBox!.y + wrongBox!.height).toBeLessThanOrEqual(dock!.y + 1);
        const time = await page.getByRole('timer').innerText();
        await page.clock.runFor(4000);
        await expect(page.getByRole('timer')).toHaveText(time);
      }
      await page.getByRole('button', { name: translate(index + 1 === round.length ? 'calc.finish' : 'calc.next') }).click();
    }
    await expect(page.getByRole('heading', { name: translate('calc.result') })).toBeVisible();
    await expect(page.locator('.calc-results')).toContainText('۹۰٪');
    await expect(page.getByRole('progressbar', { name: translate('calc.accuracy') })).toHaveAttribute('aria-valuenow', '90');
    await expect(page.locator('.calc-club').getByRole('status')).toHaveText(translate('calc.newRecord'));
    await fits();
    await page.getByRole('button', { name: translate('calc.retry') }).click();
    await expect(page.locator('.calc-topic')).toContainText(translate(`calc.category.${category}`));
    await page.getByRole('button', { name: translate('calc.end') }).click();
    await expect(categoryButton(category)).toContainText(translate('calc.record'));
    await page.reload();
    await expect(categoryButton(category)).toContainText(translate('calc.record'));
    await expect(categoryButton(category)).toContainText('۹');
    await expect(page.locator('.bottom-nav a')).toHaveCount(4);
    expect(pageErrors).toEqual([]);
  });
}
