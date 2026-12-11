import { useId } from 'react';
import { Link } from 'react-router-dom';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { rankMistakeCauses, type StudyMistakeReflection } from '../lib/mistakeReflection';

export default function MistakeBreakdownCard({ reflections }: { reflections: readonly StudyMistakeReflection[] }) {
  const { t } = useI18n();
  const heading = useId();
  const description = useId();
  const ranked = rankMistakeCauses(reflections);
  const top = ranked[0];
  let right = 100;
  return (
    <section className="inset-group group-content study-chart mistake-breakdown" aria-labelledby={heading}>
      <h2 id={heading}>{t('mistake.breakdown')}</h2>
      {top ? <>
        <p className="small muted num-tabular">{t('mistake.taggedCount', { count: faNum(reflections.length) })}</p>
        <svg role="img" aria-labelledby={`${heading} ${description}`} viewBox="0 0 100 8" preserveAspectRatio="none" className="mistake-chart-bar">
          <desc id={description}>{ranked.map(({ cause, ratio }) => `${t(`mistake.cause.${cause}`)} ${faPercent(ratio)}`).join('، ')}</desc>
          {ranked.map(({ cause, ratio }) => {
            const width = ratio * 100;
            right -= width;
            return <rect key={cause} data-cause={cause} className="cause-fill" x={Math.max(0, right)} width={width} height="8" />;
          })}
        </svg>
        <ol className="study-chart-rows mistake-ranking">
          {ranked.map(({ cause, count, ratio }) => <li key={cause} data-cause={cause}>
            <i className="cause-fill" aria-hidden="true" /><span>{t(`mistake.cause.${cause}`)}</span>
            <bdi className="num-tabular" aria-label={t('mistake.causeShare', { count: faNum(count), percent: faPercent(ratio) })}>{faPercent(ratio)}</bdi>
          </li>)}
        </ol>
        <p className="mistake-insight small muted">{t('mistake.topCause', { cause: t(`mistake.cause.${top.cause}`) })}</p>
        <Link className="btn chart-action" to={`/bank?scope=recentMistakes&cause=${top.cause}&practice=1`}>
          {t('mistake.practiceCause')}
        </Link>
      </> : <p className="small muted">{t('mistake.breakdownEmpty')}</p>}
    </section>
  );
}
