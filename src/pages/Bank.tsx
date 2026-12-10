import EmptyState from '../components/EmptyState';
import { useI18n } from '../lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getCurriculumBySubject, getCurriculumNode } from '../data/curriculum';
import {
  getBankFilterOptions, getQuestionCountsBySubject, queryQuestionsPage, samplePracticeQuestions, type QuestionSourceFilter,
} from '../db/questionQueries';
import { isMistakeTag, type Question, type SubjectId } from '../data/schema';
import SubjectBadge from '../components/SubjectBadge';
import GradeLabel from '../components/GradeLabel';
import MathText from '../components/MathText';
import { faNum } from '../lib/format';
import { BANK_SCOPES, readBankFilters } from '../lib/bankFilters';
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
  const filters = readBankFilters(params);
  const formId = params.get('formId')?.trim() || undefined;
  const autoPractice = params.get('practice') === '1';
  const requested = Number(params.get('count'));
  const practiceCount = autoPractice && Number.isInteger(requested) && requested >= 1 && requested <= 30
    ? requested : PAGE_SIZE;
  return <BankPractice key={params.toString()} initialFilters={filters} formId={formId}
    autoPractice={autoPractice} practiceCount={practiceCount} />;
}

function BankPractice({ initialFilters, formId, autoPractice, practiceCount }: {
  initialFilters: ReturnType<typeof readBankFilters>; formId?: string; autoPractice: boolean; practiceCount: number;
}) {
  const { t, subjectLabel, difficultyLabel } = useI18n();
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');
  const [scope, setScope] = useState(initialFilters.scope);
  const [cause, setCause] = useState(initialFilters.cause);
  const [group, setGroup] = useState(initialFilters.group);
  const reflections = useMistakeReflections();
  const recentReflections = scope === 'recentMistakes' ? reflections : undefined;
  const [selectedSource, setSelectedSource] = useState<QuestionSourceFilter>('all');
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

  const [practice, setPractice] = useState<Question[] | null>(null);
  const autoStarted = useRef(false);

  const counted = useLiveQuery(async () => ({
    sourceType, result: await getQuestionCountsBySubject(undefined, sourceType, formId).catch(() => null),
  }), [sourceType, formId, queryVersion]);
  const counts = counted?.sourceType === sourceType ? counted.result : undefined;
  const facets = useLiveQuery(async () => ({
    subject, sourceType, result: await getBankFilterOptions(subject, undefined, sourceType, formId).catch(() => null),
  }), [subject, sourceType, formId, queryVersion]);
  const filter = { subject, topic, difficulty, sourceType, formId, search, scope, group, cause: scope === 'recentMistakes' ? cause : undefined };
  const queryKey = JSON.stringify([filter, page, queryVersion]);
  const queried = useLiveQuery(async () => ({
    key: queryKey,
    result: await queryQuestionsPage({ ...filter, page, pageSize: PAGE_SIZE }).catch(() => null),
  }), [queryKey, recentReflections]);
  const result = queried?.key === queryKey ? queried.result : undefined;
  const resultLabel = result ? t('bank.matchCount', { count: faNum(result.totalCount) }) : undefined;
  useAnnouncement(!practice && (!autoPractice || autoStarted.current || result?.totalCount === 0) &&
    counts !== null && facets?.result !== null ? resultLabel : undefined, JSON.stringify(filter));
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
  const activeFacets = facets?.subject === subject && facets.sourceType === sourceType ? facets.result : undefined;
  const { topics, difficulties } = activeFacets ?? { topics: [], difficulties: [] };
  const topicOptions = topic !== 'all' && !topics.includes(topic) ? [...topics, topic] : topics;
  const difficultyOptions = difficulty !== 'all' && !difficulties.includes(difficulty) ? [...difficulties, difficulty] : difficulties;
  const topicNodes = useMemo(() => new Map(getCurriculumBySubject(subject).map((node) => [node.title, node])), [subject]);
  const searchKey = normalizeSearchText(search);

  async function startRandomPractice() {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setPracticeError(false);
    try {
      const questions = await samplePracticeQuestions(filter, practiceCount);
      if (questions.length) setPractice(questions);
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
    setSelectedSource('all');
    setSearch('');
    setSearchReset((version) => version + 1);
  }

  useEffect(() => {
    if (!autoPractice || autoStarted.current || !result?.totalCount) return;
    autoStarted.current = true;
    void startRandomPractice();
  }, [autoPractice, result, startRandomPractice]);

  if (practice) return <PracticeSession questions={practice} onEnd={() => setPractice(null)} />;

  // ---------- نمای فیلتر ----------
  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('bank.title')}</h1>
      {formId && (
        <div className="row spread">
          <span className="chip form-title" dir="auto">{result?.items[0]?.form_title ?? t('bank.formScope')}</span>
          <Link className="btn" to="/forms">{t('forms.backToForms')}</Link>
        </div>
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
        <div className="bank-filter-fields">
          <label>
            <span className="bank-subject-label">
              {t('common.subject')}
              {subject !== 'all' && <span aria-hidden="true"><SubjectBadge subject={subject} variant="icon" /></span>}
            </span>
            <select className="num-tabular" value={subject} onChange={(event) => selectSubject(event.target.value)}>
              <option value="all">{t('common.all')}</option>
              {subject !== 'all' && !subjectOptions.includes(subject) && <option value={subject}>{subjectLabel(subject)}</option>}
              {subjectOptions.map((id) => <option key={id} value={id}>
                {subjectLabel(id)} ({faNum(counts?.[id] ?? 0)})
              </option>)}
            </select>
          </label>
          <BankSearch key={searchReset} search={search} onSearch={settleSearch} />
        </div>
        <details className="bank-advanced">
          <summary>{t('bank.moreFilters')}</summary>
          <div className="bank-filter-fields">
            <label>
              <span>{t('common.topic')} <GradeLabel grade={topicNodes.get(topic)?.grade} /></span>
              <select value={topic} onChange={(event) => { setTopic(event.target.value); setPage(1); }}>
                <option value="all">{t('common.all')}</option>
                {topicOptions.map((title) => <option key={title} value={title}>{title}</option>)}
              </select>
            </label>
            <label>
              <span>{t('bank.difficulty')}</span>
              <select value={difficulty} onChange={(event) => { setDifficulty(event.target.value); setPage(1); }}>
                <option value="all">{t('common.all')}</option>
                {difficultyOptions.map((value) => <option key={value} value={value}>{difficultyLabel(value)}</option>)}
              </select>
            </label>
          </div>
        </details>
      </fieldset>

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
                {t(starting ? 'common.loading' : 'bank.startPractice')}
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
                      onClick={() => setPractice([question])}>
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
