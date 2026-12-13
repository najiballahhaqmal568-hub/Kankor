import Campus from '../components/Campus';
import PlanWeek from '../components/PlanWeek';
import ChromeIcon from '../components/ChromeIcon';
import ContextNavigation from '../components/ContextNavigation';
import EmptyState from '../components/EmptyState';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import CourseRevisionPanel from '../components/CourseRevisionPanel';
import GoalCard from '../components/GoalCard';
import PlanStatus from '../components/PlanStatus';
import PlanTaskCard from '../components/PlanTaskCard';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { PlanTask, ReplanSummary } from '../data/plannerSchema';
import { db } from '../db/db';
import { getQuestionCountsBySubject } from '../db/questionQueries';
import { activateFinalMonthPlan, applyReplan, ReplanPreviewChangedError, togglePlanTaskDone } from '../db/planner';
import { faDate, faNum, faPercent } from '../lib/format';
import { localizePlanReason, localizePlanTaskTitle } from '../lib/planCopy';
import { localStudyDate } from '../lib/dailyGoal';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { useActivePlan } from '../lib/useActivePlan';
import { generateFinalMonthTasks, getFinalMonthProgress, isFirstCurriculumPassComplete } from '../logic/finalMonth';
import { getTimeBand, replanTasks, shiftDate } from '../logic/planner';

type ActivePlan = Extract<ReturnType<typeof useActivePlan>, { state: 'ready' }>;
const daysPerPage = 7;

function displayDate(dateIso: string, withWeekday = true) {
  return faDate(Date.parse(dateIso), { weekday: withWeekday ? 'long' : undefined, month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function groupDays(tasks: readonly PlanTask[]) {
  const days = new Map<string, PlanTask[]>();
  for (const task of tasks) {
    const group = days.get(task.dateIso);
    if (group) group.push(task);
    else days.set(task.dateIso, [task]);
  }
  return [...days];
}

function ReplanPreview({ summary }: { summary: ReplanSummary }) {
  const { lang, t, subjectLabel } = useI18n();
  return (
    <>
      <dl className="plan-replan-counts">
        <div><dt>{t('plan.moved')}</dt><dd>{faNum(summary.movedCount)}</dd></div>
        <div><dt>{t('plan.kept')}</dt><dd>{faNum(summary.keptCount)}</dd></div>
        <div><dt>{t('plan.dropped')}</dt><dd>{faNum(summary.droppedCount)}</dd></div>
      </dl>
      {summary.droppedTopics.length > 0 && (
        <ul className="plan-replan-details">
          {summary.droppedTopics.map(({ subject, title, reason }, index) => (
            <li key={index}><strong>{subject === 'mixed' ? t('plan.mixedSubjects') : subjectLabel(subject)} · {localizePlanTaskTitle(title, lang)}</strong><p className="small muted">{localizePlanReason(reason, lang)}</p></li>
          ))}
        </ul>
      )}
    </>
  );
}

function PlanDashboard({ planner, todayIso }: { planner: ActivePlan; todayIso: string }) {
  const { lang, t } = useI18n();
  const { commitment, tasks, todayTasks, progress } = planner;
  const [params] = useSearchParams();
  const selectedTask = params.get('task');
  const [range, setRange] = useState('today');
  const [showHistory, setShowHistory] = useState(false);
  const [visibleDays, setVisibleDays] = useState(daysPerPage);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<TranslationKey>();
  const [success, setSuccess] = useState<ReplanSummary>();
  const [finalMonthFeedback, setFinalMonthFeedback] = useState<{ wasActive: boolean; addedCount: number } | { error: true }>();
  const locks = useRef(new Set<string>());
  const planUpdateLock = useRef(false);

  const questionCounts = useLiveQuery(() => getQuestionCountsBySubject().catch(() => null), []);
  const attempts = useLiveQuery(() => db.attempts.where('mode').equals('full').toArray().catch(() => null), []);
  const time = getTimeBand(todayIso, commitment.examDateIso);
  const inFinalMonth = time.band === 'final_month' && time.daysRemaining > 0;
  const finalMonth = getFinalMonthProgress(tasks, commitment.examDateIso, todayIso);
  const recommendation = useMemo(() => inFinalMonth && attempts
    ? generateFinalMonthTasks(commitment, attempts, ALL_CURRICULUM_NODES, todayIso, tasks)
    : undefined, [attempts, commitment, inFinalMonth, tasks, todayIso]);
  const firstMockReady = time.band !== 'final_month' && attempts?.length === 0 &&
    isFirstCurriculumPassComplete(tasks) &&
    !tasks.some(({ activity, status }) => activity === 'simulation' && status === 'done');
  const scheduled = tasks.filter(({ status }) => status === 'pending' || status === 'done');
  const weekStart = shiftDate(todayIso, -((new Date(todayIso).getUTCDay() + 1) % 7));
  const weekEnd = shiftDate(weekStart, 7);
  const weekTasks = scheduled.filter(({ dateIso }) => dateIso >= weekStart && dateIso < weekEnd);
  // A specific day stays selected within this week. Reset to today when the week changes.
  const tab = range === 'calendar' || range === 'week' || (range !== todayIso && range >= weekStart && range < weekEnd) ? range : 'today';
  const day = tab === 'today' ? todayIso : tab === 'calendar' || tab === 'week' ? undefined : tab;
  const calendar = tab === 'calendar' ? groupDays(scheduled.filter(({ dateIso }) => dateIso >= todayIso)) : [];
  const taskGroups = tab === 'today' ? groupDays(todayTasks)
    : tab === 'week' ? groupDays(weekTasks)
    : day ? groupDays(weekTasks.filter(task => task.dateIso === day)) : calendar.slice(0, visibleDays);
  function completed(rows: readonly PlanTask[]) {
    return t('plan.dayCount', {
      done: faNum(rows.filter(task => task.status === 'done').length), total: faNum(rows.length),
    });
  }
  const history = showHistory && tab === 'calendar'
    ? groupDays(tasks.filter(({ status }) => status === 'rescheduled' || status === 'dropped'))
    : [];
  const preview = useMemo(
    () => previewOpen ? replanTasks(commitment, tasks, todayIso).summary : undefined,
    [commitment, tasks, todayIso, previewOpen],
  );

  async function toggle(id: string) {
    if (planUpdateLock.current || locks.current.has(id)) return;
    locks.current.add(id);
    setPendingIds(new Set(locks.current));
    setError(undefined);
    try {
      await togglePlanTaskDone(id);
    } catch {
      setError('plan.saveTaskError');
    } finally {
      locks.current.delete(id);
      setPendingIds(new Set(locks.current));
    }
  }

  async function confirmReplan() {
    if (!preview || planUpdateLock.current || locks.current.size) return;
    planUpdateLock.current = true;
    setApplying(true);
    setError(undefined);
    setSuccess(undefined);
    try {
      const summary = await applyReplan(commitment.id, todayIso, preview);
      setPreviewOpen(false);
      setSuccess(summary);
    } catch (issue) {
      setError(issue instanceof ReplanPreviewChangedError ? 'plan.previewChanged' : 'plan.replanError');
    } finally {
      planUpdateLock.current = false;
      setApplying(false);
    }
  }

  async function activateFinalMonth() {
    if (!attempts || planUpdateLock.current || locks.current.size) return;
    const wasActive = finalMonth.active;
    planUpdateLock.current = true;
    setApplying(true);
    setFinalMonthFeedback(undefined);
    try {
      const { addedCount } = await activateFinalMonthPlan(commitment.id, attempts, ALL_CURRICULUM_NODES, todayIso);
      setPreviewOpen(false);
      setFinalMonthFeedback({ wasActive, addedCount });
    } catch {
      setFinalMonthFeedback({ error: true });
    } finally {
      planUpdateLock.current = false;
      setApplying(false);
    }
  }

  return (
    <>
      <GoalCard programId={commitment.targetProgramId} />
      <section className="plan-agenda" aria-label={t('plan.tasks')}>
        {tab !== 'calendar' && <PlanWeek start={weekStart} today={todayIso} selected={day}
          tasks={weekTasks} onSelect={iso => setRange(iso === todayIso ? 'today' : iso)} />}
        <div className="row spread plan-range">
          <label>
            <ChromeIcon name="calendar" />
            <select aria-label={t('plan.range')} value={tab} onChange={event => setRange(event.target.value)}>
              {day && tab !== 'today' && <option value={day}>{displayDate(day)}</option>}
              <option value="today">{t('plan.today')} · {displayDate(todayIso, false)}</option>
              <option value="week">{t('plan.week')}</option>
              <option value="calendar">{t('plan.calendar')}</option>
            </select>
          </label>
          {day && taskGroups.length > 0 && <span className="small num-tabular" role="status">
            {completed(taskGroups[0][1])}
          </span>}
        </div>
        {error && <p role="alert" className="plan-error">{t(error)}</p>}
        {taskGroups.length ? taskGroups.map(([dateIso, rows]) => (
          <section className="plan-day" key={dateIso}>
            {day ? <h3 className="sr-only">{dateIso === todayIso ? t('plan.todayLessons') : displayDate(dateIso)}</h3> :
              <div className="row spread plan-day-heading">
                <h3><time dateTime={dateIso}>{displayDate(dateIso)}</time></h3>
                <span className="small num-tabular">{completed(rows)}</span>
              </div>}
            <ul className="plan-task-list">
              {rows.map((task) => (
                <PlanTaskCard key={task.id} task={task} focused={tab === 'today' && task.id === selectedTask}
                  subjectQuestionCount={questionCounts?.[task.subject]} busy={applying || pendingIds.has(task.id)} onToggle={toggle} />
              ))}
            </ul>
          </section>
        )) : <p className="muted">{t(tab === 'today' ? 'plan.noTasksToday' : day ? 'plan.free' : 'plan.noTasksInRange')}</p>}
        {tab === 'calendar' && (
          <div className="plan-history stack">
            {visibleDays < calendar.length && (
              <button type="button" className="btn" onClick={() => setVisibleDays((count) => count + daysPerPage)}>
                {t('plan.laterDays')}
              </button>
            )}
            <label className="plan-task-check">
              <input type="checkbox" checked={showHistory} onChange={(event) => setShowHistory(event.target.checked)} />
              {t('plan.showTaskHistory')}
            </label>
            {showHistory && (history.length ? history.map(([dateIso, rows]) => (
              <section className="plan-day" key={dateIso}>
                <h3><time dateTime={dateIso}>{displayDate(dateIso)}</time></h3>
                <ul className="plan-task-list">
                  {rows.map((task) => <PlanTaskCard key={task.id} task={task} onToggle={toggle} />)}
                </ul>
              </section>
            )) : <p className="muted">{t('plan.noTaskHistory')}</p>)}
          </div>
        )}
      </section>

      {inFinalMonth && (
        <section className="inset-group group-content stack plan-final-month" aria-labelledby="final-month-heading">
          <h2 id="final-month-heading">{t('plan.finalMonthHeading', { days: faNum(30) })}</h2>
          {recommendation && (
            <>
              <p><strong>{t('plan.recommendedCycles', { count: faNum(recommendation.targetRounds) })}</strong></p>
              <p>{localizePlanReason(recommendation.reasonDari, lang)}</p>
              <p>
                {t(finalMonth.active ? 'plan.cyclesCompletedInPlan' : 'plan.cyclesCompleted', {
                  done: faNum(finalMonth.completedRounds),
                  total: faNum(finalMonth.active ? finalMonth.scheduledRounds : recommendation.targetRounds),
                })}
              </p>
            </>
          )}
          {attempts === undefined && <p className="muted" role="status">{t('plan.reportsLoading')}</p>}
          {attempts === null && <p className="plan-error" role="alert">{t('plan.reportsReadError')}</p>}
          <p className="small muted">{t('plan.calmFinalDay')}</p>
          <Link className="btn" to="/survival">{t('survival.entry')}</Link>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={!recommendation || applying || pendingIds.size > 0}
              onClick={activateFinalMonth}>
              {finalMonth.active ? t('plan.updateCycles') : t('plan.activateCycles', { days: faNum(30) })}
            </button>
          </div>
          {finalMonthFeedback && (
            'error' in finalMonthFeedback ? (
              <p role="alert" className="plan-error">{t('plan.saveCyclesError')}</p>
            ) : (
              <p role="status">
                {t(finalMonthFeedback.wasActive ? 'plan.cyclesUpdated' : 'plan.cyclesActivated')}{' '}
                {t('plan.cyclesAdded', { count: faNum(finalMonthFeedback.addedCount) })}
              </p>
            )
          )}
        </section>
      )}
      {firstMockReady && (
        <section className="inset-group group-content stack">
          <p>{t('plan.firstMock')}</p>
          <div className="row"><Link className="btn" to="/exam">{t('plan.goToFirstMock')}</Link></div>
        </section>
      )}
      <details className="inset-group plan-more">
        <summary className="quiet-link inset-row">
          <ChromeIcon name="target" /><span>{t(progress.status === 'needs_replan' ? 'plan.replan' : 'plan.progressRegion')}</span>
          <strong className="num-tabular">{faPercent(progress.percentComplete / 100)}</strong>
          <span className="row-chevron" aria-hidden="true" />
        </summary>
        <div className="group-content stack">
          <div className="plan-progress-bars">
            <label>
              <span className="row spread"><span>{t('plan.progress')}</span><strong>{faPercent(progress.percentComplete / 100)}</strong></span>
              <progress value={progress.percentComplete} max={100} aria-label={t('plan.progress')} />
            </label>
            <label>
              <span className="row spread"><span>{t('plan.timeElapsed')}</span><strong>{faPercent(progress.percentTimeElapsed / 100)}</strong></span>
              <progress value={progress.percentTimeElapsed} max={100} aria-label={t('plan.timeElapsed')} />
            </label>
          </div>
          <PlanStatus progress={progress} />
          <div className="row">
            <button type="button" className={`btn${progress.status === 'needs_replan' ? ' btn-primary' : ''}`}
              disabled={applying} aria-expanded={previewOpen} onClick={() => {
                setPreviewOpen(true);
                setSuccess(undefined);
              }}>
              {t('plan.replan')}
            </button>
          </div>
          {preview && (
            <div className="plan-replan-preview stack">
              <h3>{t('plan.replanPreview')}</h3>
              <ReplanPreview summary={preview} />
              <p className="small muted">{t('plan.replanHistory')}</p>
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={applying || pendingIds.size > 0}
                  onClick={confirmReplan}>{t('plan.applyReplan')}</button>
                <button type="button" className="btn" disabled={applying} onClick={() => setPreviewOpen(false)}>{t('common.cancel')}</button>
              </div>
            </div>
          )}
          {success && <p role="status">
            {t('plan.replanned', { moved: faNum(success.movedCount), dropped: faNum(success.droppedCount) })}
          </p>}
        </div>
      </details>

      {commitment.studyMode === 'course' && !(inFinalMonth && finalMonth.active) && (
        <CourseRevisionPanel commitmentId={commitment.id} todayIso={todayIso} disabled={applying} />
      )}
    </>
  );
}

export default function Plan() {
  const { t } = useI18n();
  const todayIso = localStudyDate(useLocalStudyDay());
  const planner = useActivePlan(todayIso);

  return (
    <div className="reading-list stack plan-page">
      <header className="plan-heading row spread">
        <h1 className="page-title">{t('plan.title')}</h1>
        {planner?.state === 'ready' && <Link to="/plan/setup">{t('goal.change')}</Link>}
      </header>
      <ContextNavigation section="plan" current="/plan" />
      {!planner ? <p className="muted" role="status">{t('common.planLoading')}</p>
        : planner.state === 'error' ? <p className="card" role="alert">{t('common.planReadError')}</p>
          : planner.state === 'ready' ? (
        <PlanDashboard key={planner.commitment.id} planner={planner} todayIso={todayIso} />
      ) : (
        <EmptyState className="plan-welcome" illustration={<Campus />} title={t('plan.personalPlan')} guidance={t('empty.planGuidance')}
          primary={{ to: '/plan/setup', label: t('plan.startPersonalPlan') }}
          secondary={{ to: '/bank?practice=1', label: t('home.startStudying') }} />
      )}
    </div>
  );
}
