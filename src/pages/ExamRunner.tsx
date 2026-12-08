import { useI18n, type TranslationKey } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import type { ActiveExam } from '../data/schema';
import { getQuestions } from '../db/questions';
import { clearActiveExam, finishExam, getActiveExam, saveActiveExam } from '../db/examSession';
import QuestionView from '../components/QuestionView';
import QuestionMap from '../components/QuestionMap';
import { useConfirmSheet } from '../components/ConfirmSheet';
import { StudyBar, StudyDock, useStudyShortcuts, useStudyStart } from '../components/StudyControls';
import { faDuration, faNum } from '../lib/format';
import { useFocusedStudy } from '../lib/focusedStudy';
import { EXAM_BACK_EVENT, triggerHaptic } from '../platform/native';

export default function ExamRunner() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const [exam, setExam] = useState<ActiveExam | null>(null);
  const [loading, setLoading] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<TranslationKey>();
  const [submitFailed, setSubmitFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = useRef<ActiveExam | null>(null);
  const pendingWrite = useRef(Promise.resolve());
  const clock = useRef<{ questionId: string; startedAt: number } | null>(null);
  const submittingRef = useRef(false);
  const automaticSubmitFailed = useRef(false);

  useEffect(() => {
    let mounted = true;
    getActiveExam().then((active) => {
      if (!mounted) return;
      latest.current = active ?? null;
      setExam(latest.current);
    }).catch(() => {
      if (mounted) setError('runner.loadError');
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const attemptId = exam?.attemptId;
  const questionIds = exam?.questionIds;
  const loadedQuestions = useLiveQuery(
    () => questionIds ? getQuestions(questionIds).catch(() => null) : Promise.resolve([]),
    [attemptId, questionIds],
  );
  const questions = loadedQuestions ?? [];
  const index = Math.max(0, Math.min(questions.length - 1, Math.floor(exam?.currentIndex || 0)));
  const questionsMissing = !!questionIds && questions.length !== questionIds.length;
  const questionId = questionsMissing ? undefined : questions[index]?.id;
  const deadline = exam?.deadline;

  const persist = useCallback((next: ActiveExam) => {
    pendingWrite.current = pendingWrite.current
      .then(() => saveActiveExam(next))
      .catch(() => setError('runner.saveError'));
  }, []);

  const stopClock = useCallback((active: ActiveExam, now = Date.now()): ActiveExam => {
    const running = clock.current;
    clock.current = null;
    if (!running) return active;

    const elapsed = Math.max(0, Math.min(now, active.deadline) - running.startedAt) / 1000;
    const times = active.questionTimes ?? {};
    return {
      ...active,
      questionTimes: { ...times, [running.questionId]: (times[running.questionId] ?? 0) + elapsed },
    };
  }, []);

  useEffect(() => {
    if (!attemptId || !questionId) return;

    const pause = () => {
      const current = latest.current;
      if (!clock.current || current?.attemptId !== attemptId) return;
      const next = stopClock(current);
      latest.current = next;
      persist(next);
    };

    const syncVisibility = () => {
      if (document.visibilityState === 'hidden') {
        pause();
      } else if (!clock.current && !submittingRef.current) {
        clock.current = { questionId, startedAt: Date.now() };
      }
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      pause();
    };
  }, [attemptId, questionId, persist, stopClock]);

  const submit = useCallback(async () => {
    const current = latest.current;
    if (submittingRef.current || !current || !questionId) return;
    submittingRef.current = true;
    setBusy(true);
    setSubmitFailed(false);
    setError(undefined);
    const now = Date.now();
    const snapshot = stopClock(current, now);
    latest.current = snapshot;
    try {
      await pendingWrite.current;
      const attempt = await finishExam(snapshot, now);
      void triggerHaptic('success');
      navigate(`/report/${attempt.id}`, { replace: true });
    } catch {
      automaticSubmitFailed.current = true;
      submittingRef.current = false;
      setBusy(false);
      if (document.visibilityState !== 'hidden') {
        clock.current = { questionId, startedAt: Date.now() };
      }
      setError('runner.submitError');
      setSubmitFailed(true);
      void triggerHaptic('warning');
    }
  }, [navigate, questionId, stopClock]);

  // مهلت آزمون بر پایهٔ زمان واقعی است؛ تایمر هر سؤال تنها زمان قابل مشاهده را ثبت می‌کند.
  useEffect(() => {
    if (deadline === undefined || !questionId) return;
    const tick = () => {
      const left = deadline - Date.now();
      setRemaining(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0 && !automaticSubmitFailed.current) void submit();
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline, questionId, submit]);

  const update = useCallback((patch: (current: ActiveExam) => Partial<ActiveExam>) => {
    const current = latest.current;
    if (!current || submittingRef.current) return;
    const next = { ...current, ...patch(current) };
    latest.current = next;
    setExam(next);
    if (!automaticSubmitFailed.current) setError(undefined);
    persist(next);
  }, [persist]);

  const cancel = async () => {
    const current = latest.current;
    if (!current || submittingRef.current) return;
    if (!await confirm({
      title: t('runner.discardTitle'), description: t('runner.cancelConfirm'),
      confirmLabel: t('runner.cancelExam'), variant: 'destructive',
    }) || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    try {
      await pendingWrite.current;
      await clearActiveExam(current.attemptId);
      clock.current = null;
      navigate(current.blueprint.form ? '/forms' : '/exam');
    } catch {
      submittingRef.current = false;
      setBusy(false);
      setError('runner.cancelError');
    }
  };

  const q = questions[index];
  useFocusedStudy(!loading && !!exam && !!q && !questionsMissing);
  const { ref: studyRef, questionRef, direction, turn } = useStudyStart(q?.id);

  const selected = q ? exam?.answers[q.id] ?? null : null;
  const answeredCount = exam ? questions.filter(({ id }) => exam.answers[id] != null).length : 0;
  const unanswered = questions.length - answeredCount;
  const destination = exam?.blueprint.form ? '/forms' : '/exam';

  async function requestSubmit() {
    if (submittingRef.current) return;
    if (await confirm({
      title: t('runner.submit'),
      description: unanswered ? t('runner.submitUnanswered', { count: faNum(unanswered) }) : t('runner.submitConfirm'),
      confirmLabel: t('runner.confirmSubmit'),
    })) void submit();
  }

  const requestPause = useCallback(async () => {
    if (submittingRef.current) return;
    if (await confirm({
      title: t('study.pause'), description: t('runner.pauseConfirm'), confirmLabel: t('runner.leaveExam'),
    }) && !submittingRef.current) navigate(destination);
  }, [confirm, destination, navigate, t]);

  useEffect(() => {
    if (!questionId) return;
    function pause(event: Event) {
      event.preventDefault();
      void requestPause();
    }
    window.addEventListener(EXAM_BACK_EVENT, pause);
    return () => window.removeEventListener(EXAM_BACK_EVENT, pause);
  }, [questionId, requestPause]);

  const isFlagged = !!q && !!exam?.flagged.includes(q.id);
  const selectAnswer = (i: number) => {
    if (q && i < q.options.length) update((current) => ({ answers: { ...current.answers, [q.id]: i } }));
  };
  const toggleFlag = () => {
    if (!q) return;
    void triggerHaptic('selection');
    update((current) => ({
      flagged: current.flagged.includes(q.id)
        ? current.flagged.filter((id) => id !== q.id)
        : [...current.flagged, q.id],
    }));
  };
  const closeMap = useCallback(() => setShowGrid(false), []);
  const go = useCallback((nextIndex: number) => {
    if (nextIndex !== index) {
      turn(nextIndex - index);
      update((current) => ({ ...stopClock(current), currentIndex: nextIndex }));
    }
    closeMap();
  }, [closeMap, index, stopClock, turn, update]);

  const last = index >= questions.length - 1;
  const previous = () => { if (index > 0) go(index - 1); };
  const next = () => { if (!last) go(index + 1); };
  useStudyShortcuts(!loading && !!questionId && !busy && !showGrid, {
    answer: selectAnswer, previous, next, flag: toggleFlag,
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
          <Link className="btn btn-primary" to={exam?.blueprint.form ? '/forms' : '/exam'}>
            {t(exam?.blueprint.form ? 'forms.backToForms' : 'runner.backToSetup')}
          </Link>
          {exam && questionsMissing && loadedQuestions !== null && (
            <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>
          )}
        </div>
      </div>
    );
  }

  const timer = faDuration(remaining, lang, 'clock');
  return (
    <div className="study-session" ref={studyRef}>
      <StudyBar index={index} total={questions.length} completed={answeredCount}
        exit={<button type="button" className="btn small" disabled={busy} onClick={requestPause}>
          {t('study.pause')}
        </button>}
        end={<time className={`exam-timer${remaining <= 60 ? ' warning' : ''}`}
          aria-label={t('runner.timeRemaining', { time: timer })}><bdi>{timer}</bdi></time>}
      />
      <div className="study-reading stack">
        {exam.blueprint.form && <h1 className="study-form-title muted" dir="auto">{exam.blueprint.form.title}</h1>}
        {error && (
          <div className="stack" role="alert">
            <span>{t(error)}</span>
            {submitFailed && <button className="btn" onClick={requestSubmit} disabled={busy}>{t('common.retry')}</button>}
          </div>
        )}
        <div key={q.id} ref={questionRef} className="study-question" data-turn={direction} tabIndex={-1}>
          <QuestionView question={q} selected={selected} revealed={false} onSelect={busy ? undefined : selectAnswer} />
        </div>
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
      {showGrid && <QuestionMap exam={exam} index={index} busy={busy} trigger={mapTrigger}
        onClose={closeMap} onSelect={go} />}
    </div>
  );
}
