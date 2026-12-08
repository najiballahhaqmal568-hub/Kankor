import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { SubjectId } from '../data/schema';

export function useStudyStats() {
  return useLiveQuery(async () => {
    let studied = 0;
    let correct = 0;
    const subjects = new Map<SubjectId, { subject: SubjectId; correct: number; total: number }>();
    try {
      await db.attempts.each((attempt) => {
        for (const subject of attempt.perSubject) {
          const answered = subject.correct + subject.wrong;
          if (!answered) continue;
          studied += answered;
          correct += subject.correct;
          const totals = subjects.get(subject.subject) ?? { subject: subject.subject, correct: 0, total: 0 };
          totals.correct += subject.correct;
          totals.total += answered;
          subjects.set(subject.subject, totals);
        }
      });
      return { studied, accuracy: studied ? correct / studied : undefined, subjects: [...subjects.values()] };
    } catch {
      return null;
    }
  }, []);
}
