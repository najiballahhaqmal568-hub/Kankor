import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import QuestionView from '../components/QuestionView';
import type { Question, SrsCard, SubjectId } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { db } from '../db/db';
import { getDueCards, gradeCard } from '../db/reviewQueue';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useFocusedStudy } from '../lib/focusedStudy';
import { countDueBySubject, filterDueCardsBySubject } from '../logic/sm2';

interface ReviewCardProps {
  question: Question;
  onGrade: (quality: number) => void;
  saving: boolean;
  saveError: boolean;
}

function ReviewCard({ question, onGrade, saving, saveError }: ReviewCardProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<number | null>(null);
  const correct = selected === getCorrectIndex(question);

  return (
    <>
      <div className="card">
        <QuestionView
          question={question}
          selected={selected}
          revealed={selected != null}
          onSelect={setSelected}
        />
      </div>

      {saveError && <p className="card" role="alert">{t('review.saveError')}</p>}

      {selected == null ? (
        <p className="small muted">{t('review.chooseAnswer')}</p>
      ) : correct ? (
        <div className="stack">
          <p className="small" style={{ color: 'var(--correct)', margin: 0 }}>{t('review.rate')}</p>
          <div className="row">
            <button className="btn grow" disabled={saving} onClick={() => onGrade(3)}>{t('review.hard')}</button>
            <button className="btn grow" disabled={saving} onClick={() => onGrade(4)}>{t('review.good')}</button>
            <button className="btn btn-primary grow" disabled={saving} onClick={() => onGrade(5)}>{t('review.easy')}</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <p className="small" style={{ color: 'var(--wrong)', margin: 0 }}>{t('review.tryAgainLater')}</p>
          <button className="btn btn-primary" disabled={saving} onClick={() => onGrade(2)}>
            {t('review.nextCard')}
          </button>
        </div>
      )}
    </>
  );
}

export default function Review() {
  const { lang, t, subjectLabel } = useI18n();
  const [params, setParams] = useSearchParams();
  const [cards, setCards] = useState<SrsCard[]>();
  const [reviewedIds, setReviewedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [loadVersion, setLoadVersion] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failedId, setFailedId] = useState<string>();
  const gradingRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    void getDueCards().then((due) => {
      if (mounted) setCards(due);
    }).catch(() => {
      if (mounted) setLoadError(true);
    });
    return () => { mounted = false; };
  }, [loadVersion]);

  function reload() {
    setLoadError(false);
    setCards(undefined);
    setReviewedIds(new Set());
    setFailedId(undefined);
    setLoadVersion((version) => version + 1);
  }

  function selectSubject(subject: SubjectId | 'all') {
    setFailedId(undefined);
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (subject === 'all') next.delete('subject');
      else next.set('subject', subject);
      return next;
    });
  }

  async function grade(questionId: string, quality: number) {
    if (gradingRef.current || reviewedIds.has(questionId)) return;
    gradingRef.current = true;
    setSaving(true);
    setFailedId(undefined);
    try {
      await gradeCard(questionId, quality);
      setReviewedIds((current) => new Set(current).add(questionId));
    } catch {
      setFailedId(questionId);
    } finally {
      gradingRef.current = false;
      setSaving(false);
    }
  }

  // Validate deep links against the initial due cards so a finished subject stays selected.
  const requestedSubject = params.get('subject');
  const selectedSubject = requestedSubject && cards?.some(({ subject }) => subject === requestedSubject)
    ? requestedSubject : 'all';
  const allDueCards = (cards ?? []).filter(({ questionId }) => !reviewedIds.has(questionId));
  const dueCounts = countDueBySubject(allDueCards);
  const subjects = Object.keys(dueCounts).sort((a, b) => subjectLabel(a).localeCompare(subjectLabel(b), lang));
  const queue = filterDueCardsBySubject(allDueCards, selectedSubject);
  const questionId = queue[0]?.questionId;
  const loadedQuestion = useLiveQuery(async () => ({
    id: questionId,
    question: questionId ? (await db.questions.get(questionId).catch(() => undefined)) ?? null : null,
  }), [questionId]);
  const question = loadedQuestion?.id === questionId ? loadedQuestion?.question : undefined;
  useFocusedStudy(!!question && !loadError);

  if (loadError || (questionId && question === null)) return (
    <div className="card stack">
      <p role="alert">{t('review.loadError')}</p>
      <button className="btn" onClick={reload}>{t('common.retry')}</button>
    </div>
  );
  if (!cards || (questionId && !question)) return <p className="muted">{t('common.loading')}</p>;

  const subjectTotal = filterDueCardsBySubject(cards, selectedSubject).length;
  const reviewedCount = reviewedIds.size;

  return (
    <div className="stack">
      <div className="row spread">
        <h1 className="page-title" style={{ margin: 0 }}>{t('review.title')}</h1>
        {question && (
          <span className="chip">
            {t('common.position', { current: faNum(subjectTotal - queue.length + 1), total: faNum(subjectTotal) })}
          </span>
        )}
      </div>

      {allDueCards.length > 0 && (
        <div className="filter-group" role="group" aria-label={t('review.filterBySubject')}>
          <button
            type="button"
            className={`chip chip-btn${selectedSubject === 'all' ? ' active' : ''}`}
            aria-pressed={selectedSubject === 'all'}
            disabled={saving}
            onClick={() => selectSubject('all')}
          >
            {t('review.allSubjects', { count: faNum(allDueCards.length) })}
          </button>
          {subjects.map((subject) => (
            <button
              key={subject}
              type="button"
              className={`chip chip-btn${selectedSubject === subject ? ' active' : ''}`}
              aria-pressed={selectedSubject === subject}
              disabled={saving}
              onClick={() => selectSubject(subject)}
            >
              {t('review.subjectCount', { subject: subjectLabel(subject), count: faNum(dueCounts[subject]) })}
            </button>
          ))}
        </div>
      )}

      {question ? (
        <ReviewCard
          key={JSON.stringify([selectedSubject, question.id])}
          question={question}
          saving={saving}
          saveError={failedId === question.id}
          onGrade={(quality) => { void grade(question.id, quality); }}
        />
      ) : (
        <div className="empty-state card">
          {allDueCards.length > 0 ? (
            <>
              <p role="status">{t('review.subjectDone')}</p>
              <button className="btn btn-primary" onClick={() => selectSubject('all')}>
                {t('review.continueOtherSubjects', { count: faNum(allDueCards.length) })}
              </button>
            </>
          ) : reviewedCount > 0 ? (
            <>
              <p role="status">{t('review.done', { count: faNum(reviewedCount) })}</p>
              <button className="btn btn-primary" onClick={reload}>{t('review.refresh')}</button>
            </>
          ) : (
            <>
              <p>{t('review.empty')}</p>
              <p className="small muted">{t('review.queueDescription')}</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <Link to="/bank" className="btn btn-primary">{t('common.practiceQuestions')}</Link>
                <Link to="/exam" className="btn">{t('common.startExam')}</Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
