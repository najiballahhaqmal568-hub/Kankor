import type { PlanCommitment, PlanTask, ReplanSummary } from '../data/plannerSchema';
import type { Attempt, CurriculumNode, SubjectId } from '../data/schema';
import { generateFinalMonthTasks, getFinalMonthProgress } from '../logic/finalMonth';
import { createCourseRevisionTasks, getTimeBand, replanTasks, shiftDate } from '../logic/planner';
import { db } from './db';

export function getActiveCommitment(): Promise<PlanCommitment | undefined> {
  // IndexedDB کلید بولی را ایندکس نمی‌کند.
  return db.commitments.orderBy('updatedAt').reverse().filter(({ active }) => active).first();
}

export async function saveCommitmentAndPlan(commitment: PlanCommitment, tasks: PlanTask[]): Promise<void> {
  if (tasks.some((task) => task.commitmentId !== commitment.id) ||
      new Set(tasks.map(({ id }) => id)).size !== tasks.length) {
    throw new Error('شناسهٔ وظیفه‌ها و پیوند آن‌ها با تعهد معتبر نیست.');
  }

  await db.transaction('rw', db.commitments, db.planTasks, async () => {
    const stored = await db.planTasks.bulkGet(tasks.map(({ id }) => id));
    if (stored.some((task) => task && task.commitmentId !== commitment.id)) {
      throw new Error('شناسهٔ یکی از وظیفه‌ها به برنامهٔ دیگری تعلق دارد.');
    }
    await db.commitments.filter(({ id, active }) => id !== commitment.id && active).modify({ active: false });
    await db.commitments.put({ ...commitment, active: true });
    // اجرای دوباره، وضعیت وظیفه‌هایی را که شاگرد پیش برده است بازنویسی نمی‌کند.
    await db.planTasks.bulkPut(tasks.filter((_, index) => !stored[index]));
  });
}

function compareTasks(a: PlanTask, b: PlanTask): number {
  return a.dateIso.localeCompare(b.dateIso) || a.order - b.order || a.id.localeCompare(b.id);
}

export async function getPlanTasks(commitmentId: string): Promise<PlanTask[]> {
  const tasks = await db.planTasks.where('commitmentId').equals(commitmentId).toArray();
  return tasks.sort(compareTasks);
}

export async function getTasksForDate(commitmentId: string, dateIso: string): Promise<PlanTask[]> {
  const tasks = await db.planTasks.where('[commitmentId+dateIso]').equals([commitmentId, dateIso]).toArray();
  return tasks.sort(compareTasks);
}

export async function togglePlanTaskDone(taskId: string, now = Date.now()): Promise<PlanTask | undefined> {
  return db.transaction('rw', db.planTasks, async () => {
    const task = await db.planTasks.get(taskId);
    if (!task || (task.status !== 'pending' && task.status !== 'done')) return task;

    const { completedAt: _completedAt, ...rest } = task;
    const updated: PlanTask = task.status === 'pending'
      ? { ...rest, status: 'done', completedAt: now }
      : { ...rest, status: 'pending' };
    await db.planTasks.put(updated);
    return updated;
  });
}

export async function appendCourseRevisionTasks(
  commitmentId: string,
  coveredNodes: readonly CurriculumNode[],
  dateIso: string,
): Promise<PlanTask[]> {
  const suggested = createCourseRevisionTasks(commitmentId, coveredNodes, dateIso);
  if (!suggested.length) return [];

  return db.transaction('rw', db.commitments, db.planTasks, async () => {
    const commitment = await db.commitments.get(commitmentId);
    if (!commitment) throw new Error('تعهد برنامه یافت نشد.');
    const { dateIso: revisionDate } = suggested[0];
    if (revisionDate < commitment.examDateIso && getTimeBand(revisionDate, commitment.examDateIso).band === 'final_month') {
      const finalDay = await getTasksForDate(commitmentId, shiftDate(commitment.examDateIso, -1));
      if (getFinalMonthProgress(finalDay, commitment.examDateIso).active) return [];
    }
    const existing = await getTasksForDate(commitmentId, revisionDate);
    const pendingNodes = new Set(existing.filter((task) =>
      task.activity === 'course_revision_test' && task.status === 'pending',
    ).map(({ nodeId }) => nodeId));
    let order = existing.reduce((highest, task) => Math.max(highest, task.order), 0);
    const added: PlanTask[] = [];

    for (const task of suggested) {
      if (pendingNodes.has(task.nodeId)) continue;
      let id = task.id;
      let revision = 1;
      // وظیفهٔ انجام‌شده جزو تاریخچه می‌ماند و تست تازه شناسهٔ جدا می‌گیرد.
      while (await db.planTasks.get(id)) id = JSON.stringify([task.id, revision++]);
      added.push({ ...task, id, order: ++order });
    }
    await db.planTasks.bulkPut(added);
    return added;
  });
}

export async function activateFinalMonthPlan(
  commitmentId: string,
  attempts: readonly Attempt[],
  curriculum: readonly CurriculumNode[],
  todayIso: string,
): Promise<{ addedCount: number; targetRounds: number; reasonDari: string; weakSubjects: SubjectId[] }> {
  return db.transaction('rw', db.commitments, db.planTasks, async () => {
    const commitment = await db.commitments.get(commitmentId);
    if (!commitment?.active) throw new Error('تعهد فعال برنامه یافت نشد.');

    const existing = await getPlanTasks(commitmentId);
    const { tasks, targetRounds, reasonDari, weakSubjects } = generateFinalMonthTasks(
      commitment, attempts, curriculum, todayIso, existing,
    );
    const { finalMonthStartIso: start } = getTimeBand(todayIso, commitment.examDateIso);
    const replaced = existing.filter(({ dateIso, status }) =>
      status === 'pending' && dateIso >= start && dateIso < commitment.examDateIso);

    const added: PlanTask[] = [];
    for (const task of tasks) {
      let id = task.id;
      let revision = 1;
      // Earlier activations may have used this slot. Keep each version as its own record.
      while (await db.planTasks.get(id)) id = JSON.stringify([task.id, revision++]);
      added.push({ ...task, id });
    }
    await db.planTasks.bulkPut([
      ...replaced.map((task): PlanTask => ({
        ...task, status: 'rescheduled', reason: 'تبدیل به برنامه فشرده ۳۰ روز آخر',
      })),
      ...added,
    ]);
    await db.commitments.update(commitmentId, { updatedAt: Date.now() });
    return { addedCount: added.length, targetRounds, reasonDari, weakSubjects };
  });
}

export class ReplanPreviewChangedError extends Error {}

export async function applyReplan(
  commitmentId: string,
  todayIso: string,
  expectedSummary?: ReplanSummary,
): Promise<ReplanSummary> {
  return db.transaction('rw', db.commitments, db.planTasks, async () => {
    const commitment = await db.commitments.get(commitmentId);
    if (!commitment) throw new Error('تعهد برنامه یافت نشد.');
    const tasks = await getPlanTasks(commitmentId);
    const { updatedTasks, newTasks, summary } = replanTasks(commitment, tasks, todayIso);
    if (expectedSummary && (!commitment.active || JSON.stringify(summary) !== JSON.stringify(expectedSummary))) {
      throw new ReplanPreviewChangedError('برنامه تغییر کرده است. پیش‌نمایش تازه را بررسی کن.');
    }
    await db.planTasks.bulkPut(updatedTasks.filter((task, index) => task.status !== tasks[index].status));
    await db.planTasks.bulkPut(newTasks);
    await db.commitments.update(commitmentId, { updatedAt: Date.now() });
    return summary;
  });
}

export async function clearPlannerData(): Promise<void> {
  await db.transaction('rw', db.commitments, db.planTasks, async () => {
    await db.planTasks.clear();
    await db.commitments.clear();
  });
}
