import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { getDueCount } from '../db/reviewQueue';
import { getActiveExam } from '../db/examSession';
import { faNum, faPercent } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { useStudyStats } from '../lib/useStudyStats';
import RecallShelf from './RecallShelf';

const shortcuts: readonly [path: string, label: TranslationKey, description: TranslationKey][] = [
  ['/bank', 'bank.title', 'home.shortcutBank'],
  ['/forms', 'forms.title', 'home.shortcutForms'],
  ['/exam', 'exam.title', 'home.shortcutExam'],
  ['/planner', 'plan.title', 'home.shortcutPlanner'],
  ['/stats', 'home.stats', 'home.shortcutStats'],
];

export default function Home() {
  const { t } = useI18n();
  const context = useLiveQuery(async () => {
    try {
      const [active, due] = await Promise.all([getActiveExam(), getDueCount()]);
      return { active, due };
    } catch {
      return null;
    }
  });
  const stats = useStudyStats();
  const due = context?.due ?? 0;
  const next = context?.active
    ? { to: '/exam/run', label: t('home.resumeExam') }
    : due > 0
      ? { to: '/review', label: t('home.startDueReviews', { count: faNum(due) }) }
      : { to: '/bank?practice=1', label: t('home.startStudying') };

  return (
    <div className="home-study stack">
      <section aria-label={t('home.primaryAction')}>
        <h1 className="page-title">{t('app.brand')}</h1>
        {context !== undefined
          ? <Link className="btn btn-primary home-study-primary" to={next.to}>{next.label}</Link>
          : <p className="muted" role="status">{t('common.loading')}</p>}
      </section>

      <RecallShelf />

      <dl className="plain-stats inset-group">
        <div><dt>{t('home.dueToday')}</dt><dd>{context ? faNum(due) : '—'}</dd></div>
        <div><dt>{t('home.studiedTotal')}</dt><dd>{stats ? faNum(stats.studied) : '—'}</dd></div>
        <div><dt>{t('home.accuracy')}</dt><dd>{stats?.accuracy === undefined ? '—' : faPercent(stats.accuracy)}</dd></div>
      </dl>

      <nav className="quiet-list inset-group" aria-label={t('home.shortcuts')}>
        {shortcuts.map(([to, label, description]) => (
          <Link className="quiet-link inset-row" key={to} to={to}>
            <span><span>{t(label)}</span><span className="quiet-meta">{t(description)}</span></span>
            <span className="row-chevron" aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </div>
  );
}
