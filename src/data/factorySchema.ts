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
  quarantinedItems: { id: string; question?: string; audit: VerifiedAuditMeta }[];
  gateRejected: { index: number; id?: string; reasons: string[] }[];
}
