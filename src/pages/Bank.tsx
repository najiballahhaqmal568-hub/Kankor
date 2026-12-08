import { useI18n } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getCurriculumBySubject, getCurriculumNode } from '../data/curriculum';
import {
  getBankFilterOptions, getQuestionCountsBySubject, queryQuestionsPage, samplePracticeQuestions, type QuestionSourceFilter,
} from '../db/questionQueries';
import type { Question, SubjectId } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import GradeLabel from '../components/GradeLabel';
import QuestionView from '../components/QuestionView';
import { useReviewQueueActions } from '../lib/useReviewQueueActions';
import MathText from '../components/MathText';
import { faNum } from '../lib/format';
import { readBankFilters } from '../lib/bankFilters';
import { useFocusedStudy } from '../lib/focusedStudy';

const PAGE_SIZE = 20;
const SOURCE_OPTIONS = [
  ['all', 'common.all'], ['bank', 'bank.title'], ['kankor_form', 'forms.title'],
] as const;

export default function Bank() {
  const [params] = useSearchParams();
  const filters = readBankFilters(params);
  const formId = params.get('formId')?.trim() || undefined;
  return <BankPractice key={params.toString()} initialFilters={filters} formId={formId} />;
}

function BankPractice({ initialFilters, formId }: { initialFilters: ReturnType<typeof readBankFilters>; formId?: string }) {
  const { t, subjectLabel, difficultyLabel } = useI18n();
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');
  const [selectedSource, setSelectedSource] = useState<QuestionSourceFilter>('all');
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
  const [practice, setPractice] = useState<Question[] | null>(null);
  useFocusedStudy(practice !== null);
  const [pIndex, setPIndex] = useState(0);
  const [pSelected, setPSelected] = useState<number | null>(null);
  const [pCorrect, setPCorrect] = useState(0);

  const { ids, pending, errors, addToReview, addWrongToReview } = useReviewQueueActions();
  const counted = useLiveQuery(async () => ({
    sourceType, result: await getQuestionCountsBySubject(undefined, sourceType, formId).catch(() => null),
  }), [sourceType, formId, queryVersion]);
  const counts = counted?.sourceType === sourceType ? counted.result : undefined;
  const facets = useLiveQuery(async () => ({
    subject, sourceType, result: await getBankFilterOptions(subject, undefined, sourceType, formId).catch(() => null),
  }), [subject, sourceType, formId, queryVersion]);
  const filter = { subject, topic, difficulty, sourceType, formId, search: settledSearch };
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
  const topicNodes = new Map(getCurriculumBySubject(subject).map((node) => [node.title, node]));

  function startPractice(questions: Question[]) {
    setPractice(questions);
    setPIndex(0);
    setPSelected(null);
    setPCorrect(0);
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

  const answer = async (i: number) => {
    if (pSelected != null || !practice) return;
    setPSelected(i);
    const q = practice[pIndex];
    if (i === getCorrectIndex(q)) {
      setPCorrect((c) => c + 1);
    } else {
      await addWrongToReview(q);
    }
  };

  const next = () => {
    if (!practice) return;
    if (pIndex + 1 >= practice.length) {
      setPractice(null);
      return;
    }
    setPIndex((n) => n + 1);
    setPSelected(null);
  };

  // ---------- نمای تمرین ----------
  if (practice) {
    const q = practice[pIndex];
    const reviewError = errors.get(q.id);
    const finished = pIndex + 1 >= practice.length && pSelected != null;
    return (
      <div className="stack">
        <div className="row spread">
          <button className="btn" onClick={() => setPractice(null)}>
            {t('bank.endPractice')}
          </button>
          <span className="chip">
            {t('bank.correctCount', { correct: faNum(pCorrect), total: faNum(pIndex + Number(pSelected != null)) })}
          </span>
        </div>
        <div className="card">
          <QuestionView
            question={q}
            index={pIndex}
            total={practice.length}
            selected={pSelected}
            revealed={pSelected != null}
            onSelect={answer}
            inReviewQueue={ids.has(q.id)}
            addingToReview={pending.has(q.id)}
            onAddToReview={() => addToReview(q)}
          />
          {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
        </div>
        {pSelected != null && (
          <button className="btn btn-primary btn-lg" onClick={next}>
            {t(finished ? 'bank.finish' : 'bank.nextQuestion')}
          </button>
        )}
      </div>
    );
  }

  // ---------- نمای فیلتر ----------
  return (
    <div className="stack">
      <h1 className="page-title">{t('bank.title')}</h1>
      {formId && (
        <div className="row spread">
          <span className="chip form-title" dir="auto">{result?.items[0]?.form_title ?? t('bank.formScope')}</span>
          <Link className="btn" to="/forms">{t('forms.backToForms')}</Link>
        </div>
      )}

      <fieldset className="card stack bank-filters" disabled={starting}>
        {!formId && (
          <div>
            <p className="small muted bank-source-label">{t('bank.sourceType')}</p>
            <div className="filter-group bank-source-filter" role="group" aria-label={t('bank.sourceType')}>
              {SOURCE_OPTIONS.map(([value, label]) => (
                <button type="button" key={value} aria-pressed={sourceType === value}
                  className={`chip chip-btn ${sourceType === value ? 'active' : ''}`}
                  onClick={() => { setSelectedSource(value); setPage(1); }}>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="stack">
          {t('bank.search')}
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>

        <div>
          <p className="small muted">{t('common.subject')}</p>
          <div className="filter-group" role="group" aria-label={t('common.subject')}>
            <button type="button" aria-pressed={subject === 'all'}
              className={`chip chip-btn ${subject === 'all' ? 'active' : ''}`}
              onClick={() => selectSubject('all')}>
              {t('common.all')}
            </button>
            {subjectOptions.map((id) => (
              <button type="button" key={id} aria-pressed={subject === id}
                className={`chip chip-btn ${subject === id ? 'active' : ''}`}
                onClick={() => selectSubject(id)}>
                {subjectLabel(id)} ({faNum(counts?.[id] ?? 0)})
              </button>
            ))}
          </div>
        </div>

        <label className="stack">
          <span>{t('common.topic')} <GradeLabel grade={topicNodes.get(topic)?.grade} /></span>
          <select value={topic} onChange={(event) => { setTopic(event.target.value); setPage(1); }}>
            <option value="all">{t('common.all')}</option>
            {topicOptions.map((title) => <option key={title} value={title}>{title}</option>)}
          </select>
        </label>

        <div>
          <p className="small muted">{t('bank.difficulty')}</p>
          <div className="filter-group" role="group" aria-label={t('bank.difficulty')}>
            {['all', ...difficultyOptions].map((value) => (
              <button type="button" key={value} aria-pressed={difficulty === value}
                className={`chip chip-btn ${difficulty === value ? 'active' : ''}`}
                onClick={() => { setDifficulty(value); setPage(1); }}>
                {value === 'all' ? t('common.all') : difficultyLabel(value)}
              </button>
            ))}
          </div>
        </div>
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
                {t(starting ? 'common.loading' : 'bank.startPractice')}
              </button>
            )}
          </div>

          {result.totalCount === 0 && (
            <div className="card stack">
              <p className="muted">
                {t(subject !== 'all' && counts?.[subject] === 0 ? 'bank.noSubjectQuestions' : 'bank.noMatches')}
              </p>
              {subject !== 'all' && counts?.[subject] === 0 && (
                <Link className="chip" to="/settings#packs">{t('packs.title')}</Link>
              )}
            </div>
          )}

          {result.items.length > 0 && (
            <ul className="bank-results stack">
              {result.items.map((question) => (
                <li className="card stack" key={question.id}>
                  <div className="row small muted">
                    <span>{subjectLabel(question.subject)} · {question.topic}</span>
                    <GradeLabel grade={getCurriculumNode(question.curriculum_node_id)?.grade} />
                    {question.source_type === 'kankor_form' && (
                      <bdi className="chip form-badge">
                        {question.form_title ?? (question.exam_year
                          ? t('forms.yearBadge', { year: faNum(question.exam_year) })
                          : t('forms.title'))}
                        {!question.form_title && question.exam_province && ` · ${question.exam_province}`}
                      </bdi>
                    )}
                  </div>
                  <button type="button" className="btn bank-stem" disabled={starting}
                    onClick={() => startPractice([question])}>
                    <MathText text={question.question} />
                  </button>
                </li>
              ))}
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
