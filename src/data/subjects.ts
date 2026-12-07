import type { CurriculumNode, ExamBlueprint, Question, Subject, SubjectId } from './schema';
import { ALL_QUESTIONS } from './bank';
import { getCurriculumNode } from './curriculum';

/**
 * نگاشت اسم مضمون → آیکون. صرفاً تزئینی است (نه محتوای سؤال)، پس نقض
 * «هیچ فیلد را هاردکد نکن» نیست. مضمون‌های ناشناس آیکون پیش‌فرض می‌گیرند
 * تا بچ‌های بعدی با مضامین جدید بدون تغییر کد کار کنند.
 *
 * فقط نام‌های canonical اینجا می‌آیند؛ هم‌معنی‌ها (مثل «ریاضی») طبق ADR-008
 * تنها در `scripts/merge-batch.mjs` نُرمال می‌شوند و هرگز وارد بانک نمی‌شوند.
 */
const ICONS: Record<string, string> = {
  ریاضیات: '📐',
  فزیک: '⚛️',
  کیمیا: '🧪',
  بیولوژی: '🧬',
  دری: '📖',
  پشتو: '📜',
  انگلیسی: '🔤',
  'علوم دینی': '🕌',
  تاریخ: '🏛️',
  جغرافیه: '🗺️',
};
const DEFAULT_ICON = '📘';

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
      icon: ICONS[id] ?? DEFAULT_ICON,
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
  return SUBJECT_MAP[id] ?? { id, name: id, icon: DEFAULT_ICON, fullExamCount: 0 };
}

export const FULL_EXAM_DURATION_SEC = 180 * 60;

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
