import { profileStorageKey } from './studentProfiles';
import type { LearnerStage, StudyMode } from '../data/plannerSchema';

export const PLAN_DRAFT_KEY = profileStorageKey('kankor-plan-draft');

export interface PlanSetupValues {
  programId: string;
  examDateIso: string;
  dailyMinutes: number;
  learnerStage: LearnerStage;
  studyMode: StudyMode;
}

export interface PlanDraft extends PlanSetupValues {
  attemptId?: string;
  pendingDiagnostic?: boolean;
}

export function readPlanDraft(): PlanDraft | undefined {
  try {
    const json = sessionStorage.getItem(PLAN_DRAFT_KEY);
    if (!json) return undefined;
    const draft: Partial<PlanDraft> | null = JSON.parse(json);
    if (!draft || typeof draft.programId !== 'string' || typeof draft.examDateIso !== 'string' ||
        typeof draft.dailyMinutes !== 'number' || !Number.isSafeInteger(draft.dailyMinutes) || draft.dailyMinutes <= 0 ||
        !['grade10', 'grade11', 'grade12', 'graduate'].some((stage) => stage === draft.learnerStage) ||
        (draft.studyMode !== 'independent' && draft.studyMode !== 'course') ||
        (draft.attemptId !== undefined && typeof draft.attemptId !== 'string') ||
        (draft.pendingDiagnostic !== undefined && typeof draft.pendingDiagnostic !== 'boolean')) {
      return undefined;
    }
    return draft as PlanDraft;
  } catch {
    return undefined;
  }
}

export function matchesPlanDiagnostic(draft: PlanDraft | undefined, attemptId: string): boolean {
  if (!draft) return false;
  return draft.attemptId === undefined ? draft.pendingDiagnostic === true : draft.attemptId === attemptId;
}

export function clearPlanDraft(): void {
  try {
    sessionStorage.removeItem(PLAN_DRAFT_KEY);
  } catch {
    // پاک‌کردن پیش‌نویس نباید نتیجهٔ ذخیرهٔ برنامه را تغییر بدهد.
  }
}
