import type { FieldWeightProfile } from '../data/fieldWeights';
import type { MistakeTag, Question, SubjectId } from '../data/schema';
import { computeMistakeDna } from './mistakeAnalytics';

export const STUDY_WINDOW_DAYS = 7;
export const NEAR_MASTERY_MIN = 0.4;
export const NEAR_MASTERY_MAX = 0.75;
const MAINTENANCE_ACCURACY = 0.85;
const SLOW_WRONG_SECONDS = 90;
const QUICK_TAGS: ReadonlySet<MistakeTag> = new Set(['rushed', 'forgot', 'calculation']);

interface StudyAnswer {
  questionId: string;
  subject?: SubjectId;
  topic?: string;
  isCorrect: boolean;
  timeSpentMs?: number;
  mistakeTag?: MistakeTag;
}

interface TopicEvidence {
  subject: SubjectId;
  topic: string;
  attempts: number;
  accuracy: number;
  wrongCount: number;
}

type ReasonKey = 'slowWrong' | 'conceptGap' | 'quickMistakes' | 'nearMastery' | 'accuracyGap';

interface StudyPriority extends TopicEvidence {
  missionType: 'quick_win' | 'deep_study';
  priorityScore: number;
  dominantMistakeTag?: MistakeTag;
  avgWrongSec?: number;
  reasonKey: ReasonKey;
}

export function computeStudyRoi({ answers, questionsById, fieldStrategy, minAttempts = 3, eligibleTopics }: {
  answers: readonly StudyAnswer[];
  questionsById?: ReadonlyMap<string, Pick<Question, 'subject' | 'topic'>>;
  fieldStrategy?: Pick<FieldWeightProfile, 'field' | 'weights'>;
  minAttempts?: number;
  eligibleTopics?: ReadonlySet<string>;
}) {
  const groups = new Map<string, { subject: SubjectId; topic: string; attempts: number; wrong: StudyAnswer[] }>();
  for (const answer of answers) {
    const question = questionsById?.get(answer.questionId);
    const subject = answer.subject?.trim() || question?.subject;
    const topic = answer.topic?.trim() || question?.topic;
    if (!subject || !topic) continue;
    const key = JSON.stringify([subject, topic]);
    if (eligibleTopics && !eligibleTopics.has(key)) continue;
    const entry = groups.get(key) ?? { subject, topic, attempts: 0, wrong: [] };
    entry.attempts++;
    if (!answer.isCorrect) entry.wrong.push(answer);
    groups.set(key, entry);
  }

  const lowSampleTopics: TopicEvidence[] = [];
  const maintenanceTopics: TopicEvidence[] = [];
  const priorities: StudyPriority[] = [];
  for (const { subject, topic, attempts, wrong } of groups.values()) {
    const accuracy = (attempts - wrong.length) / attempts;
    const evidence = { subject, topic, attempts, accuracy, wrongCount: wrong.length };
    if (attempts < minAttempts) { lowSampleTopics.push(evidence); continue; }
    if (accuracy >= MAINTENANCE_ACCURACY) { maintenanceTopics.push(evidence); continue; }

    const dna = computeMistakeDna(wrong.map(({ mistakeTag }) => ({ subject, mistakeTag })), 'exam');
    const quickCount = dna.breakdown.reduce((sum, { tag, count }) => sum + (QUICK_TAGS.has(tag) ? count : 0), 0);
    const quickMajority = quickCount * 2 > dna.taggedCount;
    const conceptShare = dna.breakdown.find(({ tag }) => tag === 'concept')?.share ?? 0;
    const timed = wrong.flatMap(({ timeSpentMs }) =>
      timeSpentMs !== undefined && Number.isFinite(timeSpentMs) && timeSpentMs > 0 ? [timeSpentMs] : []);
    const avgWrongSec = timed.length ? timed.reduce((sum, ms) => sum + ms, 0) / timed.length / 1000 : undefined;
    const slowWrong = avgWrongSec !== undefined && avgWrongSec >= SLOW_WRONG_SECONDS;
    const conceptGap = accuracy < NEAR_MASTERY_MIN && conceptShare > 0.5;
    const nearMastery = accuracy >= NEAR_MASTERY_MIN && accuracy <= NEAR_MASTERY_MAX;
    const weight = fieldStrategy?.weights[subject] ?? 1;
    const boost = (nearMastery ? 1.25 : 1) * (quickMajority ? 1.20 : 1);

    priorities.push({
      ...evidence, priorityScore: (1 - accuracy) * weight * boost,
      missionType: slowWrong || conceptGap ? 'deep_study' : 'quick_win',
      dominantMistakeTag: dna.dominantTag, avgWrongSec,
      reasonKey: slowWrong ? 'slowWrong' : conceptGap ? 'conceptGap' : quickMajority ? 'quickMistakes'
        : nearMastery ? 'nearMastery' : 'accuracyGap',
    });
  }

  priorities.sort((a, b) => b.priorityScore - a.priorityScore || b.attempts - a.attempts ||
    a.subject.localeCompare(b.subject, 'fa') || a.topic.localeCompare(b.topic, 'fa'));
  const deepStudyCount = priorities.filter(({ missionType }) => missionType === 'deep_study').length;
  return {
    hasEnoughData: priorities.length + maintenanceTopics.length > 0,
    usedFieldStrategy: fieldStrategy !== undefined, targetFieldName: fieldStrategy?.field,
    topPriorities: priorities.slice(0, 5), lowSampleTopics, maintenanceTopics,
    bestQuickWin: priorities.find(({ missionType }) => missionType === 'quick_win'),
    quickWinCount: priorities.length - deepStudyCount, deepStudyCount,
  };
}
