import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { readStudyActivity } from '../db/studyActivity';
import type { Attempt, SubjectId } from '../data/schema';
import { localStudyDate } from './dailyGoal';
import { diagnosticGroupEntries, type DiagnosticGroup } from './diagnostic';
import type { PaceSample } from './studyCoachCopy';

const BOOKLET_WEIGHTS: Record<DiagnosticGroup, number> = { math: 43, natural: 42, social: 39, languages: 36 };

export interface GroupMastery {
  group: DiagnosticGroup;
  weight: number;
  answered: number;
  correct: number;
  covered: number;
  available: number;
}

export function useStudyStats() {
  return useLiveQuery(() => db.transaction('r', db.attempts, db.answers, db.questions, db.meta, async () => {
    const latest = await db.attempts.orderBy('finishedAt').reverse().limit(20).toArray();
    const activity = new Map((await readStudyActivity()).map(({ dateIso, count }) => [dateIso, count]));
    const subjects = new Map<SubjectId, { subject: SubjectId; correct: number; total: number }>();
    const answeredIds = new Set<string>();
    const timings = new Map<string, { seconds: number; correct: number; count: number }>();
    const latestIds = new Set(latest.map(({ id }) => id));
    let latestDiagnostic: Attempt | undefined;
    let studied = 0;
    let correct = 0;
    await db.attempts.each((attempt) => {
      const { finishedAt, perSubject } = attempt;
      if (attempt.mode === 'diagnostic' && (!latestDiagnostic || finishedAt > latestDiagnostic.finishedAt)) latestDiagnostic = attempt;
      let total = 0;
      for (const row of perSubject) {
        const answered = row.correct + row.wrong;
        if (!answered) continue;
        total += answered;
        correct += row.correct;
        const subject = subjects.get(row.subject) ?? { subject: row.subject, correct: 0, total: 0 };
        subject.correct += row.correct;
        subject.total += answered;
        subjects.set(row.subject, subject);
      }
      if (total) {
        const day = localStudyDate(finishedAt);
        studied += total;
        activity.set(day, (activity.get(day) ?? 0) + total);
      }
    });
    await db.answers.each((answer) => {
      if (answer.selectedIndex == null || answer.studyContext) return;
      answeredIds.add(answer.questionId);
      const seconds = answer.timeSpentMs != null ? answer.timeSpentMs / 1000 : answer.timeSpentSec;
      if (!latestIds.has(answer.attemptId) || !Number.isFinite(seconds) || seconds <= 0) return;
      const timing = timings.get(answer.attemptId) ?? { seconds: 0, correct: 0, count: 0 };
      timing.seconds += seconds;
      timing.correct += Number(answer.correct);
      timing.count++;
      timings.set(answer.attemptId, timing);
    });
    const groups: GroupMastery[] = await Promise.all(diagnosticGroupEntries.map(async ([group, members]) => {
      const ids = await db.questions.where('subject').anyOf([...members]).primaryKeys();
      let answered = 0;
      let right = 0;
      for (const subject of members) {
        answered += subjects.get(subject)?.total ?? 0;
        right += subjects.get(subject)?.correct ?? 0;
      }
      return { group, weight: BOOKLET_WEIGHTS[group], answered, correct: right,
        available: ids.length, covered: ids.filter((id) => answeredIds.has(id)).length };
    }));

    function paceSample(attempt: Attempt): PaceSample | undefined {
      const timing = timings.get(attempt.id);
      if (!timing || timing.count < 3) return undefined;
      return { averageSec: timing.seconds / timing.count, accuracy: timing.correct / timing.count, count: timing.count };
    }
    const current = latest[0];
    const baseline = current && latest.slice(1).find((candidate) => candidate.mode === current.mode && paceSample(candidate));
    const currentPace = current && paceSample(current);
    const priorPace = baseline && paceSample(baseline);
    const pace = currentPace && priorPace ? { latest: currentPace, prior: priorPace } : undefined;
    const readiness = latestDiagnostic && {
      subjects: latestDiagnostic.perSubject,
      answers: await db.answers.where('attemptId').equals(latestDiagnostic.id).toArray(),
    };
    return { latest, readiness, studied, accuracy: studied ? correct / studied : undefined, subjects: [...subjects.values()],
      activity: [...activity].map(([dateIso, count]) => ({ dateIso, count })), groups, pace };
  }).catch(() => null), []);
}
