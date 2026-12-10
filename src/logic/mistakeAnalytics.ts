import { isMistakeTag, MISTAKE_TAGS, type MistakeTag, type SubjectId } from '../data/schema';

export const RUSHED_ANSWER_SEC = 12;
export const MISTAKE_ADVICE_MIN = 5;

interface TimedAnswer {
  questionId: string;
  subject: SubjectId;
  topic?: string;
  isCorrect: boolean;
  isAnswered: boolean;
  timeSpentMs?: number;
}

export function computeTimeAutopsy({ answers, durationSec, totalQuestions }: {
  answers: readonly TimedAnswer[];
  durationSec: number;
  totalQuestions: number;
}) {
  const timed = answers.flatMap((answer) => {
    const ms = answer.timeSpentMs;
    return ms !== undefined && Number.isFinite(ms) && ms > 0 ? [{ ...answer, seconds: ms / 1000 }] : [];
  });
  if (timed.length === 0) return { hasTimingData: false as const };

  const idealPaceSec = Math.max(15, Math.round(durationSec / Math.max(1, totalQuestions)));
  const bleedThresholdSec = Math.max(90, Math.round(idealPaceSec * 2));
  const ordered = [...timed].sort((a, b) => a.seconds - b.seconds);
  const mid = Math.floor(ordered.length / 2);
  const medianSec = (ordered[mid].seconds + ordered[Math.floor((ordered.length - 1) / 2)].seconds) / 2;
  const bleedQuestions = timed.filter(({ seconds, isCorrect, isAnswered }) =>
    seconds >= bleedThresholdSec && (!isCorrect || !isAnswered)).sort((a, b) => b.seconds - a.seconds);
  const bySubject = new Map<SubjectId, { seconds: number; count: number }>();
  for (const { subject, seconds } of timed) {
    const entry = bySubject.get(subject) ?? { seconds: 0, count: 0 };
    entry.seconds += seconds;
    entry.count++;
    bySubject.set(subject, entry);
  }
  return {
    hasTimingData: true as const, idealPaceSec, medianSec, bleedThresholdSec, bleedQuestions,
    totalBleedSec: bleedQuestions.reduce((sum, { seconds }) => sum + seconds, 0),
    rushedWrongQuestions: timed.filter(({ isAnswered, isCorrect, seconds }) =>
      isAnswered && !isCorrect && seconds < RUSHED_ANSWER_SEC),
    unansweredCount: answers.filter(({ isAnswered }) => !isAnswered).length,
    subjectTiming: Array.from(bySubject, ([subject, { seconds, count }]) => ({ subject, averageSec: seconds / count, count })),
  };
}

type WrongAnswer = { subject: SubjectId; mistakeTag?: MistakeTag };
type TagCounts = Map<MistakeTag, number>;

function rank(counts: TagCounts, taggedCount: number) {
  return MISTAKE_TAGS.map((tag) => {
    const count = counts.get(tag) ?? 0;
    return { tag, count, share: taggedCount ? count / taggedCount : 0 };
  }).sort((a, b) => b.count - a.count);
}

/** Pass answered-wrong rows only. Equal counts use the published tag order. */
export function computeMistakeDna(answers: readonly WrongAnswer[], scope: 'exam' | 'history' = 'history') {
  const minimum = scope === 'exam' ? 1 : 3;
  const counts: TagCounts = new Map();
  const bySubject = new Map<SubjectId, { totalWrong: number; taggedCount: number; counts: TagCounts }>();
  let taggedCount = 0;
  for (const { subject, mistakeTag } of answers) {
    const row = bySubject.get(subject) ?? { totalWrong: 0, taggedCount: 0, counts: new Map() };
    row.totalWrong++;
    if (isMistakeTag(mistakeTag)) {
      taggedCount++;
      row.taggedCount++;
      counts.set(mistakeTag, (counts.get(mistakeTag) ?? 0) + 1);
      row.counts.set(mistakeTag, (row.counts.get(mistakeTag) ?? 0) + 1);
    }
    bySubject.set(subject, row);
  }
  const breakdown = rank(counts, taggedCount);
  return {
    totalWrong: answers.length, taggedCount, breakdown,
    dominantTag: taggedCount >= minimum ? breakdown[0].tag : undefined,
    bySubject: Array.from(bySubject, ([subject, row]) => ({
      subject, totalWrong: row.totalWrong, taggedCount: row.taggedCount,
      dominantTag: row.taggedCount >= minimum ? rank(row.counts, row.taggedCount)[0].tag : undefined,
    })),
  };
}
