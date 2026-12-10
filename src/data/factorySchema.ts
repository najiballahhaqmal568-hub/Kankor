import type { GradeLevel, Question, QuestionSourceType, SubjectId } from './schema';

export interface FactorySourceDefaults {
  sourceType?: QuestionSourceType;
  formId?: string;
  formTitle?: string;
  examYear?: number;
  examProvince?: string;
  examRound?: string;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type VerificationTier = 'triple_consensus' | 'double_blind';
export type ConsensusDecision = 'auto_verified' | 'quarantined';

/** Pass 1 supplies evidence and proposed answers. Only the local judge sets verified. */
export interface Pass1Record extends Omit<Question, 'packId' | 'verified' | 'chapter_ref'> {
  chapter_ref?: string;
  form_key_index?: number | null;
  pass1_confidence: ConfidenceLevel;
  textbook_quote: string;
  textbook_page: string;
  textbook_grade?: GradeLevel;
  math_check_steps?: string;
}

export interface Pass2BlindRecord {
  id: string;
  selected_index: number;
  confidence: ConfidenceLevel;
  textbook_quote: string;
  textbook_page: string;
  reasoning_short: string;
  ambiguous_or_flawed?: boolean;
  flaw_reason?: string;
}

export interface VerifiedAuditMeta {
  decision: ConsensusDecision;
  tier?: VerificationTier;
  form_key_index: number | null;
  pass1_index: number;
  pass2_index: number | null;
  pass1_confidence: ConfidenceLevel;
  pass2_confidence?: ConfidenceLevel;
  pass1_quote: string;
  pass1_page: string;
  pass2_quote?: string;
  pass2_page?: string;
  quarantine_reasons: string[];
  verified_at: string;
}

export interface ConsensusRunReport {
  schemaVersion: 1;
  batchId: string;
  subject: SubjectId;
  sourceLabel: string;
  provenance?: FactoryRunProvenance;
  createdAt: string;
  summary: {
    totalInput: number;
    autoVerified: number;
    tripleConsensus: number;
    doubleBlind: number;
    quarantined: number;
    gateRejected: number;
  };
  autoVerifiedItems: (Question & { audit: VerifiedAuditMeta })[];
  quarantinedItems: FactoryQuarantinedItem[];
  gateRejected: { index: number; id?: string; reasons: string[] }[];
}

export interface FactoryRunProvenance {
  runner: 'gemini-api' | 'gemini-batch';
  pass1Model?: string;
  pass2Model?: string;
  generatedAt: string;
  inputDigest?: string;
}

export interface FactoryQuarantinedItem {
  id: string;
  question?: string;
  audit: VerifiedAuditMeta;
  candidate?: Question;
  pass2Reasoning?: string;
  pass2Flaw?: string;
}

export type QuarantineAction = 'approve-pass1' | 'approve-pass2' | 'reject';
export interface QuarantineDecisionInput {
  id: string;
  action: QuarantineAction;
  note?: string;
  explanation?: string;
  confirmExplanation?: boolean;
  options?: { text: string; explanation: string }[];
}
export interface QuarantineDecision extends QuarantineDecisionInput {
  resolvedBy: 'human-review';
  resolvedAt: string;
  approvedQuestion?: Question;
}
export interface QuarantineTriage {
  reportFile: string;
  batchId: string;
  items: (FactoryQuarantinedItem & { resolution?: QuarantineDecision })[];
}
