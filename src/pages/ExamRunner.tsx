import { useI18n, type TranslationKey } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import type { ActiveExam } from '../data/schema';
import { getQuestions } from '../db/questions';
import { clearActiveExam, finishExam, getActiveExam, saveActiveExam } from '../db/examSession';
import QuestionView from '../components/QuestionView';
import { faDuration, faNum } from '../lib/format';
import { useFocusedStudy } from '../lib/focusedStudy';

export default function ExamRunner() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const [exam, setExam] = useState<ActiveExam | null>(null);
  const [loading, setLoading] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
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

  const update = (patch: (current: ActiveExam) => Partial<ActiveExam>) => {
    const current = latest.current;
    if (!current || submittingRef.current) return;
    const next = { ...current, ...patch(current) };
    latest.current = next;
    setExam(next);
    if (!automaticSubmitFailed.current) setError(undefined);
    persist(next);
  };

  const cancel = async () => {
    const current = latest.current;
    if (!current || submittingRef.current) return;
    if (!confirm(t('runner.cancelConfirm'))) return;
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

  const selected = exam.answers[q.id] ?? null;
  const answeredCount = questions.filter(({ id }) => exam.answers[id] != null).length;
  const isFlagged = exam.flagged.includes(q.id);
  const selectAnswer = (i: number) => update((current) => ({ answers: { ...current.answers, [q.id]: i } }));
  const toggleFlag = () => update((current) => ({
    flagged: current.flagged.includes(q.id)
      ? current.flagged.filter((id) => id !== q.id)
      : [...current.flagged, q.id],
  }));
  const go = (nextIndex: number) => {
    if (nextIndex === index) {
      setShowGrid(false);
      return;
    }
    update((current) => ({ ...stopClock(current), currentIndex: nextIndex }));
    setShowGrid(false);
  };

  const lowTime = remaining <= 60;
  const timer = faDuration(remaining, lang, 'clock');

  return (
    <div className="stack">
      {exam.blueprint.form && <h1 className="page-title form-title" dir="auto">{exam.blueprint.form.title}</h1>}
      {error && (
        <div className="card stack" role="alert">
          <span>{t(error)}</span>
          {submitFailed && <button className="btn" onClick={submit} disabled={busy}>{t('common.retry')}</button>}
        </div>
      )}
      <div className="row spread">
        <button className="btn" onClick={cancel} disabled={busy}>
          {t('runner.cancelExam')}
        </button>
        <span className={`exam-timer ${lowTime ? 'warning' : ''}`}
          aria-label={t('runner.timeRemaining', { time: timer })}>{timer}</span>
        <button className="btn" aria-expanded={showGrid}
          aria-label={t('runner.questionGrid', { answered: faNum(answeredCount), total: faNum(questions.length) })}
          onClick={() => setShowGrid((s) => !s)}>
          {faNum(answeredCount)}/{faNum(questions.length)}
        </button>
      </div>

      {showGrid && (
        <div className="card">
          <p className="small muted">{t('runner.questionNavigation')}</p>
          <div className="q-grid">
            {questions.map((qq, i) => {
              const cls = [
                'q-grid-cell',
                exam.answers[qq.id] != null ? 'answered' : '',
                exam.flagged.includes(qq.id) ? 'flagged' : '',
                i === index ? 'current' : '',
              ].join(' ');
              return (
                <button key={qq.id} className={cls} aria-label={t('runner.goToQuestion', { number: faNum(i + 1) })}
                  onClick={() => go(i)} disabled={busy}>
                  {faNum(i + 1)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="card">
        <div className="row spread" style={{ marginBlockEnd: 'var(--space-2)' }}>
          <span className="small muted">
            {answeredCount === questions.length && t('runner.allAnswered')}
          </span>
          <button className="chip chip-btn flag-button" aria-pressed={isFlagged} onClick={toggleFlag} disabled={busy}>
            {t(isFlagged ? 'runner.flagged' : 'runner.flag')}
          </button>
        </div>
        <QuestionView
          question={q}
          index={index}
          total={questions.length}
          selected={selected}
          revealed={false}
          onSelect={busy ? undefined : selectAnswer}
        />
      </div>

      <div className="row spread">
        <button
          className="btn"
          onClick={() => go(index - 1)}
          disabled={busy || index === 0}
        >
          {t('runner.previous')}
        </button>
        {index < questions.length - 1 ? (
          <button className="btn btn-primary" onClick={() => go(index + 1)} disabled={busy}>
            {t('runner.next')}
          </button>
        ) : (
          <button className="btn btn-primary" onClick={submit} disabled={busy}>
            {t('runner.submit')}
          </button>
        )}
      </div>

      {index < questions.length - 1 && (
        <button className="btn" onClick={submit} disabled={busy}>
          {t('runner.submitEarly')}
        </button>
      )}
    </div>
  );
}
