import BankNavigation from '../components/BankNavigation';
import ChromeIcon from '../components/ChromeIcon';
import { ContextBackLink } from '../components/ContextNavigation';
import EmptyState from '../components/EmptyState';
import { useI18n } from '../lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getCurriculumBySubject, getCurriculumNode, resolveCurriculumNodeId } from '../data/curriculum';
import {
  facetFilterOptions, facetSubjectCounts, getQuestionFacets, queryQuestionsPage, samplePracticeQuestions, type QuestionSourceFilter,
} from '../db/questionQueries';
import { isMistakeTag, type Question, type SubjectId } from '../data/schema';
import SubjectBadge from '../components/SubjectBadge';
import GradeLabel from '../components/GradeLabel';
import LessonLink from '../components/LessonLink';
import MathText from '../components/MathText';
import { loadPracticeRecall, schedulePracticeRecall, type RecallSession } from '../db/practiceRecall';
import PracticeResult from './PracticeResult';
import { BankGrades, BankSubjects } from './BankBrowse';
import type { PracticeRun } from '../logic/practiceResult';
import { faDate, faNum } from '../lib/format';
import { BANK_SCOPES, gradeBankPath, readBankFilters } from '../lib/bankFilters';
import { DIAGNOSTIC_GROUPS, diagnosticGroupEntries, isDiagnosticGroup } from '../lib/diagnostic';
import { STUDY_MISTAKE_CAUSES, isStudyMistakeCause, useMistakeReflections } from '../lib/mistakeReflection';
import { normalizeSearchText } from '../lib/searchNormalize';
import { useAnnouncement } from '../components/LiveAnnouncer';
import { db } from '../db/db';
import { getExamQuestions } from '../db/questions';
import { retryMissedIds } from '../lib/retryMissed';
import PracticeSession from '../components/PracticeSession';
import { QuestionBookmarkNote } from '../components/QuestionBookmarkNote';
import Skeleton, { SkeletonBar } from '../components/Skeleton';

const PAGE_SIZE = 20;
const FOLLOW_UP_SIZE = 5;
const SCOPE_LABELS = { all: 'common.all', saved: 'bank.saved', recentMistakes: 'bank.recentMistakes' } as const;

function BankListSkeleton() {
  return (
    <Skeleton className="stack">
      <div className="row spread bank-result-heading" aria-hidden="true">
        <SkeletonBar width="6rem" /><SkeletonBar width="8rem" className="skeleton-control" />
      </div>
      <ul className="bank-page-list quiet-list inset-group" aria-hidden="true">
        {Array.from({ length: PAGE_SIZE }, (_, index) => (
          <li key={index}>
            <div className="bank-row quiet-link inset-row">
              <span>
                <span className="bank-stem"><SkeletonBar width="98%" shimmer={index === 0} /><br /><SkeletonBar width="63%" /></span>
                <span className="bank-card-meta"><SkeletonBar width="4rem" /><SkeletonBar width="7rem" /></span>
              </span>
              <span className="row-chevron" />
            </div>
            <div className="question-bookmark-note">
              <div className="row bookmark-actions"><SkeletonBar width="44px" className="skeleton-control" />
                <SkeletonBar width="6rem" className="skeleton-control" /></div>
            </div>
          </li>
        ))}
      </ul>
    </Skeleton>
  );
}

function RetryPractice({ attemptId }: { attemptId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const reportPath = `/report/${encodeURIComponent(attemptId)}`;
  const [questions, setQuestions] = useState<Question[] | null>();
  useEffect(() => {
    let current = true;
    void db.transaction('r', db.attempts, db.answers, db.questions, async () => {
      const attempt = await db.attempts.get(attemptId);
      if (!attempt) return [];
      const available = await getExamQuestions(attempt.mode, attempt.questionIds);
      const answers = await db.answers.where('attemptId').equals(attempt.id).toArray();
      const indexed = new Map(available.map((question) => [question.id, question]));
      return retryMissedIds(attempt, answers, new Set(indexed.keys())).map((id) => indexed.get(id)!);
    }).then((items) => {
      if (current) setQuestions(items);
    }).catch(() => { if (current) setQuestions(null); });
    return () => { current = false; };
  }, [attemptId]);

  if (questions === undefined) return <p role="status" className="muted">{t('common.loading')}</p>;
  if (!questions?.length) return (
    <div className="empty-state card stack">
      <p role={questions === null ? 'alert' : 'status'}>{t(questions === null ? 'bank.loadError' : 'report.retryUnavailable')}</p>
      <Link to={reportPath} className="btn">{t('report.backToReport')}</Link>
    </div>
  );
  return <PracticeSession questions={questions} retry onEnd={() => navigate(reportPath, { replace: true })} />;
}

const SOURCE_OPTIONS = [
  ['all', 'common.all'], ['bank', 'bank.title'], ['kankor_form', 'forms.title'],
] as const;

function BankSearch({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(search);
  useEffect(() => {
    if (draft === search) return;
    const timer = window.setTimeout(() => onSearch(draft), 180);
    return () => window.clearTimeout(timer);
  }, [draft, search, onSearch]);
  return (
    <label className="bank-search">
      <span>{t('bank.search')}</span>
      <input type="search" value={draft} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

export default function Bank() {
  const [params] = useSearchParams();
  const retry = params.get('retry');
  if (retry) return <RetryPractice key={retry} attemptId={retry} />;
  const recallId = params.get('recall');
  if (recallId) return <BankRecall key={recallId} id={recallId} />;
  const filters = readBankFilters(params);
  const formId = params.get('formId')?.trim() || undefined;
  const autoPractice = params.get('practice') === '1';
  if (!formId && !autoPractice && filters.subject === 'all' && filters.scope === 'all' &&
      !filters.group && params.get('view') !== 'all') {
    return filters.grade ? <BankSubjects key={filters.grade} grade={filters.grade} /> : <BankGrades />;
  }
  const requested = Number(params.get('count'));
  const practiceCount = autoPractice && Number.isInteger(requested) && requested >= 1 && requested <= 30
    ? requested : PAGE_SIZE;
  return <BankPractice key={params.toString()} initialFilters={filters} formId={formId}
    autoPractice={autoPractice} practiceCount={practiceCount} />;
}

function BankRecall({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const [recall, setRecall] = useState<Awaited<ReturnType<typeof loadPracticeRecall>> | 'error'>();
  useEffect(() => {
    let active = true;
    void loadPracticeRecall(id).then((value) => { if (active) setRecall(value); })
      .catch(() => { if (active) setRecall('error'); });
    return () => { active = false; };
  }, [id]);

  if (recall === undefined) return <p className="muted" role="status">{t('common.loading')}</p>;
  if (recall !== 'error' && recall.status === 'ready') {
    const node = getCurriculumNode(recall.session.task.nodeId);
    const sample = recall.session.questions[0];
    const initialFilters = { scope: 'all' as const, subject: sample.subject, grade: node?.grade, topic: sample.topic };
    return <BankPractice initialFilters={initialFilters} autoPractice={false} practiceCount={PAGE_SIZE} recallSession={recall.session} />;
  }

  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('recall.title')}</h1>
      <p className="card" role="status">
        {recall === 'error' ? t('bank.loadError') : recall.status === 'early'
          ? t('recall.availableOn', { date: faDate(recall.dueAt, { dateStyle: 'medium', timeStyle: 'short' }, lang) })
          : t(recall.status === 'missing' ? 'recall.missing' : 'recall.unavailable')}
      </p>
      <div className="row">
        <Link className="btn" to="/bank">{t('context.backBank')}</Link>
        {recall !== 'error' && recall.status === 'unavailable' && <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>}
      </div>
    </div>
  );
}

function BankPractice({ initialFilters, formId, autoPractice, practiceCount, recallSession }: {
  initialFilters: ReturnType<typeof readBankFilters>; formId?: string; autoPractice: boolean; practiceCount: number;
  recallSession?: RecallSession;
}) {
  const { t, subjectLabel, difficultyLabel } = useI18n();
  const navigate = useNavigate();
  const { grade } = initialFilters;
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const gradeScope = grade && subject !== 'all' && !formId ? {
    subject: subjectLabel(subject), grade: t('common.gradeNumber', { grade: faNum(grade) }),
  } : undefined;
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [scope, setScope] = useState(initialFilters.scope);
  const [cause, setCause] = useState(initialFilters.cause);
  const [group, setGroup] = useState(initialFilters.group);
  const reflections = useMistakeReflections();
  const recentReflections = scope === 'recentMistakes' ? reflections : undefined;
  const [selectedSource, setSelectedSource] = useState<QuestionSourceFilter>(grade ? 'bank' : 'all');
  const sourceType = formId ? 'kankor_form' : selectedSource;

  const [search, setSearch] = useState('');
  const [searchReset, setSearchReset] = useState(0);
  const [page, setPage] = useState(1);
  const [queryVersion, setQueryVersion] = useState(0);
  const [starting, setStarting] = useState(false);
  const [practiceError, setPracticeError] = useState(false);
  const startLock = useRef(false);

  const settleSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const [practice, setPractice] = useState<readonly Question[] | null>(recallSession?.questions ?? null);
  const [recall, setRecall] = useState(recallSession?.task);
  const [completed, setCompleted] = useState<PracticeRun>();
  const precedingAnswers = useRef<ReadonlyMap<string, number>>();
  const seenInSeries = useRef(new Set(recallSession?.task.questionIds));
  const autoStarted = useRef(false);

  const facetKey = JSON.stringify([sourceType, formId, grade, queryVersion]);
  const queriedFacets = useLiveQuery(async () => ({
    key: facetKey, result: await getQuestionFacets(undefined, sourceType, formId, grade).catch(() => null),
  }), [facetKey]);
  const facets = queriedFacets?.key === facetKey ? queriedFacets.result : undefined;
  const counts = useMemo(() => facets ? facetSubjectCounts(facets) : facets, [facets]);
  const filter = { subject, topic, difficulty, grade, sourceType, formId, search, scope, group, cause: scope === 'recentMistakes' ? cause : undefined };
  const queryKey = JSON.stringify([filter, page, queryVersion]);
  const queried = useLiveQuery(async () => ({
    key: queryKey,
    result: await queryQuestionsPage({ ...filter, page, pageSize: PAGE_SIZE }).catch(() => null),
  }), [queryKey, recentReflections]);
  const result = queried?.key === queryKey ? queried.result : undefined;
  const resultLabel = result ? t('bank.matchCount', { count: faNum(result.totalCount) }) : undefined;
  useAnnouncement(!practice && (!autoPractice || autoStarted.current || result?.totalCount === 0) &&
    counts !== null ? resultLabel : undefined, JSON.stringify(filter));
  const shownIds = useMemo(() => result?.items.map(({ id }) => id) ?? [], [result]);
  const bookmarks = useLiveQuery(async () => ({
    ids: shownIds,
    records: shownIds.length ? await db.questionBookmarks.bulkGet(shownIds).catch(() => undefined) : [],
  }), [shownIds]);
  const totalPages = Math.max(1, Math.ceil((result?.totalCount ?? 0) / PAGE_SIZE));

  useEffect(() => {
    if (result && page > totalPages) setPage(totalPages);
  }, [result, page, totalPages]);

  const subjectOptions = useMemo(() => {
    const members: readonly string[] | undefined = group && DIAGNOSTIC_GROUPS[group];
    return Object.keys(counts ?? {}).filter((id) => !members || members.includes(id)).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [counts, group]);
  const activeFacets = useMemo(() => facets ? facetFilterOptions(facets, subject) : facets, [facets, subject]);
  const { topics, difficulties } = activeFacets ?? { topics: [], difficulties: [] };
  const topicOptions = topic !== 'all' && !topics.includes(topic) ? [...topics, topic] : topics;
  const difficultyOptions = difficulty !== 'all' && !difficulties.includes(difficulty) ? [...difficulties, difficulty] : difficulties;
  const topicNodes = useMemo(() => new Map(getCurriculumBySubject(subject)
    .filter((node) => !grade || node.grade === grade).map((node) => [node.title, node])), [subject, grade]);
  const selectedLessonId = grade ? topicNodes.get(topic)?.id : resolveCurriculumNodeId(subject, topic);
  const searchKey = normalizeSearchText(search);

  function startPractice(questions: readonly Question[], previousAnswers?: ReadonlyMap<string, number>, keepSeries = false) {
    if (!keepSeries) seenInSeries.current.clear();
    for (const { id } of questions) seenInSeries.current.add(id);
    precedingAnswers.current = previousAnswers;
    setCompleted(undefined);
    setPractice(questions);
  }

  async function startFreshPractice(question: Question, lesson: boolean) {
    const sameTopic = {
      subject: question.subject, topic: question.topic, grade: grade ?? getCurriculumNode(question.curriculum_node_id)?.grade,
      sourceType, formId, excludeIds: seenInSeries.current,
    };
    let questions = await samplePracticeQuestions({ ...sameTopic, chapterRef: lesson ? question.chapter_ref.trim() : undefined }, FOLLOW_UP_SIZE);
    if (!questions.length && lesson) questions = await samplePracticeQuestions(sameTopic, FOLLOW_UP_SIZE);
    if (!questions.length) return false;
    startPractice(questions, undefined, true);
    return true;
  }

  async function startRandomPractice() {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setPracticeError(false);
    try {
      const questions = await samplePracticeQuestions(filter, practiceCount);
      if (questions.length) startPractice(questions);
    } catch {
      setPracticeError(true);
    } finally {
      startLock.current = false;
      setStarting(false);
    }
  }

  function selectSubject(nextSubject: SubjectId | 'all') {
    setSubject(nextSubject);
    setTopic('all');
    setDifficulty('all');
    setPage(1);
  }

  function clearFilters() {
    setScope('all');
    setCause(undefined);
    setGroup(undefined);
    selectSubject('all');
    setSelectedSource(grade ? 'bank' : 'all');
    setSearch('');
    setSearchReset((version) => version + 1);
  }

  useEffect(() => {
    if (!autoPractice || autoStarted.current || !result?.totalCount) return;
    autoStarted.current = true;
    void startRandomPractice();
  }, [autoPractice, result, startRandomPractice]);

  if (practice) {
    return <PracticeSession questions={practice} enableHints={!formId} recall={recall} onLeaveRecall={() => navigate('/bank')} onEnd={(run) => {
      if (run.answers.size > 0) setCompleted({ ...run, previousAnswers: precedingAnswers.current });
      setRecall(undefined);
      setPractice(null);
    }} />;
  }

  if (completed) {
    return <PracticeResult run={completed} scope={gradeScope} returnHome={!!recallSession}
      onClose={() => { if (recallSession) navigate('/bank'); else setCompleted(undefined); }}
      onRepeat={(questions) => startPractice(questions, completed.answers, true)} onFresh={startFreshPractice}
      onSchedule={async ({ sample, title, lesson }) => (await schedulePracticeRecall({
        sample, title, chapterRef: lesson ? sample.chapter_ref.trim() : undefined, sourceType, formId,
        excludeIds: new Set(seenInSeries.current),
      }))?.dueAt} />;
  }

  // ---------- نمای فیلتر ----------
  const searchField = <fieldset className="bank-header-search" disabled={starting}>
    <BankSearch key={searchReset} search={search} onSearch={settleSearch} />
    <button className="btn circle-control bank-filter-toggle" type="button" aria-label={t('bank.moreFilters')}
      aria-controls="bank-advanced-filters" aria-expanded={advancedFiltersOpen}
      onClick={() => setAdvancedFiltersOpen((open) => !open)}>
      <span className="circle-face"><ChromeIcon name="filter" /></span>
    </button>
  </fieldset>;
  const heading = <h1 className="page-title">{gradeScope ? t('bank.gradeSubjectTitle', gradeScope) : t('bank.title')}</h1>;

  return (
    <div className="reading-list stack">
      {formId ? (
        <header className="page-sheet stack">
          {heading}
          <div className="row spread">
            <span className="chip form-title" dir="auto">{result?.items[0]?.form_title ?? t('bank.formScope')}</span>
            <ContextBackLink compact to="/forms" label="forms.backToForms" />
          </div>
          {searchField}
        </header>
      ) : (
        <BankNavigation current="/bank" showCalculation heading={
          <div className="row spread bank-browse-header">
            {heading}
            <ContextBackLink compact to={gradeScope && grade ? gradeBankPath(grade) : '/bank'}
              label={gradeScope ? 'bank.changeSubject' : 'bank.browseByGrade'} />
          </div>
        } search={searchField} />
      )}

      <fieldset className="bank-filters" disabled={starting}>
        {!formId && (
          <div>
            <p className="small muted bank-source-label">{t('bank.sourceType')}</p>
            <div className="segmented-control study-segments bank-source-filter" role="group" aria-label={t('bank.sourceType')}>
              {SOURCE_OPTIONS.map(([value, label]) => (
                <button type="button" key={value} aria-pressed={sourceType === value}
                  onClick={() => { setSelectedSource(value); setPage(1); }}>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="segmented-control study-segments bank-scope-filter" role="group" aria-label={t('bank.scope')}>
          {BANK_SCOPES.map((value) => (
            <button type="button" key={value} aria-pressed={scope === value}
              onClick={() => { setScope(value); setPage(1); }}>
              {t(SCOPE_LABELS[value])}
            </button>
          ))}
        </div>
        {(scope === 'recentMistakes' || group) && <div className="bank-filter-fields bank-study-filters">
          {scope === 'recentMistakes' && <label>
            <span>{t('mistake.filter')}</span>
            <select value={cause ?? ''} onChange={(event) => {
              const value = event.target.value;
              setCause(isStudyMistakeCause(value) ? value : undefined);
              setPage(1);
            }}>
              <option value="">{t('common.all')}</option>
              {STUDY_MISTAKE_CAUSES.filter((value) => value === cause || isMistakeTag(value) ||
                reflections.some(({ cause: saved }) => saved === value))
                .map((value) => <option key={value} value={value}>{t(`mistake.cause.${value}`)}</option>)}
            </select>
          </label>}
          {group && <label>
            <span>{t('stats.groupFilter')}</span>
            <select value={group} onChange={(event) => {
              const value = event.target.value;
              setGroup(isDiagnosticGroup(value) ? value : undefined);
              selectSubject('all');
            }}>
              <option value="">{t('common.all')}</option>
              {diagnosticGroupEntries.map(([value]) =>
                <option key={value} value={value}>{t(`diagnostic.group.${value}`)}</option>)}
            </select>
          </label>}
        </div>}
        <div className="bank-filter-fields bank-subject-filter">
          <label>
            <span className="bank-subject-label">
              {t('common.subject')}
              {subject !== 'all' && <span aria-hidden="true"><SubjectBadge subject={subject} variant="icon" /></span>}
            </span>
            <select className="num-tabular" data-filtered={subject !== 'all' || undefined} value={subject} onChange={(event) => selectSubject(event.target.value)}>
              <option value="all">{t('common.all')}</option>
              {subject !== 'all' && !subjectOptions.includes(subject) && <option value={subject}>{subjectLabel(subject)}</option>}
              {subjectOptions.map((id) => <option key={id} value={id}>
                {subjectLabel(id)} ({faNum(counts?.[id] ?? 0)})
              </option>)}
            </select>
          </label>
        </div>
        <div id="bank-advanced-filters" hidden={!advancedFiltersOpen}>
          <div className="bank-filter-fields">
            <label>
              <span>{t('common.topic')} <GradeLabel grade={topicNodes.get(topic)?.grade} /></span>
              <select data-filtered={topic !== 'all' || undefined} value={topic} onChange={(event) => { setTopic(event.target.value); setPage(1); }}>
                <option value="all">{t('common.all')}</option>
                {topicOptions.map((title) => <option key={title} value={title}>{title}</option>)}
              </select>
            </label>
            <label>
              <span>{t('bank.difficulty')}</span>
              <select data-filtered={difficulty !== 'all' || undefined} value={difficulty} onChange={(event) => { setDifficulty(event.target.value); setPage(1); }}>
                <option value="all">{t('common.all')}</option>
                {difficultyOptions.map((value) => <option key={value} value={value}>{difficultyLabel(value)}</option>)}
              </select>
            </label>
          </div>
        </div>
      </fieldset>

      {!formId && <LessonLink nodeId={selectedLessonId} />}
      {practiceError && <p className="card" role="alert">{t('bank.loadError')}</p>}
      {result === null || counts === null || activeFacets === null ? (
        <div className="card stack">
          <p role="alert">{t('bank.loadError')}</p>
          <button type="button" className="btn" onClick={() => setQueryVersion((version) => version + 1)}>
            {t('common.retry')}
          </button>
        </div>
      ) : result === undefined ? <BankListSkeleton /> : (
        <>
          <div className="row spread bank-result-heading">
            <span className="muted num-tabular">{resultLabel}</span>
            {result.totalCount > 0 && (
              <button type="button" className="btn btn-primary" disabled={starting} onClick={startRandomPractice}>
                {starting ? t('common.loading') : gradeScope ? t('bank.startScopedPractice', gradeScope) : t('bank.startPractice')}
              </button>
            )}
          </div>

          {result.totalCount === 0 && (scope === 'saved' ? (
            <EmptyState title={t('empty.bankSavedTitle')} guidance={t('empty.bankSavedGuidance')}
              primary={{ label: t('empty.bankBrowse'), onClick: clearFilters }} />
          ) : scope === 'recentMistakes' ? (
            cause ? <EmptyState title={t('empty.bankResultsTitle')} guidance={t('mistake.noMatches')}
              primary={{ label: t('mistake.showAll'), onClick: () => { setCause(undefined); setPage(1); } }} />
              : <EmptyState title={t('empty.bankMistakesTitle')} guidance={t('empty.bankMistakesGuidance')}
                primary={{ label: t('common.startExam'), to: '/exam' }}
                secondary={{ label: t('common.practiceQuestions'), to: '/bank?practice=1' }} />
          ) : (
            <EmptyState title={t('empty.bankResultsTitle')}
              guidance={t(subject !== 'all' && counts?.[subject] === 0 ? 'bank.noSubjectQuestions' : 'empty.bankResultsGuidance')}
              primary={{ label: t('empty.bankClear'), onClick: clearFilters }}
              secondary={subject !== 'all' && counts?.[subject] === 0
                ? { label: t('packs.title'), to: '/settings#packs' } : undefined} />
          ))}

          {result.items.length > 0 && (
            <ul className="bank-results bank-page-list quiet-list inset-group">
              {result.items.map((question, index) => {
                const grade = getCurriculumNode(question.curriculum_node_id)?.grade;
                const chapter = question.chapter_ref || question.topic;
                const topicLabel = searchKey && normalizeSearchText(question.topic).includes(searchKey) &&
                  !normalizeSearchText(chapter).includes(searchKey) ? question.topic : chapter;
                return (
                  <li key={question.id}>
                    <button type="button" className="bank-row quiet-link inset-row" disabled={starting}
                      onClick={() => startPractice([question])}>
                      <span>
                        <span className="bank-stem"><MathText text={question.question} search={searchKey} /></span>
                        <span className="bank-card-meta">
                          <SubjectBadge subject={question.subject} search={searchKey} />
                          <span className="quiet-meta num-tabular">
                            {grade && <><MathText text={t('common.gradeNumber', { grade: faNum(grade) })} search={searchKey} /> · </>}
                            <MathText text={topicLabel} search={searchKey} />
                            {question.source_type === 'kankor_form' && (
                              <> · <bdi className="form-badge">{question.form_title ?? t('forms.title')}</bdi></>
                            )}
                          </span>
                        </span>
                      </span>
                      <span className="row-chevron" aria-hidden="true" />
                    </button>
                    {!formId && question.curriculum_node_id !== selectedLessonId && <LessonLink nodeId={question.curriculum_node_id} className="btn small lesson-link bank-lesson-link" />}
                    <QuestionBookmarkNote questionId={question.id}
                      record={bookmarks?.ids === shownIds && bookmarks.records ? bookmarks.records[index] ?? null : undefined} />
                  </li>
                );
              })}
            </ul>
          )}
          {totalPages > 1 && (
            <div className="row spread" role="group" aria-label={t('bank.pagination')}>
              <button type="button" className="btn" disabled={page <= 1 || starting}
                onClick={() => setPage(page - 1)}>{t('bank.previousPage')}</button>
              <span className="small muted num-tabular">
                {t('common.position', { current: faNum(page), total: faNum(totalPages) })}
              </span>
              <button type="button" className="btn" disabled={!result.hasMore || starting}
                onClick={() => setPage(page + 1)}>
                {t('bank.nextPage', { count: faNum(Math.min(PAGE_SIZE, Math.max(0, result.totalCount - page * PAGE_SIZE))) })}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
