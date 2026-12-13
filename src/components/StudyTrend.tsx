import { useId, useState } from 'react';
import type { StudyDay } from '../lib/dailyGoal';
import { faDate, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { DAYS_PER_WEEK, WEEK_COUNT, studyTrend, type StudyPeriod } from '../lib/studyTrend';
import { SkeletonBar } from './Skeleton';

const WIDTH = 280;
const BASE = 92;
const HEIGHT = 66;

export default function StudyTrend({ activity, now }: { activity?: readonly StudyDay[]; now: number }) {
  const { t, lang } = useI18n();
  const [period, setPeriod] = useState<StudyPeriod>('days');
  const fill = useId();
  const { total, activeDays, points } = studyTrend(activity ?? [], now, period);
  const peak = Math.max(1, ...points.map(point => point.count));
  const step = WIDTH / points.length;
  const date = (timestamp: number) => faDate(timestamp, { day: 'numeric', month: 'long' }, lang);
  const samples = points.map(({ start, end, count }, index) => {
    const latest = index === points.length - 1;
    const day = period === 'days' ? date(end) : t('stats.periodRange', { start: date(start), end: date(end) });
    return {
      x: WIDTH - (index + 0.5) * step, y: BASE - HEIGHT * count / peak,
      value: faNum(count), description: t('surface.weekDay', { day, count: faNum(count) }),
      label: period === 'weeks' ? date(end) : latest ? t('stats.today') : faDate(end, { day: 'numeric' }, lang),
    };
  });
  // Horizontal tangents at each measurement keep the curve within the observed range.
  const path = samples.map(({ x, y }, i) => i === 0 ? `M${x} ${y}`
    : `C${x + step / 2} ${samples[i - 1].y} ${x + step / 2} ${y} ${x} ${y}`).join(' ');
  const range = t('stats.periodRange', { start: date(points[0].start), end: date(points[points.length - 1].end) });

  return <section className="study-trend num-tabular" aria-label={t('stats.activity')} aria-busy={!activity || undefined}>
    <div className="trend-header">
      <div aria-live="polite" aria-atomic="true">
        {activity ? <>
          <h2><bdi>{faNum(total)}</bdi> {t('stats.answers')}</h2>
          <span className="small">{t('stats.daysStudied', { count: faNum(activeDays) })}</span>
        </> : <SkeletonBar shimmer width="6rem" />}
      </div>
      <div role="group" aria-label={t('stats.period')} className="trend-switch">
        {(['days', 'weeks'] as const).map(value => <button key={value} type="button"
          aria-pressed={period === value} onClick={() => setPeriod(value)}>
          {t(`stats.${value}`, { count: faNum(value === 'days' ? DAYS_PER_WEEK : WEEK_COUNT) })}
        </button>)}
      </div>
    </div>
    <svg className="trend-line" role="img" aria-label={range} aria-hidden={!activity || undefined}
      viewBox={`0 0 ${WIDTH} 102`}>
      <desc>{samples.map(point => point.description).join(' · ')}</desc>
      <defs>
        <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".38" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map(level => <path key={level} d={`M0 ${BASE - HEIGHT * level}h${WIDTH}`}
        stroke="currentColor" strokeDasharray="3 4" opacity=".2" />)}
      {activity && <>
        <path d={`${path} V102 H${samples[0].x} Z`} fill={`url(#${fill})`} />
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" />
        {samples.map(({ x, y, value }, i) => <g key={x}>
          {i === samples.length - 1 && <circle cx={x} cy={y} r="9" fill="currentColor" opacity=".22" />}
          <circle cx={x} cy={y} r="3.6" stroke="currentColor" strokeWidth="2" fill="var(--feature-bg)" />
          <text x={x} y={y - 11} textAnchor="middle" fill="var(--feature-text)"
            textLength={value.length > 4 ? step - 4 : undefined} lengthAdjust="spacingAndGlyphs">{value}</text>
        </g>)}
      </>}
    </svg>
    <div className="trend-dates" aria-hidden="true">
      {samples.map(({ label, x }) => <span key={x}>{label}</span>)}
    </div>
    {period === 'weeks' && <p className="trend-weeks small">{t('stats.weekEnding')}</p>}
  </section>;
}
