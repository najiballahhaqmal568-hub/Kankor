/**
 * شناسه مضمون — مستقیماً همان مقدار فیلد `subject` در questions.json (نام دری).
 * enum ثابت عمداً وجود ندارد: مضامین از خودِ داده استخراج می‌شوند تا افزودن
 * بچ‌های بعدی سؤالات (با مضامین جدید) بدون تغییر کد ممکن باشد.
 */
export type SubjectId = string;

export type CurriculumKind = 'practice' | 'memorization';
export type GradeLevel = 10 | 11 | 12;

export interface TextbookEditionRef {
  edition: string;
  pages?: string;
}

export interface CurriculumNode {
  id: string;
  subject: SubjectId;
  grade: GradeLevel;
  order: number;
  title: string;
  kind: CurriculumKind;
  estMinutes: number;
  textbookRef?: TextbookEditionRef;
  aliases?: string[];
}

export interface CurriculumFile {
  schema_version: string;
  textbook_edition: string;
  nodes: CurriculumNode[];
}

export interface Subject {
  id: SubjectId;
  /** نام دری برای نمایش — همان id */
  name: string;
  icon: string;
  /** تعداد سؤال این مضمون موجود در بانک فعلی */
  fullExamCount: number;
}

/** سطح سختی — دقیقاً همان مقدار متنی questions.json */
export type Difficulty = string;

export interface QuestionOption {
  text: string;
  correct: boolean;
  /** فقط روی گزینه درست: چرا این گزینه درست است */
  why_correct?: string;
  /** فقط روی گزینه‌های غلط: چرا این گزینه غلط است */
  why_wrong?: string;
}

export type QuestionSourceType = 'bank' | 'kankor_form';

/** Older question files omit source_type and are treated as topic-bank content. */
export interface QuestionSourceMetadata {
  source_type?: QuestionSourceType;
  form_id?: string;
  form_title?: string;
  exam_year?: number;
  exam_province?: string;
  exam_round?: string;
  form_question_number?: number;
}

export interface QuestionDiagramData {
  kind: 'svg';
  svg: string;
  alt: string;
  caption?: string;
  placement?: 'above-stem' | 'below-stem';
}

export interface WorkedSolution {
  givens: string;
  steps: { text: string; math: string }[];
  answer: string;
  unit?: string;
  shortcut?: { condition: string; math: string };
  trap?: string;
  narration?: string;
}

/** ساختار سؤال، با شناسهٔ بسته برای رکوردهای IndexedDB */
export interface Question extends QuestionSourceMetadata {
  id: string;
  /** شناسهٔ بسته فقط برای مالکیت در IndexedDB ثبت می‌شود. */
  packId?: string;
  subject: SubjectId;
  topic: string;
  /** شناسهٔ گرهٔ اصلی نصاب برای این سؤال (ADR-022) */
  curriculum_node_id: string;
  /** گره‌های فرعی در صورت پیوند واقعی با فصل‌های دیگر */
  secondary_node_ids?: string[];
  difficulty: Difficulty;
  question: string;
  diagram?: QuestionDiagramData;
  /** دقیقاً ۴ گزینه؛ دقیقاً یکی correct=true */
  options: QuestionOption[];
  /** چرا پاسخ درست، درست است — همیشه نمایش داده می‌شود */
  explanation: string;
  worked_solution?: WorkedSolution;
  /** مراحل استدلال غیرعددی، به زبان سؤال و قابل خواندن با صدای محلی */
  verbal_steps?: string[];
  /** ارجاع به فصل/کتاب درسی برای پیشنهاد مطالعه */
  chapter_ref: string;
  language: string;
  source: string;
  /** فقط سؤالات verified=true در پروداکشن نمایش داده می‌شوند */
  verified: boolean;
}

/** اندیس گزینه درست — از روی داده محاسبه می‌شود، هرگز ذخیره یا هاردکد نمی‌شود */
export function getCorrectIndex(q: Question): number {
  return q.options.findIndex((o) => o.correct);
}

export interface PracticeRecall {
  id: string;
  nodeId: string;
  title: string;
  dueAt: number;
  questionIds: string[];
  selections: (number | null)[];
}

/** نوع آزمون */
export type ExamMode = 'full' | 'subject' | 'custom' | 'form' | 'diagnostic' | 'weekly' | 'duel' | 'teacher';

export function isSharedExam(mode: unknown): mode is 'duel' | 'teacher' {
  return mode === 'duel' || mode === 'teacher';
}

/** نقشه ساخت یک آزمون */
export type ExamBlueprint = {
  /** تعداد سؤال از هر مضمون */
  counts: Partial<Record<SubjectId, number>>;
  durationSec: number;
} & (
  | { mode: Exclude<ExamMode, 'form' | 'weekly' | 'duel' | 'teacher'>;
      form?: never; challengeId?: never; duelCode?: never; teacherTitle?: never }
  | { mode: 'form'; form: { id: string; title: string }; challengeId?: never; duelCode?: never; teacherTitle?: never }
  | { mode: 'weekly'; challengeId: string; form?: never; duelCode?: never; teacherTitle?: never }
  | { mode: 'duel'; duelCode: string; form?: never; challengeId?: never; teacherTitle?: never }
  | { mode: 'teacher'; teacherTitle: string; form?: never; challengeId?: never; duelCode?: never }
);

export const MISTAKE_TAGS = ['rushed', 'forgot', 'calculation', 'concept', 'between_two'] as const;
export type MistakeTag = (typeof MISTAKE_TAGS)[number];

export function isMistakeTag(value: unknown): value is MistakeTag {
  return MISTAKE_TAGS.some((tag) => tag === value);
}

/** پاسخ ثبت‌شدهٔ شاگرد */
export interface AnswerRecord {
  id?: number;
  attemptId: string;
  questionId: string;
  subject: SubjectId;
  /** null = بی‌جواب */
  selectedIndex: number | null;
  correct: boolean;
  timeSpentSec: number;
  timeSpentMs?: number;
  mistakeTag?: MistakeTag;
  mistakeTaggedAt?: number;
  /** Time of a recorded practice or review response. Exam times come from the parent attempt. */
  answeredAt?: number;
  /** Practice and review answers use a local session ID in attemptId. */
  studyContext?: 'practice' | 'review';
  /** Set only when the learner marked a Bank practice answer as a guess. */
  guessed?: true;
  /** Topic snapshot for reports after a pack is removed. */
  topic?: string;
}

export interface SubjectResult {
  subject: SubjectId;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
}

/** یک آزمون ثبت‌شده */
export interface Attempt {
  id: string;
  mode: ExamMode;
  blueprint: ExamBlueprint;
  challengeId?: string;
  questionIds: string[];
  flaggedQuestionIds?: string[];
  fiftyFiftyQuestionIds?: string[];
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  score: number;
  total: number;
  perSubject: SubjectResult[];
}

/** وضعیت آزمونِ در جریان (برای ادامه بعد از بستن اپ) */
export interface ActiveExam {
  /** Opaque token for optimistic concurrency. Legacy drafts have no token. */
  revision?: string;
  attemptId: string;
  mode: ExamMode;
  blueprint: ExamBlueprint;
  challengeId?: string;
  questionIds: string[];
  startedAt: number;
  /** پایان مهلت بر پایه timestamp — تایمر با رفرش دقیق می‌ماند */
  deadline: number;
  answers: Record<string, number | null>;
  flagged: string[];
  fiftyFiftyQuestionIds?: string[];
  currentIndex: number;
  /** زمان صرف‌شده برای هر سؤال، به ثانیه */
  questionTimes?: Record<string, number>;
  questionTimesMs?: Record<string, number>;
  /** Legacy millisecond map accepted when resuming older exams. */
  timeSpentMsByQuestion?: Record<string, number>;
}

/** کارت مرور فاصله‌دار — الگوریتم SM-2 */
export interface SrsCard {
  questionId: string;
  subject: SubjectId;
  /** ضریب آسانی (EF) — حداقل ۱.۳ */
  easiness: number;
  intervalDays: number;
  repetitions: number;
  /** timestamp سررسید مرور بعدی */
  dueDate: number;
  lastQuality: number;
  addedAt: number;
  lastMistakeAt?: number;
}
