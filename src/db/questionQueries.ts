import Dexie from 'dexie';
import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import type { Difficulty, ExamBlueprint, Question, SubjectId } from '../data/schema';
import { FULL_EXAM_DURATION_SEC } from '../data/subjects';
import { buildDiagnosticBlueprintFromCounts } from '../logic/planner';
import { shuffle } from '../logic/examEngine';
import { db } from './db';

export { buildDiagnosticBlueprintFromCounts };

export const FULL_EXAM_MAX_QUESTIONS = 160;

export function buildFullExamBlueprintFromCounts(counts: Readonly<Record<SubjectId, number>>): ExamBlueprint {
  return {
    ...buildDiagnosticBlueprintFromCounts(counts, FULL_EXAM_MAX_QUESTIONS),
    mode: 'full',
    durationSec: FULL_EXAM_DURATION_SEC,
  };
}

interface QuestionPageFilter {
  subject?: SubjectId | 'all';
  topic?: string | 'all';
  difficulty?: Difficulty | 'all';
  search?: string;
  page?: number;
  pageSize?: number;
}

const subjects = [...new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject))];

function positiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function searchText(value: string): string {
  return value.normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ـ\u064B-\u065F\u0670]/g, '')
    .replace(/[\u200C\u200D\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

type QuestionFilters = Omit<QuestionPageFilter, 'page' | 'pageSize'>;

function matchingQuestions(filter: QuestionFilters, database: typeof db) {
  const subject = filter.subject === 'all' ? undefined : filter.subject;
  const topic = filter.topic === 'all' ? undefined : filter.topic;
  const difficulty = filter.difficulty === 'all' ? undefined : filter.difficulty;
  const search = searchText(filter.search ?? '');
  const questions = database.questions;
  const results = subject && difficulty ? questions.where('[subject+difficulty]').equals([subject, difficulty])
    : subject ? questions.where('subject').equals(subject)
      : difficulty ? questions.where('difficulty').equals(difficulty)
        : topic ? questions.where('topic').equals(topic)
          : questions.toCollection();

  if (topic && (subject || difficulty)) results.and((question) => question.topic === topic);
  if (search) results.and((question) => [question.question, question.topic].some(
    (text) => searchText(text).includes(search),
  ));
  return results;
}

/** Pages are one-based. Match indexed filters before evaluating text search. */
export async function queryQuestionsPage(filter: QuestionPageFilter, database = db): Promise<{
  items: Question[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  const page = positiveInteger(filter.page, 1);
  const pageSize = positiveInteger(filter.pageSize, 20);
  const offset = (page - 1) * pageSize;

  return database.transaction('r', database.questions, async () => {
    const results = matchingQuestions(filter, database);
    const totalCount = await results.count();
    const items = offset < totalCount ? await results.offset(offset).limit(pageSize).toArray() : [];
    return { items, totalCount, page, pageSize, hasMore: offset + items.length < totalCount };
  });
}

export function samplePracticeQuestions(filter: QuestionFilters, limit: number, database = db): Promise<Question[]> {
  const questions = database.questions;
  return database.transaction('r', questions, async () => {
    const keys = await matchingQuestions(filter, database).primaryKeys();
    const selected = shuffle(keys).slice(0, positiveInteger(limit, 20));
    return (await questions.bulkGet(selected)).filter((question): question is Question => question !== undefined);
  });
}

export function getBankFilterOptions(subject: SubjectId | 'all', database = db): Promise<{
  topics: string[];
  difficulties: string[];
}> {
  const questions = database.questions;
  return database.transaction('r', questions, async () => {
    if (subject === 'all') {
      const [topics, difficulties] = await Promise.all([
        questions.orderBy('topic').uniqueKeys(),
        questions.orderBy('difficulty').uniqueKeys(),
      ]);
      return {
        topics: topics.map(String).sort((a, b) => a.localeCompare(b, 'fa')),
        difficulties: difficulties.map(String),
      };
    }

    const [topics, difficulties] = await Promise.all([
      getDistinctTopicsForSubject(subject, database),
      questions.where('[subject+difficulty]')
        .between([subject, Dexie.minKey], [subject, Dexie.maxKey]).uniqueKeys(),
    ]);
    return {
      topics,
      difficulties: difficulties.flatMap((key) =>
        Array.isArray(key) && typeof key[1] === 'string' ? [key[1]] : []),
    };
  });
}

export function getQuestionCountsBySubject(database = db): Promise<Record<SubjectId, number>> {
  const questions = database.questions;
  return database.transaction('r', questions, async () => Object.fromEntries(await Promise.all(
    subjects.map(async (subject) => [subject, await questions.where('subject').equals(subject).count()]),
  )));
}

export function getTotalQuestionCount(database = db): Promise<number> {
  return database.questions.count();
}

export async function getDistinctTopicsForSubject(subject: SubjectId, database = db): Promise<string[]> {
  const questions = database.questions;
  const topics = await database.transaction('r', questions, async () => {
    const mapped = questions.where('[subject+curriculum_node_id]')
      .between([subject, Dexie.minKey], [subject, Dexie.maxKey]);
    const bySubject = questions.where('subject').equals(subject);
    const keys = await mapped.uniqueKeys();
    const nodes = keys.map((key) =>
      Array.isArray(key) && typeof key[1] === 'string' ? getCurriculumNode(key[1]) : undefined,
    );

    // Canonical rows use the curriculum title. Old rows can lack a curriculum key.
    const found = new Map<string, ReturnType<typeof getCurriculumNode>>();
    const add = (topic: string, node: ReturnType<typeof getCurriculumNode>) => {
      if (!found.has(topic)) found.set(topic, node);
      else if (found.get(topic) !== node) found.set(topic, undefined);
    };

    if (nodes.every((node) => node?.subject === subject) &&
        await mapped.count() === await bySubject.count()) {
      for (const node of nodes) {
        if (node) add(node.title, node);
      }
    } else {
      await bySubject.each(({ topic, curriculum_node_id }) => {
        const node = getCurriculumNode(curriculum_node_id);
        add(topic, node?.subject === subject && node.title === topic ? node : undefined);
      });
    }
    return found;
  });
  return [...topics.keys()].sort((a, b) => {
    const first = topics.get(a);
    const second = topics.get(b);
    if (first && second) return first.grade - second.grade || first.order - second.order || a.localeCompare(b, 'fa');
    if (first) return -1;
    if (second) return 1;
    return a.localeCompare(b, 'fa');
  });
}

export function buildExamFromDb(blueprint: ExamBlueprint, database = db): Promise<Question[]> {
  const questions = database.questions;
  return database.transaction('r', questions, async () => {
    const exam: Question[] = [];
    for (const [subject, count] of Object.entries(blueprint.counts)) {
      const requested = Math.floor(count ?? 0);
      if (!Number.isFinite(requested) || requested <= 0) continue;
      const keys = await questions.where('subject').equals(subject).primaryKeys();
      const selected = shuffle(keys).slice(0, Math.min(requested, keys.length));
      for (const question of await questions.bulkGet(selected)) {
        if (question) exam.push(question);
      }
    }
    return exam;
  });
}
