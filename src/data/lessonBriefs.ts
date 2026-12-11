import rawBriefs from './lessonBriefs.json';
import { getCurriculumNode } from './curriculum';
import type { CurriculumNode } from './schema';
import type { AppLang } from '../lib/i18n';
import { segmentMathText } from '../logic/mathText';

export interface LocalizedText {
  fa: string;
  ps: string;
}

export interface FormulaBlankCard {
  id: string;
  title: LocalizedText;
  expression: string;
  clozeExpression: string;
  answer: string;
  distractors: Array<{ text: string; whyWrong: LocalizedText }>;
  note: LocalizedText;
}

export interface ConfusionPairCard {
  id: string;
  leftTitle: LocalizedText;
  rightTitle: LocalizedText;
  leftPoints: LocalizedText[];
  rightPoints: LocalizedText[];
  quizItems: Array<{ id: string; statement: LocalizedText; side: 'left' | 'right'; reason: LocalizedText }>;
}

export interface LessonBrief {
  nodeId: string;
  verified: boolean;
  /** The curriculum supplies the canonical Dari title. */
  titlePs?: string;
  summary: LocalizedText;
  formulas: FormulaBlankCard[];
  confusions: ConfusionPairCard[];
}

export type ApprovedLesson = LessonBrief & { verified: true; node: CurriculumNode };
export const LESSON_BLANK = '[؟]';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, max = 240): value is string {
  return typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= max &&
    !/[\r\n\u202A-\u202E\u2066-\u2069]/u.test(value);
}

function cardId(value: unknown): value is string {
  return text(value, 70) && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value);
}

function bilingual(value: unknown, max?: number): value is LocalizedText {
  return record(value) && text(value.fa, max) && text(value.ps, max) &&
    /(?=\p{Script=Arabic})\p{Letter}/u.test(value.fa) && /(?=\p{Script=Arabic})\p{Letter}/u.test(value.ps);
}

function distinctText(values: readonly string[]): boolean {
  const keys = values.map((value) => value.normalize('NFKC').replace(/[۰-۹٠-٩]/gu, (digit) =>
    String('۰۱۲۳۴۵۶۷۸۹'.includes(digit) ? '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) : '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)),
  ).replace(/[−–]/gu, '-').replace(/[·⋅×]/gu, '*').replace(/\s/gu, ''));
  return new Set(keys).size === keys.length;
}

function formulaText(value: unknown): value is string {
  if (!text(value) || value.includes('$')) return false;
  const segments = segmentMathText(`$${value}$`);
  return segments.length === 1 && segments[0].isMath && segments[0].text === value;
}

function formula(value: unknown): value is FormulaBlankCard {
  if (!record(value) || !cardId(value.id) || !bilingual(value.title) || !bilingual(value.note) ||
      !formulaText(value.expression) || !formulaText(value.clozeExpression) || !formulaText(value.answer) ||
      !Array.isArray(value.distractors) || value.distractors.length !== 3 ||
      !value.distractors.every((item) => record(item) && formulaText(item.text) && bilingual(item.whyWrong))) return false;
  const { expression, clozeExpression, answer, distractors } = value as unknown as FormulaBlankCard;
  return !answer.includes(LESSON_BLANK) && clozeExpression.split(LESSON_BLANK).length === 2 &&
    clozeExpression.replace(LESSON_BLANK, () => answer) === expression &&
    distractors.every(({ text }) => !text.includes(LESSON_BLANK)) &&
    distinctText([answer, ...distractors.map((item) => item.text)]) &&
    (['fa', 'ps'] as const).every((lang) => distinctText(distractors.map(({ whyWrong }) => whyWrong[lang])));
}

function twoPoints(value: unknown): value is LocalizedText[] {
  return Array.isArray(value) && value.length === 2 && value.every((point) => bilingual(point)) &&
    value[0].fa !== value[1].fa && value[0].ps !== value[1].ps;
}

function comparison(value: unknown): value is ConfusionPairCard {
  if (!record(value) || !cardId(value.id) || !bilingual(value.leftTitle) || !bilingual(value.rightTitle) ||
      value.leftTitle.fa === value.rightTitle.fa || value.leftTitle.ps === value.rightTitle.ps ||
      !twoPoints(value.leftPoints) || !twoPoints(value.rightPoints) ||
      !Array.isArray(value.quizItems) || !value.quizItems.length ||
      !value.quizItems.every((item) => record(item) && cardId(item.id) && bilingual(item.statement) &&
        bilingual(item.reason) && (item.side === 'left' || item.side === 'right'))) return false;
  const items = (value as unknown as ConfusionPairCard).quizItems;
  return new Set(items.map(({ id }) => id)).size === items.length &&
    distinctText(items.map(({ statement }) => statement.fa)) && distinctText(items.map(({ statement }) => statement.ps));
}

export function readLessonBriefs(input: unknown): ApprovedLesson[] {
  if (!Array.isArray(input)) return [];
  const nodeIds = new Map<string, number>();
  for (const value of input) {
    if (record(value) && typeof value.nodeId === 'string') {
      nodeIds.set(value.nodeId, (nodeIds.get(value.nodeId) ?? 0) + 1);
    }
  }

  return input.flatMap((value): ApprovedLesson[] => {
    if (!record(value) || value.verified !== true || typeof value.nodeId !== 'string' ||
        nodeIds.get(value.nodeId) !== 1 || !bilingual(value.summary, 340) ||
        (value.titlePs !== undefined && (!text(value.titlePs) || !/(?=\p{Script=Arabic})\p{Letter}/u.test(value.titlePs))) ||
        !Array.isArray(value.formulas) || !value.formulas.every(formula) ||
        !Array.isArray(value.confusions) || !value.confusions.every(comparison)) return [];
    const node = getCurriculumNode(value.nodeId);
    const ids = [...value.formulas, ...value.confusions].map(({ id }) => id);
    if (!node || !ids.length || new Set(ids).size !== ids.length) return [];
    return [{ ...(value as unknown as LessonBrief), node, verified: true }];
  });
}

export const LESSON_BRIEFS: readonly ApprovedLesson[] = readLessonBriefs(rawBriefs);
const lessonsById = new Map(LESSON_BRIEFS.map((lesson) => [lesson.nodeId, lesson]));

export function getLessonBrief(nodeId: string | undefined) {
  return nodeId ? lessonsById.get(nodeId) : undefined;
}

export function getLessonFormula(nodeId: string, formulaId: string) {
  return getLessonBrief(nodeId)?.formulas.find(({ id }) => id === formulaId);
}

export function briefText(value: LocalizedText, lang: AppLang) {
  return lang === 'ps-AF' ? value.ps : value.fa;
}

export function lessonTitle(lesson: ApprovedLesson, lang: AppLang) {
  return lang === 'ps-AF' ? lesson.titlePs ?? lesson.node.title : lesson.node.title;
}

export function lessonPath(nodeId: string, formulaId?: string) {
  return `/lesson/${nodeId}${formulaId ? `#formula-${formulaId}` : ''}`;
}
