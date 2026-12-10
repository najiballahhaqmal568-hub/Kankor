import { useId } from 'react';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { analyzeExamPace } from '../lib/examTiming';

import SubjectBadge from './SubjectBadge';

export default function SpeedAccuracy({ pace, available, onReview }: {
  pace: NonNullable<ReturnType<typeof analyzeExamPace>>;
  available: ReadonlySet<string>;
  onReview: (position: number, id: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const seconds = (value: number) => t('timing.seconds', { seconds: faNum(value.toFixed(1).replace('.', '٫')) });

  return (
    <section className="inset-group group-content stack" aria-labelledby={id}>
      <h2 id={id}>{t('timing.title')}</h2>
      <dl className="readiness-breakdown timing-summary num-tabular">
        <div><dt>{t('timing.average')}</dt><dd>{seconds(pace.averageSec)}</dd></div>
        <div><dt>{t('timing.target')}</dt><dd>{seconds(pace.targetSec)}</dd></div>
      </dl>
      <p className="small muted num-tabular">{t('timing.samples', { count: faNum(pace.timedCount) })}</p>
      <ul className="report-topics">
        {pace.subjects.map(({ subject, averageSec, accuracy, badge }) => (
          <li key={subject} className="row spread">
            <span><SubjectBadge subject={subject} variant="inline" /> · <span className="num-tabular">{seconds(averageSec)} · <bdi>{faPercent(accuracy)}</bdi></span></span>
            <span className="chip">{t(`timing.badge.${badge}`)}</span>
          </li>
        ))}
      </ul>
      <div className="stack">
        <h3>{t('timing.slowest')}</h3>
        <ul className="report-topics">
          {pace.slowest.map(({ id, position, seconds: elapsed }) => {
            const label = t('timing.question', { number: faNum(position), time: seconds(elapsed) });
            return (
              <li key={id}>
                {available.has(id) ? (
                  <button type="button" className="quiet-link inset-row" onClick={() => onReview(position, id)}>
                    <span className="num-tabular">{label}</span><span className="row-chevron" aria-hidden="true" />
                  </button>
                ) : <span className="muted num-tabular">{label} · {t('timing.unavailable')}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
