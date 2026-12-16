import BankNavigation from '../components/BankNavigation';
import ChromeIcon from '../components/ChromeIcon';
import ModalSheet from '../components/ModalSheet';
import { useConfirmSheet } from '../components/ConfirmSheet';
import { ContextBackLink } from '../components/ContextNavigation';
import EmptyState from '../components/EmptyState';
import { useI18n } from '../lib/i18n';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getCurriculumBySubject, getCurriculumNode, resolveCurriculumNodeId } from '../data/curriculum';
import {
  facetFilterOptions, facetSubjectCounts, getQuestionFacets, queryQuestionsPage, samplePracticeQuestions, type QuestionSourceFilter,
} from '../db/questionQueries';
import { isMistakeTag, type GradeLevel, type Question, type SubjectId } from '../data/schema';
import SubjectBadge from '../components/SubjectBadge';
import GradeLabel from '../components/GradeLabel';
import LessonLink from '../components/LessonLink';
import MathText from '../components/MathText';
import { loadPracticeRecall, schedulePracticeRecall, type RecallSession } from '../db/practiceRecall';
import {
  PracticeDraftChangedError, preparePracticeDraftStart, readPracticeDraftStatus, startPracticeDraft,
  type PracticeDraftContext, type PracticeDraftStatus,
} from '../db/practiceDraft';
import PracticeResult from './PracticeResult';
import { BankSubjects } from './BankBrowse';
import type { PracticeRun } from '../logic/practiceResult';
import { faDate, faNum } from '../lib/format';
import { BANK_SCOPES, gradeBankPath, readBankFilters } from '../lib/bankFilters';
import { DIAGNOSTIC_GROUPS, diagnosticGroupEntries, isDiagnosticGroup } from '../lib/diagnostic';
import { STUDY_MISTAKE_CAUSES, isStudyMistakeCause, useMistakeReflections } from '../lib/mistakeReflection';
import { normalizeSearchText } from '../lib/searchNormalize';
import { topicBeforeAnswer } from '../logic/hintLadder';
import { useAnnouncement } from '../components/LiveAnnouncer';
import { db } from '../db/db';
import { getExamQuestions } from '../db/questions';
import { retryMissedIds } from '../lib/retryMissed';
import PracticeSession from '../components/PracticeSession';
import { QuestionBookmarkNote } from '../components/QuestionBookmarkNote';
import Skeleton, { SkeletonBar } from '../components/Skeleton';

const PAGE_SIZE = 20;
const FOLLOW_UP_SIZE = 5;
const RESUME_PATH = '/bank?resume=1';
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
      <span className="sr-only">{t('bank.search')}</span>
      <input type="search" placeholder={t('bank.search')} value={draft} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

export default function Bank() {
  const [params] = useSearchParams();
  const { key } = useLocation();
  const shelfPosition = useRef<{ grade: GradeLevel; top: number }>();
  const retry = params.get('retry');
  if (retry) return <RetryPractice key={retry} attemptId={retry} />;
  const recallId = params.get('recall');
  if (recallId) return <BankRecall key={recallId} id={recallId} />;
  if (params.get('resume') === '1') return <BankResume key={key} />;
  const filters = readBankFilters(params);
  const formId = params.get('formId')?.trim() || undefined;
  const autoPractice = params.get('practice') === '1';
  if (!formId && !autoPractice && filters.subject === 'all' && filters.scope === 'all' &&
      !filters.group && params.get('view') !== 'all') {
    const resume = <BankResumeLink />;
    return <BankSubjects key={filters.grade ?? 12} grade={filters.grade ?? 12} resume={resume} position={shelfPosition} />;
  }
  const requested = Number(params.get('count'));
  const practiceCount = autoPractice && Number.isInteger(requested) && requested >= 1 && requested <= 30
    ? requested : PAGE_SIZE;
  // Switching scope in the open sheet must preserve its focus and the other filters.
  const listKey = new URLSearchParams(params);
  listKey.delete('scope');
  listKey.delete('view');
  return <BankPractice key={listKey.toString()} initialFilters={filters} formId={formId}
    autoKey={autoPractice ? params.toString() : undefined} practiceCount={practiceCount} />;
}

function BankResumeLink() {
  const { t } = useI18n();
  const saved = useLiveQuery(() => readPracticeDraftStatus().catch(() => undefined), []);
  if (!saved || saved.status === 'missing') return null;
  return <div><Link className="btn btn-primary" to={RESUME_PATH}>{t('bank.resumePractice')}</Link></div>;
}

function draftBrowsePath({ grade, subject, topic }: PracticeDraftContext) {
  const params = new URLSearchParams({ view: 'all' });
  if (grade) params.set('grade', String(grade));
  if (subject !== 'all') params.set('subject', subject);
  if (topic !== 'all') params.set('topic', topic);
  return `/bank?${params}`;
}

function BankResume() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<PracticeDraftStatus | 'error'>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void readPracticeDraftStatus().then((value) => { if (active) setSaved(value); })
      .catch(() => { if (active) setSaved('error'); });
    return () => { active = false; };
  }, [retry]);

  if (saved === undefined) return <p className="muted" role="status">{t('common.loading')}</p>;
  if (saved !== 'error' && saved.status === 'ready') {
    const { grade, subject, topic } = saved.draft.context;
    return <BankPractice initialFilters={{ grade, subject, topic, scope: 'all' }}
      practiceCount={PAGE_SIZE} resumeSession={saved} />;
  }
  const unavailable = saved !== 'error' && saved.status === 'unavailable';
  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('bank.resumePractice')}</h1>
      <p className="card" role={saved === 'error' ? 'alert' : 'status'}>
        {t(saved === 'error' ? 'bank.loadError' : unavailable ? 'bank.practiceDraftUnavailable' : 'bank.practiceDraftMissing')}
      </p>
      <div className="row">
        <Link className="btn" to="/bank" replace>{t('context.backBank')}</Link>
        {unavailable && <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>}
        {saved === 'error' && <button className="btn" type="button" onClick={() => {
          setSaved(undefined);
          setRetry((value) => value + 1);
        }}>{t('common.retry')}</button>}
      </div>
    </div>
  );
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
    return <BankPractice initialFilters={initialFilters} practiceCount={PAGE_SIZE} recallSession={recall.session} />;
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

function BankPractice({ initialFilters, formId, autoKey, practiceCount, recallSession, resumeSession }: {
  initialFilters: ReturnType<typeof readBankFilters>; formId?: string; autoKey?: string; practiceCount: number;
  recallSession?: RecallSession;
  resumeSession?: Extract<PracticeDraftStatus, { status: 'ready' }>;
}) {
  const { t, lang, subjectLabel, difficultyLabel } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const { grade } = initialFilters;
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const gradeScope = grade && subject !== 'all' && !formId ? {
    subject: subjectLabel(subject), grade: t('common.gradeNumber', { grade: faNum(grade) }),
  } : undefined;
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const closeFilters = useRef<HTMLButtonElement>(null);
  const { scope } = initialFilters;
  const location = useLocation();
  const returnGrade: GradeLevel | undefined = grade ?? location.state?.bankGrade;
  useLayoutEffect(() => {
    if (window.scrollY && !resumeSession && !recallSession) window.scrollTo(0, 0);
  }, []);

  function setScope(next: typeof scope) {
    if (next === scope) return;
    const params = new URLSearchParams(location.search);
    if (next === 'all') {
      params.delete('scope');
      if (!params.has('subject') && !formId) params.set('view', 'all');
    } else {
      params.set('scope', next);
    }
    navigate({ search: params.toString() }, { replace: true, state: location.state });
  }
  const [cause, setCause] = useState(initialFilters.cause);
  const [group, setGroup] = useState(initialFilters.group);
  const reflections = useMistakeReflections();
  const recentReflections = scope === 'recentMistakes' ? reflections : undefined;
  const [selectedSource, setSelectedSource] = useState<QuestionSourceFilter>(resumeSession?.draft.context.sourceType ?? (grade ? 'bank' : 'all'));
  const sourceType = formId ? 'kankor_form' : selectedSource;

  const initialSearch = location.state?.bankSearch;
  const [search, setSearch] = useState<string>(typeof initialSearch === 'string' ? initialSearch : '');
  const [searchReset, setSearchReset] = useState(0);
  const [page, setPage] = useState(1);
  const [queryVersion, setQueryVersion] = useState(0);
  const [starting, setStarting] = useState(false);
  const [practiceError, setPracticeError] = useState<'bank.loadError' | 'bank.practiceDraftChanged'>();
  const startLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const settleSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const [practice, setPractice] = useState<readonly Question[] | null>(resumeSession?.questions ?? recallSession?.questions ?? null);
  const [activeDraft, setActiveDraft] = useState(resumeSession?.draft);
  const [recall, setRecall] = useState(recallSession?.task);
  const [completed, setCompleted] = useState<PracticeRun>();
  const precedingAnswers = useRef<ReadonlyMap<string, number>>();
  const seenInSeries = useRef(new Set(resumeSession?.draft.questionIds ?? recallSession?.task.questionIds));
  const autoStarted = useRef(false);

  // The resume route already has its questions and returns to a separate browse route.
  const browsing = !resumeSession;
  const facetKey = JSON.stringify([sourceType, formId, grade, queryVersion]);
  const queriedFacets = useLiveQuery(async () => !browsing ? undefined : ({
    key: facetKey, result: await getQuestionFacets(undefined, sourceType, formId, grade).catch(() => null),
  }), [browsing, facetKey]);
  const facets = queriedFacets?.key === facetKey ? queriedFacets.result : undefined;
  const counts = useMemo(() => facets ? facetSubjectCounts(facets) : facets, [facets]);
  const filter = { subject, topic, difficulty, grade, sourceType, formId, search, scope, group, cause: scope === 'recentMistakes' ? cause : undefined };
  const queryKey = JSON.stringify([filter, page, queryVersion]);
  const queried = useLiveQuery(async () => !browsing ? undefined : ({
    key: queryKey,
    result: await queryQuestionsPage({ ...filter, page, pageSize: PAGE_SIZE }).catch(() => null),
  }), [browsing, queryKey, recentReflections]);
  const result = queried?.key === queryKey ? queried.result : undefined;
  const resultLabel = result ? t('bank.matchCount', { count: faNum(result.totalCount) }) : undefined;
  useAnnouncement(!practice && (!autoKey || autoStarted.current || result?.totalCount === 0) &&
    counts !== null ? resultLabel : undefined, JSON.stringify(filter));
  const shownIds = useMemo(() => result?.items.map(({ id }) => id) ?? [], [result]);
  const bookmarks = useLiveQuery(async () => !browsing ? undefined : ({
    ids: shownIds,
    records: shownIds.length ? await db.questionBookmarks.bulkGet(shownIds).catch(() => undefined) : [],
  }), [browsing, shownIds]);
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

  async function launchPractice(load: () => readonly Question[] | Promise<readonly Question[]>, single?: Question, automatic = false) {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setPracticeError(undefined);
    try {
      const canSave = !recallSession && !formId && !group && scope === 'all' && sourceType !== 'kankor_form';
      const existing = canSave ? await preparePracticeDraftStart() : undefined;
      if (!mounted.current) return;
      if (automatic && existing && existing.status !== 'missing' && existing.draft.autoKey === autoKey) {
        navigate(RESUME_PATH, { replace: true });
        return;
      }
      const questions = await load();
      if (!mounted.current || !questions.length) return;
      if (!existing || sourceType === 'kankor_form' || questions.some(({ source_type }) => source_type === 'kankor_form')) {
        startPractice(questions);
        return;
      }
      if (existing.status !== 'missing' && existing.draft.answers.length && !await confirm({
        title: t('bank.replaceDraft'), description: t('bank.replaceDraftBody'),
        confirmLabel: t('bank.startPractice'), variant: 'destructive',
      })) return;
      if (!mounted.current) return;
      const context: PracticeDraftContext = {
        grade: grade ?? (single && getCurriculumNode(single.curriculum_node_id)?.grade),
        subject: single?.subject ?? subject, topic: single?.topic ?? topic,
        lessonId: single?.curriculum_node_id ?? selectedLessonId, sourceType,
      };
      await startPracticeDraft(questions.map(({ id }) => id), context,
        existing.status === 'missing' ? existing.revision : existing.draft.revision, automatic ? autoKey : undefined);
      if (mounted.current) navigate(RESUME_PATH, { replace: automatic });
    } catch (error) {
      if (mounted.current) setPracticeError(error instanceof PracticeDraftChangedError ? 'bank.practiceDraftChanged' : 'bank.loadError');
    } finally {
      startLock.current = false;
      if (mounted.current) setStarting(false);
    }
  }

  function selectSubject(nextSubject: SubjectId | 'all') {
    setSubject(nextSubject);
    setTopic('all');
    setDifficulty('all');
    setPage(1);
  }

  function resetFacets(nextSubject: SubjectId | 'all') {
    setScope('all');
    setCause(undefined);
    setGroup(undefined);
    selectSubject(nextSubject);
    setSelectedSource(grade ? 'bank' : 'all');
  }

  function clearFilters() {
    resetFacets('all');
    setSearch('');
    setSearchReset((version) => version + 1);
  }

  useEffect(() => {
    if (!autoKey || autoStarted.current || !result) return;
    autoStarted.current = true;
    void launchPractice(() => result.totalCount ? samplePracticeQuestions(filter, practiceCount) : [], undefined, true);
  }, [autoKey, result, launchPractice]);

  if (practice) {
    return <PracticeSession questions={practice} enableHints={!formId} enableGuess={!!activeDraft} draft={activeDraft}
      onPause={() => { if (mounted.current) navigate('/', { replace: true }); }}
      recall={recall} onLeaveRecall={() => navigate('/bank')} onEnd={(run) => {
      if (run.answers.size > 0) setCompleted({ ...run, previousAnswers: precedingAnswers.current });
      else if (activeDraft) navigate(draftBrowsePath(activeDraft.context), { replace: true });
      setActiveDraft(undefined);
      setRecall(undefined);
      setPractice(null);
    }} />;
  }

  if (completed) {
    return <PracticeResult run={completed} scope={gradeScope} returnHome={!!recallSession}
      onClose={() => {
        if (recallSession) navigate('/bank');
        else if (resumeSession) navigate(draftBrowsePath(resumeSession.draft.context), { replace: true });
        else setCompleted(undefined);
      }}
      onRepeat={(questions) => startPractice(questions, completed.answers, true)} onFresh={startFreshPractice}
      onSchedule={async ({ sample, title, lesson, recallEvidence }) => (await schedulePracticeRecall({
        sample, title, chapterRef: lesson ? sample.chapter_ref.trim() : undefined, sourceType, formId,
        excludeIds: new Set(seenInSeries.current), evidence: recallEvidence,
      }))?.dueAt} />;
  }

  // ---------- نمای فیلتر ----------
  const sourceLabel = SOURCE_OPTIONS.find(([value]) => value === selectedSource)?.[1];
  const applied = [
    !formId && selectedSource !== (grade ? 'bank' : 'all') && sourceLabel && t(sourceLabel),
    scope !== 'all' && t(SCOPE_LABELS[scope]),
    scope === 'recentMistakes' && cause && t(`mistake.cause.${cause}`),
    group && t(`diagnostic.group.${group}`),
    !gradeScope && subject !== 'all' && subjectLabel(subject),
    grade && !gradeScope && t('common.gradeNumber', { grade: faNum(grade) }),
    topic !== 'all' && t('common.topic'),
    difficulty !== 'all' && difficultyLabel(difficulty),
  ].filter(Boolean);
  const searchField = <fieldset className="bank-header-search" disabled={starting}>
    <BankSearch key={searchReset} search={search} onSearch={settleSearch} />
    <button className="btn circle-control bank-filter-toggle" type="button" aria-label={t('bank.moreFilters')}
      ref={filterTrigger} aria-haspopup="dialog" aria-expanded={filtersOpen}
      onClick={() => setFiltersOpen(true)}>
      <span className="circle-face"><ChromeIcon name="filter" /></span>
    </button>
  </fieldset>;
  const heading = <h1 className="page-title">{gradeScope ? t('bank.gradeSubjectTitle', gradeScope) : t('bank.title')}</h1>;

  return (
    <div className="reading-list stack bank-browser">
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
        <BankNavigation current="/bank" results heading={
          <div className="row spread bank-browse-header">
            {heading}
            <ContextBackLink compact to={returnGrade ? gradeBankPath(returnGrade) : '/bank'}
              label={gradeScope ? 'bank.changeSubject' : 'bank.browseByGrade'} />
          </div>
        } search={searchField} />
      )}
      {!formId && <BankResumeLink />}

      {applied.length > 0 && <p className="bank-applied small muted">{applied.join(' · ')}</p>}
      {filtersOpen && <ModalSheet className="bank-filter-sheet" role="dialog" titleId="bank-filter-title"
        initialFocus={closeFilters} returnFocus={filterTrigger.current} onDismiss={() => setFiltersOpen(false)}>
        {close => <div className="bank-filter-content stack">
          <div className="row spread">
            <h2 id="bank-filter-title">{t('bank.moreFilters')}</h2>
            <button type="button" className="btn small" ref={closeFilters} onClick={() => close()}>{t('packs.close')}</button>
          </div>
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
            <div>
              <p className="small muted bank-source-label">{t('bank.scope')}</p>
              <div className="segmented-control study-segments bank-scope-filter" role="group" aria-label={t('bank.scope')}>
                {BANK_SCOPES.map((value) => (
                  <button type="button" key={value} aria-pressed={scope === value}
                    onClick={() => { setScope(value); setPage(1); }}>
                    {t(SCOPE_LABELS[value])}
                  </button>
                ))}
              </div>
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
            <div id="bank-advanced-filters">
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
          <div className="bank-filter-actions">
            <button type="button" className="btn small"
              onClick={() => resetFacets(grade ? initialFilters.subject : 'all')}>{t('empty.bankClear')}</button>
            <button type="button" className="btn btn-primary" onClick={() => close()}>
              {result ? t('bank.viewResults', { count: faNum(result.totalCount, lang) }) : t('packs.close')}
            </button>
          </div>
        </div>}
      </ModalSheet>}

      {!formId && <LessonLink nodeId={selectedLessonId} />}
      {practiceError && <p className="card" role="alert">{t(practiceError)}</p>}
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
              <button type="button" className="btn btn-primary" disabled={starting}
                onClick={() => void launchPractice(() => samplePracticeQuestions(filter, practiceCount))}>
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
                const topic = topicBeforeAnswer(question);
                return (
                  <li key={question.id}>
                    <button type="button" className="bank-row quiet-link inset-row" disabled={starting}
                      onClick={() => void launchPractice(() => [question], question)}>
                      <span>
                        <span className="bank-stem"><MathText text={question.question} search={searchKey} /></span>
                        <span className="bank-card-meta">
                          {(!gradeScope || searchKey) && <SubjectBadge subject={question.subject} search={searchKey} />}
                          <span className="quiet-meta num-tabular">
                            {gradeScope && !searchKey ? difficultyLabel(question.difficulty)
                              : grade && <MathText text={t('common.gradeNumber', { grade: faNum(grade) })} search={searchKey} />}
                            {(grade || gradeScope) && topic && ' · '}
                            {topic && <MathText text={topic} search={searchKey} />}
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
