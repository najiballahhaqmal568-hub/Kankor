import { Link } from 'react-router-dom';
import type { DailyGoalProgress } from '../lib/dailyGoal';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function DailyGoalRing({ progress, compact = false }: { progress: DailyGoalProgress; compact?: boolean }) {
  const { t } = useI18n();
  const { todayAnsweredCount, dailyTarget, progressRatio, goalMet, currentStreakDays, streakStatus } = progress;
  return (
    <div className={compact ? "daily-goal-summary daily-goal-compact" : "daily-goal-summary"}>
      <div className="daily-goal-ring" role="progressbar" aria-label={t('dailyGoal.title')}
        aria-valuemin={0} aria-valuemax={dailyTarget} aria-valuenow={Math.min(todayAnsweredCount, dailyTarget)}
        aria-valuetext={t('dailyGoal.progress', { count: faNum(todayAnsweredCount), target: faNum(dailyTarget) })}>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle className="daily-goal-track" cx="32" cy="32" r="28" />
          <circle className="daily-goal-fill" cx="32" cy="32" r="28" pathLength="100"
            strokeDasharray="100" strokeDashoffset={100 * (1 - progressRatio)} transform="rotate(-90 32 32)" />
        </svg>
        <bdi className="num-tabular">{faNum(todayAnsweredCount)}/{faNum(dailyTarget)}</bdi>
      </div>
      {!compact && <div className="daily-goal-status">
        <Link className="daily-goal-link" to="/settings#daily-goal">{t('dailyGoal.title')}</Link>
        {goalMet && <span className="small">{t('dailyGoal.met')}</span>}
        <span className="chip daily-streak num-tabular">
          {t(streakStatus === 'active' ? 'dailyGoal.streak' : streakStatus === 'at-risk' ? 'dailyGoal.atRisk' : 'dailyGoal.firstDay', {
            count: faNum(currentStreakDays),
          })}
        </span>
      </div>}
    </div>
  );
}
