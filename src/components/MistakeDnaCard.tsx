import { useId, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadExamMistakeDna } from '../db/mistakeAnswers';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { computeMistakeDna, MISTAKE_ADVICE_MIN } from '../logic/mistakeAnalytics';
import SubjectBadge from './SubjectBadge';

type Dna = ReturnType<typeof computeMistakeDna>;

function DnaSummary({ dna }: { dna: Dna }) {
  const { t, lang } = useI18n();
  const { totalWrong, taggedCount, breakdown, dominantTag, bySubject } = dna;
  const subjects = bySubject.filter((row) => row.dominantTag);
  return (
    <>
      <p className="small muted num-tabular">{t('dna.tagged', { tagged: faNum(taggedCount), total: faNum(totalWrong) })}</p>
      {taggedCount === 0 ? <p className="small muted">{t(totalWrong ? 'dna.noTags' : 'dna.noWrong')}</p> : (
        <>
          <ul className="dna-breakdown">
            {breakdown.map(({ tag, count, share }) => (
              <li key={tag} className="row spread">
                <span>{t(`mistake.cause.${tag}`)}</span>
                <span className="num-tabular">{t('dna.share', { count: faNum(count), percent: faPercent(share, lang) })}</span>
              </li>
            ))}
          </ul>
          {subjects.length > 0 && <div className="stack">
            <h3 className="small">{t('dna.bySubject')}</h3>
            <ul className="dna-breakdown">
              {subjects.map(({ subject, dominantTag: tag }) => tag && <li key={subject} className="row spread">
                <SubjectBadge subject={subject} variant="inline" />
                <span className="small muted">{t(`mistake.cause.${tag}`)}</span>
              </li>)}
            </ul>
          </div>}
          {dominantTag && taggedCount >= MISTAKE_ADVICE_MIN && (
            <p className="small mistake-insight">{t(`dna.advice.${dominantTag}`)}</p>
          )}
        </>
      )}
    </>
  );
}

function HistoryDna() {
  const { t } = useI18n();
  const dna = useLiveQuery(() => loadExamMistakeDna().catch(() => null), []);
  if (dna === undefined) return <p className="small muted" role="status">{t('common.loading')}</p>;
  if (!dna) return <p className="small muted" role="alert">{t('report.loadError')}</p>;
  return <DnaSummary dna={dna} />;
}

export default function MistakeDnaCard({ dna }: { dna: Dna }) {
  const { t } = useI18n();
  const heading = useId();
  const [scope, setScope] = useState<'exam' | 'history'>('exam');
  return (
    <section className="inset-group group-content stack dna-card" aria-labelledby={heading}>
      <h2 id={heading}>{t('dna.title')}</h2>
      <div className="segmented-control" role="group" aria-label={t('dna.scope')}>
        {(['exam', 'history'] as const).map((value) => (
          <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>
            {t(`dna.scope.${value}`)}
          </button>
        ))}
      </div>
      {scope === 'history' ? <HistoryDna /> : <DnaSummary dna={dna} />}
    </section>
  );
}
