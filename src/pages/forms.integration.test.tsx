// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import { getCurriculumByGrade } from '../data/curriculum';
import type { QuestionPackMeta } from '../data/packSchema';
import { getCorrectIndex, type Question } from '../data/schema';
import { exportProgressBackup, validateBackupPayload } from '../db/backup';
import { db } from '../db/db';
import { getActiveExam, startExam } from '../db/examSession';
import { installQuestionPack } from '../db/packs';
import { getPracticeRecalls, PRACTICE_RECALL_DELAY } from '../db/practiceRecall';
import { enqueueManualReview } from '../db/reviewQueue';
import { seedBankIfNeeded } from '../db/seed';
import { setLang, t } from '../lib/i18n';
import { applyFontSize, getFontSize } from '../lib/settings';

const base = ALL_QUESTIONS.find((question) => question.verified)!;
const kabulForm = {
  source_type: 'kankor_form', form_id: 'test-1403-kabul', form_title: 'دفترچهٔ آزمایشی کابل',
  exam_year: 1403, exam_province: 'کابل', exam_round: 'دور اول',
} as const;
const first: Question = { ...base, ...kabulForm, id: 'test-z-first', form_question_number: 3, question: 'متن سؤال اول فورم آزمایشی' };
const second: Question = { ...base, ...kabulForm, id: 'test-a-second', form_question_number: 18, question: 'متن سؤال دوم فورم آزمایشی' };
const herat: Question = {
  ...first, id: 'test-herat', form_id: 'test-1402-herat', form_title: 'دفترچهٔ آزمایشی هرات',
  exam_year: 1402, exam_province: 'هرات', exam_round: 'دور دوم',
};

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setLang('fa-AF');
  await db.open();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  await db.delete();
});

async function show(path: string) {
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>,
  ));
}

async function ready(check: () => void) {
  const deadline = performance.now() + 2000;
  for (;;) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    try {
      check();
      return;
    } catch (error) {
      if (performance.now() >= deadline) throw error;
    }
  }
}

async function key(value: string, target: EventTarget = window) {
  await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })));
}

function button(label: string, scope: ParentNode = host): HTMLButtonElement {
  const found = [...scope.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
  if (!found) throw new Error(`Button missing: ${label}`);
  return found;
}

async function choose(index: number, value: string) {
  const select = host.querySelectorAll('select')[index];
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function installForms(rows: Question[]) {
  const meta: QuestionPackMeta = {
    id: 'form-test-001', subject: base.subject, titleDari: 'آزمایش', titlePashto: 'ازموینه',
    version: 1, questionCount: rows.length, verifiedCount: rows.filter(({ verified }) => verified).length,
    sizeBytes: 100, bundled: false, shardIndex: 1, url: 'packs/form-test-001.json',
  };
  await act(async () => { await installQuestionPack(meta, rows, { env: 'dev' }); });
}

describe('installed form routes', () => {
  it.each(['fa-AF', 'ps-AF'] as const)('shows an honest empty state and working destinations in %s', async (lang) => {
    setLang(lang);
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/forms');
    await ready(() => expect(host.querySelector('.forms-empty h2')?.textContent).toBe(t('forms.emptyTitle')));
    expect(host.querySelector('main a[href="/settings#packs"]')?.textContent).toBe(t('packs.title'));
    expect(host.querySelector('main a[href="/bank"]')?.textContent).toBe(t('bank.title'));
    expect(host.querySelector('nav a[href="/forms"]')?.textContent).toContain(t('forms.title'));
    expect(host.querySelectorAll('.form-card')).toHaveLength(0);
  });

  it('updates live on installation, filters year and province, and launches an ordered, titled exam', async () => {
    await show('/forms');
    await ready(() => expect(host.querySelector('.forms-empty')).not.toBeNull());
    await installForms([second, herat, first, { ...first, id: 'test-draft', verified: false, form_question_number: 1 }]);
    await ready(() => expect(host.querySelectorAll('.form-card')).toHaveLength(2));
    const cards = () => [...host.querySelectorAll('.form-card h2')].map((item) => item.textContent);
    expect(cards()).toEqual([kabulForm.form_title, herat.form_title]);
    const firstCard = host.querySelector('.form-card')!;
    expect(firstCard.textContent).toContain('۱۴۰۳');
    expect(firstCard.textContent).toContain('کابل');
    expect(firstCard.textContent).toContain(t('forms.verifiedCount', { count: '۲' }));
    expect(firstCard.querySelector('.quiet-meta')?.textContent).toContain('۲ دقیقه، ۱۵ ثانیه');
    await choose(0, '1402');
    expect(cards()).toEqual([herat.form_title]);
    await choose(1, 'کابل');
    expect(host.textContent).toContain(t('forms.noMatches'));
    await choose(0, '');
    expect(cards()).toEqual([kabulForm.form_title]);

    await act(async () => button(t('forms.startTimed')).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(first.question));
    expect(host.querySelector('main h1')?.textContent).toBe(kabulForm.form_title);
    const exam = await getActiveExam();
    expect(exam?.questionIds).toEqual([first.id, second.id]);
    expect(exam?.blueprint).toEqual({
      mode: 'form', form: { id: kabulForm.form_id, title: kabulForm.form_title },
      counts: { [base.subject]: 2 }, durationSec: 135,
    });
    expect(validateBackupPayload(await exportProgressBackup()).data.activeExam[0].blueprint).toEqual(exam?.blueprint);
    await act(async () => button(t('runner.next')).click());
    expect(host.querySelector('.question-stem')?.textContent).toBe(second.question);
    await act(async () => button(t('runner.submit')).click());
    const sheet = host.querySelector('dialog[open][role="alertdialog"]')!;
    expect(sheet.textContent).toContain(t('runner.submitUnanswered', { count: '۲' }));
    await key('1', sheet);
    expect(host.querySelector('.option-selected')).toBeNull();
    await act(async () => button(t('runner.confirmSubmit'), sheet).click());
    await ready(() => expect(host.querySelector('.form-report-title')?.textContent).toBe(kabulForm.form_title));
    expect(validateBackupPayload(await exportProgressBackup()).data.attempts[0].blueprint).toEqual(exam?.blueprint);
  });

  it('opens form-scoped Bank practice and shows both explanations for a wrong choice', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await installForms([first, herat]);
    await show('/forms');
    await ready(() => expect(host.querySelectorAll('.form-card')).toHaveLength(2));
    await act(async () => host.querySelector<HTMLAnchorElement>('.form-card a')!.click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(first.question));
    expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۱');
    const wrong = (getCorrectIndex(first) + 1) % 4;
    await act(async () => host.querySelectorAll<HTMLButtonElement>('button.option')[wrong].click());
    expect(host.querySelector('.explanation-callout')?.textContent).toContain(first.explanation);
    expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(first.options[wrong].why_wrong);
  });
});

describe('Bank sources', () => {
  it('updates counts and form badges and resets the page on source changes', async () => {
    const bank = Array.from({ length: 22 }, (_, index) => ({ ...base, id: `bank-${String(index).padStart(2, '0')}` }));
    await seedBankIfNeeded(db, bank, BANK_VERSION, 'prod');
    await installForms([first, second]);
    await show('/bank?view=all');
    const group = host.querySelector('.bank-source-filter')!;
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۴' })));
    await act(async () => button(t('bank.nextPage', { count: '۴' })).click());
    await ready(() => expect(host.querySelectorAll('.bank-results li')).toHaveLength(4));
    expect(host.querySelectorAll('.form-badge')).toHaveLength(2);

    await act(async () => button(t('bank.title'), group).click());
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۲' })));
    expect(host.querySelectorAll('.bank-results li')).toHaveLength(20);
    expect(host.querySelectorAll('.form-badge')).toHaveLength(0);
    await act(async () => button(t('forms.title'), group).click());
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲' })));
    expect(host.querySelectorAll('.form-badge')).toHaveLength(2);
    expect(host.querySelector('.form-badge')?.textContent).toBe(kabulForm.form_title);
    await act(async () => button(t('common.all'), group).click());
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۴' })));
    expect(button(t('common.all'), group).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Bank grade browsing', () => {
  const grade10 = getCurriculumByGrade('تاریخ', 10)[0];
  const grade11 = getCurriculumByGrade('تاریخ', 11)[0];
  const history10: Question = {
    ...base, id: 'history-10', subject: grade10.subject, curriculum_node_id: grade10.id, topic: grade10.title,
    question: 'سؤال آزمایشی تاریخ صنف دهم', source_type: 'bank',
  };
  const history11: Question = {
    ...history10, id: 'history-11', curriculum_node_id: grade11.id, topic: grade11.title,
    question: 'سؤال آزمایشی تاریخ صنف یازدهم',
  };

  it('shows installed counts by grade and starts practice only within the chosen grade and subject', async () => {
    await seedBankIfNeeded(db, [history10, history11], BANK_VERSION, 'prod');
    await show('/bank');
    expect(host.querySelectorAll('.bank-grade-tile')).toHaveLength(3);
    await act(async () => host.querySelector<HTMLAnchorElement>('.bank-grade-tile[href="/bank?grade=11"]')!.click());
    await ready(() => expect(host.querySelector('.bank-subject-link strong')?.textContent).toBe('تاریخ'));
    const history = host.querySelector<HTMLAnchorElement>('.bank-subject-link')!;
    expect(history.textContent).toContain(t('packs.count', { count: '۱' }));
    await act(async () => history.click());
    await ready(() => expect(host.querySelector('.bank-results')?.textContent).toContain(history11.question));
    expect(host.querySelector('.bank-results')?.textContent).not.toContain(history10.question);
    expect(host.querySelector('main h1')?.textContent).toBe('تاریخ · صنف ۱۱');
    await act(async () => button(t('bank.startScopedPractice', { subject: 'تاریخ', grade: 'صنف ۱۱' })).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(history11.question));
    expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۱');
  });

  it('installs an available History pack from its tile and refreshes the selected grade count', async () => {
    const pack: QuestionPackMeta = {
      id: 'history-001', subject: 'تاریخ', titleDari: 'تاریخ', titlePashto: 'تاریخ',
      version: 1, questionCount: 2, verifiedCount: 2, sizeBytes: 100, bundled: false,
      url: 'packs/history-001.json',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/manifest.json')
        ? { schemaVersion: 1, generatedAt: '2026-12-09T00:00:00.000Z', packs: [pack] }
        : [history10, history11],
    })));
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/bank?grade=11');
    const label = t('bank.installSubjectPack', { subject: 'تاریخ' });
    await ready(() => expect(button(label).disabled).toBe(false));
    await act(async () => button(label).click());
    await ready(() => {
      const history = [...host.querySelectorAll('.bank-subject-link')].find((tile) => tile.querySelector('strong')?.textContent === 'تاریخ');
      expect(history?.textContent).toContain(t('packs.count', { count: '۱' }));
    });
    await ready(() => expect(host.textContent).not.toContain(label));
  });
});

describe('practice results and follow-up', () => {
  const grade11 = getCurriculumByGrade('تاریخ', 11)[0];
  const grade10 = getCurriculumByGrade('تاریخ', 10)[0];
  const firstLesson = 'درس اول: آغاز';
  const secondLesson = 'درس دوم: گسترش';
  const scopedPath = `/bank?${new URLSearchParams({ grade: '11', subject: 'تاریخ' })}`;

  function history(id: string, lesson: string, node = grade11): Question {
    return { ...base, id, question: `سؤال ${id}`, subject: node.subject, topic: node.title,
      curriculum_node_id: node.id, chapter_ref: lesson, source_type: 'bank' };
  }

  async function pick(question: Question, correct: boolean) {
    const key = getCorrectIndex(question);
    const choices = host.querySelectorAll<HTMLButtonElement>('.study-question .option');
    await act(async () => choices[correct ? key : (key + 1) % choices.length].click());
  }

  it('identifies lesson strengths and gaps and compares the same questions in a retest', async () => {
    const wrong = history('practice-gap', firstLesson);
    const rows = [wrong, history('practice-good-a', secondLesson), history('practice-good-b', secondLesson)];
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    await show(scopedPath);
    const start = t('bank.startScopedPractice', { subject: 'تاریخ', grade: 'صنف ۱۱' });
    await ready(() => expect(button(start)).toBeDefined());
    await act(async () => button(start).click());

    for (let i = 0; i < rows.length; i++) {
      await ready(() => expect(host.querySelector('.study-question .question-stem')).not.toBeNull());
      const current = rows.find((question) => question.question === host.querySelector('.question-stem')?.textContent)!;
      await pick(current, current !== wrong);
      await act(async () => button(t(i === rows.length - 1 ? 'bank.finish' : 'runner.next')).click());
    }

    await ready(() => expect(host.querySelector('.practice-result h1')?.textContent).toBe(t('practice.result')));
    expect(host.querySelector('.practice-score-number strong')?.textContent).toBe('۶۷٪');
    expect(host.querySelector('.practice-insights [data-kind="correct"]')?.textContent).toContain(secondLesson);
    expect(host.querySelector('.practice-next')?.textContent).toContain(firstLesson);
    const missedRow = host.querySelector<HTMLButtonElement>('.practice-answer')!;
    await act(async () => missedRow.click());
    expect(host.querySelector('.practice-review-question .is-wrong-selected')).not.toBeNull();
    expect(host.querySelector('.practice-review-question .explanation-callout')).not.toBeNull();

    await act(async () => button(t('practice.retry', { count: '۱' })).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(wrong.question));
    await pick(wrong, true);
    await act(async () => button(t('bank.finish')).click());
    expect(host.querySelector('.practice-comparison p')?.textContent).toBe(t('practice.comparisonDetail', {
      total: '۱', before: '۰', after: '۱',
    }));
  });

  it('offers unfinished questions after early exit without scoring them as wrong', async () => {
    const rows = [history('practice-first', firstLesson), history('practice-other', secondLesson)];
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    await show('/bank?practice=1');
    await ready(() => expect(host.querySelector('.question-stem')).not.toBeNull());
    const current = rows.find((question) => question.question === host.querySelector('.question-stem')?.textContent)!;
    await pick(current, true);
    await act(async () => button(t('bank.endPractice')).click());
    expect(host.querySelector('.practice-score-number strong')?.textContent).toBe('۱۰۰٪');
    expect(host.querySelector('.practice-counts [data-kind="wrong"] dd')?.textContent).toBe('۰');
    expect(host.querySelector('.practice-counts [data-kind="unanswered"] dd')?.textContent).toBe('۱');
    await act(async () => button(t('practice.resume', { count: '۱' })).click());
    expect(host.querySelector('.question-stem')?.textContent).toBe(rows.find((question) => question !== current)?.question);
  });

  it('revisits a flagged correct answer and then uses fresh questions from the same grade and lesson', async () => {
    const original = history('practice-original', firstLesson);
    const fresh = history('practice-fresh', firstLesson);
    const distractors = [history('practice-other-lesson', secondLesson), history('practice-other-grade', firstLesson, grade10)];
    await seedBankIfNeeded(db, [original, fresh, ...distractors], BANK_VERSION, 'prod');
    await show(scopedPath);
    await ready(() => expect(host.querySelector('.bank-results')?.textContent).toContain(original.question));
    await act(async () => {
      [...host.querySelectorAll<HTMLButtonElement>('.bank-row')].find((row) => row.textContent?.includes(original.question))!.click();
    });
    await act(async () => host.querySelector<HTMLButtonElement>('.flag-button')!.click());
    await pick(original, true);
    await act(async () => button(t('bank.finish')).click());
    await act(async () => button(t('practice.revisit', { count: '۱' })).click());
    expect(host.querySelector('.question-stem')?.textContent).toBe(original.question);
    await pick(original, true);
    await act(async () => button(t('bank.finish')).click());
    await act(async () => button(t('practice.fresh')).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(fresh.question));
    expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۱');
  });

  it('schedules a two-day recall from the report, resumes it from Home and shows its result', async () => {
    let now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const original = history('recall-original', firstLesson);
      const fresh = [1, 2, 3].map((n) => history(`recall-fresh-${n}`, firstLesson));
      await seedBankIfNeeded(db, [original, ...fresh, history('recall-other', secondLesson)], BANK_VERSION, 'prod');
      await show(scopedPath);
      await ready(() => expect(host.querySelector('.bank-results')?.textContent).toContain(original.question));
      await act(async () => {
        [...host.querySelectorAll<HTMLButtonElement>('.bank-row')].find((row) => row.textContent?.includes(original.question))!.click();
      });
      await pick(original, false);
      await act(async () => button(t('bank.finish')).click());
      await act(async () => button(t('recall.schedule')).click());
      await ready(() => expect(host.querySelector('.practice-recall [role="status"]')?.textContent).toContain('مرور ثبت شد'));
      const [task] = await getPracticeRecalls();
      expect(task.dueAt).toBe(now + PRACTICE_RECALL_DELAY);

      await act(async () => host.querySelector<HTMLAnchorElement>('.brand')!.click());
      await ready(() => expect(host.querySelector('.practice-recall li')?.textContent).toContain(firstLesson));
      expect(host.querySelector('.practice-recall a')).toBeNull();
      now = task.dueAt;
      await act(async () => window.dispatchEvent(new Event('focus')));
      await ready(() => expect(host.querySelector('.practice-recall a')?.textContent).toBe(t('recall.start')));

      const openRecall = async () => {
        await act(async () => host.querySelector<HTMLAnchorElement>('.practice-recall a')!.click());
        await ready(() => expect(host.querySelector('.question-stem')).not.toBeNull());
      };
      const currentQuestion = () => fresh.find((question) => question.question === host.querySelector('.question-stem')?.textContent)!;
      await openRecall();
      const firstFresh = currentQuestion();
      await pick(firstFresh, true);
      await ready(() => expect(host.querySelector('.explanation-callout')).not.toBeNull());
      await act(async () => button(t('recall.finishLater')).click());
      await ready(() => expect(host.querySelector('.practice-recall a')?.textContent).toBe(t('recall.resume')));

      await openRecall();
      expect(host.querySelector('.study-counter')?.textContent).toBe('۲ / ۳');
      expect(currentQuestion()).not.toBe(firstFresh);
      await pick(currentQuestion(), false);
      await ready(() => expect(host.querySelector('.is-wrong-selected')).not.toBeNull());
      await act(async () => button(t('runner.next')).click());
      await pick(currentQuestion(), true);
      await ready(() => expect(host.querySelector('.explanation-callout')).not.toBeNull());
      await act(async () => button(t('bank.finish')).click());
      await ready(() => expect(host.querySelector('.practice-result h1')?.textContent).toBe(t('recall.result')));
      expect(host.querySelector('.practice-score-number strong')?.textContent).toBe('۶۷٪');
      expect(await getPracticeRecalls()).toEqual([]);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('focused study surfaces', () => {
  function primary() {
    return host.querySelector<HTMLAnchorElement>('.home-study-primary');
  }

  it('groups the one-tap action, three stats and five described shortcuts on Home', async () => {
    await show('/');
    await ready(() => expect(primary()?.textContent).toBe(t('home.startStudying')));
    const home = host.querySelector('.home-study')!;
    expect(home.children).toHaveLength(3);
    expect(home.querySelector('section h1')?.textContent).toBe(t('app.brand'));
    expect(home.querySelectorAll('dl.inset-group dd')).toHaveLength(3);
    expect([...home.querySelectorAll('nav .inset-row')].map(link => link.getAttribute('href')))
      .toEqual(['/bank', '/forms', '/exam', '/planner', '/stats']);
    expect(home.querySelectorAll('nav .quiet-meta')).toHaveLength(5);
  });

  it('keeps the correct explanation and a chosen-answer fallback for legacy options', async () => {
    const legacy = { ...base, options: base.options.map(({ why_wrong, ...option }) => option) };
    await seedBankIfNeeded(db, [legacy], BANK_VERSION, 'prod');
    await show('/');
    await ready(() => expect(primary()).not.toBeNull());
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelectorAll('.option')).toHaveLength(4));
    const wrong = (getCorrectIndex(base) + 1) % 4;
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.option')[wrong].click());
    expect(host.querySelector('.explanation-callout')?.textContent).toContain(base.explanation);
    expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(t('question.noWrongReason'));
    expect(host.querySelector('.disclosure-button')).toBeNull();
  });

  it('starts the first question with one tap and keeps the chosen wrong reason separate from the disclosure', async () => {
    const correct = getCorrectIndex(base);
    const wrong = (correct + 1) % 4;
    const other = (correct + 2) % 4;
    const question = {
      ...base,
      options: base.options.map((option, i) => ({ ...option,
        ...(i === wrong ? { why_wrong: 'دلیل گزینهٔ انتخاب‌شده' } : {}),
        ...(i === other ? { why_wrong: 'دلیل گزینهٔ دیگر' } : {}),
      })),
    };
    await seedBankIfNeeded(db, [question], BANK_VERSION, 'prod');
    await show('/');
    await ready(() => expect(primary()?.textContent).toBe(t('home.startStudying')));
    expect(host.querySelector('.home-study')?.children).toHaveLength(3);
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.question-stem')).not.toBeNull());
    expect(host.querySelector('.bottom-nav')).toBeNull();
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.option')[wrong].click());
    expect(host.querySelector('.explanation-callout')?.textContent).toContain(question.explanation);
    expect(host.querySelector('.is-wrong-selected')?.textContent).toContain('دلیل گزینهٔ انتخاب‌شده');
    const toggle = button(t('question.showOtherReasons'));
    const details = document.getElementById(toggle.getAttribute('aria-controls')!) as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(details.getAttribute('aria-hidden')).toBe('true');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(details.getAttribute('aria-hidden')).toBe('false');
    expect(details.textContent).toContain('دلیل گزینهٔ دیگر');
    expect(details.textContent).not.toContain('دلیل گزینهٔ انتخاب‌شده');
    await act(async () => toggle.click());
    expect(details.getAttribute('aria-hidden')).toBe('true');
  });

  it('starts due review with one tap when there is no timed exam', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await enqueueManualReview(base.id, base.subject);
    await show('/');
    await ready(() => expect(primary()?.textContent).toBe(t('home.startDueReviews', { count: '۱' })));
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.question-view')).not.toBeNull());
    expect(host.querySelector('.bottom-nav')).toBeNull();
  });

  it('resumes the timed exam before due review, and handles RTL keys and neutral choices', async () => {
    await seedBankIfNeeded(db, [base, { ...base, id: 'key-second' }], BANK_VERSION, 'prod');
    await enqueueManualReview(base.id, base.subject);
    await startExam({ mode: 'subject', counts: { [base.subject]: 2 }, durationSec: 180 });
    await show('/');
    await ready(() => expect(primary()?.textContent).toBe(t('home.resumeExam')));
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.study-dock')).not.toBeNull());
    expect(host.querySelector('.bottom-nav')).toBeNull();
    expect(host.querySelector('.app-header')).toBeNull();
    const input = document.createElement('input');
    host.append(input);
    await key('2', input);
    expect(host.querySelector('.option-selected')).toBeNull();
    for (const digit of ['1', '2', '3', '4']) {
      await key(digit);
      expect(host.querySelector(`.option:nth-child(${digit})`)?.className).toContain('option-selected');
    }
    expect(host.querySelector('.option-correct')).toBeNull();
    await key('f');
    expect(button(t('study.flag')).getAttribute('aria-pressed')).toBe('true');
    await key('ArrowLeft');
    expect(host.querySelector('.study-counter')?.textContent).toBe('۲ / ۲');
    await key('ArrowRight');
    expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۲');
    expect(button(t('study.flag')).getAttribute('aria-pressed')).toBe('true');
    await act(async () => button(t('study.pause')).click());
    await act(async () => button(t('runner.leaveExam')).click());
    await ready(() => expect(host.querySelector('.bottom-nav')).not.toBeNull());
    await act(async () => { expect(await getActiveExam()).toBeDefined(); });
    input.remove();
  });

  it('filters a 160-question map, jumps directly, and restores trigger focus on close', async () => {
    const rows = Array.from({ length: 160 }, (_, i) => ({
      ...first, id: `map-${i}`, form_question_number: i + 1, question: `Question ${i + 1}`,
    }));
    await installForms(rows);
    await show('/forms');
    await ready(() => expect(host.querySelector('.form-card')).not.toBeNull());
    await act(async () => button(t('forms.startTimed')).click());
    await ready(() => expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۱۶۰'));
    await key('1');
    await key('f');
    const trigger = button(t('study.map'));
    await act(async () => trigger.click());
    const sheet = host.querySelector('dialog[open]')!;
    const cells = () => sheet.querySelectorAll<HTMLButtonElement>('.q-grid-cell');
    const filters = () => sheet.querySelectorAll<HTMLButtonElement>('.map-filters button');
    expect(cells()).toHaveLength(160);
    expect(cells()[0].getAttribute('aria-label')).toContain(t('study.answered'));
    expect(cells()[0].getAttribute('aria-label')).toContain(t('study.map.flagged'));
    expect(filters()[0].textContent).toContain('۱۶۰');
    expect(filters()[1].textContent).toContain('۱۵۹');
    expect(filters()[2].textContent).toContain('۱');
    await act(async () => filters()[2].click());
    expect(cells()).toHaveLength(1);
    await act(async () => filters()[1].click());
    expect(cells()).toHaveLength(159);
    await act(async () => filters()[0].click());
    expect(cells()).toHaveLength(160);
    await act(async () => filters()[1].click());
    await act(async () => cells()[158].click());
    expect(host.querySelector('dialog')).toBeNull();
    expect(host.querySelector('.question-stem')?.textContent).toBe('Question 160');
    expect(document.activeElement).toBe(trigger);
    await key('m');
    await key('m', host.querySelector('dialog')!);
    expect(host.querySelector('dialog')).toBeNull();
    await key('m');
    const closingSheet = host.querySelector('dialog')!;
    let endSlide!: () => void;
    const finished = new Promise<void>((resolve) => { endSlide = resolve; });
    Object.defineProperty(closingSheet, 'getAnimations', {
      value: () => [{ transitionProperty: 'transform', finished }],
    });
    await key('Escape', closingSheet);
    expect(closingSheet.open).toBe(true);
    expect(closingSheet.hasAttribute('data-closing')).toBe(true);
    await key('Escape', closingSheet);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await act(async () => endSlide());
    expect(host.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('confirmation and first-run preferences', () => {
  it.each(['fa-AF', 'ps-AF'] as const)('cancels the destructive sheet without touching progress in %s', async (lang) => {
    setLang(lang);
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 180 });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No packs')));
    await show('/settings');
    const trigger = button(t('settings.clearProgress'));
    trigger.focus();
    await act(async () => trigger.click());
    const sheet = host.querySelector('dialog[open][role="alertdialog"]')!;
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(sheet.textContent).toContain(t('settings.resetConfirm'));
    expect(button(t('settings.clearProgress'), sheet).classList.contains('btn-destructive')).toBe(true);
    expect(document.activeElement).toBe(button(t('common.cancel'), sheet));
    await key('Escape', sheet);
    expect(host.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect((await getActiveExam())?.attemptId).toBe(active.attemptId);
    await act(async () => trigger.click());
    await act(async () => button(t('common.cancel'), host.querySelector('dialog')!).click());
    expect(host.querySelector('dialog')).toBeNull();
    await act(async () => trigger.click());
    await act(async () => button(t('settings.clearProgress'), host.querySelector('dialog')!).click());
    await ready(() => expect(host.textContent).toContain(t('settings.resetDone')));
    expect(await getActiveExam()).toBeUndefined();
  });

  it('restores a saved reading scale at startup and keeps navigation text unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No packs')));
    localStorage.setItem('kankor-fontsize', 'small');
    applyFontSize(getFontSize());
    try {
      await show('/settings');
      expect(document.documentElement.dataset.fontScale).toBe('sm');
      expect(button(t('settings.small')).getAttribute('aria-pressed')).toBe('true');
      const rootFont = document.documentElement.style.fontSize;
      await act(async () => button(t('settings.large')).click());
      expect(document.documentElement.dataset.fontScale).toBe('lg');
      expect(localStorage.getItem('kankor-fontsize')).toBe('lg');
      document.documentElement.removeAttribute('data-font-scale');
      await act(async () => applyFontSize(getFontSize()));
      expect(document.documentElement.dataset.fontScale).toBe('lg');
      expect(document.documentElement.style.fontSize).toBe(rootFont);
    } finally {
      await act(async () => applyFontSize('md'));
    }
  });

  it.each(['fa-AF', 'ps-AF'] as const)('shows a dash on a fresh Home and a study action on Stats in %s', async (lang) => {
    setLang(lang);
    await show('/');
    await ready(() => expect(host.querySelector('.home-study-primary')).not.toBeNull());
    expect(host.querySelector('.home-study .plain-stats div:last-child dd')?.textContent).toBe('—');
    const stats = host.querySelector<HTMLAnchorElement>('.home-study nav a[href="/stats"]')!;
    await act(async () => stats.click());
    await ready(() => expect(host.textContent).toContain(t('stats.startFirst')));
    expect(host.querySelector('main .plain-stats div:last-child dd')?.textContent).toBe('—');
    expect(host.querySelector('main a[href="/exam"]')?.textContent).toBe(t('common.startExam'));
    expect(host.querySelector('.subject-progress')).toBeNull();
  });
});
