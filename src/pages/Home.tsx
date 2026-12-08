import { useI18n } from '../lib/i18n';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import GoalCard from '../components/GoalCard';
import PlanStatus from '../components/PlanStatus';
import { useActivePlan } from '../lib/useActivePlan';
import { getDueCount } from '../db/reviewQueue';
import { getActiveExam } from '../db/examSession';
import { getTotalQuestionCount } from '../db/questionQueries';
import type { Attempt } from '../data/schema';
import { faNum, faPercent } from '../lib/format';

export default function Home() {
  const { t } = useI18n();
  const due = useLiveQuery(() => getDueCount().catch(() => 0), [], 0);
  const total = useLiveQuery(() => getTotalQuestionCount().catch(() => null), []);
  const [lastAttempt, setLastAttempt] = useState<Attempt | null>(null);
  const [attemptCount, setAttemptCount] = useState(0);
  const [hasActive, setHasActive] = useState(false);
  const planner = useActivePlan(new Date().toISOString().slice(0, 10));
  const doneToday = planner?.state === 'ready'
    ? planner.todayTasks.filter(({ status }) => status === 'done').length
    : 0;

  useEffect(() => {
    (async () => {
      setLastAttempt((await db.attempts.orderBy('finishedAt').last()) ?? null);
      setAttemptCount(await db.attempts.count());
      setHasActive(!!(await getActiveExam()));
    })();
  }, []);

  return (
    <div className="stack">
      <section className="card">
        <h1 className="page-title">{t('home.welcome')}</h1>
        <p className="muted">
          {t('home.summary')}
        </p>
        <div className="row">
          {hasActive ? (
            <Link to="/exam/run" className="btn btn-primary btn-lg">{t('home.resumeExam')}</Link>
          ) : (
            <Link to="/exam" className="btn btn-primary btn-lg">{t('common.startExam')}</Link>
          )}
          <Link to="/bank" className="btn btn-lg">{t('common.practiceQuestions')}</Link>
        </div>
      </section>

      {planner?.state === 'ready' && (
        <section className="stack" aria-label={t('home.todayPlan')}>
          <GoalCard compact programId={planner.commitment.targetProgramId} />
          <div className="card home-plan-summary">
            <p><strong>{t('home.todayCompleted', { done: faNum(doneToday), total: faNum(planner.todayTasks.length) })}</strong></p>
            {(planner.progress.status !== 'on_track' || planner.progress.inactiveDays >= 2) && (
              <PlanStatus progress={planner.progress} />
            )}
            <Link to="/plan" className="btn btn-primary">{t('home.openTodayPlan')}</Link>
          </div>
        </section>
      )}
      {planner?.state === 'empty' && (
        <section className="card row spread">
          <h2 className="home-plan-title">{t('home.createPlan')}</h2>
          <Link to="/plan/setup" className="btn">{t('home.startPlanning')}</Link>
        </section>
      )}
      {planner?.state === 'error' && (
        <div className="row spread">
          <p className="small muted" role="status">{t('common.planReadError')}</p>
          <Link to="/plan" className="btn">{t('app.plan')}</Link>
        </div>
      )}

      <div className="stat-tiles">
        <Link to="/review" className="stat-tile" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="stat-value" style={{ color: due > 0 ? 'var(--accent-ink)' : 'var(--text)' }}>
            {faNum(due)}
          </div>
          <div className="stat-label">{t('home.readyCards')}</div>
        </Link>
        <div className="stat-tile">
          <div className="stat-value">{faNum(attemptCount)}</div>
          <div className="stat-label">{t('home.examsTaken')}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{typeof total === 'number' ? faNum(total) : '—'}</div>
          <div className="stat-label">{t('home.bankQuestions')}</div>
        </div>
      </div>

      {due > 0 && (
        <Link to="/review" className="card select-card" style={{ display: 'block' }}>
          <div className="row spread">
            <span>{t('home.cardsDue', { count: faNum(due) })}</span>
            <span className="chip active">{t('home.reviewNow')}</span>
          </div>
        </Link>
      )}

      {lastAttempt && (
        <div className="card">
          <h3>{t('home.lastReport')}</h3>
          <div className="row spread">
            <span className="muted">
              {t('home.score', { score: faNum(lastAttempt.score), total: faNum(lastAttempt.total) })} ·{' '}
              {faPercent(lastAttempt.total ? lastAttempt.score / lastAttempt.total : 0)}
            </span>
            <Link to={`/report/${lastAttempt.id}`} className="btn">{t('home.viewReport')}</Link>
          </div>
        </div>
      )}

      <Link to="/stars" className="card select-card row spread stars-entry">
        <h2>{t('stars.title')}</h2>
        <span className="small muted">{t('stars.homeLink')} <span aria-hidden="true">←</span></span>
      </Link>
    </div>
  );
}
