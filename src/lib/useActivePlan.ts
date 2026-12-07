import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getActiveCommitment, getPlanTasks } from '../db/planner';
import { computePlanProgress } from '../logic/planner';

export function useActivePlan(todayIso: string) {
  return useLiveQuery(async () => {
    try {
      return await db.transaction('r', db.commitments, db.planTasks, async () => {
        const commitment = await getActiveCommitment();
        if (!commitment) return { state: 'empty' } as const;

        const tasks = await getPlanTasks(commitment.id);
        const todayTasks = tasks.filter((task) =>
          task.dateIso === todayIso && (task.status === 'pending' || task.status === 'done'),
        );
        return {
          state: 'ready',
          commitment,
          tasks,
          todayTasks,
          progress: computePlanProgress(commitment, tasks, todayIso),
        } as const;
      });
    } catch {
      return { state: 'error' } as const;
    }
  }, [todayIso]);
}
