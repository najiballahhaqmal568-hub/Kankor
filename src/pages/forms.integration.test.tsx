// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, Profiler, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { QuarantineDecision, QuarantineDecisionInput, QuarantineTriage } from '../data/factorySchema';
import { ALL_QUESTIONS, BANK_VERSION } from '../data/bank';
import { getCurriculumByGrade } from '../data/curriculum';
import type { QuestionPackMeta } from '../data/packSchema';
import { getCorrectIndex, type Question } from '../data/schema';
import { exportProgressBackup, importProgressBackup, validateBackupPayload } from '../db/backup';
import { getSavedChoices } from '../db/savedChoices';
import { CUTOFFS_1405 } from '../data/cutoffs';
import { shiftDate } from '../logic/planner';
import { recordStudyAnswer } from '../db/studyActivity';
import { db } from '../db/db';
import { getPracticeRecalls, PRACTICE_RECALL_DELAY } from '../db/practiceRecall';
import { saveCommitmentAndPlan } from '../db/planner';
import { finishExam, getActiveExam, startExam } from '../db/examSession';
import { exportInstalledPack, installQuestionPack, removeQuestionPack } from '../db/packs';
import { enqueueManualReview } from '../db/reviewQueue';
import { seedBankIfNeeded } from '../db/seed';
import { examOptionElimination } from '../lib/optionElimination';
import { QUESTION_TIMING_CHECKPOINT_MS } from '../lib/examTiming';
import { applyTheme, getSavedTheme } from '../lib/theme';
import { localStudyDate } from '../lib/dailyGoal';
import { setLang, t } from '../lib/i18n';
import { applyFontSize, getDailyTarget, getFontSize, isOnboardingComplete } from '../lib/settings';
import { sha256 } from '../lib/sha256.mjs';

const commits = vi.hoisted(() => ({ question: 0, map: 0, scratch: 0 }));

vi.mock('../components/QuestionView', async (actual) => {
  const { default: View } = await actual<typeof import('../components/QuestionView')>();
  return { default: (props: ComponentProps<typeof View>) =>
    <Profiler id="question" onRender={() => { commits.question++; }}><View {...props} /></Profiler> };
});

vi.mock('../components/QuestionMap', async (actual) => {
  const { default: Map } = await actual<typeof import('../components/QuestionMap')>();
  return { default: (props: ComponentProps<typeof Map>) =>
    <Profiler id="map" onRender={() => { commits.map++; }}><Map {...props} /></Profiler> };
});

vi.mock('../components/Scratchpad', async (actual) => {
  const module = await actual<typeof import('../components/Scratchpad')>();
  const Pad = module.default;
  return { ...module, default: (props: ComponentProps<typeof Pad>) =>
    <Profiler id="scratch" onRender={() => { commits.scratch++; }}><Pad {...props} /></Profiler> };
});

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
  localStorage.setItem('kankor-onboarding-complete', '1');
  await db.open();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  for (const key of ['kankor-onboarding-complete', 'kankor-daily-target']) {
    localStorage.removeItem(key);
  }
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

async function ready(check: () => void | Promise<void>) {
  const deadline = performance.now() + 2000;
  for (;;) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    try {
      await check();
      return;
    } catch (error) {
      if (performance.now() >= deadline) throw error;
    }
  }
}

async function key(value: string, target: EventTarget = window) {
  await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })));
}

async function choosePracticeAnswer(option: HTMLButtonElement) {
  await act(async () => option.click());
  await ready(() => expect(host.querySelector('.explanation-callout')).not.toBeNull());
}

describe('chapter references that contain answer cues', () => {
  for (const suffix of ['r1-q7', 'r1-q54']) {
    const row = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-' + suffix)!;
    const wrong = row.options.findIndex(option => !option.correct);
    const metadata = () => host.querySelector('.question-metadata')!.textContent;
    function checkUnrevealed() {
      expect(metadata()).not.toContain(row.chapter_ref);
      expect(metadata()).not.toContain(row.topic);
      expect(host.querySelector('.explanations')).toBeNull();
    }
    function checkFeedback() {
      expect(metadata()).toContain(row.chapter_ref);
      expect(host.querySelector('.explanation-callout')?.textContent).toContain(row.explanation);
      expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(row.options[wrong].why_wrong);
    }

    for (const mode of ['bank', 'review']) {
      it(`withholds the chapter through the first hint in ${mode} for ${suffix}`, async () => {
        await seedBankIfNeeded(db, [row], BANK_VERSION, 'prod');
        if (mode === 'review') await enqueueManualReview(row.id, row.subject);
        await show(mode === 'bank' ? '/bank?subject=' + encodeURIComponent(row.subject) : '/review');
        if (mode === 'bank') {
          await ready(() => expect(host.querySelector('.bank-card-meta')).not.toBeNull());
          expect(host.querySelector('.bank-card-meta')!.textContent!.includes(row.topic)).toBe(suffix === 'r1-q7');
          expect(host.querySelector('.bank-card-meta')!.textContent).not.toContain(row.chapter_ref);
          await act(async () => host.querySelector<HTMLButtonElement>('.bank-row')!.click());
        }
        await ready(() => expect(host.querySelector('.hint-ladder button')).not.toBeNull());
        checkUnrevealed();
        await act(async () => host.querySelector<HTMLButtonElement>('.hint-ladder button')!.click());
        expect(host.querySelector('.hint-evidence')!.textContent!.includes(row.topic)).toBe(suffix === 'r1-q7');
        expect(host.querySelector('.hint-evidence')!.textContent).not.toContain(row.chapter_ref);
        await choosePracticeAnswer(host.querySelectorAll<HTMLButtonElement>('.question-view .option')[wrong]);
        checkFeedback();
      });
    }

    it(`keeps ${suffix} hidden after selection until the exam report`, async () => {
      await seedBankIfNeeded(db, [row], BANK_VERSION, 'prod');
      await startExam({ mode: 'subject', counts: { [row.subject]: 1 }, durationSec: 60 });
      await show('/exam/run');
      await ready(() => expect(host.querySelectorAll('.question-view .option')).toHaveLength(4));
      checkUnrevealed();
      await act(async () => host.querySelectorAll<HTMLButtonElement>('.question-view .option')[wrong].click());
      await ready(() => expect(host.querySelector('.option-selected')).not.toBeNull());
      checkUnrevealed();
      await act(async () => button(t('runner.submit')).click());
      await act(async () => button(t('runner.confirmSubmit'), host.querySelector('dialog')!).click());
      await ready(() => expect(host.querySelector('.report-fold')).not.toBeNull());
      await act(async () => button(t('report.reviewQuestions')).click());
      await ready(() => expect(host.querySelector('.report-question-row > button')).not.toBeNull());
      await act(async () => host.querySelector<HTMLButtonElement>('.report-question-row > button')!.click());
      checkFeedback();
    });
  }
});

describe('legacy core calculations', () => {
  for (const suffix of ['q57', 'q58']) {
    const row = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-' + suffix)!;
    const wrong = row.options.findIndex(o => !o.correct);
    function checkFeedback() {
      expect(host.querySelector('.explanation-callout')).not.toBeNull();
      expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(row.options[wrong].why_wrong);
      expect(host.querySelector('.worked-answer strong')).not.toBeNull();
      expect(host.querySelectorAll('.worked li').length).toBeGreaterThanOrEqual(2);
    }

    it('reveals ' + suffix + ' after a wrong Bank answer', async () => {
      await seedBankIfNeeded(db, [row], BANK_VERSION, 'prod');
      await show('/bank?practice=1&count=1');
      await ready(() => expect(host.querySelectorAll('.question-view .option')).toHaveLength(4));
      expect(host.querySelector('.worked')).toBeNull();
      await choosePracticeAnswer(host.querySelectorAll<HTMLButtonElement>('.question-view .option')[wrong]);
      expect(host.querySelector('.explanation-callout')).not.toBeNull();
      expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(row.options[wrong].why_wrong);
      expect(host.querySelector('.worked')).toBeNull();
      await act(async () => button(t('worked.title')).click());
      checkFeedback();
    });

    it('reveals ' + suffix + ' in the finished exam review', async () => {
      await seedBankIfNeeded(db, [row], BANK_VERSION, 'prod');
      const exam = await startExam({ mode: 'subject', counts: { [row.subject]: 1 }, durationSec: 60 });
      await finishExam({ ...exam, answers: { [row.id]: wrong } });
      await show('/report/' + exam.attemptId);
      await ready(() => expect(host.querySelector('.report-fold')).not.toBeNull());
      await act(async () => button(t('report.reviewQuestions')).click());
      await ready(() => expect(host.querySelector('.report-question-row > button')).not.toBeNull());
      await act(async () => host.querySelector<HTMLButtonElement>('.report-question-row > button')!.click());
      checkFeedback();
    });
  }
});

describe('report after an answer-key correction', () => {
  for (const lang of ['fa-AF', 'ps-AF'] as const) {
    for (const selectedIndex of [0, 1]) {
      it(`keeps the historic grade and explains the current key in ${lang}, selection ${selectedIndex}`, async () => {
        setLang(lang);
        const current = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-q64')!;
        const old = { ...current, options: current.options.map((o, i) => ({ ...o, correct: i === 1 })) };
        await seedBankIfNeeded(db, [old], 14, 'prod');
        const active = await startExam({ mode: 'subject', counts: { [old.subject]: 1 }, durationSec: 60 });
        const attempt = await finishExam({ ...active, answers: { [old.id]: selectedIndex } });
        const answers = await db.answers.toArray();
        expect(attempt.score).toBe(selectedIndex === 1 ? 1 : 0);
        await seedBankIfNeeded(db, [current], BANK_VERSION, 'prod');
        await show('/report/' + attempt.id);
        await ready(() => expect(host.querySelector('.report-fold')).not.toBeNull());
        await act(async () => button(t('report.reviewQuestions')).click());
        await ready(() => expect(host.querySelector('.report-question-row > button')).not.toBeNull());
        const row = host.querySelector<HTMLButtonElement>('.report-question-row > button')!;
        expect(row.querySelector('.quiet-meta')?.textContent).toContain(t('report.keyUpdatedLabel'));
        await act(async () => row.click());
        const body = host.querySelector('.report-question-body')!;
        expect(body.querySelector('[role="status"]')?.textContent).toBe(t('report.keyUpdatedNotice'));
        expect(body.querySelector('.option-correct')?.textContent).toContain(current.options[0].text);
        expect(body.querySelector('.explanation-callout')?.textContent).toContain(current.explanation);
        if (selectedIndex === 1) {
          expect(body.querySelector('.is-wrong-selected')?.textContent).toContain(current.options[1].why_wrong);
        } else {
          expect(body.querySelector('.is-wrong-selected')).toBeNull();
        }
        expect(body.querySelector('.mistake-picker')).toBeNull();
        expect(body.querySelector('.verbal-steps')).not.toBeNull();
        await act(async () => {
          expect(await db.attempts.get(attempt.id)).toEqual(attempt);
          expect(await db.answers.toArray()).toEqual(answers);
        });
      });
    }
  }
});

it('starts immediate practice for the precise subject and topic suggested by the weekly radar', async () => {
  const otherTopic = ALL_QUESTIONS.find((question) => question.verified && question.subject === base.subject && question.topic !== base.topic)!;
  await seedBankIfNeeded(db, [base, otherTopic], BANK_VERSION, 'prod');
  let latestId = '';
  for (let i = 0; i < 3; i++) {
    const exam = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
    const correct = getCorrectIndex(base);
    const attempt = await finishExam({
      ...exam, questionIds: [base.id], answers: { [base.id]: i === 0 ? correct : (correct + 1) % base.options.length },
    });
    latestId = attempt.id;
  }
  await show(`/report/${latestId}`);
  const link = () => host.querySelector<HTMLAnchorElement>('.roi-priority a');
  await ready(() => expect(link()).not.toBeNull());
  const target = new URL(link()!.getAttribute('href')!, 'https://example.test');
  expect(Object.fromEntries(target.searchParams)).toEqual({ subject: base.subject, topic: base.topic, practice: '1' });
  await act(async () => link()!.click());
  await ready(() => expect(host.querySelector('.study-question .question-stem')?.textContent).toBe(base.question));
});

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

  it('clears conflicting filters and restores the verified list and count', async () => {
    await installForms([first, herat]);
    await show('/forms');
    await ready(() => expect(host.querySelectorAll('.form-card')).toHaveLength(2));
    await choose(0, '1402');
    await choose(1, 'کابل');
    expect(host.querySelector('.form-count [role=status]')?.textContent).toBe(t('forms.noMatches'));
    await act(async () => button(t('empty.bankClear')).click());
    expect(host.querySelectorAll('.form-card')).toHaveLength(2);
    expect(host.querySelector('.form-count [role=status]')?.textContent).toBe(t('forms.matchCount', { count: '۲' }));
    expect(host.querySelector('.form-count button')).toBeNull();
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
    await ready(() => {
      expect(host.querySelector('.form-report-title')?.textContent).toBe(kabulForm.form_title);
      expect(host.querySelector('.roi-card')?.textContent).toContain(t('roi.notEnough'));
    });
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
    expect(host.querySelector('.hint-ladder')).toBeNull();
    const wrong = (getCorrectIndex(first) + 1) % 4;
    await choosePracticeAnswer(host.querySelectorAll<HTMLButtonElement>('button.option')[wrong]);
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
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۴' })));
    await act(async () => button(t('bank.nextPage', { count: '۴' })).click());
    await ready(() => expect(host.querySelectorAll('.bank-results li')).toHaveLength(4));
    expect(host.querySelectorAll('.form-badge')).toHaveLength(2);

    await act(async () => host.querySelector<HTMLButtonElement>('.bank-filter-toggle')!.click());
    const group = host.querySelector('.bank-source-filter')!;
    await act(async () => button(t('bank.title'), group).click());
    await ready(() => {
      expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۲' }));
      expect(host.querySelectorAll('.bank-results li')).toHaveLength(20);
      expect(host.querySelectorAll('.form-badge')).toHaveLength(0);
    });
    await act(async () => button(t('forms.title'), group).click());
    await ready(() => {
      expect(host.textContent).toContain(t('bank.matchCount', { count: '۲' }));
      expect(host.querySelectorAll('.form-badge')).toHaveLength(2);
      expect(host.querySelector('.form-badge')?.textContent).toBe(kabulForm.form_title);
    });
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
    const payload = new TextEncoder().encode(JSON.stringify([history10, history11]));
    const pack: QuestionPackMeta = {
      id: 'history-001', subject: 'تاریخ', titleDari: 'تاریخ', titlePashto: 'تاریخ',
      gradeCounts: { 10: 1, 11: 1, 12: 0 },
      version: 1, questionCount: 2, verifiedCount: 2, sizeBytes: payload.length, bundled: false,
      byteSize: payload.length, sha256: await sha256(payload),
      url: 'packs/history-001.json',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      arrayBuffer: async () => url.endsWith('/manifest.json')
        ? new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, generatedAt: '2026-12-09T00:00:00.000Z', packs: [pack] })).buffer
        : payload.buffer,
    })));
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/bank?grade=11');
    const label = t('bank.installSubjectPack', { subject: 'تاریخ' });
    await ready(() => expect(button(label).disabled).toBe(false));
    await act(async () => button(label).click());
    const dialog = host.querySelector('dialog')!;
    expect(dialog.querySelector('.pack-coverage [data-selected]')?.textContent).toContain('صنف ۱۱');
    expect(dialog.querySelectorAll('.pack-coverage dd')[2].textContent).toBe('۰ سؤال');
    expect(await db.installedPacks.get('history-001')).toBeUndefined();
    await act(async () => button(t('packs.download'), dialog).click());
    await ready(() => {
      const history = [...host.querySelectorAll('.bank-subject-link')].find((tile) => tile.querySelector('strong')?.textContent === 'تاریخ');
      expect(history?.textContent).toContain(t('packs.count', { count: '۱' }));
    });
    await ready(() => expect(dialog.querySelectorAll('a')).toHaveLength(2));
    await act(async () => button(t('packs.close'), dialog).click());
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
    await choosePracticeAnswer(choices[correct ? key : (key + 1) % choices.length]);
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
      if (current === wrong) {
        await ready(() => expect(button(t('practice.reflection'))).toBeDefined());
        await act(async () => button(t('practice.reflection')).click());
        await ready(() => expect(host.querySelector('.study-question .mistake-picker + .voice-controls')).not.toBeNull());
        const tag = button(t('mistake.cause.calculation'));
        await act(async () => tag.click());
        await ready(() => expect(tag.getAttribute('aria-pressed')).toBe('true'));
      }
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
    const recap = host.querySelector('.practice-review-question')!;
    const tag = button(t('mistake.cause.calculation'), recap);
    await ready(() => expect(tag.getAttribute('aria-pressed')).toBe('true'));
    await act(async () => tag.click());
    await ready(() => expect(tag.getAttribute('aria-pressed')).toBe('false'));
    const saved = await db.answers.where('questionId').equals(wrong.id).toArray();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ correct: false, answeredAt: expect.any(Number) });
    expect(saved[0].mistakeTag).toBeUndefined();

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
    await ready(() => expect(host.querySelector('.practice-score-number strong')?.textContent).toBe('۱۰۰٪'));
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
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(original.question));
    await act(async () => host.querySelector<HTMLButtonElement>('.flag-button')!.click());
    await pick(original, true);
    await act(async () => button(t('bank.finish')).click());
    await ready(() => expect(host.querySelector('.practice-result')).not.toBeNull());
    await act(async () => button(t('practice.revisit', { count: '۱' })).click());
    expect(host.querySelector('.question-stem')?.textContent).toBe(original.question);
    await pick(original, true);
    await act(async () => button(t('bank.finish')).click());
    await act(async () => button(t('practice.fresh')).click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(fresh.question));
    expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۱');
  });

  it.each([[true, 24], [false, 72]] as const)('uses the displayed recall interval when guessed=%s', async (guess, hours) => {
    const rows = Array.from({ length: 5 }, (_, i) => history(`practice-interval-${i}`, firstLesson));
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    await show(`${scopedPath}&practice=1&count=2`);
    await ready(() => expect(host.querySelector('.question-guess input')).not.toBeNull());
    if (guess) await act(async () => host.querySelector<HTMLInputElement>('.question-guess input')!.click());
    // All five fixtures have the same options and key.
    await pick(rows[0], true);
    await act(async () => button(t('runner.next')).click());
    await pick(rows[0], true);
    await act(async () => button(t('bank.finish')).click());
    await ready(() => expect(host.querySelector('.practice-score-number strong')?.textContent).toBe('۱۰۰٪'));
    expect(host.querySelector('.practice-recall p')?.textContent).toBe(t('recall.offer', {
      hours: hours === 24 ? '۲۴' : '۷۲', topic: firstLesson,
    }));
    const start = Date.now();
    await act(async () => button(t('recall.schedule')).click());
    await ready(() => expect(host.querySelector('.practice-recall [role="status"]')?.textContent).toContain('مرور ثبت شد'));
    const [scheduled] = await getPracticeRecalls();
    const scheduledAt = scheduled.dueAt - hours * 3600000;
    expect(scheduledAt).toBeGreaterThanOrEqual(start);
    expect(scheduledAt).toBeLessThanOrEqual(Date.now());
  });

  it('uses a two-day recall for one answer, resumes it from the Bank and shows its result', async () => {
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
      await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(original.question));
      await pick(original, false);
      await act(async () => button(t('bank.finish')).click());
      await ready(() => expect(host.querySelector('.practice-result')).not.toBeNull());
      await act(async () => button(t('recall.schedule')).click());
      await ready(() => expect(host.querySelector('.practice-recall [role="status"]')?.textContent).toContain('مرور ثبت شد'));
      const [task] = await getPracticeRecalls();
      expect(task.dueAt).toBe(now + PRACTICE_RECALL_DELAY);

      await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/bank"]')!.click());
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
    return host.querySelector<HTMLAnchorElement>('a.home-study-primary');
  }

  it('shows exactly three blocks and no empty stats or tool grid on a fresh Home', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/');
    await ready(() => expect(primary()?.getAttribute('href')).toBe('/bank?practice=1&count=10'));
    const home = host.querySelector('.home-study')!;
    expect(home.querySelector('section h1')?.textContent).toBe(t('surface.today'));
    expect(home.querySelectorAll(':scope > section')).toHaveLength(3);
    expect(home.querySelectorAll('.btn-primary')).toHaveLength(1);
    expect(home.querySelector('.home-weekly-momentum, .home-survival, .plain-stats')).toBeNull();
    expect(home.querySelector('.home-goal a')?.getAttribute('href')).toBe('/plan');
    expect([...home.querySelectorAll('.home-action-row a')].map(link => link.getAttribute('href'))).toEqual(['/exam', '/plan', '/sos']);
  });

  it('shows the historical goal and reveals Survival only when the exam is near and there is a stubborn question', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const today = localStudyDate(Date.now());
    const program = CUTOFFS_1405.programs[0];
    const plan = {
      id: 'surface-goal', targetField: program.field, targetProgramId: program.id, examDateIso: shiftDate(today, 15),
      dailyMinutes: 45, learnerStage: 'grade12', studyMode: 'independent', active: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    } as const;
    await saveCommitmentAndPlan(plan, []);
    const wrong = (getCorrectIndex(base) + 1) % base.options.length;
    for (let index = 0; index < 2; index++) {
      const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
      await finishExam({ ...active, answers: { [base.id]: wrong } });
    }
    await show('/');
    await ready(() => expect(host.querySelector('.home-goal')?.textContent).toContain(program.program));
    expect(host.querySelector('.home-goal')?.textContent).toContain('مرجع تاریخی');
    expect(host.querySelector('.home-weekly-momentum')?.textContent).toBe(t('surface.weekly', { count: '۲' }));
    expect(host.querySelector('.home-survival')).toBeNull();

    await act(async () => { await db.commitments.update(plan.id, { examDateIso: shiftDate(today, 14) }); });
    await ready(() => expect(host.querySelector('.home-survival')?.getAttribute('href')).toBe('/survival'));
    await act(async () => { await db.commitments.update(plan.id, { examDateIso: shiftDate(today, -1) }); });
    await ready(() => expect(host.querySelector('.home-survival')).toBeNull());
  });

  it('keeps the correct explanation and a chosen-answer fallback for legacy options', async () => {
    const legacy = { ...base, options: base.options.map(({ why_wrong, ...option }) => option) };
    await seedBankIfNeeded(db, [legacy], BANK_VERSION, 'prod');
    await show('/bank?practice=1');
    await ready(() => expect(host.querySelectorAll('.option')).toHaveLength(4));
    const wrong = (getCorrectIndex(base) + 1) % 4;
    await choosePracticeAnswer(host.querySelectorAll<HTMLButtonElement>('.option')[wrong]);
    expect(host.querySelector('.explanation-callout')?.textContent).toContain(base.explanation);
    expect(host.querySelector('.is-wrong-selected')?.textContent).toContain(t('question.noWrongReason'));
    expect(host.querySelector('.other-explanations')).toBeNull();
    expect(host.querySelector('[data-tool="reflection"] > button')?.getAttribute('aria-expanded')).toBe('false');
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
    await ready(() => expect(primary()?.getAttribute('href')).toBe('/bank?practice=1&count=10'));
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.question-stem')).not.toBeNull());
    expect(host.querySelector('.bottom-nav')).toBeNull();
    await choosePracticeAnswer(host.querySelectorAll<HTMLButtonElement>('.option')[wrong]);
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

  it('uses the installed topic from the weekly ROI and opens focused practice', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const correct = getCorrectIndex(base);
    for (const index of [correct, (correct + 1) % base.options.length, correct]) {
      const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
      await finishExam({ ...active, answers: { [base.id]: index } });
    }
    await db.srsCards.update(base.id, { dueDate: Date.now() + 86_400_000 });
    await show('/');
    await ready(() => expect(host.querySelector('[data-mission=quick_win_roi]')).not.toBeNull());
    expect(primary()?.textContent).toContain(base.topic);
    expect(host.querySelector('.home-weekly-momentum')?.textContent).toBe(t('surface.weekly', { count: '۳' }));
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toContain(base.question));
  });

  it('starts due review with one tap when there is no timed exam', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await recordStudyAnswer();
    await enqueueManualReview(base.id, base.subject);
    await show('/');
    await ready(() => expect(primary()?.textContent).toBe(t('coach.review', { count: '۱' })));
    await act(async () => primary()!.click());
    await ready(() => expect(host.querySelector('.question-view')).not.toBeNull());
    expect(host.querySelector('.bottom-nav')).toBeNull();
  });

  it('keeps a revealed review answer when filtering to the same question and resumes the remaining subjects', async () => {
    const other = ALL_QUESTIONS.find(q => q.verified && q.subject !== base.subject)!;
    await seedBankIfNeeded(db, [base, other], BANK_VERSION, 'prod');
    await enqueueManualReview(base.id, base.subject, Date.now() - 2000);
    await enqueueManualReview(other.id, other.subject, Date.now() - 1000);
    await show('/review');
    const progress = () => host.querySelector('.study-progress');
    await ready(() => expect(progress()?.getAttribute('aria-valuemax')).toBe('2'));
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.question-view .option')[getCorrectIndex(base)].click());
    await ready(() => expect(host.querySelectorAll('.review-rating')).toHaveLength(3));
    await choose(0, base.subject);
    await ready(() => expect(progress()?.getAttribute('aria-valuemax')).toBe('1'));
    expect(host.querySelectorAll('.review-rating')).toHaveLength(3);
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.review-rating')[1].click());
    await ready(() => expect(host.querySelector('.actionable-empty h2')?.textContent).toBe(t('review.subjectDone')));
    await act(async () => { expect((await db.srsCards.get(base.id))?.lastQuality).toBe(4); });
    await act(async () => host.querySelector<HTMLButtonElement>('.actionable-empty button')!.click());
    await ready(() => expect(host.querySelector('.question-stem')?.textContent).toBe(other.question));
    expect(progress()?.getAttribute('aria-valuenow')).toBe('1');
    expect(progress()?.getAttribute('aria-valuemax')).toBe('2');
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
      expect(host.querySelectorAll('.option')[Number(digit) - 1]?.className).toContain('option-selected');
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
    await act(async () => button(t('back.saveHome')).click());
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

  it.each(['fa-AF', 'ps-AF'] as const)('hides empty counts on a fresh Home and keeps study actions in Stats in %s', async (lang) => {
    setLang(lang);
    await show('/');
    await ready(() => expect(host.querySelector('a.home-study-primary')).not.toBeNull());
    expect(host.querySelector('.home-weekly-momentum, .home-study .plain-stats')).toBeNull();
    await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/settings"]')!.click());
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href="/stats"]')!.click());
    await ready(() => expect(host.textContent).toContain(t('stats.startFirst')));
    expect(host.querySelector('main .plain-stats')).toBeNull();
    expect(host.querySelector('.study-trend')).toBeNull();
    expect(host.querySelector('main a[href="/exam?mode=diagnostic"]')?.textContent).toBe(t('diagnostic.start'));
    expect(host.querySelector('.subject-progress')).toBeNull();
  });
});

describe('visual STEM and offline feedback', () => {
  const visual: Question = {
    ...first,
    diagram: {
      kind: 'svg',
      alt: 'بردار نیرو به سمت راست',
      caption: 'جهت حرکت',
      svg: '<svg viewBox="0 0 120 50"><defs><marker id="tip"><path d="M0 0L6 3L0 6Z"/></marker></defs>' +
        '<line x2="95" y1="25" y2="25" stroke="currentColor" marker-end="url(#tip)"/><text x="50" y="16">Fₓ</text></svg>',
      placement: 'above-stem',
    },
  };
  const zoomDialog = () => host.querySelector<HTMLDialogElement>('dialog.diagram-zoom[open]');

  it('renders diagram placement and direction and restores focus after all zoom close paths', async () => {
    await installForms([visual]);
    await show('/bank?view=all');
    await ready(() => expect(host.querySelector('.bank-row')).not.toBeNull());
    await act(async () => host.querySelector<HTMLButtonElement>('.bank-row')!.click());
    await ready(() => expect(host.querySelector('.diagram-trigger')).not.toBeNull());
    const stem = host.querySelector('.question-stem')!;
    const trigger = host.querySelector<HTMLButtonElement>('.diagram-trigger')!;
    expect(stem.previousElementSibling).toBe(trigger.parentElement);
    expect(trigger.getAttribute('aria-label')).toContain(visual.diagram!.alt);
    expect(trigger.querySelector('.diagram-art')?.getAttribute('dir')).toBe('ltr');
    expect(host.querySelector('figcaption[dir="rtl"]')?.textContent).toBe(visual.diagram!.caption);

    const closePaths = [
      async (sheet: HTMLDialogElement) => act(async () => button(t('diagram.close'), sheet).click()),
      async (sheet: HTMLDialogElement) => key('Escape', sheet.querySelector('button')!),
      async (sheet: HTMLDialogElement) => act(async () => sheet.click()),
    ];
    for (const close of closePaths) {
      await act(async () => trigger.click());
      const sheet = zoomDialog()!;
      expect(sheet.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(visual.diagram!.alt);
      expect(sheet.querySelector('svg marker')?.id).not.toBe(trigger.querySelector('svg marker')?.id);
      expect(document.activeElement).toBe(button(t('diagram.close'), sheet));
      await close(sheet);
      expect(zoomDialog()).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
  });

  it('keeps diagrams in timed exams and enables reporting in expanded exam results', async () => {
    const row: Question = { ...visual, diagram: { ...visual.diagram!, placement: undefined } };
    await installForms([row]);
    await show('/forms');
    await ready(() => expect(host.querySelector('.form-card')).not.toBeNull());
    await act(async () => button(t('forms.startTimed')).click());
    await ready(() => expect(host.querySelector('.diagram-trigger')).not.toBeNull());
    expect(host.querySelector('.question-stem')?.nextElementSibling?.className).toBe('question-diagram');
    expect(host.querySelector('.question-report-trigger')).toBeNull();
    await act(async () => button(t('runner.submit')).click());
    await act(async () => button(t('runner.confirmSubmit'), host.querySelector('dialog')!).click());
    await ready(() => expect(host.querySelector('.form-report-title')).not.toBeNull());
    await act(async () => button(t('report.reviewQuestions')).click());
    await ready(() => expect(host.querySelector('.report-question-row > button')).not.toBeNull());
    await act(async () => host.querySelector<HTMLButtonElement>('.report-question-row > button')!.click());
    expect(host.querySelector('.diagram-trigger')).not.toBeNull();
    expect(host.querySelector('.question-report-trigger')?.textContent).toBe(t('reports.action'));
  });

  it('saves and deduplicates a Pashto report offline and copies pending JSON in Settings', async () => {
    setLang('ps-AF');
    const writeText = vi.fn(async (_text: string) => {});
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));
    try {
      await installForms([visual]);
      await show('/bank?view=all');
      await ready(() => expect(host.querySelector('.bank-row')).not.toBeNull());
      await act(async () => host.querySelector<HTMLButtonElement>('.bank-row')!.click());
      await ready(() => expect(host.querySelector('.question-report-trigger')).not.toBeNull());
      for (const outcome of ['reports.saved', 'reports.duplicate'] as const) {
        await act(async () => button(t('reports.action')).click());
        const sheet = host.querySelector('dialog[open]')!;
        const reason = sheet.querySelector('select')!;
        expect(reason.options).toHaveLength(6);
        await act(async () => {
          reason.value = 'typo-or-formula';
          reason.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => button(t('reports.save'), sheet).click());
        await ready(() => expect(host.querySelector('.question-report [role="status"]')?.textContent).toBe(t(outcome)));
      }

      await act(async () => button(t('bank.endPractice')).click());
      await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/settings"]')!.click());
      await act(async () => {
        const summary = Array.from(host.querySelectorAll('summary')).find((entry) => entry.textContent === t('reports.title'));
        expect(summary).toBeDefined();
        (summary!.parentElement as HTMLDetailsElement).open = true;
      });
      await ready(() => expect(button(t('reports.copy')).disabled).toBe(false));
      await act(async () => button(t('reports.copy')).click());
      await ready(() => expect(writeText).toHaveBeenCalledOnce());
      expect(JSON.parse(writeText.mock.calls[0][0])).toMatchObject({
        schemaVersion: 1,
        reports: [{ questionId: visual.id, packId: 'form-test-001', reason: 'typo-or-formula', status: 'pending' }],
      });
      expect(host.textContent).toContain(t('reports.copied'));
      expect(host.textContent).not.toContain(t('reports.sync'));
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});

describe('offline Pack Manager sharing', () => {
  it('imports a local pack while offline and passes the exported File to Web Share', async () => {
    setLang('ps-AF');
    await installForms([first]);
    const file = await exportInstalledPack('form-test-001');
    await removeQuestionPack('form-test-001');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const share = vi.fn(async (_data: ShareData) => {});
    const canShare = vi.fn(() => true);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const browserFields = Object.getOwnPropertyDescriptors(navigator);
    Object.defineProperties(navigator, {
      share: { configurable: true, value: share },
      canShare: { configurable: true, value: canShare },
    });
    try {
      await show('/settings');
      await ready(() => expect(button(t('packs.import')).disabled).toBe(false));
      const input = host.querySelector<HTMLInputElement>('#packs input[type=file]')!;
      expect(input.accept).toBe('.kankorpack,.json,application/json');
      const upload = new File([file.text], file.filename);
      Object.defineProperty(input, 'files', { value: [upload] });
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
      await ready(() => expect(host.querySelector('#packs')?.textContent).toContain(
        t('packs.importDone', { name: 'ازموینه', count: '۱' }),
      ));
      expect(await db.questions.get(first.id)).toMatchObject({ packId: 'form-test-001', form_id: first.form_id });

      await act(async () => button(t('packs.share')).click());
      await ready(() => expect(host.querySelector('#packs')?.textContent).toContain(t('packs.shared')));
      expect(canShare).toHaveBeenCalledOnce();
      expect(share.mock.calls[0][0].files?.[0]).toMatchObject({
        name: 'form-test-001-v1.kankorpack', type: 'application/json',
      });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      for (const key of ['share', 'canShare']) {
        const original = browserFields[key];
        if (original) Object.defineProperty(navigator, key, original);
        else Reflect.deleteProperty(navigator, key);
      }
    }
  });
});

it('loads the Dev Factory quarantine, shows evidence and SVG, and saves an explicit reviewer decision', async () => {
  const { id } = base;
  const correct = getCorrectIndex(base);
  const item: QuarantineTriage['items'][number] = {
    id,
    candidate: { ...base, verified: false, diagram: {
      kind: 'svg', alt: 'نمودار سؤال', svg: '<svg viewBox="0 0 20 20"><line x1="0" x2="20" y2="10"/></svg>',
    } },
    pass2Reasoning: 'دلیل مستقل داور',
    audit: {
      decision: 'quarantined', form_key_index: null, pass1_index: correct, pass2_index: correct,
      pass1_confidence: 'high', pass2_confidence: 'medium', pass1_quote: 'نقل کتاب در پاس اول', pass1_page: '۲۸',
      pass2_quote: 'نقل کتاب در پاس دوم', pass2_page: '۲۹',
      quarantine_reasons: ['pass2_confidence_not_high'], verified_at: new Date().toISOString(),
    },
  };
  let resolution: QuarantineDecision | undefined;
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const route = String(url).split('/').pop();
    const json = (value: unknown) => ({ ok: true, json: async () => value }) as Response;
    if (route === 'reports') return json([{ reportFile: 'fixture.json', summary: { quarantined: 1 } }]);
    if (route === 'triage') return json({ reportFile: 'fixture.json', batchId: 'fixture', items: [{ ...item, resolution }] });
    if (route === 'resolve') {
      const value: { reportFile: string; decisions: QuarantineDecisionInput[] } = JSON.parse(String(init?.body));
      expect(value.reportFile).toBe('fixture.json');
      expect(value.decisions).toEqual([{ id, action: 'approve-pass2', note: '', confirmExplanation: true }]);
      resolution = { ...value.decisions[0], resolvedBy: 'human-review', resolvedAt: new Date().toISOString(),
        approvedQuestion: base };
      return json({ saved: 1 });
    }
    throw new Error('Unexpected request');
  });
  vi.stubGlobal('fetch', fetch);

  await show('/dev-factory');
  await ready(() => expect(host.querySelector('option[value="fixture.json"]')).not.toBeNull());
  const reports = host.querySelector<HTMLSelectElement>('select:has(option[value="fixture.json"])')!;
  await act(async () => {
    reports.value = 'fixture.json';
    reports.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => button('بازکردن قرنطین').click());
  await ready(() => expect(host.querySelector('.factory-review-item svg')).not.toBeNull());
  expect(host.querySelector('.factory-review-evidence')?.textContent).toContain(item.pass2Reasoning);
  const decision = host.querySelector<HTMLSelectElement>('.factory-review-item select')!;
  await act(async () => {
    decision.value = 'approve-pass2';
    decision.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(button('ثبت تصمیم').disabled).toBe(true);
  // Unchanged answer offers both optional edits and the required consistency attestation.
  const checkboxes = host.querySelectorAll<HTMLInputElement>('.factory-review-item input[type="checkbox"]');
  await act(async () => checkboxes[checkboxes.length - 1].click());
  await act(async () => button('ثبت تصمیم').click());
  await ready(() => expect(host.textContent).toContain('تصمیم بازبین ذخیره شد.'));
  expect(resolution).toMatchObject({ action: 'approve-pass2', resolvedBy: 'human-review' });
  expect(button('نشر سؤال‌های تأییدشدهٔ بازبین').disabled).toBe(false);
});

describe('quick diagnostic, timing, and render isolation', () => {
  it('starts a diagnostic from Exam Setup, shows priorities in Report and Stats, and launches targeted practice', async () => {
    await seedBankIfNeeded(db, [base, { ...base, id: 'diagnostic-second' }], BANK_VERSION, 'prod');
    await show('/exam?mode=diagnostic');
    await ready(() => expect(button(t('common.startExam')).disabled).toBe(false));
    await act(async () => button(t('common.startExam')).click());
    await ready(() => expect(host.querySelector('.study-question')).not.toBeNull());
    expect(await getActiveExam()).toMatchObject({ mode: 'diagnostic', blueprint: { mode: 'diagnostic', durationSec: 135 } });
    await act(async () => button(t('runner.submitEarly')).click());
    await act(async () => button(t('runner.confirmSubmit'), host.querySelector('dialog')!).click());
    await ready(() => expect(host.querySelector('.report-list .readiness-map')).not.toBeNull());
    const report = host.querySelector('.readiness-map')!;
    expect(report.textContent).toContain(t('diagnostic.disclaimer'));
    await ready(() => expect(report.querySelector('a[href="/plan/setup"]')).not.toBeNull());
    await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/settings"]')!.click());
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href="/stats"]')!.click());
    await ready(() => expect(host.querySelector('.reading-list .readiness-map')).not.toBeNull());
    await act(async () => host.querySelector<HTMLElement>('[data-stats="diagnostic"] summary')!.click());
    expect(host.querySelector('[data-stats="diagnostic"][open]')).not.toBeNull();
    await act(async () => host.querySelector<HTMLAnchorElement>('.readiness-map a[href^="/bank?"]')!.click());
    await ready(() => expect(host.querySelector('.study-question')).not.toBeNull());
    await act(async () => { expect(await db.attempts.count()).toBe(1); });
  });


  it('counts scratch work and repeat visits, excludes hidden time, and jumps from pace to the explanation', async () => {
    await seedBankIfNeeded(db, [base, { ...base, id: 'paced-second' }], BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: 2 }, durationSec: 180 });
    let offset = 0;
    let visible: DocumentVisibilityState = 'visible';
    const realNow = Date.now.bind(Date);
    const now = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      await show('/exam/run');
      await ready(() => expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۲'));
      offset += 1000;
      await act(async () => host.querySelector<HTMLButtonElement>('.exam-bar-tools button[aria-haspopup=dialog]')!.click());
      expect(host.querySelector('.scratchpad-sheet[open]')).not.toBeNull();
      offset += 3000;
      await act(async () => button(t('scratch.close')).click());
      offset += 1000;
      await act(async () => button(t('runner.next')).click());
      offset += 2000;
      visible = 'hidden';
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      offset += 30000;
      visible = 'visible';
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      offset += 1000;
      await act(async () => button(t('runner.previous')).click());
      offset += 4000;
      await act(async () => button(t('runner.submitEarly')).click());
      await act(async () => button(t('runner.confirmSubmit'), host.querySelector('dialog')!).click());
      await ready(() => expect(host.textContent).toContain(t('timing.title')));
      const answers = await db.answers.where('attemptId').equals(active.attemptId).toArray();
      const elapsed = active.questionIds.map((id) => answers.find(({ questionId }) => questionId === id)?.timeSpentMs ?? 0);
      expect(elapsed[0]).toBeGreaterThanOrEqual(9000);
      expect(elapsed[0]).toBeLessThan(11000);
      expect(elapsed[1]).toBeGreaterThanOrEqual(3000);
      expect(elapsed[1]).toBeLessThan(5000);
      const timing = [...host.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === t('timing.title'))!;
      await act(async () => timing.querySelector<HTMLButtonElement>('button')!.click());
      expect(host.querySelector('.report-question-body .explanation-callout')).not.toBeNull();
      expect(document.activeElement?.getAttribute('data-review-position')).toBe('1');
    } finally { now.mockRestore(); visibility.mockRestore(); canvas.mockRestore(); }
  });

  it('renders a legacy report with no measurable timing', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const exam = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
    await finishExam(exam);
    await show(`/report/${exam.attemptId}`);
    await ready(() => expect(host.querySelector('.report-list')).not.toBeNull());
    expect(host.textContent).not.toContain(t('timing.title'));
    expect(host.querySelector('.autopsy-card')).toBeNull();
  });

  it('saves the opened question before navigation and skips a stalled foreground interval', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 180 });
    const timer = vi.spyOn(window, 'setInterval');
    const realNow = Date.now.bind(Date);
    let offset = 0;
    const now = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
    try {
      await show('/exam/run');
      await ready(() => expect(host.querySelector('.question-view')).not.toBeNull());
      const checkpoint = timer.mock.calls.find(([, ms]) => ms === QUESTION_TIMING_CHECKPOINT_MS)?.[0];
      if (typeof checkpoint !== 'function') throw new Error('Question checkpoint interval missing');
      const before = { ...commits };
      offset += QUESTION_TIMING_CHECKPOINT_MS;
      await act(async () => checkpoint());
      await ready(async () => expect((await getActiveExam())?.questionTimesMs?.[base.id]).toBeGreaterThanOrEqual(10_000));
      const saved = (await getActiveExam())?.questionTimesMs;
      expect(commits).toEqual(before);
      offset += 61_000;
      await act(async () => checkpoint());
      expect((await getActiveExam())?.questionTimesMs).toEqual(saved);
    } finally { timer.mockRestore(); now.mockRestore(); }
  });

  it.each([true, false])('jumps to a timed unanswered question and tags a wrong answer under both explanations (steps %s)', async (withSteps) => {
    const source = ALL_QUESTIONS.find(q => q.id === 'rahnamoon-1405-q1')!;
    const base = withSteps ? source : { ...source, worked_solution: undefined };
    const blank = { ...base, id: 'autopsy-blank' };
    const fast = { ...base, id: 'autopsy-fast' };
    await seedBankIfNeeded(db, [base, blank, fast], BANK_VERSION, 'prod');
    const exam = await startExam({ mode: 'subject', counts: { [base.subject]: 3 }, durationSec: 240 });
    exam.questionIds = [base.id, blank.id, fast.id];
    const wrong = (getCorrectIndex(base) + 1) % base.options.length;
    exam.answers = { [base.id]: wrong, [fast.id]: wrong };
    exam.questionTimesMs = { [base.id]: 40_000, [blank.id]: 170_000, [fast.id]: 9_000 };
    await finishExam(exam);
    await show(`/report/${exam.attemptId}`);
    await ready(() => expect(host.querySelector('.autopsy-card')).not.toBeNull());
    const list = host.querySelector('.autopsy-list')!;
    expect(list.querySelectorAll('li')).toHaveLength(1);
    await act(async () => list.querySelector<HTMLButtonElement>('button')!.click());
    expect(document.activeElement?.getAttribute('data-review-position')).toBe('2');
    expect(host.querySelector('.report-question-body .mistake-picker')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('[data-review-position="1"]')!.click());
    const picker = host.querySelector('.report-question-body .mistake-picker')!;
    expect(picker.previousElementSibling?.classList.contains('worked')).toBe(withSteps);
    const selected = withSteps ? picker.previousElementSibling?.previousElementSibling : picker.previousElementSibling;
    expect(selected?.classList.contains('is-wrong-selected')).toBe(true);
    expect(selected?.previousElementSibling?.classList.contains('explanation-callout')).toBe(true);
    await ready(() => expect(picker.nextElementSibling?.classList.contains('voice-controls')).toBe(true));
    expect(picker.querySelectorAll('button')).toHaveLength(5);
    const calculation = button(t('mistake.cause.calculation'), picker);
    await act(async () => calculation.click());
    await ready(() => expect(calculation.getAttribute('aria-pressed')).toBe('true'));
    await ready(() => expect(host.querySelector('.dna-card')?.textContent).toContain(t('dna.tagged', { tagged: '۱', total: '۲' })));
    await act(async () => button(t('dna.scope.history')).click());
    await ready(() => expect(host.querySelector('.dna-card')?.textContent).toContain(t('dna.tagged', { tagged: '۱', total: '۲' })));
    await act(async () => calculation.click());
    await ready(() => expect(host.querySelector('.dna-card')?.textContent).toContain(t('dna.tagged', { tagged: '۰', total: '۲' })));
  });

  it('changes the countdown without committing the question, 160-tile grid, or scratchpad', async () => {
    const rows = Array.from({ length: 160 }, (_, i) => ({ ...base, id: `timed-render-${i}` }));
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    await startExam({ mode: 'full', counts: { [base.subject]: 160 }, durationSec: 180 * 60 });
    const timer = vi.spyOn(window, 'setInterval');
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      await show('/exam/run');
      await ready(() => expect(host.querySelector('.exam-timer')).not.toBeNull());
      const tick = timer.mock.calls.find(([, ms]) => ms === 1000)?.[0];
      if (typeof tick !== 'function') throw new Error('Countdown interval missing');
      const now = Date.now();
      await act(async () => button(t('study.map')).click());
      expect(host.querySelectorAll('.q-grid-cell')).toHaveLength(160);
      const firstText = host.querySelector('.exam-timer')?.textContent;
      const mapCommits = { ...commits };
      let clock = vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
      try { await act(async () => tick()); }
      finally { clock.mockRestore(); }
      expect(host.querySelector('.exam-timer')?.textContent).not.toBe(firstText);
      expect(commits).toEqual(mapCommits);

      await act(async () => button(t('study.mapLayout.booklet')).click());
      expect(host.querySelectorAll('.q-grid-cell')).toHaveLength(160);
      expect(host.querySelectorAll('[data-booklet-section]')).toHaveLength(4);
      const bookletCommits = { ...commits };
      clock = vi.spyOn(Date, 'now').mockReturnValue(now + 4500);
      try { await act(async () => tick()); }
      finally { clock.mockRestore(); }
      expect(commits).toEqual(bookletCommits);

      await act(async () => button(t('study.closeMap')).click());
      await act(async () => host.querySelector<HTMLButtonElement>('.exam-bar-tools button[aria-haspopup=dialog]')!.click());
      expect(host.querySelector('.scratchpad-sheet[open]')).not.toBeNull();
      const scratchCommits = { ...commits };
      const secondText = host.querySelector('.exam-timer')?.textContent;
      clock = vi.spyOn(Date, 'now').mockReturnValue(now + 6000);
      try { await act(async () => tick()); }
      finally { clock.mockRestore(); }
      expect(host.querySelector('.exam-timer')?.textContent).not.toBe(secondText);
      expect(commits).toEqual(scratchCommits);

      await key('Escape', host.querySelector('.scratchpad-sheet')!);
      await act(async () => host.querySelector<HTMLButtonElement>('.exam-timer')!.click());
      await act(async () => button(t('study.map')).click());
      const hiddenCommits = { ...commits };
      clock = vi.spyOn(Date, 'now').mockReturnValue(now + 151 * 60_000);
      try { await act(async () => tick()); }
      finally { clock.mockRestore(); localStorage.removeItem('kankor-hide-exam-timer'); }
      expect(host.querySelector('.exam-timer-reminder')?.textContent).toContain('۳۰');
      expect(commits).toEqual(hiddenCommits);
    } finally { timer.mockRestore(); canvas.mockRestore(); }
  });

  it('debounces matching 5000 questions and renders only the current page', async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      ...base, id: `large-bank-${String(i).padStart(4, '0')}`,
      question: i % 2 === 0 ? `قلم ویژه برای پرسش شمارهٔ ${i}` : `کتاب برای پرسش شمارهٔ ${i}`,
    }));
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    await show('/bank?view=all');
    await ready(() => expect(host.querySelectorAll('.bank-results li')).toHaveLength(20));
    expect(host.textContent).toContain(t('bank.matchCount', { count: '۵۰۰۰' }));
    const input = host.querySelector<HTMLInputElement>('input[type=search]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set!;
    await act(async () => {
      setValue.call(input, 'کاربر');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setValue.call(input, 'قلم ویژه');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.textContent).toContain(t('bank.matchCount', { count: '۵۰۰۰' }));
    await ready(() => expect(host.textContent).toContain(t('bank.matchCount', { count: '۲۵۰۰' })));
    expect(host.querySelectorAll('.bank-results li')).toHaveLength(20);
    const first = host.querySelector('.bank-results li')?.textContent;
    await act(async () => button(t('bank.nextPage', { count: '۲۰' })).click());
    await ready(() => expect(host.querySelectorAll('.bank-results li')).toHaveLength(20));
    expect(host.querySelector('.bank-results li')?.textContent).not.toBe(first);
  }, 15_000);
});

it('submits automatically at the deadline while the scratchpad is open', async () => {
  await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
  const exam = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
  const timer = vi.spyOn(window, 'setInterval');
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  try {
    await show('/exam/run');
    await ready(() => expect(host.querySelector('.exam-timer')).not.toBeNull());
    await act(async () => host.querySelector<HTMLButtonElement>('.exam-bar-tools button[aria-haspopup=dialog]')!.click());
    const tick = timer.mock.calls.find(([, ms]) => ms === 1000)?.[0];
    if (typeof tick !== 'function') throw new Error('Countdown interval missing');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(exam.deadline + 3000);
    try { await act(async () => tick()); }
    finally { clock.mockRestore(); }
    await ready(() => expect(host.querySelector('.report-list')).not.toBeNull());
    expect((await db.attempts.get(exam.attemptId))?.finishedAt).toBe(exam.deadline);
    expect(host.querySelector('.scratchpad-sheet')).toBeNull();
  } finally { timer.mockRestore(); canvas.mockRestore(); }
});

describe('first launch and daily goal', () => {
  function fresh() {
    localStorage.removeItem('kankor-onboarding-complete');
  }

  it('switches language live and keeps a one-tap Skip across a Home revisit', async () => {
    fresh();
    await show('/');
    await ready(() => expect(host.querySelector('.onboarding-flow')).not.toBeNull());
    expect(host.querySelector('.home-mission')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('.onboarding-languages [lang="ps-AF"]')!.click());
    expect(document.documentElement.lang).toBe('ps-AF');
    expect(document.documentElement.dir).toBe('rtl');
    expect(host.querySelector('h1')?.textContent).toBe(t('onboarding.language'));
    await act(async () => button(t('onboarding.skip')).click());
    await ready(() => expect(host.querySelector('[data-mission=starter_practice]')).not.toBeNull());
    expect(isOnboardingComplete()).toBe(true);
    await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/settings"]')!.click());
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href="/stats"]')!.click());
    await ready(() => expect(host.querySelector('.daily-goal-link')).not.toBeNull());
    await act(async () => host.querySelector<HTMLAnchorElement>('.daily-goal-link')!.click());
    await ready(() => expect(host.querySelector('#daily-goal')).not.toBeNull());
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/"]')!.click());
    await ready(() => expect(host.querySelector('.home-mission')).not.toBeNull());
    expect(host.querySelector('.onboarding-flow')).toBeNull();
  });

  it('persists the selected target and starts the diagnostic from the last welcome step', async () => {
    fresh();
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/');
    const welcome = () => host.querySelector('.onboarding-flow')!;
    await ready(() => expect(welcome()).not.toBeNull());
    await act(async () => button(t('common.continue'), welcome()).click());
    expect(button(t('onboarding.skip'), welcome())).toBeDefined();
    await act(async () => button('۲۰', welcome()).click());
    await act(async () => button(t('common.continue'), welcome()).click());
    expect(button(t('onboarding.skip'), welcome())).toBeDefined();
    await act(async () => button(t('onboarding.startDiagnostic', { count: '۱۶' }), welcome()).click());
    await ready(() => expect(host.querySelector('.study-question')).not.toBeNull());
    expect(await getActiveExam()).toMatchObject({ mode: 'diagnostic' });
    expect(getDailyTarget()).toBe(20);
    expect(isOnboardingComplete()).toBe(true);
  });

  it('bypasses onboarding for a returning learner who already completed an exam', async () => {
    fresh();
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
    await finishExam({ ...active, answers: { [base.id]: getCorrectIndex(base) } });
    await show('/');
    await ready(() => expect(host.querySelector('[data-mission=starter_practice]')).not.toBeNull());
    expect(host.querySelector('.onboarding-flow')).toBeNull();
    expect(host.querySelector('.home-weekly-momentum')?.textContent).toBe(t('surface.weekly', { count: '۱' }));
  });

  it('adds the linked study goal once and keeps its historical details available when the catalog is closed', async () => {
    const program = CUTOFFS_1405.programs[0];
    await show('/choices?program=' + program.id);
    const addGoal = t('choices.addProgram', { program: program.program });
    await ready(() => expect(button(addGoal)).toBeDefined());
    expect(host.querySelector('dialog')).toBeNull();
    expect(host.querySelector('.choice-score-counts')).toBeNull();
    await act(async () => button(addGoal).click());
    await ready(() => expect(host.querySelector('.choice-item summary')?.textContent).toContain(program.program));
    expect(await getSavedChoices()).toEqual([{ programId: program.id, rank: 1 }]);
    expect(host.querySelector('.choice-list')?.textContent).not.toContain(addGoal);
    await act(async () => host.querySelector('summary')!.click());
    expect(host.querySelectorAll('.choice-item details[open] dd')).toHaveLength(4);
    expect(host.querySelector('.choice-history')?.textContent).toContain('سهمیه');
  });

  it('shows Saturday to Friday, counts only scheduled lessons and switches between study and free days', async () => {
    const dateIso = localStudyDate(Date.now());
    const neighbor = shiftDate(dateIso, new Date(dateIso).getUTCDay() === 5 ? -1 : 1);
    const program = CUTOFFS_1405.programs[0];
    const commitment = {
      id: 'week-plan', targetField: program.field, targetProgramId: program.id, examDateIso: shiftDate(dateIso, 90),
      dailyMinutes: 60, learnerStage: 'grade12', studyMode: 'independent', active: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    } as const;
    const task = {
      id: 'today', commitmentId: commitment.id, dateIso, subject: base.subject,
      activity: 'study_practice', title: 'درس امروز', estMinutes: 20, status: 'pending', order: 1,
    } as const;
    await saveCommitmentAndPlan(commitment, [
      task,
      { ...task, id: 'done', status: 'done', order: 2 },
      { ...task, id: 'dropped', status: 'dropped', order: 3 },
      { ...task, id: 'moved', status: 'rescheduled', order: 4 },
      { ...task, id: 'neighbor', dateIso: neighbor, title: 'درس دیگر' },
    ]);
    await show('/plan');
    await ready(() => expect(host.querySelectorAll('.plan-week button')).toHaveLength(7));
    const days = Array.from(host.querySelectorAll<HTMLTimeElement>('.plan-week time'));
    expect(days.map(day => new Date(day.dateTime).getUTCDay())).toEqual([6, 0, 1, 2, 3, 4, 5]);
    const progress = host.querySelector<HTMLProgressElement>('.plan-week [aria-current=date] progress')!;
    expect([progress.value, progress.max]).toEqual([1, 2]);
    expect(host.querySelectorAll('.plan-task-card')).toHaveLength(2);
    await act(async () => days.find(day => day.dateTime === neighbor)!.click());
    expect(host.querySelectorAll('.plan-task-card')).toHaveLength(1);
    expect(host.querySelector('.plan-task-card')?.textContent).toContain('درس دیگر');
    await act(async () => days.find(day => day.dateTime !== neighbor && day.dateTime !== dateIso)!.click());
    expect(host.querySelector('.plan-task-card')).toBeNull();
    expect(host.querySelector('.plan-agenda')?.textContent).toContain(t('plan.free'));
  });

  it('bypasses onboarding for a saved plan and opens the first pending task for the local day', async () => {
    fresh();
    const dateIso = localStudyDate(Date.now());
    const commitment = {
      id: 'existing-plan', targetField: 'طب', targetProgramId: 'target-1', examDateIso: '2099-12-01',
      dailyMinutes: 45, learnerStage: 'grade12', studyMode: 'independent', active: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    } as const;
    const task = {
      id: 'today / next', commitmentId: commitment.id, dateIso, subject: base.subject,
      activity: 'study_practice', title: 'درس بعدی', estMinutes: 15, status: 'pending', order: 2,
    } as const;
    await saveCommitmentAndPlan(commitment, [
      { ...task, id: 'completed-first', title: 'درس تکمیل‌شده', status: 'done', order: 1 },
      task,
    ]);
    await recordStudyAnswer();
    await show('/');
    await ready(() => expect(host.querySelector('[data-mission=today_plan]')).not.toBeNull());
    expect(host.querySelector('.onboarding-flow')).toBeNull();
    expect(host.querySelectorAll('.home-study .btn-primary')).toHaveLength(1);
    await act(async () => host.querySelector<HTMLAnchorElement>('a.home-study-primary')!.click());
    await ready(() => {
      const currentTask = host.querySelector('.plan-task-card[aria-current="true"]');
      expect(currentTask?.textContent).toContain(task.title);
      expect(document.activeElement).toBe(currentTask);
    });
  });

  it('updates the daily target in Settings and counts a practice answer once despite repeat input', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/settings');
    await act(async () => button('۳۰').click());
    expect(getDailyTarget()).toBe(30);
    expect(button('۳۰').getAttribute('aria-pressed')).toBe('true');
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href="/stats"]')!.click());
    await ready(() => expect(host.querySelector('.daily-goal-ring')?.getAttribute('aria-valuemax')).toBe('30'));
    await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/"]')!.click());
    await ready(() => expect(host.querySelector('a.home-study-primary')).not.toBeNull());
    await act(async () => host.querySelector<HTMLAnchorElement>('a.home-study-primary')!.click());
    await ready(() => expect(host.querySelector('.study-question')).not.toBeNull());
    const option = host.querySelectorAll<HTMLButtonElement>('.option')[getCorrectIndex(base)];
    await act(async () => { option.click(); option.click(); });
    await ready(() => expect(button(t('bank.finish')).disabled).toBe(false));
    await act(async () => button(t('bank.finish')).click());
    await ready(() => expect(host.querySelector('a[href="/"]')).not.toBeNull());
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/"]')!.click());
    await ready(() => expect(host.querySelector('.home-weekly-momentum')?.textContent).toBe(t('surface.weekly', { count: '۱' })));
    await act(async () => host.querySelector<HTMLAnchorElement>('.bottom-nav a[href="/settings"]')!.click());
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href="/stats"]')!.click());
    await ready(() => expect(host.querySelector('.daily-goal-ring')?.getAttribute('aria-valuenow')).toBe('1'));
  });
});

describe('focused study preferences and answer elimination', () => {
  const options = () => [...host.querySelectorAll<HTMLButtonElement>('.question-view .option')];
  const strikes = () => [...host.querySelectorAll<HTMLButtonElement>('.question-view .option-strike')];

  it('unselects when striking a chosen answer, remembers marks across navigation, and clears memory on finish', async () => {
    await seedBankIfNeeded(db, [base, { ...base, id: 'elimination-exam-second' }], BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: 2 }, durationSec: 180 });
    const firstId = active.questionIds[0];
    const marks = examOptionElimination(active.attemptId);
    await show('/exam/run');
    await ready(() => expect(strikes()).toHaveLength(4));
    await act(async () => options()[0].click());
    expect(options()[0].getAttribute('aria-pressed')).toBe('true');
    await act(async () => strikes()[0].click());
    expect(strikes()[0].getAttribute('aria-pressed')).toBe('true');
    expect(options()[0].getAttribute('aria-pressed')).toBe('false');
    expect(options()[0].className).toContain('option-eliminated');
    await ready(async () => expect((await getActiveExam())?.answers[firstId]).toBeNull());
    await key('ArrowLeft');
    expect(strikes()[0].getAttribute('aria-pressed')).toBe('false');
    await key('ArrowRight');
    expect(strikes()[0].getAttribute('aria-pressed')).toBe('true');
    await act(async () => options()[0].click());
    expect(strikes()[0].getAttribute('aria-pressed')).toBe('false');
    expect(options()[0].getAttribute('aria-pressed')).toBe('true');
    await act(async () => strikes()[1].click());
    expect(marks.get(firstId)).toEqual([1]);
    await act(async () => button(t('runner.submitEarly')).click());
    await act(async () => button(t('runner.confirmSubmit'), host.querySelector('dialog')!).click());
    await ready(() => expect(host.querySelector('.report-list')).not.toBeNull());
    expect(marks.get(firstId)).toEqual([]);
  });

  it('restores a marked practice choice on selection and hides elimination once graded', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/bank?practice=1');
    await ready(() => expect(strikes()).toHaveLength(4));
    await act(async () => strikes()[getCorrectIndex(base)].click());
    expect(options()[getCorrectIndex(base)].className).toContain('option-eliminated');
    await choosePracticeAnswer(options()[getCorrectIndex(base)]);
    expect(strikes()).toHaveLength(0);
    expect(options()[getCorrectIndex(base)].className).toContain('option-correct');
    expect(host.querySelector('.explanation-callout')).not.toBeNull();
    await act(async () => button(t('bank.finish')).click());
    await ready(() => expect(host.querySelector('.practice-result')).not.toBeNull());
    await act(async () => button(t('practice.back')).click());
    await ready(() => expect(button(t('bank.startPractice')).disabled).toBe(false));
    await act(async () => button(t('bank.startPractice')).click());
    await ready(() => expect(strikes()).toHaveLength(4));
    expect(strikes().every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('round-trips saved Sepia in v2 and preserves local theme on older and invalid backups', async () => {
    try {
      applyTheme('sepia');
      const backup = await exportProgressBackup();
      expect(backup).toMatchObject({ schemaVersion: 3, preferences: { theme: 'sepia' } });
      applyTheme('dark');
      await expect(importProgressBackup(JSON.stringify({ ...backup, preferences: { theme: 'ultraviolet' } }))).rejects.toThrow();
      expect(getSavedTheme()).toBe('dark');
      await importProgressBackup(JSON.stringify(backup));
      expect(getSavedTheme()).toBe('sepia');
      expect(document.documentElement.dataset.theme).toBe('sepia');
      delete backup.preferences;
      applyTheme('light');
      await importProgressBackup(JSON.stringify(backup));
      expect(getSavedTheme()).toBe('light');
    } finally { localStorage.removeItem('kankor-theme'); }
  });

  it('lets learners disable swipe persistently in Settings', async () => {
    try {
      await show('/settings');
      const toggle = host.querySelector<HTMLButtonElement>(`button[role=switch][aria-label="${t('settings.swipeNavigation')}"]`)!;
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      await act(async () => toggle.click());
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      expect(localStorage.getItem('kankor-swipe-navigation')).toBe('off');
    } finally { localStorage.removeItem('kankor-swipe-navigation'); }
  });
});

describe('retrying from a saved report', () => {
  it('starts only the still-installed missed questions in original order without changing a different active exam', async () => {
    const rows = ['correct', 'wrong', 'blank', 'removed'].map((id) => ({
      ...base, id: `retry-${id}`, question: `Retry fixture ${id}`,
    }));
    await seedBankIfNeeded(db, rows, BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: rows.length }, durationSec: 180 });
    const correct = getCorrectIndex(base);
    const attempt = await finishExam({
      ...active, answers: { 'retry-correct': correct, 'retry-wrong': (correct + 1) % 4 },
    });
    await db.questions.delete('retry-removed');
    const other = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 180 });
    const expected = active.questionIds.filter((id) => id === 'retry-wrong' || id === 'retry-blank');
    await show(`/report/${attempt.id}`);
    const retry = () => host.querySelector<HTMLAnchorElement>('.report-retry');
    await ready(() => expect(retry()?.textContent).toBe(t('report.retryMissed', { count: '۲' })));
    await act(async () => retry()!.click());
    await ready(() => expect(host.querySelector('.study-counter')?.textContent).toBe('۱ / ۲'));
    const stem = () => host.querySelector('.study-question .question-stem')?.textContent;
    expect(stem()).toBe(rows.find(({ id }) => id === expected[0])?.question);
    await choosePracticeAnswer(host.querySelector<HTMLButtonElement>('.study-question .option')!);
    expect(host.querySelector('.explanation-callout')).not.toBeNull();
    await act(async () => button(t('runner.next')).click());
    expect(stem()).toBe(rows.find(({ id }) => id === expected[1])?.question);
    await act(async () => { expect((await getActiveExam())?.attemptId).toBe(other.attemptId); });
    await act(async () => { expect(await db.attempts.count()).toBe(1); });
  });

  it('shows a completion badge for a perfect result', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 60 });
    const attempt = await finishExam({ ...active, answers: { [base.id]: getCorrectIndex(base) } });
    await show(`/report/${attempt.id}`);
    await ready(() => expect(host.querySelector('.report-perfect')?.textContent).toBe(t('report.perfect')));
    expect(host.querySelector('.report-retry')).toBeNull();
  });
});

describe('actionable empty states', () => {
  const scrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  });
  afterEach(() => {
    if (scrollIntoView) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoView);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  it.each([
    ['/forms', 'forms.emptyTitle', '/settings#packs', 'common.settings'],
    ['/review', 'empty.reviewTitle', '/bank?practice=1', 'bank.title'],
    ['/stats', 'empty.statsTitle', '/exam?mode=diagnostic', 'exam.title'],
    ['/plan', 'plan.personalPlan', '/plan/setup', 'planSetup.title'],
    ['/bank?scope=recentMistakes', 'empty.bankMistakesTitle', '/exam', 'exam.title'],
  ] as const)('shows localized guidance and a working primary destination on %s', async (path, title, target, nextTitle) => {
    await show(path);
    const empty = () => host.querySelector('.actionable-empty');
    await ready(() => expect(empty()?.querySelector('h2')?.textContent).toBe(t(title)));
    expect(empty()?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const primary = empty()!.querySelector<HTMLAnchorElement>('.btn-primary')!;
    expect(primary.getAttribute('href')).toBe(target);
    await act(async () => primary.click());
    await ready(() => expect(host.querySelector('main h1')?.textContent).toBe(t(nextTitle)));
    if (path === '/stats') {
      expect(host.querySelector('.exam-mode[aria-pressed=true]')?.textContent).toContain(t('diagnostic.title'));
    }
  });

  it('browses all questions from empty Saved and clears a debounced no-match search', async () => {
    await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
    await show('/bank?scope=saved');
    await ready(() => expect(host.querySelector('.actionable-empty h2')?.textContent).toBe(t('empty.bankSavedTitle')));
    await act(async () => button(t('empty.bankBrowse')).click());
    await ready(() => expect(host.querySelectorAll('.bank-row')).toHaveLength(1));

    const input = host.querySelector<HTMLInputElement>('input[type=search]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set!;
    await act(async () => {
      setValue.call(input, 'no matching question');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await ready(() => expect(host.querySelector('.actionable-empty h2')?.textContent).toBe(t('empty.bankResultsTitle')));
    await act(async () => button(t('empty.bankClear')).click());
    await ready(() => expect(host.querySelectorAll('.bank-row')).toHaveLength(1));
    expect(host.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('');
  });
});

it('guards a dirty exam from unload after a failed pause and stays until the save succeeds', async () => {
  await seedBankIfNeeded(db, [base], BANK_VERSION, 'prod');
  const active = await startExam({ mode: 'subject', counts: { [base.subject]: 1 }, durationSec: 180 });
  await show('/exam/run');
  await ready(() => expect(host.querySelector('.study-question')).not.toBeNull());
  const clean = new Event('beforeunload', { cancelable: true });
  expect(window.dispatchEvent(clean)).toBe(true);

  await act(async () => { window.dispatchEvent(new Event('kankor:hardware-back')); });
  const put = vi.spyOn(db.activeExam, 'put').mockRejectedValueOnce(new Error('Cannot save'));
  try {
    await act(async () => button(t('back.saveHome')).click());
    await ready(() => expect(host.textContent).toContain(t('runner.saveError')));
    expect(host.querySelector('.study-question')).not.toBeNull();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  } finally { put.mockRestore(); }

  await act(async () => { window.dispatchEvent(new Event('kankor:hardware-back')); });
  await act(async () => button(t('back.saveHome')).click());
  await ready(() => expect(host.querySelector('a.home-study-primary')?.textContent).toBe(t('home.resumeExam')));
  expect((await getActiveExam())?.attemptId).toBe(active.attemptId);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});
