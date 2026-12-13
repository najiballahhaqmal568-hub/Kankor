import type { PlanTask } from '../data/plannerSchema';
import { faDate, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { shiftDate } from '../logic/planner';

const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;

export default function PlanWeek({ start, today, selected, tasks, onSelect }: {
  start: string; today: string; selected?: string; tasks: readonly PlanTask[];
  onSelect: (dateIso: string) => void;
}) {
  const { t, lang } = useI18n();
  return <div className="plan-week num-tabular" role="group" aria-label={t('plan.week')}>
    {weekdays.map((day, index) => {
      const iso = shiftDate(start, index);
      const rows = tasks.filter(task => task.dateIso === iso);
      const done = rows.filter(task => task.status === 'done').length;
      const weekday = t(`stats.weekday.${day}`);
      const date = faDate(Date.parse(iso), { day: 'numeric', month: 'long', timeZone: 'UTC' }, lang);
      const summary = rows.length ? t('plan.dayCount', { done: faNum(done), total: faNum(rows.length) }) : t('plan.free');
      return <button key={iso} type="button" aria-label={`${weekday} ${date}، ${summary}`}
        aria-pressed={iso === selected} aria-current={iso === today ? 'date' : undefined}
        onClick={() => onSelect(iso)}>
        <span>{weekday.slice(0, lang === 'ps-AF' ? 2 : 1)}</span>
        <time dateTime={iso}>{faDate(Date.parse(iso), { day: 'numeric', timeZone: 'UTC' }, lang)}</time>
        <span aria-hidden="true" className="plan-day-meter">
          {!!rows.length && <progress max={rows.length} value={done} />}
        </span>
      </button>;
    })}
  </div>;
}
