// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { CALC_PACE_TARGET_SECONDS } from '../data/calcClub';
import { LESSON_BLANK } from '../data/lessonBriefs';
import { getQuestionFormulaRecall } from '../data/questionFormulaRecall';
import { getCorrectIndex, type MistakeTag, type Question } from '../data/schema';
import { db } from '../db/db';
import { getMistakeAnswer, recordStudyResponse, studyMistakeAnswer } from '../db/mistakeAnswers';
import { faNum } from '../lib/format';
import { setLang, t, type TranslationKey } from '../lib/i18n';
import MistakeCausePicker from './MistakeCausePicker';

const trigonometry = ALL_QUESTIONS.find(({ id }) => id === 'rahnamoon-1405-q30')!;
const sameChapterDifferentFormula = ALL_QUESTIONS.find(({ id }) => id === 'rahnamoon-1405-q26')!;
const quadratic = ALL_QUESTIONS.find(({ id }) => id === 'rahnamoon-1405-q40')!;
const attemptId = 'repair-test';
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
  setLang('fa-AF');
  vi.unstubAllGlobals();
  await db.delete();
});

function button(key: TranslationKey, scope: ParentNode = host) {
  const control = [...scope.querySelectorAll('button')].find((item) => item.textContent?.trim() === t(key));
  if (!control) throw new Error(`Missing button ${key}`);
  return control;
}

async function show(question: Question) {
  const selectedIndex = question.options.findIndex((option) => !option.correct);
  const answer = studyMistakeAnswer(attemptId, question, selectedIndex, 'practice');
  await recordStudyResponse(answer);
  await act(async () => root.render(<MistakeCausePicker answer={answer} question={question} />));
  return answer;
}

async function chooseCause(cause: MistakeTag, pressed = true) {
  const control = button(`mistake.cause.${cause}`);
  await act(async () => {
    control.click();
    await vi.waitFor(async () => {
      const saved = await db.answers.where('attemptId').equals(attemptId).first();
      expect(saved?.mistakeTag).toBe(pressed ? cause : undefined);
    });
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(control.getAttribute('aria-pressed')).toBe(String(pressed));
}

async function open(key: TranslationKey) {
  const trigger = button(key);
  await act(async () => trigger.click());
  const sheet = host.querySelector('dialog[open]');
  expect(sheet?.querySelector('h2')?.textContent).toBe(t(key));
  return { trigger, sheet: sheet! };
}

it('opens an exact formula directly in recall mode, retains the cause, and restores focus', async () => {
  await show(trigonometry);
  await chooseCause('forgot');
  const { trigger, sheet } = await open('dna.recallFormula');
  expect(sheet.querySelector('.lesson-equation')?.textContent).toContain(LESSON_BLANK);
  expect(sheet.querySelectorAll('.lesson-options button')).toHaveLength(4);
  await act(async () => sheet.querySelector<HTMLButtonElement>('.lesson-options button')!.click());
  expect(sheet.querySelector('.lesson-equation')?.textContent).not.toContain(LESSON_BLANK);
  await act(async () => button('study.closeMap', sheet).click());
  expect(host.querySelector('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect((await getMistakeAnswer(attemptId, trigonometry.id))?.mistakeTag).toBe('forgot');
  await chooseCause('forgot', false);
  expect(host.querySelector('[aria-haspopup="dialog"]')).toBeNull();
});

it('reviews the original explanation when another formula in the same chapter is irrelevant', async () => {
  await show(sameChapterDifferentFormula);
  await chooseCause('forgot');
  const { sheet } = await open('dna.reviewExplanation');
  expect(sheet.querySelector('.lesson-card')).toBeNull();
  expect(sheet.textContent).toContain(sameChapterDifferentFormula.explanation);
});

it('compares the recorded wrong choice and correct choice with their distinct reasons in Pashto UI', async () => {
  setLang('ps-AF');
  const { selectedIndex } = await show(trigonometry);
  await chooseCause('between_two');
  const { sheet } = await open('dna.compareOptions');
  const selected = trigonometry.options[selectedIndex!];
  const correct = trigonometry.options[getCorrectIndex(trigonometry)];
  const wrongPanel = sheet.querySelector('.is-wrong-selected');
  const correctPanel = sheet.querySelector('.is-correct');
  expect(wrongPanel?.textContent).toContain(selected.text);
  expect(wrongPanel?.textContent).toContain(selected.why_wrong);
  expect(correctPanel?.textContent).toContain(correct.text);
  expect(correctPanel?.textContent).toContain(trigonometry.explanation);
  expect(correctPanel?.textContent).toContain(correct.why_correct);
});

it.each([
  { question: trigonometry, category: 'trig_angles' },
  { question: quadratic, category: 'fast_percent_digits' },
] as const)('uses the existing short calculation drill for $category', async ({ question, category }) => {
  const original = await show(question);
  await chooseCause('calculation');
  const { sheet } = await open('dna.practiceCalculation');
  expect(sheet.textContent).toContain(t(`calc.category.${category}`));
  expect(sheet.textContent).toContain(t('context.calculation', { seconds: faNum(CALC_PACE_TARGET_SECONDS) }));
  expect(sheet.querySelector('[role="timer"]')).toBeNull();
  expect(sheet.querySelectorAll('.calc-options button')).toHaveLength(4);
  await act(async () => sheet.querySelector<HTMLButtonElement>('.calc-options button')!.click());
  expect(sheet.querySelector('.calc-feedback .explanation-callout')?.textContent).toContain(t('calc.shortcut'));
  expect(sheet.querySelectorAll('.calc-options button:disabled')).toHaveLength(4);
  expect((await getMistakeAnswer(attemptId, question.id))?.selectedIndex).toBe(original.selectedIndex);
  expect(await db.answers.count()).toBe(1);
});

it('requires a verified exact question and curriculum node before attaching a card', () => {
  for (const [number, formulaId] of [[30, 'half-turn'], [40, 'discriminant'], [48, 'mass-number']] as const) {
    for (const prefix of ['rahnamoon-1405-q', 'rahnamoon-1405-r1-q']) {
      const question = ALL_QUESTIONS.find(({ id }) => id === `${prefix}${number}`)!;
      expect(getQuestionFormulaRecall(question)?.id).toBe(formulaId);
    }
  }
  expect(getQuestionFormulaRecall({ ...trigonometry, verified: false })).toBeUndefined();
  expect(getQuestionFormulaRecall({ ...trigonometry, curriculum_node_id: quadratic.curriculum_node_id })).toBeUndefined();
  expect(getQuestionFormulaRecall(sameChapterDifferentFormula)).toBeUndefined();
});
