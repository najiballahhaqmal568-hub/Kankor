import type { ComponentProps, ReactNode } from 'react';
import StudyTrend from '../components/StudyTrend';
import ChromeIcon from '../components/ChromeIcon';
import EmptyState from '../components/EmptyState';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { faDate, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useStudyStats } from '../lib/useStudyStats';
import SubjectAccuracy, { SubjectAccuracySkeleton } from '../components/SubjectAccuracy';
import DailyGoalRing from '../components/DailyGoalRing';
import StudyPriorityMap from '../components/StudyPriorityMap';
import { useDailyTarget } from '../lib/settings';
import Skeleton, { SkeletonBar } from '../components/Skeleton';
import StatsStrip from '../components/StatsStrip';
import ActivityHeatmap from '../components/ActivityHeatmap';
import GroupMasteryChart from '../components/GroupMasteryChart';
import MistakeBreakdownCard from '../components/MistakeBreakdownCard';
import { summarizeDailyGoal } from '../lib/dailyGoal';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { useMistakeReflections } from '../lib/mistakeReflection';
import { studyCoachCopy } from '../lib/studyCoachCopy';
import { combineMistakeReflections } from '../db/mistakeAnswers';

function StatsSection({ name, icon, title, children }: {
  name: string; icon: ComponentProps<typeof ChromeIcon>['name']; title: string; children: ReactNode;
}) {
  return <details className="stats-section" data-stats={name}>
    <summary className="quiet-link inset-row">
      <ChromeIcon name={icon} />
      <span>{title}</span>
      <span aria-hidden="true" className="row-chevron" />
    </summary>
    {children}
  </details>;
}

export default function Stats() {
  const { lang, t } = useI18n();
  const stats = useStudyStats();
  const latest = stats ? stats.latest : stats;
  const now = useLocalStudyDay();
  const legacyReflections = useMistakeReflections();
  const reflections = useLiveQuery(() => combineMistakeReflections(legacyReflections).catch(() => legacyReflections),
    [legacyReflections], legacyReflections);
  const labels = [t('stats.examAnswers'), t('home.accuracy')];
  const dailyTarget = useDailyTarget();
  const streak = summarizeDailyGoal(stats?.activity ?? [], dailyTarget, now);
  const coach = studyCoachCopy({ pace: stats?.pace, taggedMistakes: reflections.length,
    carelessMistakes: reflections.filter(({ cause }) => cause === 'careless' || cause === 'rushed').length,
    streakDays: streak.currentStreakDays, streakStatus: streak.streakStatus, hasStudyHistory: !!stats?.activity.length,
  });

  if (stats === null) return <p className="card" role="alert">{t('report.loadError')}</p>;
  const pending = stats === undefined;
  const last = latest?.[0];
  const remaining = Math.max(0, dailyTarget - streak.todayAnsweredCount);
  const continueToday = coach.key === 'coach.streak' && remaining > 0;
  return (
    <div className="reading-list stack stats-page">
      <header className="stats-heading">
        <h1 className="page-title">{t('home.stats')}</h1>
        <span className="small num-tabular"><ChromeIcon name="calendar" />
          {faDate(now, { day: 'numeric', month: 'long', year: 'numeric' }, lang)}
        </span>
      </header>

      {(pending || !!stats.activity.length) && <StudyTrend now={now} activity={stats?.activity} />}
      <div className="stats-goal inset-group">
        {stats ? <DailyGoalRing progress={streak} /> : (
          <Skeleton className="daily-goal-summary">
            <span className="daily-goal-ring skeleton-ring" aria-hidden="true" />
            <span className="daily-goal-status" aria-hidden="true">
              <SkeletonBar width="7.5rem" shimmer /><SkeletonBar width="5rem" />
            </span>
          </Skeleton>
        )}
      </div>

      {latest?.length === 0 ? (
        <EmptyState title={t('empty.statsTitle')} guidance={t('stats.startFirst')}
          primary={{ label: t('diagnostic.start'), to: '/exam?mode=diagnostic' }}
          secondary={{ label: t('weekly.title'), to: '/exam?mode=weekly' }} />
      ) : (
        <section className="inset-group stats-exams">
          <div className="stats-heading">
            <h2>{t('stats.examResults')}</h2>
            {last && <Link className="stats-last" to={`/report/${last.id}`}>
              {t('stats.last')}<ChromeIcon name="forward" />
            </Link>}
          </div>
          {pending ? <Skeleton><StatsStrip labels={labels} /></Skeleton> :
            <StatsStrip labels={labels} values={[
              faNum(stats.studied), stats.accuracy === undefined ? '—' : faPercent(stats.accuracy),
            ]} />}
        </section>
      )}

      <div className="stats-guidance small">
        <ChromeIcon name="target" />
        {pending ? <SkeletonBar width="80%" /> : continueToday ? (
          <Link to={`/bank?practice=1&count=${remaining}`}>
            {t('stats.finishGoal', { count: faNum(remaining) })}<ChromeIcon name="forward" />
          </Link>
        ) : <span>{t(coach.key, coach.days ? { count: faNum(coach.days) } : undefined)}</span>}
      </div>

      <div className="inset-group stats-sections">
        <StatsSection name="calendar" title={t('stats.calendar')} icon="calendar">
          <ActivityHeatmap activity={stats?.activity} now={now} loading={pending} />
        </StatsSection>
        <StatsSection name="groups" title={t('stats.groups')} icon="target">
          <GroupMasteryChart groups={stats?.groups} loading={pending} />
        </StatsSection>
        <StatsSection name="mistakes" title={t('report.patterns')} icon="answers">
          <MistakeBreakdownCard reflections={reflections} />
        </StatsSection>
        {(pending || !!stats.studied) && <StatsSection name="subjects" title={t('stats.subjects')} icon="book">
          {pending ? <Skeleton><SubjectAccuracySkeleton /></Skeleton> : <SubjectAccuracy rows={stats.subjects} />}
        </StatsSection>}
        {stats?.readiness && <StatsSection name="diagnostic" title={t('diagnostic.title')} icon="target">
          <StudyPriorityMap {...stats.readiness} compact />
        </StatsSection>}
        {!!latest?.length && <StatsSection name="reports" title={t('stats.recent')} icon="answers">
          <div className="quiet-list">
            {latest.map((attempt) => (
              <Link className="quiet-link inset-row" key={attempt.id} to={`/report/${attempt.id}`}>
                <span>
                  <strong>{attempt.blueprint.teacherTitle ?? attempt.blueprint.form?.title ??
                    t(attempt.mode === 'weekly' ? 'weekly.title' : attempt.mode === 'diagnostic' ? 'diagnostic.title'
                      : attempt.mode === 'duel' ? 'duel.reportTitle' : 'report.title')}</strong>
                  <span className="quiet-meta num-tabular">{faDate(attempt.finishedAt, lang)} · {faNum(attempt.score)} / {faNum(attempt.total)}</span>
                </span>
                <span className="row-chevron" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </StatsSection>}
      </div>
      <div className="inset-group">
        <Link to="/stars" className="quiet-link inset-row">{t('stars.title')}<span className="row-chevron" aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
