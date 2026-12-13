import EmptyState from '../components/EmptyState';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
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
import ThemeButton from '../components/ThemeButton';
import { StudyBar } from '../components/StudyControls';
import { useAnnouncement } from '../components/LiveAnnouncer';
import ReviewCardsArt from '../components/ReviewCardsArt';
import { ScratchpadControl } from '../components/Scratchpad';
import { SHORT_REVIEW_LIMIT } from '../logic/dailyCoach';
import type { ScratchPages } from '../logic/scratchpad';

interface ReviewCardProps {
  question: Question;
  card: SrsCard;
  onGrade: (quality: number, assistance?: 'hint' | 'solution') => void;
  saving: boolean;
  saveError: boolean;
  children: ReactNode;
}

function ReviewCard({ question, card, onGrade, saving, saveError, children }: ReviewCardProps) {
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
      <div className="study-reading stack review-reading" tabIndex={0} role="region" aria-label={t('review.todayTitle')}>
        {children}
        <div className="card review-paper">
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

        {answerError && <p className="card" role="alert">{t('memory.answerSaveError')}</p>}
      </div>
      {!revealed ? <p className="sr-only">{t('review.chooseAnswer')}</p> : (
        <div className="study-dock review-dock">
          {saveError && <p className="small" role="alert">{t('review.saveError')}</p>}
          {solutionOnly || (correct && hintLevel > 0) ? (
            <div className="stack">
              {!solutionOnly && <p className="small muted">{t('hint.reviewAssist')}</p>}
              <button type="button" className="btn btn-primary review-rating" disabled={saving}
                onClick={() => onGrade(solutionOnly ? 2 : assistedQuality, solutionOnly ? 'solution' : 'hint')}>
                <span>{t('review.nextCard')}</span><small>{interval(solutionOnly ? 2 : assistedQuality)}</small>
              </button>
            </div>
          ) : correct ? (
            <div className="stack">
              <p className="small review-prompt">{t('review.rate')}</p>
              <div className="review-ratings" role="group" aria-label={t('review.rate')}>
                {([[3, 'review.hard'], [4, 'review.good'], [5, 'review.easy']] as const).map(([quality, label]) => (
                  <button type="button" className="btn review-rating"
                    key={quality} disabled={saving} onClick={() => onGrade(quality)}>
                    <span>{t(label)}</span><small>{interval(quality)}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="stack">
              <p className="small muted">{t('review.tryAgainLater')}</p>
              <button type="button" className="btn btn-primary review-rating" disabled={saving} onClick={() => onGrade(2)}>
                <span>{t('review.nextCard')}</span><small>{interval(2)}</small>
              </button>
            </div>
          )}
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

  const subjectTotal = filterDueCardsBySubject(cards ?? [], selectedSubject).length;
  const position = shortBatch
    ? { current: reviewedCount + 1, total: Math.min(cards?.length ?? 0, SHORT_REVIEW_LIMIT) }
    : { current: subjectTotal - queue.length + 1, total: subjectTotal };
  useAnnouncement(question ? t('question.position', {
    current: faNum(position.current), total: faNum(position.total),
  }) : undefined, question?.id);

  if (loadError || (questionId && question === null)) return (
    <div className="card stack">
      <p role="alert">{t('review.loadError')}</p>
      <button className="btn" onClick={reload}>{t('common.retry')}</button>
    </div>
  );
  if (!cards || (questionId && !question)) return <p className="muted">{t('common.loading')}</p>;

  const notice = scheduleChanged && <p className="small muted" role="status">{t('review.scheduleChanged')}</p>;
  const filter = (
    <select className="review-filter num-tabular" aria-label={t('review.filterBySubject')}
      value={selectedSubject} disabled={saving} onChange={event => selectSubject(event.target.value)}>
      <option value="all">{t('review.allSubjects', { count: faNum(allDueCards.length) })}</option>
      {selectedSubject !== 'all' && !dueCounts[selectedSubject] && (
        <option disabled value={selectedSubject}>{subjectLabel(selectedSubject)}</option>
      )}
      {subjects.map(subject => (
        <option key={subject} value={subject}>
          {t('review.subjectCount', { subject: subjectLabel(subject), count: faNum(dueCounts[subject]) })}
        </option>
      ))}
    </select>
  );

  if (question && card) return (
    <div className="study-session review-session">
      <StudyBar index={position.current - 1} total={position.total} completed={position.current - 1}
        exit={<Link to="/" className="btn small">{t('app.home')}</Link>}
        end={<div className="study-scratch-actions">
          <ThemeButton />
          <ScratchpadControl questionId={question.id} pages={scratchPages} compact />
        </div>} />
      <ReviewCard key={question.id} question={question} card={card}
        saving={saving} saveError={failedId === question.id}
        onGrade={(quality, assistance) => { void grade(card, quality, assistance); }}>
        <div className="review-banner">
          <h1 className="page-title">{t('review.todayTitle')}</h1>
          <ReviewCardsArt />
          {filter}
        </div>
        {notice}
      </ReviewCard>
    </div>
  );

  return (
    <div className="reading-list stack review-finish">
      <h1 className="page-title">{t('review.todayTitle')}</h1>
      {!batchDone && allDueCards.length > 0 && filter}
      {notice}
      {batchDone ? (
        <EmptyState illustration={<ReviewCardsArt />} title={t('review.batchDone')}
          guidance={allDueCards.length ? t('surface.reviewQueue', { count: faNum(allDueCards.length) })
            : t('review.done', { count: faNum(reviewedCount) })}
          primary={{ label: t('app.home'), to: '/' }}
          secondary={allDueCards.length ? { label: t('review.continueQueue'), onClick: continueReview } : undefined} />
      ) : allDueCards.length > 0 ? (
        <EmptyState illustration={<ReviewCardsArt />} title={t('review.subjectDone')} guidance={t('empty.reviewOtherSubjects')}
          primary={{ label: t('review.continueOtherSubjects', { count: faNum(allDueCards.length) }), onClick: () => selectSubject('all') }} />
      ) : (
        <EmptyState illustration={<ReviewCardsArt />} title={t('empty.reviewTitle')}
          guidance={reviewedCount > 0 ? t('review.done', { count: faNum(reviewedCount) }) : t('empty.reviewGuidance')}
          primary={{ label: t('common.practiceQuestions'), to: '/bank?practice=1' }}
          secondary={reviewedCount > 0
            ? { label: t('review.refresh'), onClick: reload }
            : { label: t('common.startExam'), to: '/exam' }} />
      )}
    </div>
  );
}
