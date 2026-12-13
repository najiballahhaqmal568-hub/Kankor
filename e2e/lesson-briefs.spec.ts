import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { LessonBrief, LocalizedText } from '../src/data/lessonBriefs';
import type { CurriculumFile, Question } from '../src/data/schema';
import { faNum } from '../src/lib/format';
import { subjectLabel, t, type AppLang } from '../src/lib/i18n';

const [lesson]: LessonBrief[] = JSON.parse(readFileSync(new URL('../src/data/lessonBriefs.json', import.meta.url), 'utf8'));
const curriculum: CurriculumFile = JSON.parse(readFileSync(new URL('../src/data/curriculum.json', import.meta.url), 'utf8'));
const lessonNode = curriculum.nodes.find(({ id }) => id === lesson.nodeId)!;
const nodeTitle = lessonNode.title;
const briefText = (value: LocalizedText, lang: AppLang) => lang === 'ps-AF' ? value.ps : value.fa;
const [formula] = lesson.formulas;
const [pair] = lesson.confusions;

for (const [lang, theme] of [['fa-AF', 'light'], ['ps-AF', 'blackout']] as const) {
  test(`verified lessons recall and reach the booklet offline at 320px in ${lang}`, async ({ page, context }) => {
    const translate = (key: Parameters<typeof t>[0], args?: Parameters<typeof t>[1]) => t(key, args, lang);
    const title = lang === 'ps-AF' ? lesson.titlePs! : nodeTitle;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(({ lang, theme }) => {
      localStorage.setItem('kankor-lang', lang);
      localStorage.setItem('kankor-theme', theme);
    }, { lang, theme });
    const fits = () => expect(page.locator('html').evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);

    await page.goto('/#/bank');
    await expect(page.getByRole('link', { name: translate('lesson.sheets'), exact: true })).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);

    await page.locator('.context-navigation a[href="#/mastery-map"]').click();
    await page.locator('.mastery-toggle').filter({ hasText: subjectLabel(lessonNode.subject, lang) }).click();
    const node = page.locator('.mastery-node').filter({ hasText: title });
    await expect(node.locator('summary')).toContainText(translate('lesson.brief'));
    await expect(page.locator('.mastery-node').filter({ hasText: 'منطق و استدلال ریاضی' }).locator('summary'))
      .not.toContainText(translate('lesson.brief'));
    await node.locator('summary').click();
    await node.getByRole('link', { name: translate('lesson.brief'), exact: true }).click();

    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    const card = page.locator(`#formula-${formula.id}`);
    await expect(card.locator('.lesson-equation bdi[dir="ltr"]')).toHaveText(faNum(formula.expression));
    await card.getByRole('button', { name: translate('lesson.testMe') }).click();
    await expect(card.locator('.lesson-equation bdi[dir="ltr"]')).toHaveText(faNum(formula.clozeExpression));
    await expect(card.locator('.lesson-options button')).toHaveCount(4);
    await card.getByRole('button', { name: faNum(formula.distractors[0].text), exact: true }).click();
    await expect(card.getByRole('status')).toContainText(translate('lesson.rightAnswer'));
    await expect(card.locator('.lesson-wrong-options dd')).toHaveText(formula.distractors.map(({ whyWrong }) => faNum(briefText(whyWrong, lang))));
    await expect(card.locator('.lesson-wrong-options .is-wrong-selected')).toContainText(translate('lesson.yourChoice'));
    await card.getByRole('button', { name: translate('lesson.tryAgain') }).click();
    await card.getByRole('button', { name: faNum(formula.answer), exact: true }).click();
    await expect(card.getByRole('status')).toContainText(translate('lesson.correct'));

    const comparison = page.locator('.lesson-pair').first();
    await expect(comparison.locator('.lesson-pair-columns li')).toHaveCount(4);
    await comparison.getByRole('button', { name: translate('lesson.whichOne') }).click();
    await expect(comparison.locator('.lesson-quiz-statement')).toHaveText(briefText(pair.quizItems[0].statement, lang));
    await comparison.locator('.lesson-options button').nth(1).click();
    await expect(comparison.getByRole('status')).toContainText(briefText(pair.quizItems[0].reason, lang));
    await comparison.getByRole('button', { name: translate('lesson.next') }).click();
    await expect(comparison.locator('.lesson-quiz-statement')).toHaveText(briefText(pair.quizItems[1].statement, lang));
    await fits();

    const star = card.getByRole('button', { name: translate('lesson.starLabel', { formula: briefText(formula.title, lang) }) });
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await card.getByRole('link', { name: translate('lesson.openBooklet') }).click();
    const saved = page.getByRole('region', { name: translate('lesson.savedFormulas') });
    await expect(saved.locator('.lesson-equation bdi[dir="ltr"]')).toHaveText(faNum(formula.expression));
    await page.reload();
    await expect(saved).toBeVisible();
    await fits();
    await page.emulateMedia({ media: 'print' });
    await expect(saved).toBeVisible();
    await expect(saved.locator('a')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await saved.getByRole('link').click();
    await expect(card).toBeFocused();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await page.goto('/#/survival');
    await expect(page.getByRole('heading', { name: translate('survival.stubborn') })).toBeVisible();
    await expect(saved).toHaveCount(0);

    await page.goto('/#/lesson/unavailable');
    await expect(page).toHaveURL(/#\/cheat-sheets$/);
    await expect(page.getByRole('link').filter({ hasText: title }).last())
      .toHaveAttribute('href', `#/lesson/${lesson.nodeId}`);
    await fits();
    expect(errors).toEqual([]);
  });
}

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`offline curriculum filters at 320px lead to the selected lesson in ${lang}`, async ({ page, context }) => {
    await page.addInitScript(language => {
      localStorage.setItem('kankor-lang', language);
      localStorage.setItem('kankor-theme', language === 'fa-AF' ? 'light' : 'blackout');
    }, lang);
    await page.goto('/#/mastery-map');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    const subjects = page.locator('.mastery-toggle');
    const nodes = page.locator('.mastery-node');
    const title = lang === 'ps-AF' ? lesson.titlePs! : nodeTitle;
    const search = page.getByRole('searchbox');
    const status = page.getByLabel(t('mastery.filterStatus', undefined, lang), { exact: true });
    await expect(subjects).toHaveCount(new Set(curriculum.nodes.map(node => node.subject)).size);
    await expect(subjects.first()).toBeInViewport({ ratio: 0.99 });
    await expect(nodes).toHaveCount(0);
    await expect(page.locator('.mastery-packs')).toHaveAttribute('href', '#/settings#packs');
    const subject = subjects.filter({ hasText: subjectLabel(lessonNode.subject, lang) });
    await search.fill('تاريخ');
    await expect(subjects.first()).toContainText(subjectLabel('تاریخ', lang));
    await expect(subjects.first()).toHaveAttribute('aria-expanded', 'true');
    await search.clear();
    await subject.tap();
    await page.getByLabel(t('common.grade', undefined, lang), { exact: true }).selectOption(String(lessonNode.grade));
    await expect(subject).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.mastery-grade')).toHaveCount(1);
    await search.fill(title);
    await status.selectOption('unstarted');
    await expect(nodes).toHaveCount(1);
    await expect(nodes.locator('summary')).toContainText(title);
    await status.selectOption('mastered');
    await expect(page.locator('.mastery-results')).toContainText(t('mastery.noMatches', undefined, lang));
    await page.locator('.mastery-results button').tap();
    await expect(search).toHaveValue('');
    await expect(status).toHaveValue('');
    await status.selectOption('no_content');
    const first = subjects.first();
    if (await first.getAttribute('aria-expanded') === 'false') await first.tap();
    await nodes.first().locator('summary').tap();
    await expect(nodes.first().locator('a[href="#/settings#packs"]')).toBeVisible();
    await expect(nodes.first().getByRole('button')).toHaveCount(0);
    await page.locator('.mastery-results button').tap();
    await search.fill(title);
    await expect(nodes.locator('summary')).toBeInViewport({ ratio: 0.99 });
    await nodes.locator('summary').tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await nodes.getByRole('button', { name: t('mastery.practiceNode', undefined, lang) }).tap();
    await expect(page.locator('.question-stem')).toBeVisible();
    await expect(page.locator('.study-bar')).toBeVisible();
    await expect(page.locator('.app-header')).toHaveCount(0);
    const bank = JSON.parse(readFileSync(new URL('../src/data/bank/questions.json', import.meta.url), 'utf8'));
    const stems = bank.questions.filter((q: Question) => q.curriculum_node_id === lesson.nodeId && q.verified)
      .map((q: Question) => q.question);
    expect(stems).toContain(await page.locator('.question-stem').textContent());
  });
}
