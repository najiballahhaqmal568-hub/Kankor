import type { AnswerRecord, ExamBlueprint, SubjectResult } from '../data/schema';
import { BOOKLET_SUBJECTS, FULL_EXAM_DURATION_SEC, FULL_EXAM_MAX_QUESTIONS } from '../data/subjects';

export const DIAGNOSTIC_SIZE = 16;
export const DIAGNOSTIC_GROUPS = {
  math: BOOKLET_SUBJECTS.mathematics,
  natural: BOOKLET_SUBJECTS.naturalSciences,
  social: BOOKLET_SUBJECTS.socialSciences,
  languages: BOOKLET_SUBJECTS.languages,
} as const;

export type DiagnosticGroup = keyof typeof DIAGNOSTIC_GROUPS;

export const diagnosticGroupEntries = Object.entries(DIAGNOSTIC_GROUPS) as
  [DiagnosticGroup, readonly string[]][];

export function isDiagnosticGroup(value: unknown): value is DiagnosticGroup {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DIAGNOSTIC_GROUPS, value);
}

/** Allocate one slot per available group per round, rotating through its subjects. */
export function allocateBalancedCounts(available: Readonly<Record<string, number>>, size: number) {
  const counts: Record<string, number> = {};
  let assigned = 0;
  while (assigned < size) {
    const before = assigned;
    for (const [, subjects] of diagnosticGroupEntries) {
      const subject = subjects.reduce<string | undefined>((choice, current) => {
        if (!((counts[current] ?? 0) < (available[current] ?? 0))) return choice;
        return choice === undefined || (counts[current] ?? 0) < (counts[choice] ?? 0) ? current : choice;
      }, undefined);
      if (subject === undefined) continue;
      counts[subject] = (counts[subject] ?? 0) + 1;
      if (++assigned === size) break;
    }
    if (before === assigned) break;
  }
  return { counts, assigned };
}

export function buildQuickDiagnostic(available: Readonly<Record<string, number>>): ExamBlueprint {
  const { counts, assigned } = allocateBalancedCounts(available, DIAGNOSTIC_SIZE);
  return { mode: 'diagnostic', counts, durationSec: Math.round(assigned * FULL_EXAM_DURATION_SEC / FULL_EXAM_MAX_QUESTIONS) };
}

function accuracy(correct: number, total: number) {
  return { correct, total, ratio: total ? correct / total : 0 };
}

export function studyPriorities(subjects: readonly SubjectResult[], answers: readonly AnswerRecord[]) {
  const groups = diagnosticGroupEntries.flatMap(([group, members]) => {
    const rows = subjects.filter(({ subject }) => members.includes(subject));
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const correct = rows.reduce((sum, row) => sum + row.correct, 0);
    return total ? [{ group, ...accuracy(correct, total) }] : [];
  });
  const ranked = subjects.filter(({ total }) => total > 0).map((row) => ({
    subject: row.subject, ...accuracy(row.correct, row.total),
  })).sort((a, b) => a.ratio - b.ratio || b.total - a.total || a.subject.localeCompare(b.subject, 'fa'));

  const priorities = ranked.filter(({ ratio }) => ratio < 1).slice(0, 3).map((row) => {
    const topics = new Map<string, { correct: number; total: number }>();
    for (const answer of answers) {
      if (answer.subject !== row.subject || !answer.topic) continue;
      const topic = topics.get(answer.topic) ?? { correct: 0, total: 0 };
      topic.total++;
      topic.correct += Number(answer.correct);
      topics.set(answer.topic, topic);
    }
    const weakest = [...topics].filter(([, topic]) => topic.correct < topic.total)
      .sort(([, a], [, b]) => a.correct / a.total - b.correct / b.total || b.total - a.total)[0];
    return { ...row, topic: weakest?.[0] };
  });
  return { groups, subjects: ranked, priorities };
}
