import { useI18n, type TranslationKey } from '../lib/i18n';
import type { computePlanProgress } from '../logic/planner';
import { faNum } from '../lib/format';

type Progress = ReturnType<typeof computePlanProgress>;
const statusCopy: Record<Progress['status'], TranslationKey> = {
  on_track: 'plan.onTrack',
  slightly_behind: 'plan.slightlyBehind',
  needs_replan: 'plan.needsReplan',
};

export default function PlanStatus({ progress }: { progress: Progress }) {
  const { t } = useI18n();
  return (
    <div className="plan-status">
      <p className={`chip plan-status-badge ${progress.status}`}>{t(statusCopy[progress.status])}</p>
      {progress.inactiveDays >= 2 && (
        <p className="small muted">
          {t('plan.inactive', { days: faNum(progress.inactiveDays) })}
        </p>
      )}
    </div>
  );
}
