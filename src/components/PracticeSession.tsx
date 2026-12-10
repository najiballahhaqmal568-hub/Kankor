import { useReducer, useRef, useState } from 'react';
import { getCorrectIndex, type Question } from '../data/schema';
import { recordStudyAnswer } from '../db/studyActivity';
import { createStudyAnswerSession, studyMistakeAnswer } from '../db/mistakeAnswers';
import { useFocusedStudy } from '../lib/focusedStudy';
import { useI18n } from '../lib/i18n';
import { createOptionElimination } from '../lib/optionElimination';
import { useReviewQueueActions } from '../lib/useReviewQueueActions';
import SwipeQuestion from './SwipeQuestion';
import { getDailyTarget, useSwipeNavigation } from '../lib/settings';
import { haptics } from '../lib/haptics';
import { prepareMicroAudio } from '../lib/microAudio';
import LiveQuestionBookmarkNote from './QuestionBookmarkNote';
import MistakeCausePicker from './MistakeCausePicker';
import QuestionView from './QuestionView';
import { useAnnouncement } from './LiveAnnouncer';
import { faNum } from '../lib/format';
import { StudyBar, StudyDock, useStudyShortcuts, useStudyStart } from './StudyControls';

export default function PracticeSession({ questions, onEnd, retry = false }: {
  questions: readonly Question[];
  onEnd: () => void;
  retry?: boolean;
}) {
  const { t } = useI18n();
  const [elimination] = useState(createOptionElimination);
  const [sessionId] = useState(createStudyAnswerSession);
  const [, refreshEliminated] = useReducer((version: number) => version + 1, 0);
  const swipeEnabled = useSwipeNavigation();
  useFocusedStudy(true);
  const [pIndex, setPIndex] = useState(0);
  const [answers, setAnswers] = useState<ReadonlyMap<string, number>>(() => new Map());
  const answered = useRef(new Map<string, number>());
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(() => new Set());
  const [progressError, setProgressError] = useState(false);
  const { ids, pending, errors, addToReview, addWrongToReview } = useReviewQueueActions();

  const q = questions[pIndex];
  useAnnouncement(t('question.position', { current: faNum(pIndex + 1), total: faNum(questions.length) }));
  const study = useStudyStart(q.id);
  const pSelected = answers.get(q.id) ?? null;
  const isFlagged = flagged.has(q.id);
  const answer = async (i: number) => {
    if (i < 0 || i >= q.options.length || answered.current.has(q.id)) return;
    elimination.restore(q.id, i);
    answered.current.set(q.id, i);
    setAnswers(new Map(answered.current));
    const cue = i === getCorrectIndex(q) ? 'correct' : 'wrong';
    const play = prepareMicroAudio();
    haptics(cue);
    play?.(cue);
    await Promise.all([
      recordStudyAnswer(Date.now(), getDailyTarget()).then((goalReached) => {
        if (goalReached) { haptics('celebrate'); play?.('celebrate'); }
      }).catch(() => setProgressError(true)),
      cue === 'wrong' ? addWrongToReview(q) : Promise.resolve(),
    ]);
  };
  const toggleFlag = () => {
    haptics('tap');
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
  const last = pIndex === questions.length - 1;
  const endPractice = () => {
    elimination.clear();
    onEnd();
  };
  const next = () => {
    if (pSelected == null) return;
    if (last) endPractice();
    else {
      study.turn(1);
      setPIndex(pIndex + 1);
    }
  };

  useStudyShortcuts(true, { answer, previous, next, flag: toggleFlag });

  const reviewError = errors.get(q.id);
  return (
    <div className="study-session" ref={study.ref}>
      <StudyBar index={pIndex} total={questions.length} completed={answers.size}
        exit={<button type="button" className="btn small" onClick={endPractice}>{t('bank.endPractice')}</button>}
        end={<button type="button" className="btn small flag-button" aria-label={t('study.flag')} aria-pressed={isFlagged} onClick={toggleFlag}>
          <span aria-hidden="true" className="study-flag-icon" />
        </button>}
      />
      <div className="study-reading stack">
        {retry && <h1 className="study-form-title">{t('report.retryTitle')}</h1>}
        {progressError && <p className="small muted" role="status">{t('dailyGoal.saveError')}</p>}
        <SwipeQuestion key={q.id} questionRef={study.questionRef} direction={study.direction}
          disabled={!swipeEnabled || questions.length < 2}
          onNext={!last && pSelected !== null ? next : undefined} onPrevious={pIndex > 0 ? previous : undefined}>
          <QuestionView
            allowReporting
            gradedOnSelect
            question={q}
            selected={pSelected}
            revealed={pSelected != null}
            onSelect={answer}
            eliminated={elimination.get(q.id)}
            onToggleEliminated={(i) => {
              if (elimination.toggle(q.id, i, answered.current.has(q.id))) refreshEliminated();
            }}
            inReviewQueue={ids.has(q.id)}
            addingToReview={pending.has(q.id)}
            onAddToReview={() => addToReview(q)}
            mistakeFeedback={pSelected != null && pSelected !== getCorrectIndex(q) &&
              <MistakeCausePicker answer={studyMistakeAnswer(sessionId, q, pSelected, 'practice')} />}
          />
          <LiveQuestionBookmarkNote key={q.id} questionId={q.id} />
        </SwipeQuestion>
        {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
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
