import type { GradeLevel, SubjectId } from './schema';

export interface PackManifest {
  schemaVersion: 1;
  generatedAt: string;
  packs: QuestionPackMeta[];
}

export interface QuestionPackMeta {
  id: string;
  subject: SubjectId | 'core';
  titleDari: string;
  titlePashto: string;
  version: number;
  questionCount: number;
  verifiedCount: number;
  /** Verified rows by primary curriculum grade. Older catalogs may omit this. */
  gradeCounts?: Record<GradeLevel, number>;
  sizeBytes: number;
  /** Exact published UTF-8 bytes, including the final LF. */
  byteSize?: number;
  sha256?: string;
  url: string;
  bundled: boolean;
  shardIndex?: number;
}

export interface InstalledPackRecord {
  packId: string;
  subject: SubjectId | 'core';
  version: number;
  questionCount: number;
  installedAt: number;
  titleDari?: string;
  titlePashto?: string;
  shardIndex?: number;
  bundled: boolean;
}

export type PackCatalog = PackManifest & { source: 'remote' | 'local' };

export interface PortablePackMeta {
  id: string;
  subject: SubjectId;
  titleDari: string;
  titlePashto: string;
  kind: 'subject';
  version: number;
  questionCount: number;
  verifiedCount: number;
  shardIndex?: number;
}
