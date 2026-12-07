import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CourseRevisionPanel from '../components/CourseRevisionPanel';
import GoalCard from '../components/GoalCard';
import PlanStatus from '../components/PlanStatus';
import PlanTaskCard from '../components/PlanTaskCard';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { PlanTask, ReplanSummary } from '../data/plannerSchema';
import { db } from '../db/db';
import { activateFinalMonthPlan, applyReplan, ReplanPreviewChangedError, togglePlanTaskDone } from '../db/planner';
import { faDate, faNum, faPercent } from '../lib/format';
import { useActivePlan } from '../lib/useActivePlan';
import { generateFinalMonthTasks, getFinalMonthProgress, isFirstCurriculumPassComplete } from '../logic/finalMonth';
import { getTimeBand, replanTasks, shiftDate } from '../logic/planner';

type ActivePlan = Extract<ReturnType<typeof useActivePlan>, { state: 'ready' }>;
const tabs = [
  { id: 'today', label: 'امروز' },
  { id: 'week', label: 'این هفته' },
  { id: 'calendar', label: 'تقویم و تاریخچه' },
] as const;
const daysPerPage = 7;

function displayDate(dateIso: string) {
  return faDate(Date.parse(dateIso), { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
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
  return (
    <>
      <dl className="plan-replan-counts">
        <div><dt>منتقل‌شده</dt><dd>{faNum(summary.movedCount)}</dd></div>
        <div><dt>حفظ‌شده</dt><dd>{faNum(summary.keptCount)}</dd></div>
        <div><dt>برداشته‌شده از برنامه</dt><dd>{faNum(summary.droppedCount)}</dd></div>
      </dl>
      {summary.droppedTopics.length > 0 && (
        <ul className="plan-replan-details">
          {summary.droppedTopics.map(({ subject, title, reason }, index) => (
            <li key={index}><strong>{subject === 'mixed' ? 'مضامین ترکیبی' : subject} · {title}</strong><p className="small muted">{reason}</p></li>
          ))}
        </ul>
      )}
    </>
  );
}

function PlanDashboard({ planner, todayIso }: { planner: ActivePlan; todayIso: string }) {
  const navigate = useNavigate();
  const { commitment, tasks, todayTasks, progress } = planner;
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('today');
  const [showHistory, setShowHistory] = useState(false);
  const [visibleDays, setVisibleDays] = useState(daysPerPage);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [finalMonthFeedback, setFinalMonthFeedback] = useState<{ message: string; error?: boolean }>();
  const locks = useRef(new Set<string>());
  const planUpdateLock = useRef(false);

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
  const calendar = tab === 'calendar' ? groupDays(scheduled.filter(({ dateIso }) => dateIso >= todayIso)) : [];
  const taskGroups = tab === 'today' ? groupDays(todayTasks)
    : tab === 'week' ? groupDays(scheduled.filter(({ dateIso }) => dateIso >= weekStart && dateIso < weekEnd))
    : calendar.slice(0, visibleDays);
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
    setError('');
    try {
      await togglePlanTaskDone(id);
    } catch {
      setError('ذخیرهٔ وضعیت وظیفه ممکن نشد. دوباره تلاش کن.');
    } finally {
      locks.current.delete(id);
      setPendingIds(new Set(locks.current));
    }
  }

  async function confirmReplan() {
    if (!preview || planUpdateLock.current || locks.current.size) return;
    planUpdateLock.current = true;
    setApplying(true);
    setError('');
    setSuccess('');
    try {
      const summary = await applyReplan(commitment.id, todayIso, preview);
      setPreviewOpen(false);
      setSuccess(`برنامه دوباره تنظیم شد. ${faNum(summary.movedCount)} وظیفه منتقل و ${faNum(summary.droppedCount)} وظیفه از برنامه برداشته شد. جزئیات در تاریخچه است.`);
    } catch (issue) {
      setError(issue instanceof ReplanPreviewChangedError ? issue.message : 'تنظیم مجدد برنامه ممکن نشد. دوباره تلاش کن.');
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
      setFinalMonthFeedback({
        message: `${wasActive ? 'چرخه‌ها به‌روز شدند.' : 'چرخه‌های دورهٔ نهایی فعال شدند.'} ${faNum(addedCount)} وظیفه افزوده شد. تغییرات در تاریخچهٔ برنامه دیده می‌شوند.`,
      });
    } catch {
      setFinalMonthFeedback({ message: 'ذخیرهٔ چرخه‌های دورهٔ نهایی ممکن نشد. دوباره تلاش کن.', error: true });
    } finally {
      planUpdateLock.current = false;
      setApplying(false);
    }
  }

  return (
    <>
      <GoalCard compact programId={commitment.targetProgramId} onChangeGoal={() => navigate('/plan/setup')} />
      {inFinalMonth && (
        <section className="card stack plan-final-month" aria-labelledby="final-month-heading">
          <h2 id="final-month-heading">حالت {faNum(30)} روز آخر</h2>
          {recommendation && (
            <>
              <p><strong>پیشنهاد امروز · {faNum(recommendation.targetRounds)} دور شبیه‌ساز</strong></p>
              <p>{recommendation.reasonDari}</p>
              <p>
                {faNum(finalMonth.completedRounds)} از {faNum(finalMonth.active ? finalMonth.scheduledRounds : recommendation.targetRounds)} دور انجام شده
                {finalMonth.active && ' در برنامهٔ فعلی'}
              </p>
            </>
          )}
          {attempts === undefined && <p className="muted" role="status">کارنامه‌ها در حال بارگذاری‌اند…</p>}
          {attempts === null && <p className="plan-error" role="alert">خواندن کارنامه‌ها ممکن نشد.</p>}
          <p className="small muted">روز پیش از کانکور فقط برای مرور آرام فرمول‌ها، نکات کلیدی و فلش‌کارت‌هاست.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={!recommendation || applying || pendingIds.size > 0}
              onClick={activateFinalMonth}>
              {finalMonth.active ? 'به‌روزرسانی چرخه‌ها بر اساس آخرین کارنامه‌ها' : `فعال‌سازی چرخه‌های ${faNum(30)} روز آخر`}
            </button>
          </div>
          {finalMonthFeedback && (
            <p role={finalMonthFeedback.error ? 'alert' : 'status'} className={finalMonthFeedback.error ? 'plan-error' : undefined}>
              {finalMonthFeedback.message}
            </p>
          )}
        </section>
      )}
      {firstMockReady && (
        <section className="card stack">
          <p>بیشتر کارهای دور اول نصاب را انجام داده‌ای. اگر آماده‌ای، یک آزمون کامل بده تا بدانی کدام مضمون‌ها ارزش مرور بیشتر دارند.</p>
          <div className="row"><Link className="btn" to="/exam">رفتن به اولین آزمون کامل</Link></div>
        </section>
      )}
      <section className="card stack" aria-label="پیشرفت و وضعیت برنامه">
        <h2>پیشرفت برنامه</h2>
        <div className="plan-progress-bars">
          <label>
            <span className="row spread"><span>پیشرفت برنامه</span><strong>{faPercent(progress.percentComplete / 100)}</strong></span>
            <progress value={progress.percentComplete} max={100} aria-label="پیشرفت برنامه" />
          </label>
          <label>
            <span className="row spread"><span>زمان گذشته</span><strong>{faPercent(progress.percentTimeElapsed / 100)}</strong></span>
            <progress value={progress.percentTimeElapsed} max={100} aria-label="زمان گذشته" />
          </label>
        </div>
        <PlanStatus progress={progress} />
        <div className="row">
          <button type="button" className={`btn${progress.status === 'needs_replan' ? ' btn-primary' : ''}`}
            disabled={applying} aria-expanded={previewOpen} onClick={() => {
              setPreviewOpen(true);
              setSuccess('');
            }}>
            تنظیم مجدد برنامه
          </button>
        </div>
        {preview && (
          <div className="plan-replan-preview stack">
            <h3>پیش‌نمایش تنظیم مجدد</h3>
            <ReplanPreview summary={preview} />
            <p className="small muted">وظیفه‌های منتقل‌شده و برداشته‌شده با دلیل در تاریخچه می‌مانند.</p>
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={applying || pendingIds.size > 0}
                onClick={confirmReplan}>اعمال تنظیم مجدد</button>
              <button type="button" className="btn" disabled={applying} onClick={() => setPreviewOpen(false)}>انصراف</button>
            </div>
          </div>
        )}
        {success && <p role="status">{success}</p>}
        {error && <p role="alert" className="plan-error">{error}</p>}
      </section>

      <section className="card stack" aria-label="وظیفه‌های برنامه">
        <div className="filter-group" role="group" aria-label="بازهٔ برنامه">
          {tabs.map(({ id, label }) => (
            <button type="button" key={id} className={`chip chip-btn${tab === id ? ' active' : ''}`}
              aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        {taskGroups.length ? taskGroups.map(([dateIso, rows]) => (
          <section className="plan-day" key={dateIso}>
            <h3><time dateTime={dateIso}>{displayDate(dateIso)}</time></h3>
            <ul className="plan-task-list">
              {rows.map((task) => (
                <PlanTaskCard key={task.id} task={task} busy={applying || pendingIds.has(task.id)} onToggle={toggle} />
              ))}
            </ul>
          </section>
        )) : <p className="muted">{tab === 'today' ? 'برای امروز وظیفه‌ای در برنامه نیست.' : 'در این بازه وظیفه‌ای در برنامه نیست.'}</p>}
        {tab === 'calendar' && (
          <div className="plan-history stack">
            {visibleDays < calendar.length && (
              <button type="button" className="btn" onClick={() => setVisibleDays((count) => count + daysPerPage)}>
                روزهای بعد
              </button>
            )}
            <label className="plan-task-check">
              <input type="checkbox" checked={showHistory} onChange={(event) => setShowHistory(event.target.checked)} />
              نمایش وظیفه‌های منتقل‌شده و برداشته‌شده
            </label>
            {showHistory && (history.length ? history.map(([dateIso, rows]) => (
              <section className="plan-day" key={dateIso}>
                <h3><time dateTime={dateIso}>{displayDate(dateIso)}</time></h3>
                <ul className="plan-task-list">
                  {rows.map((task) => <PlanTaskCard key={task.id} task={task} onToggle={toggle} />)}
                </ul>
              </section>
            )) : <p className="muted">هنوز وظیفه‌ای منتقل یا از برنامه برداشته نشده است.</p>)}
          </div>
        )}
      </section>

      {commitment.studyMode === 'course' && !(inFinalMonth && finalMonth.active) && (
        <CourseRevisionPanel commitmentId={commitment.id} todayIso={todayIso} disabled={applying} />
      )}
    </>
  );
}

export default function Plan() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const planner = useActivePlan(todayIso);

  if (!planner) return <p className="muted" role="status">برنامه در حال بارگذاری است…</p>;
  if (planner.state === 'error') return <p className="card" role="alert">خواندن برنامهٔ مطالعه ممکن نشد.</p>;

  return (
    <div className="stack">
      <h1 className="page-title">برنامهٔ مطالعه</h1>
      {planner.state === 'ready' ? (
        <PlanDashboard key={planner.commitment.id} planner={planner} todayIso={todayIso} />
      ) : (
        <section className="card stack">
          <h2>برنامهٔ شخصی کانکور</h2>
          <p>رشته و پوهنتون دلخواهت را انتخاب کن. بر اساس وقت و شیوهٔ مطالعه‌ات، برنامهٔ روزانهٔ آفلاین بساز.</p>
          <Link to="/plan/setup" className="btn btn-primary">شروع برنامه‌ریزی شخصی</Link>
        </section>
      )}
    </div>
  );
}
