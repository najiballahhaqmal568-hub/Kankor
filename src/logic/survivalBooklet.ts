import { getCorrectIndex, type Question, type SrsCard, type SubjectId } from '../data/schema';
import { faNum, faPercent } from '../lib/format';
import { subjectLabel, t, type AppLang } from '../lib/i18n';
import { computeMistakeDna } from './mistakeAnalytics';
import { indexStudyEvidence, type StudyEvidence } from './studyEvidence';

export const SURVIVAL_HOURS = 24;
export const RECOVERY_STREAK = 2;
const HARD_CARD_EASINESS = 2.1;
const MAX_PERSONAL_TRAPS = 3;

export function computeSurvivalBooklet({ questions, answers, srsCards, nowMs }: {
  questions: readonly Question[];
  answers: readonly StudyEvidence[];
  srsCards: readonly Pick<SrsCard, 'questionId' | 'easiness' | 'lastQuality'>[];
  nowMs: number;
}) {
  const questionsById = new Map(questions.map((question) => [question.id, question]));
  const { ordered, byQuestion } = indexStudyEvidence(answers, nowMs);
  const cards = new Map(srsCards.map((card) => [card.questionId, card]));
  const stubbornItems = Array.from(byQuestion).flatMap(([questionId, history]) => {
    const question = questionsById.get(questionId);
    if (!question) return [];
    const wrong = history.filter(({ correct }) => !correct);
    const lastWrong = wrong[wrong.length - 1];
    if (lastWrong?.selectedIndex == null) return [];
    const lastAnswer = history[history.length - 1];
    const lastIsCorrect = lastAnswer.correct;
    const recent = history.slice(-RECOVERY_STREAK);
    const recovered = recent.length === RECOVERY_STREAK && recent.every(({ correct, guessed }) => correct && !guessed);
    const card = cards.get(questionId);
    // Quality zero is a new card. Failing a scheduled review or resetting a card writes 1 or 2.
    const hard = card && (card.easiness <= HARD_CARD_EASINESS || (card.lastQuality > 0 && card.lastQuality < 3));
    if (recovered || (wrong.length < 2 && ((lastIsCorrect && !lastAnswer.guessed) || !hard))) return [];
    const latestTagged = wrong.reduce<StudyEvidence | undefined>((latest, answer) => {
      if (!answer.mistakeTag) return latest;
      const taggedAt = answer.mistakeTaggedAt ?? answer.answeredAt ?? 0;
      return !latest || taggedAt >= (latest.mistakeTaggedAt ?? latest.answeredAt ?? 0) ? answer : latest;
    }, undefined);
    const lastWrongOptionIndex = lastWrong.selectedIndex;
    return [{ question, wrongCount: wrong.length, correctCount: history.length - wrong.length,
      lastIsCorrect, lastWrongAt: lastWrong.answeredAt, lastWrongOptionIndex,
      explanation: question.explanation, selectedWhyWrong: question.options[lastWrongOptionIndex]?.why_wrong,
      mistakeTag: latestTagged?.mistakeTag }];
  }).sort((a, b) => b.wrongCount - a.wrongCount || (b.lastWrongAt ?? 0) - (a.lastWrongAt ?? 0) ||
    a.question.id.localeCompare(b.question.id));

  const bySubject = new Map<SubjectId, Map<string, typeof stubbornItems>>();
  for (const item of stubbornItems) {
    const { subject, topic } = item.question;
    const topics = bySubject.get(subject) ?? new Map<string, typeof stubbornItems>();
    const rows = topics.get(topic) ?? [];
    rows.push(item);
    topics.set(topic, rows);
    bySubject.set(subject, topics);
  }
  const dna = computeMistakeDna(ordered.flatMap((answer) => {
    const subject = questionsById.get(answer.questionId)?.subject ?? answer.subject;
    return subject && !answer.correct ? [{ subject, mistakeTag: answer.mistakeTag }] : [];
  }));
  return { stubbornItems, bySubject, personalTraps: dna.breakdown.filter(({ count }) => count > 0).slice(0, MAX_PERSONAL_TRAPS) };
}

type Booklet = ReturnType<typeof computeSurvivalBooklet>;

/** Produces plain Markdown for local sharing. The UI never interprets it as HTML. */
export function formatSurvivalMarkdown(booklet: Booklet, lang: AppLang, subject?: SubjectId): string {
  const title = t('survival.title', { hours: faNum(SURVIVAL_HOURS, lang) }, lang);
  const lines = [`# ${title}`];
  const top = booklet.personalTraps[0];
  if (top) {
    lines.push('', `## ${t('survival.traps', undefined, lang)}`);
    for (const { tag, share } of booklet.personalTraps) {
      lines.push(`- ${t(`mistake.cause.${tag}`, undefined, lang)} · ${faPercent(share, lang)}`);
    }
    lines.push('', t(`dna.advice.${top.tag}`, undefined, lang));
  }
  let hasItems = false;
  for (const [id, topics] of booklet.bySubject) {
    if (subject !== undefined && id !== subject) continue;
    lines.push('', `## ${subjectLabel(id, lang)}`);
    for (const [topic, items] of topics) {
      lines.push('', `### ${topic}`);
      for (const { question, explanation, lastWrongOptionIndex, selectedWhyWrong, mistakeTag } of items) {
        hasItems = true;
        lines.push('', question.question);
        if (question.chapter_ref) lines.push(question.chapter_ref);
        lines.push(`- ${t('survival.correctOption', { option: question.options[getCorrectIndex(question)]?.text ?? '' }, lang)}`,
          `- ${explanation}`);
        const option = question.options[lastWrongOptionIndex]?.text;
        if (option) lines.push(`- ${t('survival.lastWrongOption', { option }, lang)}`);
        if (selectedWhyWrong) lines.push(`- ${selectedWhyWrong}`);
        if (mistakeTag) lines.push(`- ${t(`mistake.cause.${mistakeTag}`, undefined, lang)}`);
      }
    }
  }
  if (!hasItems) lines.push('', t('survival.empty', { count: faNum(RECOVERY_STREAK, lang) }, lang));
  return `${lines.join('\n')}\n`;
}
