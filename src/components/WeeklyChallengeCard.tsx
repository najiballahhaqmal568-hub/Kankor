import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { getActiveExam, startWeeklyExam } from '../db/examSession';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { challengeDateRange, currentChallengeId, weeklyProgress } from '../lib/weeklyChallenge';

export default function WeeklyChallengeCard() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const challengeId = currentChallengeId();
  const progress = useLiveQuery(() => db.attempts.where('mode').equals('weekly').toArray()
    .then((attempts) => weeklyProgress(attempts, challengeId)).catch(() => null), [challengeId]);
  const active = useLiveQuery(() => getActiveExam().then((exam) => exam ?? null).catch(() => undefined), []);
  const starting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function begin() {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setError(false);
    try {
      await startWeeklyExam(currentChallengeId(), null);
      navigate('/exam/run');
    } catch {
      setError(true);
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }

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
        ) : active ? (
          <Link className="btn" to="/exam?mode=weekly">{t('weekly.start')}</Link>
        ) : (
          <button type="button" className="btn" onClick={begin} disabled={busy || progress === undefined || active === undefined}>
            {t('weekly.start')}
          </button>
        )}
        {!!progress?.streak && <span className="small muted num-tabular">{t('weekly.streak', { count: faNum(progress.streak, lang) })}</span>}
      </div>
      {(error || progress === null) && <p className="small" role="alert">{t('exam.startError')}</p>}
    </section>
  );
}
