import { useId } from 'react';
import { Link } from 'react-router-dom';
import { diagnosticGroupEntries } from '../lib/diagnostic';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { GroupMastery } from '../lib/useStudyStats';
import { SkeletonBar } from './Skeleton';

export default function GroupMasteryChart({ groups, loading = false }: { groups?: readonly GroupMastery[]; loading?: boolean }) {
  const { t } = useI18n();
  const heading = useId();
  const weakest = groups?.filter(({ answered, available }) => answered > 0 && available > 0)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered || b.answered - a.answered)[0];
  return (
    <section className="inset-group group-content study-chart group-mastery" aria-labelledby={heading} aria-busy={loading || undefined}>
      <h2 id={heading}>{t('stats.mastery')}</h2>
      <p className="small muted">{t('stats.masteryDescription')}</p>
      <ul className="study-chart-rows">
        {diagnosticGroupEntries.map(([group]) => {
          const row = groups?.find((item) => item.group === group);
          const accuracy = row?.answered ? row.correct / row.answered : null;
          const coverage = row?.available ? row.covered / row.available : null;
          return (
            <li key={group} className="mastery-row" data-mastery-group={group}>
              <div className="mastery-row-heading">
                <strong>{t(`diagnostic.group.${group}`)}</strong>
                <span className="small muted num-tabular">{row ? t('stats.bookletWeight', { count: faNum(row.weight) }) : '—'}</span>
              </div>
              <svg role="img" aria-label={t('stats.masteryBars', {
                group: t(`diagnostic.group.${group}`), accuracy: accuracy == null ? t('stats.noSample') : faPercent(accuracy),
                coverage: coverage == null ? t('stats.noSample') : faPercent(coverage),
              })} viewBox="0 0 100 8" preserveAspectRatio="none" className="mastery-bars">
                <rect className="chart-track" width="100" height="3" rx="1" />
                <rect className="mastery-accuracy" x={100 - (accuracy ?? 0) * 100} width={(accuracy ?? 0) * 100} height="3" rx="1" />
                <rect className="chart-track" y="5" width="100" height="3" rx="1" />
                <rect className="mastery-coverage" y="5" x={100 - (coverage ?? 0) * 100} width={(coverage ?? 0) * 100} height="3" rx="1" />
              </svg>
              <div className="mastery-values small muted num-tabular" aria-hidden="true">
                <span>{t('stats.masteryAccuracy', { percent: accuracy == null ? '—' : faPercent(accuracy) })}</span>
                <span>{t('stats.masteryCoverage', { count: faNum(row?.covered ?? 0), total: faNum(row?.available ?? 0) })}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {loading ? <SkeletonBar className="skeleton-control chart-action" width="100%" /> : (
        <Link className="btn chart-action" to={weakest ? `/bank?group=${weakest.group}&practice=1` : '/bank?practice=1'}>
          {weakest ? t('stats.practiceGroup', { group: t(`diagnostic.group.${weakest.group}`) }) : t('common.practiceQuestions')}
        </Link>
      )}
    </section>
  );
}
