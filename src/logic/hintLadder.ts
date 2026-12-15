import { getCorrectIndex, type Question } from '../data/schema';
import { normalizeSearchText } from '../lib/searchNormalize';

export type HintLevel = 0 | 1 | 2;

// Topic names in optional packs can name an answer even without a chapter reference.
export function topicBeforeAnswer(question: Question): string | null {
  const topic = normalizeSearchText(question.topic).replace(/\$/g, '');
  const overlaps = question.options.some(({ text }) => {
    const option = normalizeSearchText(text).replace(/\$/g, '').trim();
    return option && (option.length >= 4 ? topic.includes(option)
      : topic.split(/[\s\p{P}]+/u).includes(option));
  });
  return overlaps ? null : question.topic;
}

export function buildHintStepOne(question: Question) {
  const explanation = question.explanation.trim();
  // Require a second sentence and keep decimal points inside the first one.
  const end = /[.!?؟۔…]+(?=\s+\S)/u.exec(explanation);
  const first = end ? explanation.slice(0, end.index + end[0].length).trim() : '';
  const correct = normalizeSearchText(question.options[getCorrectIndex(question)]?.text ?? '').replace(/\$/g, '').trim();
  const folded = normalizeSearchText(first).replace(/\$/g, '');
  const directAnswer = /(?:گزینه\s*[ٔی]?\s*(?:درست|صحیح)|(?:پاسخ|جواب)\s+(?:درست|صحیح)|سم\s+ځواب|correct\s+(?:option|answer))/iu.test(folded);
  const matchesOption = correct.length >= 4 ? folded.includes(correct)
    : folded.split(/[\s\p{P}]+/u).includes(correct);
  const conceptCue = first && correct && !directAnswer && !matchesOption ? first : null;
  return { conceptCue };
}

export function selectEliminatedOptionIndices(question: Question): number[] {
  const correct = getCorrectIndex(question);
  const wrong = question.options.flatMap((option, index) => !option.correct && index !== correct ? [index] : []);
  if (correct < 0 || wrong.length < 2) return [];
  let hash = 0x811c9dc5;
  for (let index = 0; index < question.id.length; index++) hash = Math.imul(hash ^ question.id.charCodeAt(index), 0x01000193);
  const first = wrong.splice((hash >>> 0) % wrong.length, 1)[0];
  const second = wrong[((hash >>> 16) ^ (hash & 0xffff)) % wrong.length];
  return first < second ? [first, second] : [second, first];
}

export function adjustSm2QualityForHint(baseQuality: number, hintLevel: HintLevel, isCorrect: boolean): number {
  if (!isCorrect || hintLevel === 0) return baseQuality;
  return Math.min(baseQuality, hintLevel === 1 ? 3 : 2);
}
