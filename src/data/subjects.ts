import type { CurriculumNode, ExamBlueprint, Question, Subject, SubjectId } from './schema';
import { ALL_QUESTIONS } from './bank';
import { getCurriculumNode } from './curriculum';
import { getSubjectVisual } from './subjectVisuals';

// Rendering counts below reflect installed questions. These are the curriculum IDs.
export const CANONICAL_SUBJECT_IDS = [
  'ریاضیات', 'فزیک', 'کیمیا', 'بیولوژی', 'دری', 'پشتو', 'انگلیسی', 'علوم دینی', 'تاریخ', 'جغرافیه',
] as const;
export type CanonicalSubjectId = typeof CANONICAL_SUBJECT_IDS[number];

export const BOOKLET_SUBJECTS = {
  mathematics: ['ریاضیات'],
  naturalSciences: ['فزیک', 'کیمیا', 'بیولوژی'],
  socialSciences: ['تاریخ', 'جغرافیه', 'علوم دینی'],
  languages: ['دری', 'پشتو', 'انگلیسی'],
} as const satisfies Record<string, readonly CanonicalSubjectId[]>;

export type BookletSection = keyof typeof BOOKLET_SUBJECTS;
export const BOOKLET_SECTIONS = Object.keys(BOOKLET_SUBJECTS) as BookletSection[];
const SECTION_BY_SUBJECT = new Map<SubjectId, BookletSection>(BOOKLET_SECTIONS.flatMap((section) =>
  BOOKLET_SUBJECTS[section].map((subject) => [subject, section] as const)));

export function bookletSectionFor(subject: SubjectId | undefined): BookletSection | 'other' {
  return (subject && SECTION_BY_SUBJECT.get(subject)) || 'other';
}

export function countQuestionsBySubject(questions: readonly Question[]): Map<SubjectId, number> {
  const counts = new Map<SubjectId, number>();
  for (const q of questions) {
    counts.set(q.subject, (counts.get(q.subject) ?? 0) + 1);
  }
  return counts;
}

export function getBankFacets(questions: readonly Question[]) {
  const topicNodes = new Map<string, CurriculumNode | undefined>();
  const difficulties = new Set<string>();
  const singleSubject = questions.every(({ subject }) => subject === questions[0]?.subject);

  for (const { topic, difficulty, subject, curriculum_node_id } of questions) {
    const node = getCurriculumNode(curriculum_node_id);
    const matchingNode = node?.subject === subject && node.title === topic ? node : undefined;
    if (!topicNodes.has(topic)) topicNodes.set(topic, matchingNode);
    else if (topicNodes.get(topic) !== matchingNode) topicNodes.set(topic, undefined);
    difficulties.add(difficulty);
  }

  const topics = [...topicNodes.keys()].sort((a, b) => {
    if (singleSubject) {
      const first = topicNodes.get(a);
      const second = topicNodes.get(b);
      if (first && second) return first.grade - second.grade || first.order - second.order || a.localeCompare(b, 'fa');
      if (first) return -1;
      if (second) return 1;
    }
    return a.localeCompare(b, 'fa');
  });

  return { topics, difficulties: [...difficulties], topicNodes };
}

/**
 * فهرست مضامین به‌صورت پویا از بانک سؤالات استخراج می‌شود (نه یک enum ثابت)،
 * تا با افزودن بچ‌های بعدی سؤالات، مضامین جدید بدون تغییر کد ظاهر شوند.
 * fullExamCount برابر تعداد سؤال موجود در بانک فعلی است.
 */
export function computeSubjects(questions = ALL_QUESTIONS): Subject[] {
  const counts = countQuestionsBySubject(questions);
  return Array.from(counts.entries())
    .map(([id, fullExamCount]) => ({
      id,
      name: id,
      icon: getSubjectVisual(id).legacyIcon,
      fullExamCount,
    }))
    .sort((a, b) => a.id.localeCompare(b.id, 'fa'));
}

export const SUBJECTS: Subject[] = computeSubjects();

const SUBJECT_MAP: Record<SubjectId, Subject> = Object.fromEntries(
  SUBJECTS.map((s) => [s.id, s]),
);

/** اگر مضمونی در نقشه نبود (داده جدید)، یک ورودی پیش‌فرض بساز تا UI خطا ندهد */
export function getSubject(id: SubjectId): Subject {
  return Object.prototype.hasOwnProperty.call(SUBJECT_MAP, id)
    ? SUBJECT_MAP[id] : { id, name: id, icon: getSubjectVisual(id).legacyIcon, fullExamCount: 0 };
}

export const FULL_EXAM_DURATION_SEC = 180 * 60;
export const FULL_EXAM_MAX_QUESTIONS = 160;

export const FULL_EXAM_TOTAL = SUBJECTS.reduce((sum, s) => sum + s.fullExamCount, 0);

/** آزمون کامل: همه سؤالات موجود بانک (ترکیب واقعی مضامین بستگی به داده وارد‌شده دارد) */
export function fullExamBlueprint(): ExamBlueprint {
  return {
    mode: 'full',
    counts: Object.fromEntries(SUBJECTS.map((s) => [s.id, s.fullExamCount])),
    durationSec: FULL_EXAM_DURATION_SEC,
  };
}

/** آزمون تک‌مضمونی: زمان متناسب با نسبت آزمون کامل */
export function subjectBlueprint(subject: SubjectId, count: number): ExamBlueprint {
  return {
    mode: 'subject',
    counts: { [subject]: count },
    durationSec: Math.max(60, Math.round(count * (FULL_EXAM_DURATION_SEC / (FULL_EXAM_TOTAL || 1)))),
  };
}
