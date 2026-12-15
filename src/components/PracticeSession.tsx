import { useId, useReducer, useRef, useState } from 'react';
import { getCorrectIndex, type PracticeRecall, type Question } from '../data/schema';
import { recordStudyAnswer } from '../db/studyActivity';
import { completePracticeRecall, recordRecallResponse } from '../db/practiceRecall';
import { createStudyAnswerSession, recordStudyResponse, studyMistakeAnswer } from '../db/mistakeAnswers';
import {
  finishPracticeDraft, PracticeDraftChangedError, PracticeDraftUnavailableError, recordPracticeDraftAnswer,
  savePracticeDraftProgress, type PracticeDraft, type PracticeDraftProgress,
} from '../db/practiceDraft';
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

function revealDraftError(node: HTMLParagraphElement | null) {
  node?.scrollIntoView?.({ block: 'center' });
}

interface PracticeProgress {
  position: number;
  answers: ReadonlyMap<string, number>;
  hints: ReadonlyMap<string, HintLevel | 'solution'>;
  flagged: ReadonlySet<string>;
  guessed: ReadonlySet<string>;
}

export default function PracticeSession({ questions, onEnd, retry = false, recall, onLeaveRecall, title, repair = false,
  calm = false, enableHints = false, enableGuess = false, draft, onPause }: {
  questions: readonly Question[];
  onEnd: (run: PracticeRun) => void;
  retry?: boolean;
  recall?: PracticeRecall;
  onLeaveRecall?: () => void;
  title?: string;
  repair?: boolean;
  calm?: boolean;
  enableHints?: boolean;
  enableGuess?: boolean;
  draft?: PracticeDraft;
  onPause?: () => void;
}) {
  const { t, lang } = useI18n();
  const remainingId = useId();
  const [elimination] = useState(() => {
    const marks = createOptionElimination();
    for (const [id, indices] of draft?.eliminated ?? []) {
      for (const index of indices) marks.toggle(id, index);
    }
    return marks;
  });
  const [sessionId] = useState(() => draft?.sessionId ?? (recall ? `recall-${recall.id}-${recall.dueAt}` : createStudyAnswerSession()));
  const [startedAt] = useState(() => performance.now());
  const [, refreshEliminated] = useReducer((version: number) => version + 1, 0);
  const swipeEnabled = useSwipeNavigation();
  useFocusedStudy(true);
  const [progress, setProgress] = useState<PracticeProgress>(() => {
    const firstUnanswered = recall?.selections.indexOf(null) ?? 0;
    return {
      position: draft?.position ?? (firstUnanswered === -1 ? questions.length - 1 : firstUnanswered),
      answers: new Map(draft?.answers ?? recall?.selections.flatMap<[string, number]>((selection, index) =>
        selection === null ? [] : [[recall.questionIds[index], selection]])),
      hints: new Map(draft?.hints),
      flagged: new Set(draft?.flagged),
      guessed: new Set(draft?.guessed),
    };
  });
  const currentProgress = useRef(progress);
  const { position: pIndex, answers, hints, flagged, guessed } = progress;
  const draftWrites = useRef(Promise.resolve(draft));
  const [draftError, setDraftError] = useState<'bank.practiceDraftChanged' | 'bank.practiceDraftUnavailable' | 'bank.practiceDraftSaveError'>();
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
  const hint = hints.get(q.id) ?? 0;
  const solutionOnly = hint === 'solution';
  const revealed = pSelected !== null || solutionOnly;
  const canUseHints = enableHints && !recall && q.source_type !== 'kankor_form';
  const canGuess = enableGuess && !recall && q.source_type !== 'kankor_form';
  const isFlagged = flagged.has(q.id);
  const isLocked = () => recallLock.current || answerLock.current;
  const elapsedMs = () => (draft?.elapsedMs ?? 0) + performance.now() - startedAt;

  function snapshot(value: PracticeProgress, selection?: number): PracticeDraftProgress {
    const eliminated = questions.flatMap(({ id }) => {
      const indices = elimination.get(id).filter((index) => id !== q.id || index !== selection);
      return indices.length ? [[id, indices] as const] : [];
    });
    return {
      position: value.position, hints: [...value.hints], flagged: [...value.flagged], guessed: [...value.guessed],
      eliminated, elapsedMs: elapsedMs(),
    };
  }

  function handleDraftError(error: unknown) {
    setDraftError(error instanceof PracticeDraftChangedError ? 'bank.practiceDraftChanged'
      : error instanceof PracticeDraftUnavailableError ? 'bank.practiceDraftUnavailable' : 'bank.practiceDraftSaveError');
  }

  // Save each action in order. A later snapshot also contains changes from any failed local write.
  function saveProgress(value: PracticeProgress) {
    if (!draft) return;
    const next = snapshot(value);
    draftWrites.current = draftWrites.current.then(async (saved) => {
      if (!saved) return saved;
      try {
        const updated = await savePracticeDraftProgress(saved, next);
        setDraftError(undefined);
        return updated;
      } catch (error) {
        handleDraftError(error);
        return saved;
      }
    });
  }

  function changeProgress(patch: Partial<PracticeProgress>, persist = true) {
    const next = { ...currentProgress.current, ...patch };
    currentProgress.current = next;
    setProgress(next);
    if (persist) saveProgress(next);
  }

  const answer = async (i: number) => {
    const active = currentProgress.current;
    const activeHint = active.hints.get(q.id);
    if (i < 0 || i >= q.options.length || active.position !== pIndex || activeHint === 'solution' ||
      active.answers.has(q.id) || isLocked() || (activeHint === 2 && selectEliminatedOptionIndices(q).includes(i))) return;
    answerLock.current = true;
    setSavingAnswer(true);
    setAnswerError(false);
    const now = Date.now();
    const play = calm ? undefined : prepareMicroAudio();
    let goalReached = false;
    try {
      if (recall) {
        setRecallError(false);
        const saved = await recordRecallResponse(recall, sessionId, q, i, now, getDailyTarget());
        if (saved === undefined) { onLeaveRecall?.(); return; }
        i = saved.selected;
        goalReached = saved.goalReached;
      } else if (draft) {
        const saved = await draftWrites.current;
        if (!saved) return;
        const result = await recordPracticeDraftAnswer(saved, snapshot(active, i), i, now, getDailyTarget());
        draftWrites.current = Promise.resolve(result.draft);
        i = new Map(result.draft.answers).get(q.id)!;
        goalReached = result.goalReached;
        setDraftError(undefined);
      } else {
        await recordStudyResponse(studyMistakeAnswer(sessionId, q, i, 'practice', canGuess && active.guessed.has(q.id)), now, repair);
      }
    } catch (error) {
      if (draft) handleDraftError(error);
      else setAnswerError(true);
      return;
    } finally {
      answerLock.current = false;
      setSavingAnswer(false);
    }
    elimination.restore(q.id, i);
    changeProgress({ answers: new Map(active.answers).set(q.id, i) }, false);
    const cue = i === getCorrectIndex(q) ? 'correct' : 'wrong';
    if (!calm) haptics(cue);
    play?.(cue);
    function celebrate(reached: boolean) {
      if (reached && !calm) { haptics('celebrate'); play?.('celebrate'); }
    }
    if (draft || recall) celebrate(goalReached);
    else await Promise.all([
      recordStudyAnswer(now, getDailyTarget()).then(celebrate).catch(() => setProgressError(true)),
      cue === 'wrong' ? addWrongToReview(q) : Promise.resolve(),
    ]);
  };
  const toggleFlag = () => {
    if (isLocked()) return;
    if (!calm) haptics('tap');
    const updated = new Set(currentProgress.current.flagged);
    if (updated.has(q.id)) updated.delete(q.id);
    else updated.add(q.id);
    changeProgress({ flagged: updated });
  };
  const previous = () => {
    if (pIndex === 0 || currentProgress.current.position !== pIndex || isLocked()) return;
    study.turn(-1);
    changeProgress({ position: pIndex - 1 });
  };
  const last = pIndex === questions.length - 1;
  const endPractice = async (pause = false) => {
    if (isLocked()) return;
    const active = currentProgress.current;
    if (recall) {
      if (active.answers.size !== questions.length) { onLeaveRecall?.(); return; }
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
    } else if (draft) {
      answerLock.current = true;
      setSavingAnswer(true);
      try {
        const saved = await draftWrites.current;
        if (!saved) return;
        if (pause && onPause) {
          const updated = await savePracticeDraftProgress(saved, snapshot(active));
          draftWrites.current = Promise.resolve(updated);
          onPause();
          return;
        }
        await finishPracticeDraft(saved);
      } catch (error) {
        handleDraftError(error);
        return;
      } finally {
        answerLock.current = false;
        setSavingAnswer(false);
      }
    }
    elimination.clear();
    onEnd({ sessionId, questions, answers: active.answers, flagged: active.flagged, recall: !!recall,
      ...(enableGuess && { guessed: active.guessed }), durationSec: Math.round(elapsedMs() / 1000) });
  };
  const next = () => {
    if (!revealed || currentProgress.current.position !== pIndex || isLocked()) return;
    if (last) void endPractice();
    else {
      study.turn(1);
      changeProgress({ position: pIndex + 1 });
    }
  };

  const saving = savingRecall || savingAnswer;
  const canPause = !!draft && !!onPause && !recall;
  const remaining = questions.length - answers.size;
  useStudyShortcuts(!saving, { answer, previous, next, flag: toggleFlag });

  const reviewError = errors.get(q.id);
  return (
    <div className="study-session" data-calm={calm || undefined} ref={study.ref}>
      <StudyBar index={pIndex} total={questions.length} completed={answers.size}
        exit={canPause ? <button type="button" className="btn small practice-save-exit" disabled={saving}
          onClick={() => void endPractice(true)}>{t('practice.saveExit')}</button>
          : <button type="button" className="btn small" disabled={saving} onClick={() => {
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
        {draftError && <p className="small muted" role="alert" ref={revealDraftError}>{t(draftError)}</p>}
        <SwipeQuestion key={q.id} questionRef={study.questionRef} direction={study.direction}
          disabled={calm || !swipeEnabled || questions.length < 2 || saving}
          onNext={!last && revealed ? next : undefined} onPrevious={pIndex > 0 ? previous : undefined}>
          <QuestionView
            foldPracticeTools
            allowReporting
            gradedOnSelect
            question={q}
            selected={pSelected}
            revealed={revealed}
            solutionOnly={solutionOnly}
            hints={canUseHints && !solutionOnly ? {
              level: hint,
              onAdvance: (level) => {
                if (!isLocked()) changeProgress({ hints: new Map(currentProgress.current.hints).set(q.id, level) });
              },
              onSolve: () => {
                if (!isLocked()) changeProgress({ hints: new Map(currentProgress.current.hints).set(q.id, 'solution') });
              },
            } : undefined}
            guess={canGuess ? { checked: guessed.has(q.id), disabled: saving, onChange: (marked) => {
              if (isLocked() || currentProgress.current.answers.has(q.id)) return;
              const nextGuess = new Set(currentProgress.current.guessed);
              if (marked) nextGuess.add(q.id);
              else nextGuess.delete(q.id);
              changeProgress({ guessed: nextGuess });
            } } : undefined}
            onSelect={saving ? undefined : answer}
            eliminated={elimination.get(q.id)}
            onToggleEliminated={(i) => {
              if (isLocked() || !elimination.toggle(q.id, i, currentProgress.current.answers.has(q.id))) return;
              refreshEliminated();
              saveProgress(currentProgress.current);
            }}
            inReviewQueue={ids.has(q.id) || (!!(draft || recall) && pSelected !== null &&
              (pSelected !== getCorrectIndex(q) || guessed.has(q.id)))}
            addingToReview={pending.has(q.id)}
            onAddToReview={() => addToReview(q)}
            mistakeFeedback={pSelected != null && pSelected !== getCorrectIndex(q) &&
              <MistakeCausePicker question={q} answer={studyMistakeAnswer(sessionId, q, pSelected, 'practice', canGuess && guessed.has(q.id))} />}
          />
          <LiveQuestionBookmarkNote key={q.id} questionId={q.id} />
        </SwipeQuestion>
        {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
        {recallError && <p className="small muted" role="alert">{t('recall.saveError')}</p>}
        {canPause && <div className="practice-end">
          {remaining > 0 && <span id={remainingId} className="small muted">
            {t('practice.remaining', { count: faNum(remaining, lang) })}
          </span>}
          <button className="btn small" type="button" disabled={saving}
            aria-describedby={remaining > 0 ? remainingId : undefined}
            onClick={() => void endPractice()}>{t('bank.endPractice')}</button>
        </div>}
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
