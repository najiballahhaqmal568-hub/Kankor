import { DAILY_TARGETS, type DailyTarget } from '../lib/dailyGoal';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function DailyGoalChoices({ value, onChange }: { value: DailyTarget; onChange: (value: DailyTarget) => void }) {
  const { t } = useI18n();
  return (
    <div className="segmented-control daily-goal-options" role="group" aria-label={t('dailyGoal.title')}>
      {DAILY_TARGETS.map((target) => (
        <button key={target} type="button" aria-pressed={target === value} onClick={() => onChange(target)}
          aria-label={t('dailyGoal.questionsPerDay', { count: faNum(target) })}>
          {faNum(target)}
        </button>
      ))}
    </div>
  );
}
