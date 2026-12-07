import { getFieldWeightProfile, MIN_SUBJECT_WEIGHT } from '../data/fieldWeights';
import type {
  LearnerStage, PlanCommitment, PlanTask, ReplanSummary, TaskActivity, TimeBand,
} from '../data/plannerSchema';
import type { CurriculumNode, ExamBlueprint, Question, SubjectId } from '../data/schema';
import { countQuestionsBySubject, FULL_EXAM_DURATION_SEC } from '../data/subjects';

const DAY_MS = 86_400_000;
const FINAL_DAYS = 30;
const SIMULATION_MINUTES = FULL_EXAM_DURATION_SEC / 60;
const SHIFT_LIMIT: Record<TimeBand, number> = { long: 18, medium: 12, final_month: 8 };

function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function utcDay(dateIso: string): number {
  const day = Date.parse(`${dateIso}T00:00:00Z`) / DAY_MS;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !Number.isInteger(day) || isoDate(day) !== dateIso) {
    throw new RangeError(`تاریخ معتبر نیست: ${dateIso}`);
  }
  return day;
}

export function shiftDate(dateIso: string, days: number): string {
  return isoDate(utcDay(dateIso) + days);
}

function wholeMinutes(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function getTimeBand(todayIso: string, examDateIso: string): {
  band: TimeBand;
  daysRemaining: number;
  studyDaysBeforeFinalMonth: number;
  finalMonthStartIso: string;
} {
  const today = utcDay(todayIso);
  const exam = utcDay(examDateIso);
  const daysRemaining = Math.max(0, exam - today);
  const studyDaysBeforeFinalMonth = Math.max(0, daysRemaining - FINAL_DAYS);
  const band = daysRemaining > 90 ? 'long' : daysRemaining > FINAL_DAYS ? 'medium' : 'final_month';
  return { band, daysRemaining, studyDaysBeforeFinalMonth, finalMonthStartIso: isoDate(today + studyDaysBeforeFinalMonth) };
}

export function computeAdjustedWeights(
  field: string,
  diagnosticScores: Partial<Record<SubjectId, number>> = {},
  band: TimeBand = 'long',
): Record<SubjectId, number> {
  const profile = getFieldWeightProfile(field);
  const base = profile.weights;
  const weights = { ...base };
  const core = new Set(profile.coreSubjects);
  const subjects = Object.keys(base);
  const candidates = subjects.flatMap((subject) => {
    const score = diagnosticScores[subject];
    if (score === undefined || !Number.isFinite(score) || score < 0 || score > 1) return [];
    if (band === 'final_month') {
      return score >= 0.4 && score <= 0.7
        ? [{ subject, boost: Math.ceil((0.75 - score) * 20) }]
        : [];
    }
    return score < 0.6 ? [{ subject, boost: Math.min(12, Math.ceil((0.6 - score) * 20)) }] : [];
  }).sort((a, b) => b.boost - a.boost || base[b.subject] - base[a.subject]);

  const receiving = new Set(candidates.map(({ subject }) => subject));
  const donors = subjects.filter((subject) => !core.has(subject) && !receiving.has(subject))
    .sort((a, b) => base[a] - base[b]);
  let shiftLeft = SHIFT_LIMIT[band];
  for (const { subject, boost } of candidates) {
    let needed = Math.min(shiftLeft, boost);
    if (needed === 0) break;
    for (const donor of donors) {
      if (base[donor] >= base[subject] || needed === 0) break;
      const transfer = Math.min(needed, weights[donor] - MIN_SUBJECT_WEIGHT);
      weights[donor] -= transfer;
      weights[subject] += transfer;
      needed -= transfer;
      shiftLeft -= transfer;
    }
  }
  return weights;
}

export function buildDiagnosticBlueprint(
  availableQuestions: readonly Question[],
  targetTotal = 40,
): ExamBlueprint {
  return buildDiagnosticBlueprintFromCounts(Object.fromEntries(countQuestionsBySubject(availableQuestions)), targetTotal);
}

export function buildDiagnosticBlueprintFromCounts(
  availableCounts: Readonly<Record<SubjectId, number>>,
  targetTotal = 40,
): ExamBlueprint {
  const remaining = new Map(Object.entries(availableCounts)
    .filter(([, count]) => Number.isFinite(count) && count >= 1)
    .map(([subject, count]) => [subject, Math.floor(count)]));
  const subjects = [...remaining.keys()].sort((a, b) => a.localeCompare(b, 'fa'));
  const counts = new Map<SubjectId, number>();
  const limit = Math.min(wholeMinutes(targetTotal), [...remaining.values()].reduce((sum, count) => sum + count, 0));
  let allocated = 0;
  // سهم مساوی تا وقتی که موجودی هر مضمون اجازه بدهد.
  while (allocated < limit) {
    for (const subject of subjects) {
      const capacity = remaining.get(subject)!;
      if (capacity === 0) continue;
      counts.set(subject, (counts.get(subject) ?? 0) + 1);
      remaining.set(subject, capacity - 1);
      allocated++;
      if (allocated === limit) break;
    }
  }
  return { mode: 'custom', counts: Object.fromEntries(counts), durationSec: allocated * 60 };
}

interface StudyDay {
  dateIso: string;
  remaining: number;
  tasks: PlanTask[];
}

interface ChapterWork {
  node: CurriculumNode;
  minutesLeft: number;
}

const ACTIVITY_LABEL = {
  study_practice: 'درس و تمرین',
  next_day_test: 'تست فردا',
  memorize_read: 'مطالعهٔ درس',
  next_day_recall: 'یادآوری فردا',
  course_revision_test: 'تست مرور درس کورس',
  srs_review: 'مرور فاصله‌دار',
  simulation: 'آزمون شبیه‌سازی',
} satisfies Partial<Record<TaskActivity, string>>;

function makeTask(
  commitmentId: string,
  dateIso: string,
  activity: keyof typeof ACTIVITY_LABEL,
  estMinutes: number,
  order: number,
  node?: CurriculumNode,
): PlanTask {
  const name = ACTIVITY_LABEL[activity];
  return {
    id: JSON.stringify([commitmentId, dateIso, activity, node?.id ?? null]),
    commitmentId,
    dateIso,
    subject: node?.subject ?? 'mixed',
    ...(node ? { nodeId: node.id } : {}),
    activity,
    title: node ? `${name} — ${node.title}` : name,
    estMinutes,
    status: 'pending',
    order,
  };
}

function addTask(
  day: StudyDay,
  commitmentId: string,
  activity: keyof typeof ACTIVITY_LABEL,
  minutes: number,
  node?: CurriculumNode,
) {
  day.tasks.push(makeTask(commitmentId, day.dateIso, activity, minutes, day.tasks.length + 1, node));
  day.remaining -= minutes;
}

function nextDayMinutes(studyMinutes: number): number {
  return Math.min(20, Math.ceil(studyMinutes / 3));
}

function gradePriority(stage: LearnerStage, node: CurriculumNode): number {
  if (stage === 'grade10') return node.grade - 10;
  if (stage === 'grade11') return node.grade === 12 ? 1 : 0;
  return 0;
}

function scheduleChapters(
  commitment: PlanCommitment,
  curriculum: readonly CurriculumNode[],
  studyDays: readonly StudyDay[],
) {
  const queues = new Map<SubjectId, ChapterWork[]>();
  const priorities = [...curriculum].sort((a, b) =>
    a.grade - b.grade || a.order - b.order || a.id.localeCompare(b.id),
  );
  for (const node of priorities) {
    const queue = queues.get(node.subject) ?? [];
    const minutesLeft = wholeMinutes(node.estMinutes);
    if (minutesLeft > 0) queue.push({ node, minutesLeft });
    queues.set(node.subject, queue);
  }
  const weights = {
    long: computeAdjustedWeights(commitment.targetField, commitment.diagnosticScores, 'long'),
    medium: computeAdjustedWeights(commitment.targetField, commitment.diagnosticScores, 'medium'),
  };
  const spent = new Map<SubjectId, number>();

  // برای جفت‌های درس و تست، هر دو روز باید پیش از دورهٔ نهایی باشند.
  for (let index = 0; index + 1 < studyDays.length; index++) {
    const today = studyDays[index];
    const tomorrow = studyDays[index + 1];
    const daysRemaining = studyDays.length - index + FINAL_DAYS;
    const weight = weights[daysRemaining > 90 ? 'long' : 'medium'];
    while (today.remaining > 0 && tomorrow.remaining > 0) {
      const candidates = Array.from(queues.values(), (queue) => queue[0]).filter(Boolean);
      candidates.sort((a, b) => {
        const first = a.node.subject;
        const second = b.node.subject;
        const firstWeight = weight[first] ?? MIN_SUBJECT_WEIGHT;
        const secondWeight = weight[second] ?? MIN_SUBJECT_WEIGHT;
        return gradePriority(commitment.learnerStage, a.node) - gradePriority(commitment.learnerStage, b.node) ||
          (spent.get(first) ?? 0) / firstWeight - (spent.get(second) ?? 0) / secondWeight ||
          secondWeight - firstWeight || a.node.id.localeCompare(b.node.id);
      });
      const work = candidates[0];
      if (!work) break;
      const { node } = work;
      // یک فصل می‌تواند چند نوبت داشته باشد؛ وقت تست هر نوبت همان لحظه رزرو می‌شود.
      const studyCapacity = tomorrow.remaining >= 20 ? today.remaining : tomorrow.remaining * 3;
      const minutes = Math.min(today.remaining, studyCapacity, work.minutesLeft);
      const review = nextDayMinutes(minutes);
      const practice = node.kind === 'practice';
      addTask(today, commitment.id, practice ? 'study_practice' : 'memorize_read', minutes, node);
      addTask(tomorrow, commitment.id, practice ? 'next_day_test' : 'next_day_recall', review, node);
      spent.set(node.subject, (spent.get(node.subject) ?? 0) + minutes + review);
      work.minutesLeft -= minutes;
      if (work.minutesLeft === 0) queues.get(node.subject)!.shift();
    }
  }
}

export function generateInitialPlan(
  commitment: PlanCommitment,
  curriculum: readonly CurriculumNode[],
  todayIso: string,
): PlanTask[] {
  const today = utcDay(todayIso);
  const time = getTimeBand(todayIso, commitment.examDateIso);
  const budget = wholeMinutes(commitment.dailyMinutes);
  if (budget === 0) return [];

  const srsMinutes = Math.min(budget, Math.max(10, Math.min(20, Math.round(budget / 8))));
  const days = Array.from({ length: time.daysRemaining }, (_, index): StudyDay => {
    const day = { dateIso: isoDate(today + index), remaining: budget, tasks: [] };
    addTask(day, commitment.id, 'srs_review', srsMinutes);
    return day;
  });

  if (commitment.studyMode === 'independent') {
    scheduleChapters(commitment, curriculum, days.slice(0, time.studyDaysBeforeFinalMonth));
  }

  for (const [index, day] of days.entries()) {
    const simulationDue = commitment.studyMode === 'course'
      ? (index + 1) % 7 === 0
      : index >= time.studyDaysBeforeFinalMonth && (index - time.studyDaysBeforeFinalMonth) % 7 === 0;
    if (simulationDue && index < days.length - 1 && day.remaining > 0) {
      addTask(day, commitment.id, 'simulation', Math.min(day.remaining, SIMULATION_MINUTES));
    }
  }
  return days.flatMap(({ tasks }) => tasks);
}

export function createCourseRevisionTasks(
  commitmentId: string,
  coveredNodes: readonly CurriculumNode[],
  dateIso: string,
): PlanTask[] {
  const nextDate = isoDate(utcDay(dateIso) + 1);
  const seen = new Set<string>();
  const tasks: PlanTask[] = [];
  for (const node of coveredNodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    tasks.push(makeTask(
      commitmentId, nextDate, 'course_revision_test', nextDayMinutes(node.estMinutes), tasks.length + 1, node,
    ));
  }
  return tasks;
}

export function replanTasks(
  commitment: PlanCommitment,
  existingTasks: readonly PlanTask[],
  todayIso: string,
): { updatedTasks: PlanTask[]; newTasks: PlanTask[]; summary: ReplanSummary } {
  const start = utcDay(todayIso);
  const { studyDaysBeforeFinalMonth } = getTimeBand(todayIso, commitment.examDateIso);
  const budget = wholeMinutes(commitment.dailyMinutes);
  const relevant = existingTasks.filter((task) => task.commitmentId === commitment.id);
  const active = relevant.filter((task) => task.status === 'done' || task.status === 'pending');
  const slots = new Map<string, { minutes: number; order: number }>();
  for (let offset = 0; offset < studyDaysBeforeFinalMonth; offset++) {
    slots.set(isoDate(start + offset), { minutes: budget, order: 0 });
  }
  for (const task of relevant) {
    const slot = slots.get(task.dateIso);
    if (!slot) continue;
    if (task.status === 'pending' || task.status === 'done') slot.minutes -= task.estMinutes;
    slot.order = Math.max(slot.order, task.order);
  }

  const profile = getFieldWeightProfile(commitment.targetField);
  const core = new Set(profile.coreSubjects);
  const overdue = active.filter((task) => task.status === 'pending' && task.dateIso < todayIso)
    .sort((a, b) => Number(core.has(b.subject)) - Number(core.has(a.subject)) ||
      (profile.weights[b.subject] ?? 0) - (profile.weights[a.subject] ?? 0) ||
      a.dateIso.localeCompare(b.dateIso) || a.order - b.order || a.id.localeCompare(b.id));

  const changes = new Map<string, PlanTask>();
  const newTasks: PlanTask[] = [];
  const droppedTopics: ReplanSummary['droppedTopics'] = [];
  let newEndDateIso = todayIso;
  for (const task of active) {
    if (task.dateIso > newEndDateIso) newEndDateIso = task.dateIso;
  }

  for (const task of overdue) {
    const destination = Array.from(slots).find(([, slot]) => slot.minutes >= task.estMinutes);
    const originalDateIso = task.originalDateIso ?? task.dateIso;
    if (destination) {
      const [dateIso, slot] = destination;
      slot.minutes -= task.estMinutes;
      slot.order++;
      changes.set(task.id, {
        ...task, originalDateIso, status: 'rescheduled', reason: 'وظیفهٔ عقب‌مانده به روز دیگری منتقل شد.',
      });
      const { completedAt: _completedAt, reason: _reason, ...unfinished } = task;
      newTasks.push({
        ...unfinished,
        id: JSON.stringify(['replanned', task.id, dateIso]),
        dateIso, originalDateIso, status: 'pending', order: slot.order,
      });
      if (dateIso > newEndDateIso) newEndDateIso = dateIso;
    } else {
      const reason = 'پیش از دورهٔ نهایی وقت کافی برای این وظیفه نمانده است.';
      changes.set(task.id, { ...task, originalDateIso, status: 'dropped', reason });
      const { subject, nodeId, title } = task;
      droppedTopics.push({ subject, ...(nodeId ? { nodeId } : {}), title, reason });
    }
  }

  return {
    updatedTasks: existingTasks.map((task) => changes.get(task.id) ?? task),
    newTasks,
    summary: {
      movedCount: newTasks.length,
      droppedCount: droppedTopics.length,
      keptCount: relevant.length - changes.size,
      droppedTopics,
      newEndDateIso,
    },
  };
}

export function computePlanProgress(commitment: PlanCommitment, tasks: readonly PlanTask[], todayIso: string) {
  const today = utcDay(todayIso);
  const start = Math.floor(commitment.createdAt / DAY_MS);
  const exam = utcDay(commitment.examDateIso);
  let totalActionable = 0;
  let completedCount = 0;
  let oldestPending = today;
  let lastActive = start;

  for (const task of tasks) {
    if (task.commitmentId !== commitment.id || (task.status !== 'pending' && task.status !== 'done')) continue;
    totalActionable++;
    if (task.status === 'done') {
      completedCount++;
      const completed = task.completedAt === undefined
        ? utcDay(task.dateIso)
        : Math.floor(task.completedAt / DAY_MS);
      lastActive = Math.max(lastActive, completed);
    } else {
      oldestPending = Math.min(oldestPending, utcDay(task.dateIso));
    }
  }
  const overdueDays = today - oldestPending;
  const status = overdueDays === 0 ? 'on_track' : overdueDays <= 3 ? 'slightly_behind' : 'needs_replan';
  const elapsed = exam > start ? (today - start) / (exam - start) : Number(today >= exam);
  return {
    totalActionable,
    completedCount,
    percentComplete: totalActionable === 0 ? 0 : Math.round(completedCount / totalActionable * 100),
    percentTimeElapsed: Math.round(Math.min(1, Math.max(0, elapsed)) * 100),
    overdueDays,
    status,
    inactiveDays: Math.max(0, today - lastActive),
  };
}
