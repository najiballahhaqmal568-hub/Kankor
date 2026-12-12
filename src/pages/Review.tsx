import EmptyState from '../components/EmptyState';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import LiveQuestionBookmarkNote from '../components/QuestionBookmarkNote';
import { formatSm2Interval } from '../lib/sm2Interval';
import QuestionView from '../components/QuestionView';
import MistakeCausePicker from '../components/MistakeCausePicker';
import { createStudyAnswerSession, recordStudyResponse, studyMistakeAnswer } from '../db/mistakeAnswers';
import type { Question, SrsCard, SubjectId } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { db } from '../db/db';
import { getDueCards, gradeCard, ReviewScheduleChangedError } from '../db/reviewQueue';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useFocusedStudy } from '../lib/focusedStudy';
import { countDueBySubject, filterDueCardsBySubject, previewSm2Intervals } from '../logic/sm2';
import { haptics } from '../lib/haptics';
import { prepareMicroAudio } from '../lib/microAudio';
import { getDailyTarget } from '../lib/settings';
import { adjustSm2QualityForHint, type HintLevel } from '../logic/hintLadder';
import { ScratchpadControl } from '../components/Scratchpad';
import { SHORT_REVIEW_LIMIT } from '../logic/dailyCoach';
import type { ScratchPages } from '../logic/scratchpad';

interface ReviewCardProps {
  question: Question;
  card: SrsCard;
  onGrade: (quality: number, assistance?: 'hint' | 'solution') => void;
  scratchPages: ScratchPages;
  saving: boolean;
  saveError: boolean;
}

function ReviewCard({ question, card, onGrade, scratchPages, saving, saveError }: ReviewCardProps) {
  const { lang, t } = useI18n();
  const [selected, setSelected] = useState<number | null>(null);
  const [hintLevel, setHintLevel] = useState<HintLevel>(0);
  const [solutionOnly, setSolutionOnly] = useState(false);
  const [sessionId] = useState(createStudyAnswerSession);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [answerError, setAnswerError] = useState(false);
  const selectedRef = useRef(false);
  const correctIndex = getCorrectIndex(question);
  const correct = selected === correctIndex;
  const now = Date.now();
  const revealed = selected !== null || solutionOnly;
  const previews = revealed ? previewSm2Intervals(card, now) : [];
  const assistedQuality = adjustSm2QualityForHint(5, hintLevel, correct);
  const interval = (quality: number) => t('review.nextInterval', {
    interval: formatSm2Interval(previews[quality].dueDate - now, lang),
  });

  return (
    <>
      <div className="card">
        <div className="row study-scratch-row"><ScratchpadControl questionId={question.id} pages={scratchPages} /></div>
        <QuestionView
          allowReporting
          gradedOnSelect
          question={question}
          selected={selected}
          revealed={revealed}
          solutionOnly={solutionOnly}
          hints={{ level: hintLevel, onAdvance: setHintLevel, onSolve: () => setSolutionOnly(true) }}
          mistakeFeedback={selected != null && !correct &&
            <MistakeCausePicker answer={studyMistakeAnswer(sessionId, question, selected, 'review')} question={question} />}
          onSelect={savingAnswer ? undefined : async (index) => {
            if (selectedRef.current) return;
            selectedRef.current = true;
            setSavingAnswer(true);
            setAnswerError(false);
            const play = prepareMicroAudio();
            try {
              await recordStudyResponse(studyMistakeAnswer(sessionId, question, index, 'review'));
              setSelected(index);
              const cue = index === correctIndex ? 'correct' : 'wrong';
              haptics(cue);
              play?.(cue);
            } catch {
              selectedRef.current = false;
              setAnswerError(true);
            } finally {
              setSavingAnswer(false);
            }
          }}
        />
        <LiveQuestionBookmarkNote questionId={question.id} />
      </div>

      {saveError && <p className="card" role="alert">{t('review.saveError')}</p>}
      {answerError && <p className="card" role="alert">{t('memory.answerSaveError')}</p>}

      {!revealed ? (
        <p className="small muted">{t('review.chooseAnswer')}</p>
      ) : solutionOnly || (correct && hintLevel > 0) ? (
        <div className="stack">
          {!solutionOnly && <p className="small muted">{t('hint.reviewAssist')}</p>}
          <button type="button" className="btn btn-primary review-rating" disabled={saving}
            onClick={() => onGrade(solutionOnly ? 2 : assistedQuality, solutionOnly ? 'solution' : 'hint')}>
            <span>{t('review.nextCard')}</span><small>{interval(solutionOnly ? 2 : assistedQuality)}</small>
          </button>
        </div>
      ) : correct ? (
        <div className="stack">
          <p className="small" style={{ color: 'var(--correct)', margin: 0 }}>{t('review.rate')}</p>
          <div className="review-ratings" role="group" aria-label={t('review.rate')}>
            {([[3, 'review.hard'], [4, 'review.good'], [5, 'review.easy']] as const).map(([quality, label]) => (
              <button type="button" className={quality === 5 ? 'btn btn-primary review-rating' : 'btn review-rating'}
                key={quality} disabled={saving} onClick={() => onGrade(quality)}>
                <span>{t(label)}</span><small>{interval(quality)}</small>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="stack">
          <p className="small" style={{ color: 'var(--wrong)', margin: 0 }}>{t('review.tryAgainLater')}</p>
          <button type="button" className="btn btn-primary review-rating" disabled={saving} onClick={() => onGrade(2)}>
            <span>{t('review.nextCard')}</span><small>{interval(2)}</small>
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
  const [scheduleChanged, setScheduleChanged] = useState(false);
  const [scratchPages] = useState<ScratchPages>(() => new Map());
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
    scratchPages.clear();
    setLoadError(false);
    setScheduleChanged(false);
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

  function continueReview() {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('batch');
      next.delete('subject');
      return next;
    }, { replace: true });
  }

  async function grade(card: SrsCard, quality: number, assistance?: 'hint' | 'solution') {
    const { questionId } = card;
    if (gradingRef.current || reviewedIds.has(questionId)) return;
    gradingRef.current = true;
    setSaving(true);
    setFailedId(undefined);
    setScheduleChanged(false);
    const play = prepareMicroAudio();
    try {
      if (await gradeCard(questionId, quality, Date.now(), card, getDailyTarget(), assistance)) {
        haptics('celebrate');
        play?.('celebrate');
      }
      scratchPages.delete(questionId);
      setReviewedIds((current) => new Set(current).add(questionId));
    } catch (error) {
      if (error instanceof ReviewScheduleChangedError) {
        setScheduleChanged(true);
        setCards(undefined);
        setLoadVersion((version) => version + 1);
      } else setFailedId(questionId);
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
  const shortBatch = params.get('batch') === 'short';
  const reviewedCount = reviewedIds.size;
  const batchDone = shortBatch && reviewedCount >= SHORT_REVIEW_LIMIT;
  const card = batchDone ? undefined : queue[0];
  const questionId = card?.questionId;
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
  const position = shortBatch
    ? { current: reviewedCount + 1, total: Math.min(cards.length, SHORT_REVIEW_LIMIT) }
    : { current: subjectTotal - queue.length + 1, total: subjectTotal };

  return (
    <div className="stack">
      <div className="row spread">
        <h1 className="page-title" style={{ margin: 0 }}>{t('review.title')}</h1>
        {question && (
          <span className="chip">
            {t('common.position', { current: faNum(position.current), total: faNum(position.total) })}
          </span>
        )}
      </div>

      {!batchDone && allDueCards.length > 0 && (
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

      {scheduleChanged && <p className="small muted" role="status">{t('review.scheduleChanged')}</p>}
      {batchDone ? (
        <EmptyState title={t('review.batchDone')}
          guidance={allDueCards.length ? t('surface.reviewQueue', { count: faNum(allDueCards.length) })
            : t('review.done', { count: faNum(reviewedCount) })}
          primary={{ label: t('app.home'), to: '/' }}
          secondary={allDueCards.length ? { label: t('review.continueQueue'), onClick: continueReview } : undefined} />
      ) : question && card ? (
        <ReviewCard
          key={JSON.stringify([selectedSubject, question.id])}
          question={question}
          card={card}
          scratchPages={scratchPages}
          saving={saving}
          saveError={failedId === question.id}
          onGrade={(quality, assistance) => { void grade(card, quality, assistance); }}
        />
      ) : allDueCards.length > 0 ? (
        <EmptyState title={t('review.subjectDone')} guidance={t('empty.reviewOtherSubjects')}
          primary={{ label: t('review.continueOtherSubjects', { count: faNum(allDueCards.length) }), onClick: () => selectSubject('all') }} />
      ) : (
        <EmptyState title={t('empty.reviewTitle')}
          guidance={reviewedCount > 0 ? t('review.done', { count: faNum(reviewedCount) }) : t('empty.reviewGuidance')}
          primary={{ label: t('common.practiceQuestions'), to: '/bank?practice=1' }}
          secondary={reviewedCount > 0
            ? { label: t('review.refresh'), onClick: reload }
            : { label: t('common.startExam'), to: '/exam' }} />
      )}
    </div>
  );
}
