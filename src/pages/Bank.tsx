import { useI18n } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getCurriculumBySubject, getCurriculumNode } from '../data/curriculum';
import {
  getBankFilterOptions, getQuestionCountsBySubject, queryQuestionsPage, samplePracticeQuestions, type QuestionSourceFilter,
} from '../db/questionQueries';
import { completePracticeRecall, loadPracticeRecall, saveRecallAnswer, schedulePracticeRecall, type RecallSession } from '../db/practiceRecall';
import type { Question, SubjectId } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import GradeLabel from '../components/GradeLabel';
import QuestionView from '../components/QuestionView';
import { StudyBar, StudyDock, useStudyShortcuts, useStudyStart } from '../components/StudyControls';
import { useReviewQueueActions } from '../lib/useReviewQueueActions';
import MathText from '../components/MathText';
import { faDate, faNum } from '../lib/format';
import { gradeBankPath, readBankFilters } from '../lib/bankFilters';
import { useFocusedStudy } from '../lib/focusedStudy';
import { triggerHaptic } from '../platform/native';
import { BankGrades, BankSubjects } from './BankBrowse';
import PracticeResult from './PracticeResult';
import type { PracticeRun } from '../logic/practiceResult';

const PAGE_SIZE = 20;
const FOLLOW_UP_SIZE = 5;
const SOURCE_OPTIONS = [
  ['all', 'common.all'], ['bank', 'bank.title'], ['kankor_form', 'forms.title'],
] as const;

export default function Bank() {
  const [params] = useSearchParams();
  const recallId = params.get('recall');
  if (recallId) return <BankRecall key={recallId} id={recallId} />;
  const filters = readBankFilters(params);
  const formId = params.get('formId')?.trim() || undefined;
  const autoPractice = params.get('practice') === '1';
  if (!formId && !autoPractice && filters.subject === 'all' && params.get('view') !== 'all') {
    return filters.grade ? <BankSubjects key={filters.grade} grade={filters.grade} /> : <BankGrades />;
  }
  return <BankPractice key={params.toString()} initialFilters={filters} formId={formId} autoPractice={autoPractice} />;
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
    const initialFilters = { subject: sample.subject, grade: node?.grade, topic: sample.topic };
    return <BankPractice initialFilters={initialFilters} autoPractice={false} recallSession={recall.session} />;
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
        <Link className="btn" to="/">{t('recall.home')}</Link>
        {recall !== 'error' && recall.status === 'unavailable' && <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>}
      </div>
    </div>
  );
}

function BankPractice({ initialFilters, formId, autoPractice, recallSession }: {
  initialFilters: ReturnType<typeof readBankFilters>; formId?: string; autoPractice: boolean;
  recallSession?: RecallSession;
}) {
  const { t, subjectLabel, difficultyLabel } = useI18n();
  const navigate = useNavigate();
  const { grade } = initialFilters;
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const scopedSubject = grade && subject !== 'all' && !formId;
  const scope = scopedSubject ? {
    subject: subjectLabel(subject),
    grade: t('common.gradeNumber', { grade: faNum(grade) }),
  } : undefined;
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');
  const [selectedSource, setSelectedSource] = useState<QuestionSourceFilter>(grade ? 'bank' : 'all');
  const sourceType = formId ? 'kankor_form' : selectedSource;

  const [search, setSearch] = useState('');
  const [settledSearch, setSettledSearch] = useState('');
  const [page, setPage] = useState(1);
  const [queryVersion, setQueryVersion] = useState(0);
  const [starting, setStarting] = useState(false);
  const [practiceError, setPracticeError] = useState(false);
  const startLock = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettledSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  // حالت تمرین
  const [practice, setPractice] = useState<readonly Question[] | null>(recallSession?.questions ?? null);
  const [completed, setCompleted] = useState<PracticeRun>();
  const [recall, setRecall] = useState(recallSession?.task);
  const [recallError, setRecallError] = useState(false);
  const recallWriteLock = useRef(false);
  const startedAt = useRef(performance.now());
  const precedingAnswers = useRef<ReadonlyMap<string, number>>();
  const seenInSeries = useRef(new Set(recallSession?.task.questionIds));
  useFocusedStudy(practice !== null);
  const [pIndex, setPIndex] = useState(() => {
    if (!recallSession) return 0;
    const next = recallSession.task.selections.indexOf(null);
    return next === -1 ? recallSession.questions.length - 1 : next;
  });
  const [answers, setAnswers] = useState<ReadonlyMap<string, number>>(() => new Map(
    recallSession?.task.selections.flatMap<[string, number]>((selected, i) =>
      selected === null ? [] : [[recallSession.task.questionIds[i], selected]]),
  ));
  const answered = useRef(new Map(answers));
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(() => new Set());
  const autoStarted = useRef(false);

  const { ids, pending, errors, addToReview, addWrongToReview } = useReviewQueueActions();
  const counted = useLiveQuery(async () => ({
    sourceType, result: await getQuestionCountsBySubject(undefined, sourceType, formId, grade).catch(() => null),
  }), [sourceType, formId, grade, queryVersion]);
  const counts = counted?.sourceType === sourceType ? counted.result : undefined;
  const facets = useLiveQuery(async () => ({
    subject, sourceType, result: await getBankFilterOptions(subject, undefined, sourceType, formId, grade).catch(() => null),
  }), [subject, sourceType, formId, grade, queryVersion]);
  const filter = { subject, topic, difficulty, grade, sourceType, formId, search: settledSearch };
  const queryKey = JSON.stringify([filter, page, queryVersion]);
  const queried = useLiveQuery(async () => ({
    key: queryKey,
    result: await queryQuestionsPage({ ...filter, page, pageSize: PAGE_SIZE }).catch(() => null),
  }), [queryKey]);
  const result = queried?.key === queryKey ? queried.result : undefined;
  const searching = search !== settledSearch;
  const totalPages = Math.max(1, Math.ceil((result?.totalCount ?? 0) / PAGE_SIZE));

  useEffect(() => {
    if (result && page > totalPages) setPage(totalPages);
  }, [result, page, totalPages]);

  const subjectOptions = Object.keys(counts ?? {}).sort((a, b) => a.localeCompare(b, 'fa'));
  const activeFacets = facets?.subject === subject && facets.sourceType === sourceType ? facets.result : undefined;
  const { topics, difficulties } = activeFacets ?? { topics: [], difficulties: [] };
  const topicOptions = topic !== 'all' && !topics.includes(topic) ? [...topics, topic] : topics;
  const difficultyOptions = difficulty !== 'all' && !difficulties.includes(difficulty) ? [...difficulties, difficulty] : difficulties;
  const topicNodes = new Map(getCurriculumBySubject(subject)
    .filter((node) => !grade || node.grade === grade).map((node) => [node.title, node]));

  function startPractice(questions: readonly Question[], previousAnswers?: ReadonlyMap<string, number>, keepSeries = false) {
    if (!keepSeries) seenInSeries.current.clear();
    for (const { id } of questions) seenInSeries.current.add(id);
    precedingAnswers.current = previousAnswers;
    startedAt.current = performance.now();
    setCompleted(undefined);
    setPractice(questions);
    setPIndex(0);
    answered.current = new Map();
    setAnswers(answered.current);
    setFlagged(new Set());
  }

  async function finishPractice() {
    if (recall) {
      if (recallWriteLock.current) return;
      recallWriteLock.current = true;
      setRecallError(false);
      try {
        if (!await completePracticeRecall(recall)) {
          navigate('/');
          return;
        }
        setRecall(undefined);
      } catch {
        setRecallError(true);
        return;
      } finally {
        recallWriteLock.current = false;
      }
    }
    if (practice && answered.current.size > 0) {
      setCompleted({
        questions: practice, answers: new Map(answered.current), flagged,
        durationSec: Math.round((performance.now() - startedAt.current) / 1000),
        previousAnswers: precedingAnswers.current,
        recall: !!recall,
      });
    }
    setPractice(null);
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
      const questions = await samplePracticeQuestions(filter, PAGE_SIZE);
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

  useEffect(() => {
    if (!autoPractice || autoStarted.current || searching || !result?.totalCount) return;
    autoStarted.current = true;
    void startRandomPractice();
  }, [autoPractice, result, searching, startRandomPractice]);

  const q = practice?.[pIndex];
  const study = useStudyStart(q?.id);
  const pSelected = q ? answers.get(q.id) ?? null : null;
  const isFlagged = !!q && flagged.has(q.id);
  const answer = async (i: number) => {
    if (!q || i >= q.options.length || answered.current.has(q.id)) return;
    if (recall) {
      if (recallWriteLock.current) return;
      recallWriteLock.current = true;
      setRecallError(false);
      try {
        const saved = await saveRecallAnswer(recall, q.id, i);
        if (saved === undefined) {
          navigate('/');
          return;
        }
        i = saved;
      } catch {
        setRecallError(true);
        return;
      } finally {
        recallWriteLock.current = false;
      }
    }
    answered.current.set(q.id, i);
    setAnswers(new Map(answered.current));
    if (i !== getCorrectIndex(q)) await addWrongToReview(q);
  };
  const toggleFlag = () => {
    if (!q) return;
    void triggerHaptic('selection');
    const id = q.id;
    setFlagged((current) => {
      const updated = new Set(current);
      if (updated.has(id)) updated.delete(id);
      else updated.add(id);
      return updated;
    });
  };
  const previous = () => {
    if (pIndex === 0) return;
    study.turn(-1);
    setPIndex(pIndex - 1);
  };
  const last = !!practice && pIndex === practice.length - 1;
  const next = () => {
    if (pSelected == null) return;
    if (last) void finishPractice();
    else {
      study.turn(1);
      setPIndex(pIndex + 1);
    }
  };

  useStudyShortcuts(!!q, { answer, previous, next, flag: toggleFlag });

  if (practice && q) {
    const reviewError = errors.get(q.id);
    return (
      <div className="study-session" ref={study.ref}>
        <StudyBar index={pIndex} total={practice.length} completed={answers.size}
          exit={<button type="button" className="btn small" onClick={() => { if (recall) navigate('/'); else void finishPractice(); }}>
            {t(recall ? 'recall.finishLater' : 'bank.endPractice')}
          </button>}
          end={<button type="button" className="btn small flag-button" aria-label={t('study.flag')} aria-pressed={isFlagged} onClick={toggleFlag}>
            <span aria-hidden="true" className="study-flag-icon" />
          </button>}
        />
        <div className="study-reading stack">
          <div key={q.id} ref={study.questionRef} className="study-question" data-turn={study.direction} tabIndex={-1}>
            <QuestionView
              question={q}
              selected={pSelected}
              revealed={pSelected != null}
              onSelect={answer}
              inReviewQueue={ids.has(q.id)}
              addingToReview={pending.has(q.id)}
              onAddToReview={() => addToReview(q)}
            />
          </div>
          {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
          {recallError && <p className="small muted" role="alert">{t('recall.saveError')}</p>}
        </div>
        <StudyDock>
          <button type="button" className="btn" disabled={pIndex === 0} onClick={previous}>{t('runner.previous')}</button>
          <button type="button" className="btn btn-primary" disabled={pSelected === null} onClick={next}>
            {t(last ? 'bank.finish' : 'runner.next')}
          </button>
        </StudyDock>
      </div>
    );
  }

  if (completed) {
    return <PracticeResult run={completed} scope={scope} returnHome={!!recallSession}
      onClose={() => { if (recallSession) navigate('/'); else setCompleted(undefined); }}
      onRepeat={(questions) => startPractice(questions, completed.answers, true)} onFresh={startFreshPractice}
      onSchedule={async ({ sample, title, lesson }) => (await schedulePracticeRecall({
        sample, title, chapterRef: lesson ? sample.chapter_ref.trim() : undefined, sourceType, formId,
        excludeIds: new Set(seenInSeries.current),
      }))?.dueAt} />;
  }

  // ---------- نمای فیلتر ----------
  return (
    <div className="reading-list stack">
      <div className="row spread bank-browse-header">
        <h1 className="page-title">{scope ? t('bank.gradeSubjectTitle', scope) : t('bank.title')}</h1>
        {!formId && (
          <Link className="btn" to={scope && grade ? gradeBankPath(grade) : '/bank'}>
            {t(scope ? 'bank.changeSubject' : 'bank.browseByGrade')}
          </Link>
        )}
      </div>
      {formId && (
        <div className="row spread">
          <span className="chip form-title" dir="auto">{result?.items[0]?.form_title ?? t('bank.formScope')}</span>
          <Link className="btn" to="/forms">{t('forms.backToForms')}</Link>
        </div>
      )}

      <fieldset className="bank-filters" disabled={starting}>
        <div className={scope ? 'bank-search-field' : 'bank-filter-fields'}>
          {!scope && (
            <label>
              <span>{t('common.subject')}</span>
              <select value={subject} onChange={(event) => selectSubject(event.target.value)}>
                <option value="all">{t('common.all')}</option>
                {subject !== 'all' && !subjectOptions.includes(subject) && <option value={subject}>{subjectLabel(subject)}</option>}
                {subjectOptions.map((id) => <option key={id} value={id}>
                  {subjectLabel(id)} ({faNum(counts?.[id] ?? 0)})
                </option>)}
              </select>
            </label>
          )}
          <label>
            <span>{t('bank.search')}</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
        </div>
        <details className="bank-advanced">
          <summary>{t('bank.moreFilters')}</summary>
          {!formId && (
            <div className="bank-advanced-source">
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
      ) : searching || !result ? (
        <p className="muted" role="status">{t('common.loading')}</p>
      ) : (
        <>
          <div className="row spread">
            <span className="muted" role="status">{t('bank.matchCount', { count: faNum(result.totalCount) })}</span>
            {result.totalCount > 0 && (
              <button type="button" className="btn btn-primary" disabled={starting} onClick={startRandomPractice}>
                {starting ? t('common.loading') : scope ? t('bank.startScopedPractice', scope) : t('bank.startPractice')}
              </button>
            )}
          </div>

          {result.totalCount === 0 && (
            <div className="card stack">
              <p className="muted">
                {t(subject !== 'all' && counts?.[subject] === 0 ? 'bank.noSubjectQuestions' : 'bank.noMatches')}
              </p>
              {!scope && subject !== 'all' && counts?.[subject] === 0 && (
                <Link className="chip" to="/settings#packs">{t('packs.title')}</Link>
              )}
            </div>
          )}

          {result.items.length > 0 && (
            <ul className="bank-results quiet-list inset-group">
              {result.items.map((question) => {
                const questionGrade = getCurriculumNode(question.curriculum_node_id)?.grade;
                const chapter = question.chapter_ref || question.topic;
                const chapterLabel = questionGrade
                  ? chapter.replace(/^صنف\s+[0-9۰-۹٠-٩]+\s*[،,·]\s*/u, '')
                  : chapter;
                return (
                  <li key={question.id}>
                    <button type="button" className="bank-row quiet-link inset-row" disabled={starting}
                      onClick={() => startPractice([question])}>
                      <span>
                        <span className="bank-stem"><MathText text={question.question} /></span>
                        <span className="quiet-meta">
                          {questionGrade && <>{t('common.gradeNumber', { grade: faNum(questionGrade) })} · </>}
                          {chapterLabel}
                          {question.source_type === 'kankor_form' && (
                            <> · <bdi className="form-badge">{question.form_title ?? t('forms.title')}</bdi></>
                          )}
                        </span>
                      </span>
                      <span className="row-chevron" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {totalPages > 1 && (
            <div className="row spread" role="group" aria-label={t('bank.pagination')}>
              <button type="button" className="btn" disabled={page <= 1 || starting}
                onClick={() => setPage(page - 1)}>{t('bank.previousPage')}</button>
              <span className="small muted">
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
