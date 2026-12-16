import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { getActiveExam } from '../db/examSession';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { challengeDateRange, currentChallengeId, weeklyProgress } from '../lib/weeklyChallenge';

export default function WeeklyChallengeCard() {
  const { lang, t } = useI18n();
  const challengeId = currentChallengeId();
  const progress = useLiveQuery(() => db.attempts.where('mode').equals('weekly').toArray()
    .then((attempts) => weeklyProgress(attempts, challengeId)).catch(() => null), [challengeId]);
  const active = useLiveQuery(() => getActiveExam().then((exam) => exam ?? null).catch(() => undefined), []);
  return (
    <section className="inset-group group-content stack weekly-card" aria-labelledby="weekly-title">
      <h2 id="weekly-title">{t('weekly.title')}</h2>
      <p className="small muted">{challengeDateRange(challengeId, lang)}</p>
      <div className="row">
        {progress?.latest ? (
          <Link className="btn num-tabular" to={`/report/${encodeURIComponent(progress.latest.id)}`}>
            {t('weekly.completed', { score: faPercent(progress.latest.score / (progress.latest.total || 1), lang) })}
          </Link>
        ) : active?.challengeId === challengeId ? (
          <span className="small muted">{t('weekly.inProgress')}</span>
        ) : null}
        {!!progress?.streak && <span className="small muted num-tabular">{t('weekly.streak', { count: faNum(progress.streak, lang) })}</span>}
      </div>
      {progress === null && <p className="small" role="alert">{t('exam.startError')}</p>}
    </section>
  );
}
