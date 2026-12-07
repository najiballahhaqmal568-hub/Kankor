import type { SubjectId } from './schema';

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
  sizeBytes: number;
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
  bundled: boolean;
}
