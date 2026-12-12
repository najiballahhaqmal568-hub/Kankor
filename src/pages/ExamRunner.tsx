import { useI18n, type TranslationKey } from '../lib/i18n';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { isSharedExam, type ActiveExam, type Question } from '../data/schema';
import { getExamQuestions } from '../db/questions';
import { clearActiveExam, ExamChangedError, finishExam, getActiveExam, saveActiveExam } from '../db/examSession';
import QuestionView from '../components/QuestionView';
import ExamCountdown from '../components/ExamCountdown';
import Scratchpad from '../components/Scratchpad';
import { examOptionElimination } from '../lib/optionElimination';
import { useSwipeNavigation } from '../lib/settings';
import SwipeQuestion from '../components/SwipeQuestion';
import { examScratchPages } from '../lib/examScratch';
import { createQuestionTimer, QUESTION_TIMING_CHECKPOINT_MS } from '../lib/examTiming';
import QuestionMap from '../components/QuestionMap';
import { useConfirmSheet } from '../components/ConfirmSheet';
import { StudyBar, StudyDock, useStudyShortcuts, useStudyStart } from '../components/StudyControls';
import { challengeDateRange } from '../lib/weeklyChallenge';
import { faNum } from '../lib/format';
import { useFocusedStudy } from '../lib/focusedStudy';
import { useBackHandler } from '../lib/backStack';
import { haptics } from '../lib/haptics';
import { prepareMicroAudio } from '../lib/microAudio';
import { useAnnouncement } from '../components/LiveAnnouncer';

const NO_QUESTIONS: readonly Question[] = [];

export default function ExamRunner() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const [exam, setExam] = useState<ActiveExam | null>(null);
  const [loading, setLoading] = useState(true);
  const [, refreshEliminated] = useReducer((version: number) => version + 1, 0);
  const swipeEnabled = useSwipeNavigation();
  const [scratchOpen, setScratchOpen] = useState(false);
  const scratchTrigger = useRef<HTMLButtonElement>(null);
  const [showGrid, setShowGrid] = useState(false);
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<TranslationKey>();
  const [submitFailed, setSubmitFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = useRef<ActiveExam | null>(null);
  const committed = useRef<ActiveExam | null>(null);
  // A conflict replaces this writer, invalidating every queued snapshot from the stale tab.
  const [recovery, restartSession] = useReducer((i: number) => i + 1, 0);
  const writer = useRef<{ revision?: string }>({});
  const pendingWrite = useRef(Promise.resolve());
  const [clock] = useState(createQuestionTimer);
  const submittingRef = useRef(false);
  const automaticSubmitFailed = useRef(false);

  useEffect(() => {
    let mounted = true;
    getActiveExam().then((active) => {
      if (!mounted) return;
      latest.current = active ?? null;
      committed.current = latest.current;
      writer.current = { revision: active?.revision };
      setExam(latest.current);
    }).catch(() => {
      if (mounted) setError('runner.loadError');
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const attemptId = exam?.attemptId;
  const elimination = attemptId ? examOptionElimination(attemptId) : undefined;
  const questionIds = exam?.questionIds;
  const mode = exam?.mode;
  const loadedQuestions = useLiveQuery(
    () => questionIds && mode ? getExamQuestions(mode, questionIds).catch(() => null) : Promise.resolve([]),
    [attemptId, mode, questionIds],
  );
  const questions = loadedQuestions ?? NO_QUESTIONS;
  const index = Math.max(0, Math.min(questions.length - 1, Math.floor(exam?.currentIndex || 0)));
  const questionsMissing = !!questionIds && questions.length !== questionIds.length;
  const questionId = questionsMissing ? undefined : questions[index]?.id;
  useAnnouncement(questionId ? t('question.position', { current: faNum(index + 1), total: faNum(questions.length) }) : undefined);

  const recoverConflict = useCallback((failure: unknown) => {
    if (!(failure instanceof ExamChangedError)) return false;
    const saved = failure.current ?? null;
    writer.current = { revision: saved?.revision };
    clock.clear();
    latest.current = committed.current = saved;
    submittingRef.current = false;
    automaticSubmitFailed.current = false;
    setBusy(false);
    setSubmitFailed(false);
    setShowGrid(false);
    setScratchOpen(false);
    restartSession();
    setExam(saved);
    setError(saved ? 'runner.changed' : 'runner.noExam');
    return true;
  }, [clock]);

  const persist = useCallback((next: ActiveExam) => {
    const owner = writer.current;
    pendingWrite.current = pendingWrite.current
      .then(async () => {
        if (owner !== writer.current) return;
        const saved = await saveActiveExam({ ...next, revision: owner.revision });
        owner.revision = saved.revision;
        committed.current = next;
      })
      .catch(failure => {
        if (!recoverConflict(failure)) setError('runner.saveError');
      });
  }, [recoverConflict]);

  useEffect(() => {
    if (!attemptId || !questionId) return;

    const owner = writer.current;
    const storeTiming = (stop: boolean) => {
      if (submittingRef.current || owner !== writer.current) return;
      const current = latest.current;
      if (current?.attemptId !== attemptId) return;
      const next = stop ? clock.pause(current) : clock.checkpoint(current);
      if (next === current) return;
      latest.current = next;
      persist(next);
    };
    const pause = () => storeTiming(true);

    const syncVisibility = () => {
      if (document.visibilityState === 'hidden') pause();
      else if (!submittingRef.current && owner === writer.current) clock.start(questionId);
    };
    syncVisibility();
    const checkpoint = window.setInterval(() => {
      if (!submittingRef.current && document.visibilityState !== 'hidden') storeTiming(false);
    }, QUESTION_TIMING_CHECKPOINT_MS);
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', syncVisibility);
    return () => {
      window.clearInterval(checkpoint);
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', syncVisibility);
      pause();
    };
  }, [attemptId, questionId, persist, clock, recovery]);

  const submit = useCallback(async (play?: ReturnType<typeof prepareMicroAudio>) => {
    const current = latest.current;
    if (submittingRef.current || !current || !questionId) return;
    submittingRef.current = true;
    setBusy(true);
    setSubmitFailed(false);
    setError(undefined);
    const now = Date.now();
    const owner = writer.current;
    const snapshot = clock.pause(current, now);
    latest.current = snapshot;
    try {
      await pendingWrite.current;
      if (owner !== writer.current) return;
      const attempt = await finishExam({ ...snapshot, revision: owner.revision }, now);
      haptics('celebrate');
      play?.('celebrate');
      navigate(`/report/${attempt.id}`, { replace: true });
    } catch (failure) {
      if (recoverConflict(failure)) return;
      automaticSubmitFailed.current = true;
      submittingRef.current = false;
      setBusy(false);
      if (document.visibilityState !== 'hidden') {
        clock.start(questionId);
      }
      setError('runner.submitError');
      setSubmitFailed(true);
    }
  }, [navigate, questionId, clock, recoverConflict]);

  const expire = useCallback(() => {
    if (!automaticSubmitFailed.current) void submit();
  }, [submit]);

  const update = useCallback((patch: (current: ActiveExam) => Partial<ActiveExam>) => {
    const latestExam = latest.current;
    if (!latestExam || submittingRef.current) return;
    const current = clock.checkpoint(latestExam);
    const next = { ...current, ...patch(current) };
    latest.current = next;
    setExam(next);
    if (!automaticSubmitFailed.current) setError(undefined);
    persist(next);
  }, [clock, persist]);

  const cancel = async () => {
    const current = latest.current;
    if (!current || submittingRef.current) return;
    const owner = writer.current;
    if (!await confirm({
      title: t('runner.discardTitle'), description: t('runner.cancelConfirm'),
      confirmLabel: t('runner.cancelExam'), variant: 'destructive',
    }) || submittingRef.current || owner !== writer.current) return;
    submittingRef.current = true;
    setBusy(true);
    try {
      await pendingWrite.current;
      if (owner !== writer.current) return;
      await clearActiveExam({ ...current, revision: owner.revision });
      clock.clear();
      navigate(current.blueprint.form ? '/forms' : isSharedExam(current.mode) ? '/duel' : '/exam');
    } catch (failure) {
      if (recoverConflict(failure)) return;
      submittingRef.current = false;
      setBusy(false);
      setError('runner.cancelError');
    }
  };

  const q = questions[index];
  useFocusedStudy(!loading && !!exam && !!q && !questionsMissing);
  const { ref: studyRef, questionRef, direction, turn } = useStudyStart(q?.id);

  const selected = q ? exam?.answers[q.id] ?? null : null;
  const answers = exam?.answers;
  const answeredCount = useMemo(() => answers
    ? questions.reduce((count, { id }) => count + Number(answers[id] != null), 0)
    : 0, [answers, questions]);
  const unanswered = questions.length - answeredCount;

  async function requestSubmit() {
    if (submittingRef.current) return;
    const owner = writer.current;
    const play = prepareMicroAudio();
    if (await confirm({
      title: t('runner.submit'),
      description: unanswered ? t('runner.submitUnanswered', { count: faNum(unanswered) }) : t('runner.submitConfirm'),
      confirmLabel: t('runner.confirmSubmit'),
    }) && owner === writer.current) void submit(play);
  }

  const requestPause = useCallback(async () => {
    if (!latest.current || submittingRef.current) return;
    const confirmed = await confirm({
      title: t('back.examTitle'), description: t('back.examDescription'),
      confirmLabel: t('back.saveHome'), cancelLabel: t('back.stayExam'),
    });
    const current = latest.current;
    if (!confirmed || !current || submittingRef.current) return;

    submittingRef.current = true;
    setBusy(true);
    const owner = writer.current;
    const snapshot = clock.pause(current);
    latest.current = snapshot;
    try {
      await pendingWrite.current;
      if (owner !== writer.current) return;
      const saved = await saveActiveExam({ ...snapshot, revision: owner.revision });
      owner.revision = saved.revision;
      committed.current = snapshot;
      navigate('/', { replace: true });
    } catch (failure) {
      if (recoverConflict(failure)) return;
      submittingRef.current = false;
      setBusy(false);
      setError('runner.saveError');
      if (snapshot.blueprint.durationSec > 0 && Date.now() >= snapshot.deadline) void submit();
      else if (questionId && document.visibilityState !== 'hidden') clock.start(questionId);
    }
  }, [clock, confirm, navigate, questionId, submit, t, recoverConflict]);

  useBackHandler('exam', () => { void requestPause(); }, loading || !!attemptId);

  useEffect(() => {
    if (!attemptId) return;
    function protectPendingSave(event: BeforeUnloadEvent) {
      if (latest.current === committed.current) return;
      event.preventDefault();
      event.returnValue = ' ';
    }
    window.addEventListener('beforeunload', protectPendingSave);
    return () => window.removeEventListener('beforeunload', protectPendingSave);
  }, [attemptId]);

  const isFlagged = !!q && !!exam?.flagged.includes(q.id);
  const isFiftyFifty = !!q && !!exam?.fiftyFiftyQuestionIds?.includes(q.id);
  const selectAnswer = (i: number) => {
    if (!q || i < 0 || i >= q.options.length || submittingRef.current) return;
    elimination?.restore(q.id, i);
    update((current) => ({ answers: { ...current.answers, [q.id]: i } }));
  };
  const toggleEliminated = (i: number) => {
    if (!q || submittingRef.current || !elimination) return;
    const mark = elimination.toggle(q.id, i);
    if (mark === 'marked' && latest.current?.answers[q.id] === i) {
      update((current) => ({ answers: { ...current.answers, [q.id]: null } }));
    } else refreshEliminated();
  };
  const toggleFlag = () => {
    if (!q) return;
    haptics('tap');
    update((current) => ({
      flagged: current.flagged.includes(q.id)
        ? current.flagged.filter((id) => id !== q.id)
        : [...current.flagged, q.id],
    }));
  };
  const toggleFiftyFifty = () => {
    if (!q || submittingRef.current) return;
    haptics('tap');
    update((current) => {
      const ids = current.fiftyFiftyQuestionIds ?? [];
      return { fiftyFiftyQuestionIds: ids.includes(q.id) ? ids.filter((id) => id !== q.id) : [...ids, q.id] };
    });
  };
  const closeMap = useCallback(() => setShowGrid(false), []);
  const closeScratch = useCallback(() => setScratchOpen(false), []);
  const go = useCallback((nextIndex: number) => {
    if (nextIndex !== index) {
      turn(nextIndex - index);
      update((current) => ({ ...clock.pause(current), currentIndex: nextIndex }));
    }
    closeMap();
  }, [clock, closeMap, index, turn, update]);

  const last = index >= questions.length - 1;
  const previous = () => { if (index > 0) go(index - 1); };
  const next = () => { if (!last) go(index + 1); };
  useStudyShortcuts(!loading && !!questionId && !busy && !showGrid && !scratchOpen, {
    answer: (i) => { if (q && i < q.options.length) { haptics('tap'); selectAnswer(i); } }, previous, next, flag: toggleFlag,
    map: questions.length > 1 ? () => setShowGrid(true) : undefined,
  });

  if (loading || (exam && loadedQuestions === undefined)) return <p className="muted">{t('common.loading')}</p>;
  if (!exam || !q || questionsMissing) {
    return (
      <div className="empty-state card">
        <p role={error || exam ? 'alert' : undefined}>
          {t(error ?? (loadedQuestions === null ? 'runner.loadError' : exam ? 'runner.questionsUnavailable' : 'runner.noExam'))}
        </p>
        <div className="row">
          <Link className="btn btn-primary" to={exam?.blueprint.form ? '/forms' : isSharedExam(exam?.mode) ? '/duel' : '/exam'}>
            {t(exam?.blueprint.form ? 'forms.backToForms' : isSharedExam(exam?.mode) ? 'duel.title' : 'runner.backToSetup')}
          </Link>
          {exam && questionsMissing && loadedQuestions !== null && (
            <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="study-session" ref={studyRef}>
      <StudyBar exam index={index} total={questions.length} completed={answeredCount}
        exit={<button type="button" className="btn small" disabled={busy} onClick={requestPause}>
          {t('study.pause')}
        </button>}
        end={<div className="exam-bar-tools">
          {exam.blueprint.durationSec > 0 && <ExamCountdown key={`${exam.attemptId}-${recovery}`} attemptId={exam.attemptId} deadline={exam.deadline}
            durationSec={exam.blueprint.durationSec} onExpire={expire} />}
          <button type="button" className="btn small" ref={scratchTrigger} aria-label={t('scratch.title')}
            aria-haspopup="dialog" aria-expanded={scratchOpen} disabled={busy} onClick={() => setScratchOpen(true)}>
            <span aria-hidden="true">✎</span>
          </button>
        </div>}
      />
      <div className="study-reading stack">
        {exam.mode === 'diagnostic' && <h1 className="study-form-title muted">{t('diagnostic.title')}</h1>}
        {exam.challengeId && <h1 className="study-form-title muted">
          {t('weekly.title')} · {challengeDateRange(exam.challengeId, lang)}
        </h1>}
        {exam.blueprint.form && <h1 className="study-form-title muted" dir="auto">{exam.blueprint.form.title}</h1>}
        {exam.mode === 'duel' && <h1 className="study-form-title muted">{t('duel.title')}</h1>}
        {exam.blueprint.teacherTitle && <h1 className="study-form-title muted" dir="auto">{exam.blueprint.teacherTitle}</h1>}
        {error && (
          <div className="stack" role="alert">
            <span>{t(error)}</span>
            {submitFailed && <button className="btn" onClick={requestSubmit} disabled={busy}>{t('common.retry')}</button>}
          </div>
        )}
        <SwipeQuestion key={q.id} questionRef={questionRef} direction={direction}
          disabled={!swipeEnabled || busy || showGrid || scratchOpen}
          onNext={last ? undefined : next} onPrevious={index > 0 ? previous : undefined}>
          <QuestionView question={q} selected={selected} revealed={false} onSelect={busy ? undefined : selectAnswer}
            eliminated={elimination?.get(q.id)} onToggleEliminated={busy ? undefined : toggleEliminated} />
        </SwipeQuestion>
        <div className="row study-secondary">
          {!last && <button className="btn small" onClick={requestSubmit} disabled={busy}>{t('runner.submitEarly')}</button>}
          <button className="btn small" onClick={cancel} disabled={busy}>{t('runner.cancelExam')}</button>
        </div>
      </div>
      <StudyDock>
        <button className="btn" onClick={previous} disabled={busy || index === 0}>{t('runner.previous')}</button>
        <button className="btn flag-button" aria-pressed={isFlagged} onClick={toggleFlag} disabled={busy}>
          {t('study.flag')}
        </button>
        <button className="btn num-tabular confidence-button" aria-pressed={isFiftyFifty} onClick={toggleFiftyFifty} disabled={busy}>
          {t('study.fiftyFifty')}
        </button>
        {questions.length > 1 && (
          <button ref={mapTrigger} className="btn" aria-haspopup="dialog" aria-expanded={showGrid}
            onClick={() => setShowGrid(true)} disabled={busy}>
            {t('study.map')}
          </button>
        )}
        <button className="btn btn-primary" onClick={last ? requestSubmit : next} disabled={busy}>
          {t(last ? 'runner.submit' : 'runner.next')}
        </button>
      </StudyDock>
      {showGrid && <QuestionMap questions={questions} answers={exam.answers} flaggedIds={exam.flagged} fiftyFiftyIds={exam.fiftyFiftyQuestionIds}
        index={index} busy={busy} trigger={mapTrigger} onClose={closeMap} onSelect={go} />}
      {scratchOpen && <Scratchpad key={q.id} questionId={q.id} pages={examScratchPages(exam.attemptId)}
        returnFocus={scratchTrigger.current} onClose={closeScratch} />}
    </div>
  );
}
