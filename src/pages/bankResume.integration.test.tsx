// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import { getCurriculumByGrade } from '../data/curriculum';
import { getCorrectIndex, type Question } from '../data/schema';
import { db } from '../db/db';
import { readPracticeDraftStatus } from '../db/practiceDraft';
import { seedBankIfNeeded } from '../db/seed';
import { readStudyActivity } from '../db/studyActivity';
import { t } from '../lib/i18n';
import { HARDWARE_BACK_EVENT } from '../platform/native';

const base = ALL_QUESTIONS.find(({ verified }) => verified)!;
const node = getCurriculumByGrade('تاریخ', 11)[0];
const rows: Question[] = ['a', 'b', 'c'].map((suffix) => ({
  ...base, id: `resume-${suffix}`, question: `متن سؤال آزمایشی ${suffix}`,
  source_type: 'bank', subject: node.subject, topic: node.title, curriculum_node_id: node.id, chapter_ref: 'درس آزمایشی',
}));
const scope = new URLSearchParams({ grade: '11', subject: node.subject, topic: node.title });
const autoPath = `/bank?${scope}&practice=1&count=3`;
const done = (selector: string) => host.querySelector<HTMLElement>(selector);
const qStem = () => done('.study-question .question-stem')?.textContent;
const currentOption = (index: number) => host.querySelectorAll<HTMLButtonElement>('.study-question .option')[index];
let host: HTMLDivElement;
let root: Root;

function RouteProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return <div data-path={pathname + search}><button type="button" onClick={() => navigate('/bank')}>Bank route</button></div>;
}

async function show(path: string) {
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/', path]} initialIndex={1}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <RouteProbe /><App />
    </MemoryRouter>,
  ));
}

async function ready(check: () => void | Promise<void>) {
  const deadline = performance.now() + 2000;
  for (;;) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    try { await check(); return; }
    catch (error) { if (performance.now() >= deadline) throw error; }
  }
}

async function click(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  await act(async () => element!.click());
}

async function clickButton(label: string, scope: ParentNode = host) {
  const button = [...scope.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  await click(button);
}

// Reading IndexedDB can also flush the components' live subscriptions.
async function read<T>(query: () => Promise<T>): Promise<T> {
  let result!: T;
  await act(async () => { result = await query(); });
  return result;
}

async function draft() {
  const saved = await read(readPracticeDraftStatus);
  if (saved.status !== 'ready') throw new Error('Expected the Bank draft to be ready');
  return saved.draft;
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('kankor-onboarding-complete', '1');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await db.open();
  await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.history.replaceState(null, '');
  localStorage.clear();
  vi.unstubAllGlobals();
  await db.delete();
});

it('resumes the original auto launch and restores the current question, answer, flags, hint and marks', async () => {
  await show(autoPath);
  await ready(() => expect(qStem()).toBeDefined());
  const original = await draft();
  const questionAt = (position: number) => rows.find(({ id }) => id === original.questionIds[position])!;
  const first = questionAt(0);
  const second = questionAt(1);
  const wrong = (getCorrectIndex(first) + 1) % first.options.length;
  expect(qStem()).toBe(first.question);
  expect(done('[data-path]')?.dataset.path).toBe('/bank?resume=1');

  await click(done('.flag-button'));
  await click(currentOption(wrong));
  await ready(() => expect(done('.option-wrong')).not.toBeNull());
  await clickButton(t('runner.next'));
  await click(done('.hint-ladder button'));
  await click(done('.option-strike'));
  await click(done('.question-guess input'));
  await ready(async () => expect(await draft()).toMatchObject({
    position: 1, flagged: [first.id], hints: [[second.id, 1]], guessed: [second.id],
    eliminated: [[second.id, [0]]], answers: [[first.id, wrong]],
  }));

  // An old auto-practice bookmark can still point at the launch route before the URL was replaced.
  await show(autoPath);
  await ready(() => expect(qStem()).toBe(second.question));
  expect(await draft()).toMatchObject({ questionIds: original.questionIds, sessionId: original.sessionId, context: original.context });
  expect(done('.hint-evidence')).not.toBeNull();
  expect(done('.option-strike')?.getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector<HTMLInputElement>('.question-guess input')?.checked).toBe(true);

  // Exercise the same Back event used by the Capacitor bridge.
  window.history.replaceState({ idx: 1 }, '');
  await act(async () => window.dispatchEvent(new Event(HARDWARE_BACK_EVENT)));
  await ready(() => expect(done('[data-path]')?.dataset.path).toBe('/'));
  await clickButton('Bank route');
  await ready(() => expect(done('a[href="/bank?resume=1"]')?.textContent).toBe(t('bank.resumePractice')));
  await click(done('a[href="/bank?resume=1"]'));
  await ready(() => expect(qStem()).toBe(second.question));
  await clickButton(t('runner.previous'));
  expect(qStem()).toBe(first.question);
  expect(done('.flag-button')?.getAttribute('aria-pressed')).toBe('true');
  expect(currentOption(wrong).classList.contains('option-wrong')).toBe(true);
  expect(await read(() => db.answers.count())).toBe(1);
  expect(await read(readStudyActivity)).toMatchObject([{ count: 1 }]);

  await clickButton(t('bank.endPractice'));
  await ready(() => expect(done('.practice-result')).not.toBeNull());
  expect(await read(readPracticeDraftStatus)).toMatchObject({ status: 'missing' });
  await clickButton(t('practice.back'));
  await ready(() => expect(done('.bank-results')).not.toBeNull());
  expect(done('[data-path]')?.dataset.path).toContain('grade=11');
  expect(done('[data-path]')?.dataset.path).not.toContain('practice=1');
  await show('/bank?resume=1');
  await ready(() => expect(host.textContent).toContain(t('bank.practiceDraftMissing')));
  expect(qStem()).toBeUndefined();
});

it('saves from the header before the first answer and keeps finish separate', async () => {
  await show(autoPath);
  await ready(() => expect(qStem()).toBeDefined());
  const original = await draft();
  expect(done('.study-bar')?.textContent).not.toContain(t('bank.endPractice'));
  expect(done('.practice-end button')?.textContent).toBe(t('bank.endPractice'));
  await click(done('.flag-button'));
  await clickButton(t('practice.saveExit'), done('.study-bar')!);
  await ready(() => expect(done('[data-path]')?.dataset.path).toBe('/'));
  expect(await draft()).toMatchObject({
    sessionId: original.sessionId, position: 0, answers: [], flagged: [original.questionIds[0]],
  });
  await show('/bank?resume=1');
  await ready(() => expect(done('.flag-button')?.getAttribute('aria-pressed')).toBe('true'));
  expect(await read(() => db.answers.count())).toBe(0);
});

it('keeps practice open on a failed pause and retries without counting an answer twice', async () => {
  await show(autoPath);
  await ready(() => expect(qStem()).toBeDefined());
  await click(currentOption(getCorrectIndex(base)));
  await ready(() => expect(done('.option-correct')).not.toBeNull());
  const original = await draft();
  const put = vi.spyOn(db.meta, 'put').mockRejectedValueOnce(new Error('Write failed'));
  try {
    await clickButton(t('practice.saveExit'), done('.study-bar')!);
    await ready(() => expect(host.textContent).toContain(t('bank.practiceDraftSaveError')));
  } finally {
    put.mockRestore();
  }
  expect(done('.option-correct')).not.toBeNull();
  expect(await draft()).toEqual(original);
  await clickButton(t('practice.saveExit'), done('.study-bar')!);
  await ready(() => expect(done('[data-path]')?.dataset.path).toBe('/'));
  expect((await draft()).answers).toEqual(original.answers);
  expect(await read(readStudyActivity)).toMatchObject([{ count: 1 }]);
});

it('asks before replacing a draft that contains answers', async () => {
  await show(autoPath);
  await ready(() => expect(qStem()).toBeDefined());
  await click(currentOption(getCorrectIndex(base)));
  await ready(() => expect(done('.option-correct')).not.toBeNull());
  const original = await draft();
  await clickButton('Bank route');
  await ready(() => expect(done('a[href="/bank?view=all"]')).not.toBeNull());
  await click(done('a[href="/bank?view=all"]'));
  await ready(() => expect(done('button.bank-row')).not.toBeNull());

  await click(done('button.bank-row'));
  await ready(() => expect(done('[role="alertdialog"] h2')?.textContent).toBe(t('bank.replaceDraft')));
  await clickButton(t('common.cancel'), done('[role="alertdialog"]')!);
  await ready(() => expect(done('[role="alertdialog"]')).toBeNull());
  expect((await draft()).sessionId).toBe(original.sessionId);

  await click(done('button.bank-row'));
  await ready(() => expect(done('[role="alertdialog"]')).not.toBeNull());
  await clickButton(t('bank.startPractice'), done('[role="alertdialog"]')!);
  await ready(() => expect(qStem()).toBeDefined());
  expect((await draft()).sessionId).not.toBe(original.sessionId);
  expect(await read(() => db.answers.count())).toBe(1);
});
