import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { StudyDay } from '../lib/dailyGoal';
import { localStudyDate } from '../lib/dailyGoal';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

const WEEKS = 12;
const WEEKDAYS = 7;
const CELL = 20;
const FIRST_DAY = 6;
const WEEKDAY_KEYS = [1, 2, 3, 4, 5, 6, 7] as const;
const MONTH_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const JALALI_MONTH = new Intl.DateTimeFormat('en-u-ca-persian', { month: 'numeric', day: 'numeric' });

export function heatmapDays(activity: readonly StudyDay[], now: number) {
  const counts = new Map(activity.map(({ dateIso, count }) => [dateIso, count]));
  const today = localStudyDate(now);
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() - FIRST_DAY + WEEKDAYS) % WEEKDAYS) - (WEEKS - 1) * WEEKDAYS);
  return Array.from({ length: WEEKS * WEEKDAYS }, (_, index) => {
    const dateIso = localStudyDate(date.getTime());
    const future = dateIso > today;
    const count = future ? 0 : counts.get(dateIso) ?? 0;
    const level = count >= 20 ? 3 : count >= 10 ? 2 : count > 0 ? 1 : 0;
    const parts = JALALI_MONTH.formatToParts(date);
    const month = Number(parts.find(({ type }) => type === 'month')?.value);
    const day = Number(parts.find(({ type }) => type === 'day')?.value);
    date.setDate(date.getDate() + 1);
    return { dateIso, count, level, future, month, day, week: Math.floor(index / WEEKDAYS), weekday: index % WEEKDAYS };
  });
}

const EMPTY: readonly StudyDay[] = [];

export default function ActivityHeatmap({ activity = EMPTY, now, loading = false }: {
  activity?: readonly StudyDay[]; now: number; loading?: boolean;
}) {
  const { t } = useI18n();
  const heading = useId();
  const description = useId();
  const days = useMemo(() => heatmapDays(activity, now), [activity, now]);
  const [picked, setPicked] = useState<string>();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const today = days.findIndex(({ dateIso }) => dateIso === localStudyDate(now));
  const end = days.length - 1;
  const pickedIndex = days.findIndex(({ dateIso }) => dateIso === picked);
  const index = pickedIndex < 0 ? today : pickedIndex;
  const selected = days[index];
  const months = Array.from({ length: WEEKS }, (_, week) => days[Math.min((week + 1) * WEEKDAYS - 1, today)])
    .filter(({ month }, i, weekEnds) => i === 0 || month !== weekEnds[i - 1].month);
  const active = days.filter(({ count }) => count > 0).length;

  function select(index: number, focus = false) {
    const next = Math.max(0, Math.min(end, index));
    setPicked(days[next].dateIso);
    if (focus) buttons.current[next]?.focus();
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const target = { ArrowRight: index - WEEKDAYS, ArrowLeft: index + WEEKDAYS,
      ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: today }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target, true);
  }

  const dayLabel = (day: typeof selected) => t('stats.heatDay', {
    weekday: t(`stats.weekday.${WEEKDAY_KEYS[day.weekday]}`), day: faNum(day.day),
    month: t(`stats.month.${MONTH_KEYS[day.month - 1]}`),
  });
  const readout = (day: typeof selected) => day.future
    ? t('stats.futureDay', { date: dayLabel(day) })
    : t('stats.heatReadout', { date: dayLabel(day), count: faNum(day.count) });

  return (
    <section className="inset-group group-content study-chart heatmap-card" aria-labelledby={heading} aria-busy={loading || undefined}>
      <h2 id={heading}>{t('stats.heatmap')}</h2>
      <p className="small muted num-tabular">{loading ? t('common.loading') : t('stats.heatSummary', { count: faNum(active) })}</p>
      <div className="heatmap-months" aria-hidden="true">
        {months.map(({ dateIso, month, week }, i) => <span key={dateIso}
          style={{ gridColumn: `${week + 1} / ${months[i + 1] ? months[i + 1].week + 1 : WEEKS + 1}` }}>
          {t(`stats.month.${MONTH_KEYS[month - 1]}`)}
        </span>)}
      </div>
      <div className="heatmap-grid">
        <svg role="img" aria-labelledby={`${heading} ${description}`} viewBox={`0 0 ${WEEKS * CELL} ${WEEKDAYS * CELL}`}>
          <desc id={description}>{t('stats.heatDescription')}</desc>
          {days.map((day) => <rect key={day.dateIso} className="heat-cell" data-level={day.level} data-future={day.future || undefined}
            data-date={day.dateIso} data-row={day.weekday} data-week={day.week}
            x={(WEEKS - 1 - day.week) * CELL + 2} y={day.weekday * CELL + 2} width="16" height="16" rx="3" />)}
        </svg>
        <div className="heatmap-targets" dir="rtl" role="group" aria-label={t('stats.heatSelect')}>
          {days.map((day, i) => <button key={day.dateIso} type="button" ref={(node) => { buttons.current[i] = node; }}
            disabled={loading} tabIndex={i === index ? 0 : -1} aria-pressed={i === index} aria-label={readout(day)}
            onFocus={() => select(i)} onClick={() => select(i)} onKeyDown={(event) => navigate(event, i)} />)}
        </div>
      </div>
      <div className="heatmap-legend small muted num-tabular" aria-label={t('stats.heatLegend')}>
        {['0', '1–9', '10–19', '20+'].map((range, level) => <span key={range}><i data-level={level} aria-hidden="true" /><bdi>{faNum(range)}</bdi></span>)}
      </div>
      <div className="heatmap-controls">
        <button type="button" className="btn" aria-label={t('stats.previousDay')} disabled={loading || index === 0}
          onClick={() => select(index - 1)}><span aria-hidden="true">‹</span></button>
        <output className="chip num-tabular" aria-live="polite">{readout(selected)}</output>
        <button type="button" className="btn" aria-label={t('stats.nextDay')} disabled={loading || index === end}
          onClick={() => select(index + 1)}><span aria-hidden="true">›</span></button>
      </div>
    </section>
  );
}
