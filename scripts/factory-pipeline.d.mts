import type { ConsensusRunReport, FactoryRunProvenance, FactorySourceDefaults, QuarantineTriage } from '../src/data/factorySchema';
import type { Question, SubjectId } from '../src/data/schema';
import type { GeminiRunnerOptions } from './factory-gemini.mjs';

export function extractJsonFromGeminiText(rawText: string): unknown;
export function extractAllJsonItems(rawText: string): unknown[];
export function loadFactoryItems(inputPath: string): unknown[];

export function buildBlindAuditPayload(pass1Items: readonly unknown[]): {
  blindItems: { id: string; subject: SubjectId; question: string; options: string[] }[];
  promptText: string;
};

export function buildChunkedBlindPrompts(
  pass1Items: readonly unknown[],
  options?: { chunkSize?: number },
): string[];

export function runSanityChecks(question: Question): string[];

export function evaluateConsensus(
  pass1Raw: readonly unknown[],
  pass2Raw: readonly unknown[],
  existingQuestions: readonly Question[],
  options?: FactorySourceDefaults & {
    batchId?: string;
    sourceLabel?: string;
    /** A printed key must always agree with both passes. */
    requireTripleForKeyed?: boolean;
    allowDoubleBlind?: boolean;
    provenance?: FactoryRunProvenance;
  },
): ConsensusRunReport;

export function publishAutoVerifiedToPack(
  report: ConsensusRunReport,
  existingPackQuestions: readonly Question[],
  coreQuestions: readonly Question[],
): Question[];

/** Strict .json basename accepted by the dev publication endpoint. */
export function isSafeReportFilename(value: unknown): value is string;

export interface FactoryPublication {
  publishedCount: number;
  skippedDuplicates: number;
  totalPackCount: number;
  shardCount: number;
}

export function selectReviewedQuestions(report: ConsensusRunReport, questions: readonly Question[], existing: readonly Question[]): {
  additions: Question[]; skippedDuplicates: number;
};

export function runStage3FactoryCommand(
  command: string, args: string[],
  deps?: GeminiRunnerOptions & {
    env?: NodeJS.ProcessEnv;
    envFile?: string | false;
    readReport?: (name: string, options?: { optional: boolean }) => ConsensusRunReport | undefined;
    verify?: (first: unknown[], second: unknown[], options: FactorySourceDefaults & {
      batchId: string; sourceLabel: string; provenance: FactoryRunProvenance;
    }) => ConsensusRunReport;
    publish?: (report: ConsensusRunReport, rebuildShards: boolean) => FactoryPublication;
  },
): Promise<Partial<QuarantineTriage> & {
  report?: ConsensusRunReport;
  publication?: FactoryPublication;
  dryRun?: boolean;
  total?: number;
}>;
