import type { Attempt } from '../data/schema';
import { faDate, faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { challengeDateRange } from '../lib/weeklyChallenge';
import type { reportSummary } from '../logic/reportSummary';
import { ContextBackLink } from './ContextNavigation';
import ProgressRing from './ProgressRing';
import ResultShare from './ResultShare';
import StatsStrip from './StatsStrip';
import { SkeletonBar } from './Skeleton';
import { SubjectIcon } from './SubjectBadge';

type SummaryProps = { attempt: Attempt; stats: ReturnType<typeof reportSummary>; averageSec?: number };

export function ReportHero({ attempt, stats, averageSec }: Partial<SummaryProps>) {
  const { t, lang } = useI18n();
  const mode = attempt?.mode;
  const title = mode === 'weekly' ? 'weekly.title' : mode === 'diagnostic' ? 'diagnostic.title'
    : mode === 'duel' ? 'duel.reportTitle' : mode === 'teacher' ? 'teacher.reportTitle' : 'report.title';
  return <>
    <div className="detail-toolbar">
      <ContextBackLink compact to="/exam" label="app.exam" />
      <h1 className="page-title report-heading">{t(title)}</h1>
      {attempt && <ResultShare key={attempt.id} attempt={attempt} averageSec={averageSec} />}
    </div>
    <div className="result-art">
      {attempt ? <ProgressRing label={t('report.totalPercent')} ratio={attempt.total ? attempt.score / attempt.total : 0} />
        : <span className="skeleton-ring" aria-hidden="true" />}
      <div className="result-time num-tabular">
        {attempt ? <>
          <div>
            <strong>{t('report.outOf', { correct: faNum(attempt.score, lang), total: faNum(attempt.total, lang) })}</strong>
            {' '}{t('report.correctAnswers')}
          </div>
          {t('report.elapsed')} <bdi dir="ltr">{faDuration(attempt.durationSec, lang, 'clock')}</bdi>
        </> : <div className="stack" aria-hidden="true">
          <SkeletonBar width="75%" /><SkeletonBar width="65%" />
        </div>}
      </div>
    </div>
    <StatsStrip labels={[t('report.right'), t('report.wrong'), t('study.map.unanswered')]}
      values={attempt && stats ? [faNum(attempt.score), faNum(stats.wrong), faNum(stats.unanswered)] : undefined} />
  </>;
}

export function ReportSnapshot({ attempt, stats, averageSec }: SummaryProps) {
  const { t, lang, subjectLabel } = useI18n();
  const { strongest, practice, single } = stats;
  const formTitle = attempt.blueprint.form?.title ?? attempt.blueprint.teacherTitle;
  return <section className="report-snapshot num-tabular">
    <div className="row spread">
      <h2>{t('report.snapshot')}</h2>
      <time title={faDate(attempt.finishedAt, lang)} className="small">{faDate(attempt.finishedAt, { day: 'numeric', month: 'long', year: 'numeric' }, lang)}</time>
    </div>
    {formTitle && <div className="form-report-title form-title" dir="auto">{formTitle}</div>}
    {attempt.challengeId && <div className="small">{challengeDateRange(attempt.challengeId, lang)}</div>}
    <dl>
      {[practice, strongest, single].map(row => row && (
        <div key={row.subject}>
          <dt><SubjectIcon subject={row.subject} />{row === strongest ? t('report.best') : row === practice ? t('report.next') : t('report.subject')}</dt>
          <dd>{subjectLabel(row.subject)} <bdi>{faPercent(row.ratio, lang)}</bdi></dd>
        </div>
      ))}
      {!strongest && !single && <div>
        <dt>{t('common.questionCount')}</dt><dd>{faNum(attempt.total, lang)}</dd>
      </div>}
      {averageSec !== undefined && averageSec > 0 && <div>
        <dt><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" /></svg>{t('report.pace')}</dt>
        <dd>{t('timing.seconds', { seconds: faNum(averageSec.toFixed(1).replace(/\.0$/, '').replace('.', '٫')) })}</dd>
      </div>}
    </dl>
  </section>;
}
