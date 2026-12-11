import type {
  ConsensusRunReport, FactoryQuarantinedItem, QuarantineDecisionInput, QuarantineDecision, QuarantineTriage,
} from '../src/data/factorySchema';
import type { Question } from '../src/data/schema';
import type { FactoryPublication } from './factory-pipeline.mjs';

interface TriageOptions {
  pass1File?: string;
  pass2File?: string;
  dir?: string;
  now?: () => number;
  readReport?: (reportFile: string) => ConsensusRunReport;
  publishReviewed?: (report: ConsensusRunReport, approved: Question[], rebuildShards: boolean) => FactoryPublication;
  rebuildShards?: boolean;
}

export function buildQuarantineItems(report: ConsensusRunReport, pass1?: unknown[], pass2?: unknown[]): FactoryQuarantinedItem[];
export function resolveQuarantineItem(item: FactoryQuarantinedItem, decision: QuarantineDecisionInput, now?: () => number): QuarantineDecision;
export function loadQuarantineTriage(reportFile: string, options?: TriageOptions): QuarantineTriage;
export function saveQuarantineDecisions(reportFile: string, decisions: QuarantineDecisionInput[], options?: TriageOptions):
  { file: string; saved: number };
export function publishQuarantineResolutions(reportFile: string, options?: TriageOptions): FactoryPublication;
