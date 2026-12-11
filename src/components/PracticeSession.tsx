import { useReducer, useRef, useState } from 'react';
import { getCorrectIndex, type PracticeRecall, type Question } from '../data/schema';
import { recordStudyAnswer } from '../db/studyActivity';
import { completePracticeRecall, recordRecallResponse } from '../db/practiceRecall';
import { createStudyAnswerSession, recordStudyResponse, studyMistakeAnswer } from '../db/mistakeAnswers';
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
import type { PracticeRun } from '../logic/practiceResult';
import { StudyBar, StudyDock, useStudyShortcuts, useStudyStart } from './StudyControls';
import { selectEliminatedOptionIndices, type HintLevel } from '../logic/hintLadder';
import { ScratchpadControl } from './Scratchpad';

export default function PracticeSession({ questions, onEnd, retry = false, recall, onLeaveRecall, title, repair = false, calm = false, enableHints = false }: {
  questions: readonly Question[];
  onEnd: (run: PracticeRun) => void;
  retry?: boolean;
  recall?: PracticeRecall;
  onLeaveRecall?: () => void;
  title?: string;
  repair?: boolean;
  calm?: boolean;
  enableHints?: boolean;
}) {
  const { t } = useI18n();
  const [elimination] = useState(createOptionElimination);
  const [sessionId] = useState(() => recall ? `recall-${recall.id}-${recall.dueAt}` : createStudyAnswerSession());
  const [startedAt] = useState(() => performance.now());
  const [, refreshEliminated] = useReducer((version: number) => version + 1, 0);
  const swipeEnabled = useSwipeNavigation();
  useFocusedStudy(true);
  const [pIndex, setPIndex] = useState(() => {
    if (!recall) return 0;
    const index = recall.selections.indexOf(null);
    return index === -1 ? questions.length - 1 : index;
  });
  const [answers, setAnswers] = useState<ReadonlyMap<string, number>>(() => new Map(
    recall?.selections.flatMap<[string, number]>((selection, index) =>
      selection === null ? [] : [[recall.questionIds[index], selection]]),
  ));
  const answered = useRef(new Map(answers));
  const [hintProgress, setHintProgress] = useState<ReadonlyMap<string, HintLevel | 'solution'>>(() => new Map());
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(() => new Set());
  const [progressError, setProgressError] = useState(false);
  const [recallError, setRecallError] = useState(false);
  const [savingRecall, setSavingRecall] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [answerError, setAnswerError] = useState(false);
  const answerLock = useRef(false);
  const recallLock = useRef(false);
  const { ids, pending, errors, addToReview, addWrongToReview } = useReviewQueueActions();

  const q = questions[pIndex];
  useAnnouncement(t('question.position', { current: faNum(pIndex + 1), total: faNum(questions.length) }));
  const study = useStudyStart(q.id);
  const pSelected = answers.get(q.id) ?? null;
  const hint = hintProgress.get(q.id) ?? 0;
  const solutionOnly = hint === 'solution';
  const revealed = pSelected !== null || solutionOnly;
  const canUseHints = enableHints && !recall && q.source_type !== 'kankor_form';
  const isFlagged = flagged.has(q.id);
  const answer = async (i: number) => {
    if (i < 0 || i >= q.options.length || solutionOnly || answered.current.has(q.id) || recallLock.current || answerLock.current ||
      (hint === 2 && selectEliminatedOptionIndices(q).includes(i))) return;
    answerLock.current = true;
    setSavingAnswer(true);
    setAnswerError(false);
    const now = Date.now();
    const play = calm ? undefined : prepareMicroAudio();
    try {
      if (recall) {
        setRecallError(false);
        const saved = await recordRecallResponse(recall, sessionId, q, i, now);
        if (saved === undefined) { onLeaveRecall?.(); return; }
        i = saved;
      } else await recordStudyResponse(studyMistakeAnswer(sessionId, q, i, 'practice'), now, repair);
    } catch {
      setAnswerError(true);
      return;
    } finally {
      answerLock.current = false;
      setSavingAnswer(false);
    }
    elimination.restore(q.id, i);
    answered.current.set(q.id, i);
    setAnswers(new Map(answered.current));
    const cue = i === getCorrectIndex(q) ? 'correct' : 'wrong';
    if (!calm) haptics(cue);
    play?.(cue);
    await Promise.all([
      recordStudyAnswer(now, getDailyTarget()).then((goalReached) => {
        if (goalReached && !calm) { haptics('celebrate'); play?.('celebrate'); }
      }).catch(() => setProgressError(true)),
      cue === 'wrong' ? addWrongToReview(q) : Promise.resolve(),
    ]);
  };
  const toggleFlag = () => {
    if (!calm) haptics('tap');
    const id = q.id;
    setFlagged((current) => {
      const updated = new Set(current);
      if (updated.has(id)) updated.delete(id);
      else updated.add(id);
      return updated;
    });
  };
  const previous = () => {
    if (pIndex === 0 || answerLock.current) return;
    study.turn(-1);
    setPIndex(pIndex - 1);
  };
  const last = pIndex === questions.length - 1;
  const endPractice = async () => {
    if (recallLock.current || answerLock.current) return;
    if (recall) {
      if (answered.current.size !== questions.length) { onLeaveRecall?.(); return; }
      recallLock.current = true;
      setSavingRecall(true);
      setRecallError(false);
      try {
        if (!await completePracticeRecall(recall)) { onLeaveRecall?.(); return; }
      } catch {
        setRecallError(true);
        return;
      } finally {
        recallLock.current = false;
        setSavingRecall(false);
      }
    }
    elimination.clear();
    onEnd({ sessionId, questions, answers: new Map(answered.current), flagged, recall: !!recall,
      durationSec: Math.round((performance.now() - startedAt) / 1000) });
  };
  const next = () => {
    if (!revealed || recallLock.current || answerLock.current) return;
    if (last) void endPractice();
    else {
      study.turn(1);
      setPIndex(pIndex + 1);
    }
  };

  const saving = savingRecall || savingAnswer;
  useStudyShortcuts(!saving, { answer, previous, next, flag: toggleFlag });

  const reviewError = errors.get(q.id);
  return (
    <div className="study-session" data-calm={calm || undefined} ref={study.ref}>
      <StudyBar index={pIndex} total={questions.length} completed={answers.size}
        exit={<button type="button" className="btn small" disabled={saving} onClick={() => {
          if (recall) onLeaveRecall?.();
          else void endPractice();
        }}>{t(recall ? 'recall.finishLater' : 'bank.endPractice')}</button>}
        end={<div className="study-scratch-actions"><ScratchpadControl questionId={q.id} compact />
          <button type="button" className="btn small flag-button" aria-label={t('study.flag')} aria-pressed={isFlagged} onClick={toggleFlag}>
          <span aria-hidden="true" className="study-flag-icon" />
          </button></div>}
      />
      <div className="study-reading stack">
        {(title || retry) && <h1 className="study-form-title">{title ?? t('report.retryTitle')}</h1>}
        {progressError && <p className="small muted" role="status">{t('dailyGoal.saveError')}</p>}
        {answerError && <p className="small muted" role="alert">{t('memory.answerSaveError')}</p>}
        <SwipeQuestion key={q.id} questionRef={study.questionRef} direction={study.direction}
          disabled={calm || !swipeEnabled || questions.length < 2 || saving}
          onNext={!last && revealed ? next : undefined} onPrevious={pIndex > 0 ? previous : undefined}>
          <QuestionView
            allowReporting
            gradedOnSelect
            question={q}
            selected={pSelected}
            revealed={revealed}
            solutionOnly={solutionOnly}
            hints={canUseHints && !solutionOnly ? {
              level: hint,
              onAdvance: (level) => setHintProgress((prior) => new Map(prior).set(q.id, level)),
              onSolve: () => setHintProgress((prior) => new Map(prior).set(q.id, 'solution')),
            } : undefined}
            onSelect={saving ? undefined : answer}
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
        {recallError && <p className="small muted" role="alert">{t('recall.saveError')}</p>}
      </div>
      <StudyDock>
        <button type="button" className="btn" disabled={pIndex === 0 || saving} onClick={previous}>{t('runner.previous')}</button>
        <button type="button" className="btn btn-primary" disabled={!revealed || saving} onClick={next}>
          {t(last ? 'bank.finish' : 'runner.next')}
        </button>
      </StudyDock>
    </div>
  );
}
