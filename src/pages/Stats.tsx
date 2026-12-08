import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { faDate, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useStudyStats } from '../lib/useStudyStats';
import SubjectAccuracy from '../components/SubjectAccuracy';

export default function Stats() {
  const { lang, t } = useI18n();
  const latest = useLiveQuery(() => db.attempts.orderBy('finishedAt').reverse().limit(20).toArray().catch(() => null));
  const stats = useStudyStats();

  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('home.stats')}</h1>
      <dl className="plain-stats inset-group">
        <div><dt>{t('home.studiedTotal')}</dt><dd>{stats ? faNum(stats.studied) : '—'}</dd></div>
        <div><dt>{t('home.accuracy')}</dt><dd>{stats?.accuracy === undefined ? '—' : faPercent(stats.accuracy)}</dd></div>
      </dl>
      <p className="small muted">{t('stats.examScope')}</p>
      {stats?.studied === 0 && (
        <div className="inset-group">
          <div className="inset-row group-content stack">
            <p className="muted">{t('stats.startFirst')}</p>
            <Link to="/exam" className="btn btn-primary">{t('common.startExam')}</Link>
          </div>
        </div>
      )}
      {!!stats?.studied && <SubjectAccuracy rows={stats.subjects} />}
      <section className="inset-group">
        <h2 className="inset-row group-heading">{t('stats.recent')}</h2>
        {latest === undefined ? <p role="status">{t('common.loading')}</p> : latest === null ? (
          <p role="alert">{t('report.loadError')}</p>
        ) : latest.length === 0 ? (
          <p className="inset-row group-content muted">{t('stats.empty')}</p>
        ) : (
          <div className="quiet-list">
            {latest.map((attempt) => (
              <Link className="quiet-link inset-row" key={attempt.id} to={`/report/${attempt.id}`}>
                <span>
                  <strong>{attempt.blueprint.form?.title ?? t('report.title')}</strong>
                  <span className="quiet-meta">{faDate(attempt.finishedAt, lang)} · {faNum(attempt.score)} / {faNum(attempt.total)}</span>
                </span>
                <span className="row-chevron" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </section>
      <div className="inset-group">
        <Link to="/stars" className="quiet-link inset-row">{t('stars.title')}<span className="row-chevron" aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
