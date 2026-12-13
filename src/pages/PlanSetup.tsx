import { useConfirmSheet } from '../components/ConfirmSheet';
import { useI18n, type AppLang, type TranslationKey } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import GoalCard from '../components/GoalCard';
import { useLiveQuery } from 'dexie-react-hooks';
import { buildDiagnosticBlueprintFromCounts, getQuestionCountsBySubject } from '../db/questionQueries';
import { CUTOFF_FIELDS, CUTOFFS_1405, getCutoffProgram, searchCutoffPrograms } from '../data/cutoffs';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { LearnerStage, PlanCommitment, PlanTask } from '../data/plannerSchema';
import { db } from '../db/db';
import { getActiveExam, startExam } from '../db/examSession';
import { getActiveCommitment, saveCommitmentAndPlan } from '../db/planner';
import { localStudyDate } from '../lib/dailyGoal';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { faDate, faNum, faPercent } from '../lib/format';
import { clearPlanDraft, matchesPlanDiagnostic, PLAN_DRAFT_KEY, readPlanDraft } from '../lib/planDraft';
import type { PlanDraft, PlanSetupValues } from '../lib/planDraft';
import { computeAdjustedWeights, generateInitialPlan, getTimeBand } from '../logic/planner';

const steps = ['planSetup.chooseGoal', 'planSetup.studyConditions', 'planSetup.optionalDiagnostic', 'planSetup.previewAndConfirm'] as const;
const stages: { id: LearnerStage; grade?: number }[] = [
  { id: 'grade10', grade: 10 },
  { id: 'grade11', grade: 11 },
  { id: 'grade12', grade: 12 },
  { id: 'graduate' },
];
const initialValues: PlanSetupValues = {
  programId: '',
  examDateIso: '',
  dailyMinutes: 120,
  learnerStage: 'grade12',
  studyMode: 'independent',
};

type DiagnosticScores = NonNullable<PlanCommitment['diagnosticScores']>;

function formatExamDate(iso: string): string {
  return faDate(Date.parse(iso), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function isFutureDate(iso: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso <= today) return false;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso;
}

function addCalendarMonths(iso: string, months: number): string {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, end.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

function summarizeMonths(tasks: readonly PlanTask[], lang: AppLang) {
  const months = new Map<string, { tasks: number; chapters: Set<string> }>();
  for (const task of tasks) {
    const label = faDate(Date.parse(task.dateIso), { year: 'numeric', month: 'long', timeZone: 'UTC' }, lang);
    const month = months.get(label) ?? { tasks: 0, chapters: new Set<string>() };
    month.tasks++;
    if (task.nodeId && (task.activity === 'study_practice' || task.activity === 'memorize_read')) {
      month.chapters.add(task.nodeId);
    }
    months.set(label, month);
  }
  return months;
}

function Choice({
  active, onClick, children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={`chip chip-btn${active ? ' active' : ''}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

export default function PlanSetup() {
  const { lang, t, fieldLabel, subjectLabel } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const [params] = useSearchParams();
  const questionCounts = useLiveQuery(() => getQuestionCountsBySubject().catch(() => null), []);
  const diagnostic = useMemo(() => buildDiagnosticBlueprintFromCounts(questionCounts ?? {}, 40), [questionCounts]);
  const diagnosticSubjects = Object.keys(diagnostic.counts);
  const diagnosticCount = Object.values(diagnostic.counts).reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const returnedAttemptId = params.get('diagnosticAttemptId');
  const [values, setValues] = useState(initialValues);
  const [field, setField] = useState('');
  const [query, setQuery] = useState('');
  const [step, setStep] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TranslationKey>();
  const [diagnosticAttemptId, setDiagnosticAttemptId] = useState<string>();
  const [diagnosticScores, setDiagnosticScores] = useState<DiagnosticScores>();
  const busyRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [commitmentId] = useState(() => `plan-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`);
  const today = localStudyDate(useLocalStudyDay());
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      const draft = readPlanDraft();
      const active = draft ? undefined : await getActiveCommitment();
      if (!mounted) return;
      const prefilled = draft ?? (active && {
        programId: active.targetProgramId,
        examDateIso: active.examDateIso,
        dailyMinutes: active.dailyMinutes,
        learnerStage: active.learnerStage,
        studyMode: active.studyMode,
      });
      if (prefilled) {
        setValues(prefilled);
        setField(getCutoffProgram(prefilled.programId)?.field ?? '');
        if (draft && getCutoffProgram(prefilled.programId)) setStep(3);
      }
      if (!returnedAttemptId) return;
      if (!draft || !matchesPlanDiagnostic(draft, returnedAttemptId)) {
        setError('planSetup.missingDraft');
        return;
      }
      const attempt = await db.attempts.get(returnedAttemptId);
      if (!mounted) return;
      if (attempt?.mode !== 'custom') {
        setError('planSetup.missingDiagnostic');
        return;
      }
      setDiagnosticAttemptId(attempt.id);
      setDiagnosticScores(Object.fromEntries(attempt.perSubject
        .filter(({ total }) => total > 0)
        .map(({ subject, correct, total }) => [subject, correct / total])));
      setStep(getCutoffProgram(draft.programId) ? (isFutureDate(draft.examDateIso, today) ? 4 : 2) : 1);
    };
    void restore()
      .catch(() => { if (mounted) setError('planSetup.draftReadError'); })
      .finally(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, [returnedAttemptId, today]);

  useEffect(() => {
    if (!loaded) return;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [loaded, step]);

  const program = getCutoffProgram(values.programId);
  const validDate = isFutureDate(values.examDateIso, today);
  const programs = useMemo(() => searchCutoffPrograms(query, field || undefined), [query, field]);

  const preview = useMemo(() => {
    if (step !== 4 || !program || !validDate) return undefined;
    const now = Date.now();
    const commitment: PlanCommitment = {
      id: commitmentId,
      targetField: program.field,
      targetProgramId: program.id,
      examDateIso: values.examDateIso,
      dailyMinutes: values.dailyMinutes,
      learnerStage: values.learnerStage,
      studyMode: values.studyMode,
      createdAt: now,
      updatedAt: now,
      ...(diagnosticAttemptId ? { diagnosticAttemptId, diagnosticScores } : {}),
      active: true,
    };
    const time = getTimeBand(today, commitment.examDateIso);
    const tasks = generateInitialPlan(commitment, ALL_CURRICULUM_NODES, today);
    return {
      commitment, time, tasks,
      weights: computeAdjustedWeights(program.field, diagnosticScores, time.band),
    };
  }, [step, program, validDate, commitmentId, values, today, diagnosticAttemptId, diagnosticScores]);

  const months = useMemo(() => summarizeMonths(preview?.tasks ?? [], lang), [preview, lang]);

  function update<K extends keyof PlanSetupValues>(key: K, value: PlanSetupValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError(undefined);
  }

  function go(next: number) {
    setError(undefined);
    setStep(next);
  }

  async function beginDiagnostic() {
    if (busyRef.current || !program || !validDate || !diagnosticCount) return;
    busyRef.current = true;
    setError(undefined);
    const previousDraft = readPlanDraft();
    let draftWritten = false;
    try {
      const current = await getActiveExam();
      if (current && previousDraft?.attemptId === current.attemptId) {
        sessionStorage.setItem(PLAN_DRAFT_KEY, JSON.stringify({ ...previousDraft, ...values }));
        navigate('/exam/run');
        return;
      }
      if (current && !await confirm({
        title: t('exam.replaceTitle'), description: t('planSetup.replaceIncomplete'),
        confirmLabel: t('planSetup.startDiagnostic'), variant: 'destructive',
      })) return;
      setBusy(true);
      const draft: PlanDraft = {
        programId: values.programId, examDateIso: values.examDateIso, dailyMinutes: values.dailyMinutes,
        learnerStage: values.learnerStage, studyMode: values.studyMode, pendingDiagnostic: true,
      };
      sessionStorage.setItem(PLAN_DRAFT_KEY, JSON.stringify(draft));
      draftWritten = true;
      const exam = await startExam(diagnostic, current?.attemptId ?? null);
      try {
        sessionStorage.setItem(PLAN_DRAFT_KEY, JSON.stringify({ ...draft, attemptId: exam.attemptId }));
      } catch {
        // پیش‌نویس در حال انتظار برای بازگشت از کارنامه قابل استفاده است.
      }
      navigate('/exam/run');
    } catch {
      if (draftWritten) {
        clearPlanDraft();
        if (previousDraft) {
          try { sessionStorage.setItem(PLAN_DRAFT_KEY, JSON.stringify(previousDraft)); } catch { /* پیش‌نویس در حافظه است. */ }
        }
      }
      setError('planSetup.diagnosticStartError');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function savePlan() {
    if (busyRef.current || !preview) return;
    busyRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await saveCommitmentAndPlan(preview.commitment, preview.tasks);
      clearPlanDraft();
      navigate('/plan', { replace: true });
    } catch {
      setError('planSetup.saveError');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!loaded) return <p className="muted" role="status">{t('common.planLoading')}</p>;

  return (
    <div className="stack plan-setup">
      <h1 className="page-title" ref={headingRef} tabIndex={-1}>{t('planSetup.title')}</h1>
      <ol className="plan-stepper" aria-label={t('planSetup.steps')}>
        {steps.map((label, index) => (
          <li key={label} aria-current={step === index + 1 ? 'step' : undefined}>
            <span className="plan-step-number">{faNum(index + 1)}</span> {t(label)}
          </li>
        ))}
      </ol>
      {error && <p className="card plan-error" role="alert">{t(error)}</p>}

      {step === 1 && (
        <div className="plan-goal-layout">
          <section className="card stack">
            <h2>{t('planSetup.chooseGoal')}</h2>
            <label className="plan-input">
              {t('planSetup.fieldFilter')}
              <select value={field} onChange={event => setField(event.target.value)}>
                <option value="">{t('planSetup.allFields')}</option>
                {CUTOFF_FIELDS.map(name => <option key={name} value={name}>{fieldLabel(name)}</option>)}
              </select>
            </label>
            <label className="plan-input">
              {t('planSetup.searchProgram')}
              <input type="search" placeholder={t('planSetup.searchProgram')} value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <div className="plan-program-list" role="group" aria-label={t('planSetup.programs')}>
              {programs.length ? programs.map((item) => (
                <button key={item.id} type="button" className="plan-program" aria-pressed={item.id === program?.id}
                  onClick={() => update('programId', item.id)}>
                  <span>{item.program}</span>
                  <span className="small muted">{t('planSetup.programCutoff', { year: faNum(CUTOFFS_1405.year), cutoff: faNum(item.cutoff) })}</span>
                </button>
              )) : <p className="muted">{t('planSetup.noResults')}</p>}
            </div>
            {!program && <p className="goal-disclaimer small">{t('goal.cutoffDisclaimer')}</p>}
          </section>
          {program && <GoalCard programId={program.id} />}
        </div>
      )}

      {step === 2 && (
        <section className="card stack">
          <h2>{t('planSetup.studyConditions')}</h2>
          <div className="plan-options">
            <label className="plan-input">
              {t('planSetup.approximateExamDate')}
              <input type="date" value={values.examDateIso} min={tomorrow}
                onChange={(event) => update('examDateIso', event.target.value)}
                aria-describedby="plan-exam-date-hint" aria-invalid={Boolean(values.examDateIso && !validDate)} />
            </label>
            <div className="filter-group" role="group" aria-label={t('planSetup.quickDate')}>
              {[3, 6, 9, 12].map((months) => (
                <Choice key={months} active={values.examDateIso === addCalendarMonths(today, months)}
                  onClick={() => update('examDateIso', addCalendarMonths(today, months))}>
                  {t('planSetup.monthsAway', { months: faNum(months) })}
                </Choice>
              ))}
            </div>
            <p id="plan-exam-date-hint" className="small muted">
              {validDate ? formatExamDate(values.examDateIso) : t('planSetup.futureDate')}
            </p>
          </div>
          <div className="plan-options">
            <h3 id="plan-budget-label">{t('planSetup.dailyTime')}</h3>
            <div className="filter-group" role="group" aria-labelledby="plan-budget-label">
              {[60, 120, 180, 240].map((minutes) => (
                <Choice key={minutes} active={values.dailyMinutes === minutes} onClick={() => update('dailyMinutes', minutes)}>
                  {t('common.hoursCount', { hours: faNum(minutes / 60) })}
                </Choice>
              ))}
            </div>
            <span className="small muted">{t('planSetup.minutesPerDay', { minutes: faNum(values.dailyMinutes) })}</span>
          </div>
          <div className="plan-options">
            <h3 id="plan-stage-label">{t('planSetup.learnerStage')}</h3>
            <div className="filter-group" role="group" aria-labelledby="plan-stage-label">
              {stages.map(({ id, grade }) => (
                <Choice key={id} active={values.learnerStage === id} onClick={() => update('learnerStage', id)}>
                  {grade === undefined ? t('planSetup.graduate') : t('common.gradeNumber', { grade: faNum(grade) })}</Choice>
              ))}
            </div>
          </div>
          <div className="plan-options">
            <h3 id="plan-mode-label">{t('planSetup.studyMode')}</h3>
            <div className="filter-group" role="group" aria-labelledby="plan-mode-label">
              <Choice active={values.studyMode === 'independent'} onClick={() => update('studyMode', 'independent')}>{t('planSetup.independent')}</Choice>
              <Choice active={values.studyMode === 'course'} onClick={() => update('studyMode', 'course')}>{t('planSetup.withCourse')}</Choice>
            </div>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="card stack">
          <h2>{t('planSetup.optionalDiagnostic')}</h2>
          {questionCounts === undefined ? <p role="status">{t('common.loading')}</p> : diagnosticCount ? (
            <p>{t('planSetup.diagnosticDescription', {
              count: faNum(diagnosticCount), subjects: diagnosticSubjects.map(subjectLabel).join('، '),
            })}</p>
          ) : <p>{t('planSetup.noDiagnosticQuestions')}</p>}
          <div className="row plan-actions">
            <button type="button" className="btn btn-primary" disabled={busy || !diagnosticCount || !program || !validDate} onClick={beginDiagnostic}>
              {t('planSetup.startDiagnostic')}
            </button>
            <button type="button" className="btn" disabled={busy || !program || !validDate} onClick={() => {
              setDiagnosticAttemptId(undefined);
              setDiagnosticScores(undefined);
              go(4);
            }}>{t('planSetup.skipDiagnostic')}</button>
          </div>
        </section>
      )}

      {step === 4 && preview && (
        <>
          {program && <GoalCard programId={program.id} />}
          {diagnosticScores && (
            <section className="card stack">
              <h2>{t('planSetup.diagnosticResult')}</h2>
              <dl className="plan-weights">
                {Object.entries(diagnosticScores).map(([subject, score]) => score !== undefined && (
                  <div key={subject}><dt>{subjectLabel(subject)}</dt><dd>{faPercent(score)}</dd></div>
                ))}
              </dl>
            </section>
          )}
          <section className="card stack">
            <h2>{t('goal.strategy')}</h2>
            <dl className="plan-weights">
              {Object.entries(preview.weights).sort((a, b) => b[1] - a[1]).map(([subject, weight]) => (
                <div key={subject}><dt>{subjectLabel(subject)}</dt><dd>{faPercent(weight / 100)}</dd></div>
              ))}
            </dl>
          </section>
          <section className="card stack">
            <h2>{t('planSetup.monthlyPreview')}</h2>
            <p>{t('planSetup.finalPeriodPreview', {
              days: faNum(30), start: formatExamDate(preview.time.finalMonthStartIso),
              duration: faNum(Math.min(30, preview.time.daysRemaining)),
            })}</p>
            <ul className="plan-task-preview">
              {[...months].map(([month, summary]) => (
                <li className="row spread" key={month}>
                  <strong>{month}</strong>
                  <span className="muted">{t('planSetup.chapterTaskCounts', { chapters: faNum(summary.chapters.size), tasks: faNum(summary.tasks) })}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <div className="row spread plan-actions">
        {step > 1
          ? <button type="button" className="btn" disabled={busy} onClick={() => go(step - 1)}>{t('planSetup.previousStep')}</button>
          : <Link to="/plan" className="btn">{t('planSetup.backToPlan')}</Link>}
        {step < 3 && (
          <button type="button" className="btn btn-primary" disabled={step === 1 ? !program : !validDate}
            onClick={() => go(step + 1)}>{t('common.continue')}</button>
        )}
        {step === 4 && (
          <button type="button" className="btn btn-primary" disabled={busy || !preview} onClick={savePlan}>
            {t('planSetup.confirm')}
          </button>
        )}
      </div>
    </div>
  );
}
