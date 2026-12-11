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

export default function Stats() {
  const { lang, t } = useI18n();
  const stats = useStudyStats();
  const latest = stats ? stats.latest : stats;
  const now = useLocalStudyDay();
  const legacyReflections = useMistakeReflections();
  const reflections = useLiveQuery(() => combineMistakeReflections(legacyReflections).catch(() => legacyReflections),
    [legacyReflections], legacyReflections);
  const labels = [t('home.studiedTotal'), t('home.accuracy')];
  const dailyTarget = useDailyTarget();
  const streak = summarizeDailyGoal(stats?.activity ?? [], dailyTarget, now);
  const coach = studyCoachCopy({ pace: stats?.pace, taggedMistakes: reflections.length,
    carelessMistakes: reflections.filter(({ cause }) => cause === 'careless' || cause === 'rushed').length,
    streakDays: streak.currentStreakDays, streakStatus: streak.streakStatus, hasStudyHistory: !!stats?.activity.length,
  });

  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('home.stats')}</h1>
      {stats === undefined ? <Skeleton><StatsStrip labels={labels} /></Skeleton> : (
        <StatsStrip labels={labels} values={[
          stats ? faNum(stats.studied) : '—', stats?.accuracy === undefined ? '—' : faPercent(stats.accuracy),
        ]} />
      )}
      {stats ? <DailyGoalRing progress={streak} /> : stats === undefined && (
        <Skeleton className="daily-goal-summary">
          <span className="daily-goal-ring skeleton-ring" aria-hidden="true" />
          <span className="daily-goal-status" aria-hidden="true">
            <SkeletonBar width="7.5rem" shimmer /><SkeletonBar width="5rem" />
          </span>
        </Skeleton>
      )}
      <p className="small muted">{t('stats.examScope')}</p>
      <div className="inset-group group-content study-coach" aria-busy={stats === undefined || undefined}>
        {stats === undefined ? <Skeleton><SkeletonBar width="92%" /><br /><SkeletonBar width="65%" /></Skeleton> : (
          <p className="small num-tabular">{t(coach.key, coach.days ? { count: faNum(coach.days) } : undefined)}</p>
        )}
      </div>
      {latest?.length === 0 && (
        <EmptyState title={t('empty.statsTitle')} guidance={t('stats.startFirst')}
          primary={{ label: t('diagnostic.start'), to: '/exam?mode=diagnostic' }}
          secondary={{ label: t('weekly.title'), to: '/exam?mode=weekly' }} />
      )}
      {stats?.readiness && <StudyPriorityMap {...stats.readiness} compact />}
      <ActivityHeatmap activity={stats?.activity} now={now} loading={stats === undefined} />
      <GroupMasteryChart groups={stats?.groups} loading={stats === undefined} />
      <MistakeBreakdownCard reflections={reflections} />
      {stats === undefined ? <Skeleton><SubjectAccuracySkeleton /></Skeleton>
        : !!stats?.studied && <SubjectAccuracy rows={stats.subjects} />}
      {latest?.length !== 0 && <section className="inset-group">
        <h2 className="inset-row group-heading">{t('stats.recent')}</h2>
        {latest === undefined ? (
          <Skeleton className="quiet-list">
            {[0, 1, 2].map((row) => <div key={row} className="inset-row quiet-link" aria-hidden="true">
              <span><SkeletonBar width="9rem" /><span className="quiet-meta"><SkeletonBar width="5rem" /></span></span>
              <span className="row-chevron" />
            </div>)}
          </Skeleton>
        ) : latest === null ? (
          <p role="alert">{t('report.loadError')}</p>
        ) : (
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
        )}
      </section>}
      <div className="inset-group">
        <Link to="/stars" className="quiet-link inset-row">{t('stars.title')}<span className="row-chevron" aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
