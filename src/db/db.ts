import Dexie, { type Table } from 'dexie';
import { CURRENT_PROFILE_ID, DEFAULT_PROFILE_ID } from '../lib/studentProfiles';
import type { QuestionBookmark } from './bookmarks';
import type { QuestionReport } from './questionReports';
import type { VoiceNoteRecord } from '../logic/voiceNotes';
import type { InstalledPackRecord } from '../data/packSchema';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import type {
  ActiveExam,
  AnswerRecord,
  Attempt,
  PracticeRecall,
  Question,
  SrsCard,
} from '../data/schema';

export interface MetaRecord {
  key: string;
  value: number | string | boolean;
}

export const BANK_VERSION_KEY = 'bankVersion';
export const BANK_ENV_KEY = 'bankEnv';

/**
 * پایگاه داده محلی اپ (IndexedDB از طریق Dexie).
 * محتوای سؤالات در جدول questions از JSON استاتیک seed می‌شود؛
 * بقیه جداول وضعیت کاربر را نگه می‌دارند (ADR-002).
 */
export class KankorDB extends Dexie {
  questions!: Table<Question, string>;
  attempts!: Table<Attempt, string>;
  answers!: Table<AnswerRecord, number>;
  srsCards!: Table<SrsCard, string>;
  activeExam!: Table<ActiveExam, string>;
  meta!: Table<MetaRecord, string>;
  commitments!: Table<PlanCommitment, string>;
  planTasks!: Table<PlanTask, string>;
  installedPacks!: Table<InstalledPackRecord, string>;
  practiceRecalls!: Table<PracticeRecall, string>;
  questionReports!: Table<QuestionReport, number>;
  questionBookmarks!: Table<QuestionBookmark, string>;
  voiceNotes!: Table<VoiceNoteRecord, string>;

  constructor(profileId = DEFAULT_PROFILE_ID) {
    super(profileId === DEFAULT_PROFILE_ID ? 'kankor' : `kankor-profile-${profileId}`);
    this.version(1).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject, correct',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
    });
    this.version(2).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
    });
    this.version(3).stores({
      questions: 'id, subject, topic, difficulty',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
    });
    this.version(4).stores({
      questions: 'id, subject, topic, difficulty, curriculum_node_id, packId, [subject+difficulty], [subject+curriculum_node_id]',
      attempts: 'id, mode, finishedAt',
      answers: '++id, attemptId, questionId, subject',
      srsCards: 'questionId, subject, dueDate',
      activeExam: 'attemptId',
      meta: 'key',
      commitments: 'id, active, updatedAt',
      planTasks: 'id, commitmentId, dateIso, status, [commitmentId+dateIso], [commitmentId+status]',
      installedPacks: 'packId, subject, version',
    }).upgrade(async (tx) => {
      await tx.table<Question, string>('questions').toCollection().modify((question) => {
        if (!question.packId) question.packId = 'core';
      });
    });
    this.version(5).stores({
      questions: 'id, subject, topic, difficulty, curriculum_node_id, packId, [subject+difficulty], [subject+curriculum_node_id], source_type, form_id, exam_year, [subject+source_type]',
    }).upgrade(async (tx) => {
      await tx.table<Question, string>('questions').toCollection().modify((question) => {
        if (question.source_type === undefined) question.source_type = 'bank';
      });
    });
    this.version(6).stores({
      practiceRecalls: 'id, dueAt',
      questionReports: '++id, questionId, packId, status, createdAt',
    });
    this.version(7).stores({
      questionBookmarks: 'questionId, bookmarked, updatedAt',
    });
    // The two published development lines used different version 6 stores.
    this.version(8).stores({
      practiceRecalls: 'id, dueAt',
      questionReports: '++id, questionId, packId, status, createdAt',
    });
    this.version(9).stores({
      voiceNotes: '&questionId, updatedAt',
    });
  }
}

export const db = new KankorDB(CURRENT_PROFILE_ID);
