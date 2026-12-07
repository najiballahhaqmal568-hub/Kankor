import type { SubjectId } from './schema';

export type LearnerStage = 'grade10' | 'grade11' | 'grade12' | 'graduate';
export type StudyMode = 'independent' | 'course';
export type TimeBand = 'long' | 'medium' | 'final_month';
export type TaskActivity =
  | 'study_practice'
  | 'next_day_test'
  | 'memorize_read'
  | 'next_day_recall'
  | 'course_revision_test'
  | 'srs_review'
  | 'simulation'
  | 'rapid_review'
  | 'remediation'
  | 'formula_review';
export type TaskStatus = 'pending' | 'done' | 'rescheduled' | 'dropped';

export interface PlanCommitment {
  id: string;
  targetField: string;
  targetProgramId: string;
  examDateIso: string;
  dailyMinutes: number;
  learnerStage: LearnerStage;
  studyMode: StudyMode;
  createdAt: number;
  updatedAt: number;
  diagnosticAttemptId?: string;
  diagnosticScores?: Partial<Record<SubjectId, number>>;
  active: boolean;
}

export interface PlanTask {
  id: string;
  commitmentId: string;
  dateIso: string;
  subject: SubjectId | 'mixed';
  nodeId?: string;
  activity: TaskActivity;
  title: string;
  estMinutes: number;
  status: TaskStatus;
  completedAt?: number;
  originalDateIso?: string;
  reason?: string;
  order: number;
}

export interface ReplanSummary {
  movedCount: number;
  droppedCount: number;
  keptCount: number;
  droppedTopics: { subject: SubjectId; nodeId?: string; title: string; reason: string }[];
  newEndDateIso: string;
}
