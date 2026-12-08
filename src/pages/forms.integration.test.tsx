// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import type { QuestionPackMeta } from '../data/packSchema';
import { getCorrectIndex, type Question } from '../data/schema';
import { exportProgressBackup, validateBackupPayload } from '../db/backup';
import { db } from '../db/db';
import { getActiveExam } from '../db/examSession';
import { installQuestionPack } from '../db/packs';
import { seedBankIfNeeded } from '../db/seed';
import { setLang, t } from '../lib/i18n';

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
  const deadline = Date.now() + 2000;
  for (;;) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
    }
  }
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
    expect(firstCard.querySelector('[role="group"]')?.textContent).toContain('· ۲');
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
    await ready(() => expect(host.querySelector('.form-report-title')?.textContent).toBe(kabulForm.form_title));
    expect(validateBackupPayload(await exportProgressBackup()).data.attempts[0].blueprint).toEqual(exam?.blueprint);
  });

  it('opens form-scoped Bank practice and shows both explanations for a wrong choice', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await installForms([first, herat]);
    await show('/forms');
    await ready(() => expect(host.querySelectorAll('.form-card')).toHaveLength(2));
    await act(async () => host.querySelector<HTMLAnchorElement>('.form-card a')!.click());
    await ready(() => expect(host.querySelectorAll('.bank-results li')).toHaveLength(1));
    expect(host.querySelector('.bank-stem')?.textContent).toBe(first.question);
    await act(async () => button(t('bank.startPractice')).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(first.question));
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
    await show('/bank');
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
