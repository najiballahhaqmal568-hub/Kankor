import type { TranslationKey } from './i18n';

export interface PaceSample {
  averageSec: number;
  accuracy: number;
  count: number;
}

interface CoachMetrics {
  pace?: { latest: PaceSample; prior: PaceSample };
  taggedMistakes: number;
  carelessMistakes: number;
  streakDays: number;
  streakStatus: 'none' | 'active' | 'at-risk';
  hasStudyHistory: boolean;
}

export function studyCoachCopy(metrics: CoachMetrics): { key: TranslationKey; days?: number } {
  const { pace, taggedMistakes, carelessMistakes, streakDays, streakStatus, hasStudyHistory } = metrics;
  if (pace && pace.latest.count >= 3 && pace.prior.count >= 3 && pace.latest.averageSec > 0 &&
      pace.latest.averageSec <= pace.prior.averageSec * 0.9 && pace.latest.accuracy >= pace.prior.accuracy) {
    return { key: 'coach.pace' };
  }
  if (taggedMistakes >= 3 && carelessMistakes * 2 > taggedMistakes) return { key: 'coach.careless' };
  if (streakDays >= 3 && streakStatus === 'active') return { key: 'coach.streak', days: streakDays };
  if (hasStudyHistory && streakDays === 0) return { key: 'coach.restart' };
  return { key: hasStudyHistory ? 'coach.steady' : 'coach.start' };
}
