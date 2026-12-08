import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';

export function useStudyStats() {
  return useLiveQuery(async () => {
    let studied = 0;
    let correct = 0;
    try {
      await db.attempts.each((attempt) => {
        for (const subject of attempt.perSubject) {
          studied += subject.correct + subject.wrong;
          correct += subject.correct;
        }
      });
      return { studied, accuracy: studied ? correct / studied : undefined };
    } catch {
      return null;
    }
  }, []);
}
