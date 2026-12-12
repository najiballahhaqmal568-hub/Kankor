import Dexie from 'dexie';
import { ALL_CURRICULUM_NODES, CURRICULUM_GRADES, getCurriculumByGrade, getCurriculumNode } from '../data/curriculum';
import { compareCurriculumTopics, computeQuestionFacets } from '../data/facets';
import type { Difficulty, ExamBlueprint, GradeLevel, Question, QuestionSourceType, SubjectId } from '../data/schema';
import { bookletSectionFor, FULL_EXAM_DURATION_SEC, FULL_EXAM_MAX_QUESTIONS } from '../data/subjects';
import { buildDiagnosticBlueprintFromCounts } from '../logic/planner';
import { shuffle } from '../logic/examEngine';
import type { BankScope } from '../lib/bankFilters';
import { SM2_DAY_MS } from '../logic/sm2';
import { db } from './db';
import { buildQuickDiagnostic, diagnosticGroupEntries, DIAGNOSTIC_GROUPS, type DiagnosticGroup } from '../lib/diagnostic';
import { getMistakeReflections, type StudyMistakeCause, type StudyMistakeReflection } from '../lib/mistakeReflection';
import { combineMistakeReflections } from './mistakeAnswers';
import { normalizeSearchText } from '../lib/searchNormalize';
import { t } from '../lib/i18n';

export { buildDiagnosticBlueprintFromCounts };

export { FULL_EXAM_MAX_QUESTIONS };

export function buildFullExamBlueprintFromCounts(counts: Readonly<Record<SubjectId, number>>): ExamBlueprint {
  const balanced = buildDiagnosticBlueprintFromCounts(counts, FULL_EXAM_MAX_QUESTIONS).counts;
  return {
    counts: balanced,
    mode: 'full',
    durationSec: FULL_EXAM_DURATION_SEC,
  };
}

export type QuestionSourceFilter = 'all' | QuestionSourceType;

interface QuestionPageFilter {
  subject?: SubjectId | 'all';
  grade?: GradeLevel;
  topic?: string | 'all';
  difficulty?: Difficulty | 'all';
  sourceType?: QuestionSourceFilter;
  formId?: string;
  search?: string;
  scope?: BankScope;
  cause?: StudyMistakeCause;
  group?: DiagnosticGroup;
  page?: number;
  pageSize?: number;
}

const subjects = [...new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject))];
const gradeNodeIds = new Map(CURRICULUM_GRADES.map((grade) => [
  grade, ALL_CURRICULUM_NODES.filter((node) => node.grade === grade).map(({ id }) => id),
]));

function positiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export { normalizeSearchText };

type QuestionFilters = Omit<QuestionPageFilter, 'page' | 'pageSize'>;

function matchingQuestions(filter: QuestionFilters, database: typeof db) {
  const subject = filter.subject === 'all' ? undefined : filter.subject;
  const topic = filter.topic === 'all' ? undefined : filter.topic;
  const difficulty = filter.difficulty === 'all' ? undefined : filter.difficulty;
  const sourceType = filter.sourceType === 'all' ? undefined : filter.sourceType;
  const { formId, grade } = filter;
  const group: readonly SubjectId[] | undefined = filter.group && DIAGNOSTIC_GROUPS[filter.group];
  const search = normalizeSearchText(filter.search ?? '');
  const questions = database.questions;
  const results = formId ? questions.where('form_id').equals(formId).and((question) => (
    question.source_type === 'kankor_form' && sourceType !== 'bank' && question.verified &&
    (!subject || question.subject === subject) && (!grade || getCurriculumNode(question.curriculum_node_id)?.grade === grade)
  )) : grade ? (
    subject
      ? questions.where('[subject+curriculum_node_id]').anyOf(getCurriculumByGrade(subject, grade).map(({ id }) => [subject, id]))
      : questions.where('curriculum_node_id').anyOf(gradeNodeIds.get(grade) ?? [])
  ) : sourceType
    ? (subject ? questions.where('[subject+source_type]').equals([subject, sourceType]) : questions.where('source_type').equals(sourceType))
    : subject && difficulty ? questions.where('[subject+difficulty]').equals([subject, difficulty])
      : subject ? questions.where('subject').equals(subject)
        : difficulty ? questions.where('difficulty').equals(difficulty)
          : topic ? questions.where('topic').equals(topic)
            : group ? questions.where('subject').anyOf([...group]) : questions.toCollection();

  if (grade && !formId && sourceType) results.and((question) => question.source_type === sourceType);
  if (difficulty && (grade || sourceType || formId)) results.and((question) => question.difficulty === difficulty);
  if (topic && (grade || subject || difficulty || sourceType || formId)) results.and((question) => question.topic === topic);
  if (group) results.and((question) => group.includes(question.subject));
  if (search) results.and((question) => matchesSearch(question, search));
  return results;
}

const RECENT_MISTAKE_DAYS = 30;
const SMART_BATCH_SIZE = 200;

function matchesSearch({ question, topic, subject, chapter_ref, curriculum_node_id }: Question, search: string): boolean {
  if (!search || normalizeSearchText(question).includes(search) || normalizeSearchText(topic).includes(search) ||
      normalizeSearchText(subject).includes(search) || (!!chapter_ref && normalizeSearchText(chapter_ref).includes(search))) return true;
  if (!/[0-9]/.test(search)) return false;
  const grade = getCurriculumNode(curriculum_node_id)?.grade;
  return grade != null && (['fa-AF', 'ps-AF'] as const).some((lang) =>
    normalizeSearchText(t('common.gradeNumber', { grade }, lang)).includes(search));
}

async function recentMistakeIds(database: typeof db, reflections: readonly StudyMistakeReflection[], now = Date.now()): Promise<string[]> {
  const recentAttempts = new Map<string, number>();
  await database.attempts.where('finishedAt').between(now - RECENT_MISTAKE_DAYS * SM2_DAY_MS, now, true, true)
    .each(({ id, finishedAt }) => { recentAttempts.set(id, finishedAt); });

  const mistakes = new Map<string, number>();
  function record(id: string, time: number) {
    mistakes.set(id, Math.max(time, mistakes.get(id) ?? 0));
  }
  if (recentAttempts.size > 0) {
    await database.answers.where('attemptId').anyOf([...recentAttempts.keys()]).each((answer) => {
      if (answer.selectedIndex != null && !answer.correct) record(answer.questionId, recentAttempts.get(answer.attemptId)!);
    });
  }
  await database.srsCards.each((card) => {
    // Older manually added cards and first-time incorrect cards both used quality 0.
    if (card.lastQuality >= 3) return;
    if (card.lastMistakeAt !== undefined) record(card.questionId, card.lastMistakeAt);
    else if (card.lastQuality === 1) record(card.questionId, card.dueDate);
    else if (card.lastQuality === 2 || (card.lastQuality === 0 && card.intervalDays > 0)) {
      record(card.questionId, Math.max(card.addedAt, card.dueDate - card.intervalDays * SM2_DAY_MS));
    }
  });
  for (const { questionId, updatedAt } of reflections) record(questionId, updatedAt);

  return [...mistakes].sort(([a, first], [b, second]) =>
    second - first || (a < b ? -1 : a > b ? 1 : 0),
  ).map(([id]) => id);
}

function smartTables(scope: BankScope | undefined, database: typeof db) {
  const { questions, questionBookmarks, attempts, answers, srsCards } = database;
  if (scope === 'saved') return [questions, questionBookmarks];
  if (scope === 'recentMistakes') return [questions, attempts, answers, srsCards];
  return [questions];
}

async function visitSmartMatches(
  filter: QuestionFilters, database: typeof db, visit: (question: Question) => boolean | void,
): Promise<void> {
  const reflections = filter.scope === 'recentMistakes' ? await combineMistakeReflections(getMistakeReflections(), database) : [];
  const tagged = filter.scope === 'recentMistakes' && filter.cause
    ? new Map(reflections.filter(({ cause }) => cause === filter.cause).map(({ questionId, subjectId }) => [questionId, subjectId]))
    : undefined;
  const group: readonly SubjectId[] | undefined = filter.group && DIAGNOSTIC_GROUPS[filter.group];
  const ids = filter.scope === 'saved'
    ? await database.questionBookmarks.orderBy('updatedAt').reverse().primaryKeys()
    : (await recentMistakeIds(database, reflections)).filter((id) => !tagged || tagged.has(id));
  const search = normalizeSearchText(filter.search ?? '');
  for (let offset = 0; offset < ids.length; offset += SMART_BATCH_SIZE) {
    const rows = await database.questions.bulkGet(ids.slice(offset, offset + SMART_BATCH_SIZE));
    for (const question of rows) {
      if (!question ||
        (tagged && tagged.get(question.id) !== question.subject) ||
        (group && !group.includes(question.subject)) ||
        (filter.grade && getCurriculumNode(question.curriculum_node_id)?.grade !== filter.grade) ||
        (filter.subject && filter.subject !== 'all' && question.subject !== filter.subject) ||
        (filter.topic && filter.topic !== 'all' && question.topic !== filter.topic) ||
        (filter.difficulty && filter.difficulty !== 'all' && question.difficulty !== filter.difficulty) ||
        (filter.sourceType && filter.sourceType !== 'all' && question.source_type !== filter.sourceType) ||
        (filter.formId && (question.form_id !== filter.formId || !question.verified || question.source_type !== 'kankor_form')) ||
        !matchesSearch(question, search)) continue;
      if (visit(question) === false) return;
    }
  }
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

  return database.transaction('r', smartTables(filter.scope, database), async () => {
    let totalCount = 0;
    let items: Question[] = [];
    function collect(question: Question) {
      if (totalCount >= offset && items.length < pageSize) items.push(question);
      totalCount++;
    }

    if (filter.scope === 'saved' || filter.scope === 'recentMistakes') {
      await visitSmartMatches(filter, database, collect);
    } else {
      const results = matchingQuestions(filter, database);
      if (filter.grade || filter.group || normalizeSearchText(filter.search ?? '')) {
        // Dexie anyOf advances an internal key cursor. A second traversal after
        // count() can skip earlier nodes. Keep only the requested page in one pass.
        await results.each(collect);
      } else {
        totalCount = await results.count();
        if (offset < totalCount) items = await results.offset(offset).limit(pageSize).toArray();
      }
    }
    return { items, totalCount, page, pageSize, hasMore: offset + items.length < totalCount };
  });
}

type PracticeFilters = QuestionFilters & { excludeIds?: ReadonlySet<string>; chapterRef?: string; verifiedNodeId?: string };

async function sampleMixedPracticeIds(filter: PracticeFilters, count: number, database: typeof db): Promise<string[]> {
  const { excludeIds, ...filters } = filter;
  const subjectKeys = await database.questions.orderBy('subject').uniqueKeys();
  const installedSubjects = subjectKeys.filter((key): key is string => typeof key === 'string');
  const subjectPools = await Promise.all(installedSubjects.map(async (subject) => {
    const keys = await matchingQuestions({ ...filters, subject }, database).primaryKeys();
    return { subject, keys: excludeIds?.size ? keys.filter((id) => !excludeIds.has(id)) : keys };
  }));
  const byGroup = new Map<ReturnType<typeof bookletSectionFor>, string[][]>();
  for (const { subject, keys } of subjectPools) {
    if (!keys.length) continue;
    const group = bookletSectionFor(subject);
    const pools = byGroup.get(group) ?? [];
    pools.push(keys);
    byGroup.set(group, pools);
  }

  // Give each available group one slot per round and rotate through its subjects.
  // Shuffle both orders so a partial round does not always favor the same subjects.
  let groups = shuffle([...byGroup.values()]).map((pools) => shuffle(pools));
  const selected: string[] = [];
  while (selected.length < count && groups.length) {
    for (const pools of groups) {
      const keys = pools.shift()!;
      const index = Math.floor(Math.random() * keys.length);
      selected.push(keys[index]);
      // Remove the chosen ID in constant time without shuffling the whole pool.
      keys[index] = keys[keys.length - 1];
      keys.pop();
      if (keys.length) pools.push(keys);
      if (selected.length === count) break;
    }
    groups = groups.filter((pools) => pools.length > 0);
  }
  return shuffle(selected);
}

export function samplePracticeQuestions(filter: PracticeFilters, limit: number, database = db): Promise<Question[]> {
  const { chapterRef, excludeIds, verifiedNodeId } = filter;
  const eligible = (question: Question) =>
    (!verifiedNodeId || (question.verified && question.curriculum_node_id === verifiedNodeId)) &&
    (!chapterRef || question.chapter_ref.trim() === chapterRef) &&
    !excludeIds?.has(question.id);
  const questions = database.questions;
  return database.transaction('r', smartTables(filter.scope, database), async () => {
    const count = positiveInteger(limit, 20);
    if (filter.scope === 'saved' || filter.scope === 'recentMistakes') {
      const selected: Question[] = [];
      await visitSmartMatches(filter, database, (question) => {
        if (eligible(question)) selected.push(question);
        return selected.length < count;
      });
      return selected;
    }
    const mixed = (!filter.subject || filter.subject === 'all') &&
      (!filter.topic || filter.topic === 'all') && !filter.group && !filter.formId && !chapterRef && !verifiedNodeId;
    const selected = mixed
      ? await sampleMixedPracticeIds(filter, count, database)
      : shuffle(await matchingQuestions(filter, database).and(eligible).primaryKeys()).slice(0, count);
    return (await questions.bulkGet(selected)).filter((question): question is Question => question !== undefined);
  });
}

export async function getQuestionFacets(
  database = db, sourceType: QuestionSourceFilter = 'all', formId?: string, grade?: GradeLevel,
) {
  return computeQuestionFacets(await matchingQuestions({ sourceType, formId, grade }, database).toArray());
}

export function facetSubjectCounts({ subjects: counts }: Awaited<ReturnType<typeof getQuestionFacets>>) {
  // Retain zero counts and curriculum ordering for exam blueprints and subject controls.
  return Object.fromEntries([...new Set([...subjects, ...counts.keys()])].map((id) => [id, counts.get(id) ?? 0]));
}

export function facetFilterOptions(
  facets: Awaited<ReturnType<typeof getQuestionFacets>>, subject: SubjectId | 'all',
) {
  const scope = subject === 'all' ? facets : facets.bySubject.get(subject);
  return { topics: [...(scope?.topics.keys() ?? [])], difficulties: [...(scope?.difficulties.keys() ?? [])].sort() };
}

export async function getBankFilterOptions(
  subject: SubjectId | 'all', database = db, sourceType: QuestionSourceFilter = 'all', formId?: string, grade?: GradeLevel,
) {
  const facets = computeQuestionFacets(await matchingQuestions({ subject, sourceType, formId, grade }, database).toArray());
  return facetFilterOptions(facets, subject);
}

export async function getQuestionCountsBySubject(
  database = db, sourceType: QuestionSourceFilter = 'all', formId?: string, grade?: GradeLevel,
): Promise<Record<SubjectId, number>> {
  return facetSubjectCounts(await getQuestionFacets(database, sourceType, formId, grade));
}

export function getTotalQuestionCount(database = db, sourceType: QuestionSourceFilter = 'all'): Promise<number> {
  return matchingQuestions({ sourceType }, database).count();
}

export interface InstalledKankorForm {
  formId: string;
  formTitle: string;
  examYear: number;
  examProvince?: string;
  examRound?: string;
  questionCount: number;
  subjects: SubjectId[];
  subjectCounts: Record<SubjectId, number>;
}

export async function listInstalledKankorForms(database = db): Promise<InstalledKankorForm[]> {
  const groups = new Map<string, Omit<InstalledKankorForm, 'formTitle' | 'subjects' | 'subjectCounts'> & {
    formTitle?: string;
    subjectCounts: Map<SubjectId, number>;
  }>();
  await database.questions.where('source_type').equals('kankor_form').each((question) => {
    const { form_id: formId, form_title, exam_year: examYear, exam_province, exam_round, subject } = question;
    if (!question.verified || !formId || examYear === undefined) return;
    let group = groups.get(formId);
    if (!group) {
      group = { formId, examYear, questionCount: 0, subjectCounts: new Map() };
      groups.set(formId, group);
    }
    group.formTitle ??= form_title;
    group.examProvince ??= exam_province;
    group.examRound ??= exam_round;
    group.questionCount++;
    group.subjectCounts.set(subject, (group.subjectCounts.get(subject) ?? 0) + 1);
  });
  return Array.from(groups.values(), ({ formId, formTitle, subjectCounts, ...form }) => ({
    ...form, formId, formTitle: formTitle ?? formId,
    subjects: [...subjectCounts.keys()].sort((a, b) => a.localeCompare(b, 'fa')),
    subjectCounts: Object.fromEntries(subjectCounts),
  })).sort((a, b) => b.examYear - a.examYear || a.formTitle.localeCompare(b.formTitle, 'fa') || a.formId.localeCompare(b.formId));
}

export async function getQuestionsByFormId(formId: string, database = db): Promise<Question[]> {
  const questions = await database.questions.where('form_id').equals(formId)
    .and((question) => question.source_type === 'kankor_form').toArray();
  return questions.sort((a, b) => (a.form_question_number ?? Infinity) - (b.form_question_number ?? Infinity) || a.id.localeCompare(b.id));
}

export function getDistinctTopicsForSubject(subject: SubjectId, database = db): Promise<string[]> {
  const questions = database.questions;
  return database.transaction('r', questions, async () => {
    const mapped = questions.where('[subject+curriculum_node_id]')
      .between([subject, Dexie.minKey], [subject, Dexie.maxKey]);
    const nodes = (await mapped.uniqueKeys()).map((key) =>
      Array.isArray(key) && typeof key[1] === 'string' ? getCurriculumNode(key[1]) : undefined);
    const bySubject = questions.where('subject').equals(subject);
    if (nodes.every((node) => node?.subject === subject) && await mapped.count() === await bySubject.count()) {
      return [...new Set(nodes.sort((a, b) => compareCurriculumTopics(a?.title ?? '', b?.title ?? '', a, b))
        .flatMap((node) => node ? [node.title] : []))];
    }
    return facetFilterOptions(computeQuestionFacets(await bySubject.toArray()), subject).topics;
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

const diagnosticSubjects = diagnosticGroupEntries.flatMap(([, members]) => members);

function diagnosticPool(subject: SubjectId, database: typeof db) {
  return database.questions.where('subject').equals(subject).and((question) => question.verified);
}

export async function getQuickDiagnosticBlueprint(database = db): Promise<ExamBlueprint> {
  const counts = await Promise.all(diagnosticSubjects.map(async (subject) =>
    [subject, await diagnosticPool(subject, database).count()] as const));
  return buildQuickDiagnostic(Object.fromEntries(counts));
}

export function loadQuickDiagnostic(database = db) {
  const questions = database.questions;
  return database.transaction('r', questions, async () => {
    const blueprint = await getQuickDiagnosticBlueprint(database);
    const ids = (await Promise.all(Object.entries(blueprint.counts).map(async ([subject, count]) => {
      const keys = await diagnosticPool(subject, database).primaryKeys();
      return shuffle(keys).slice(0, count);
    }))).flat();
    const rows = await questions.bulkGet(shuffle(ids));
    return { blueprint, questions: rows.filter((row): row is Question => row !== undefined) };
  });
}
