import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { loadStudyRoi } from '../db/studyRoi';
import { faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { NEAR_MASTERY_MAX, NEAR_MASTERY_MIN, STUDY_WINDOW_DAYS } from '../logic/studyRoi';

const DISPLAY_PRIORITIES = 3;

export default function StudyRoiCard() {
  const { t, lang, fieldLabel, subjectLabel } = useI18n();
  const day = useLocalStudyDay();
  const result = useLiveQuery(() => loadStudyRoi().catch(() => null), [day]);
  return (
    <section className="inset-group group-content stack roi-card" aria-labelledby="weekly-study-roi">
      <h2 id="weekly-study-roi">{t('roi.title')}</h2>
      <p className="small muted">{t('roi.window', { days: faNum(STUDY_WINDOW_DAYS) })}</p>
      {result === undefined && <p role="status">{t('common.loading')}</p>}
      {result === null && <p role="alert">{t('roi.loadError')}</p>}
      {result && <>
        {result.usedFieldStrategy && result.targetFieldName ? (
          <p className="small muted">{t('roi.strategy', { field: fieldLabel(result.targetFieldName) })}</p>
        ) : <p className="small muted">{t('roi.equalWeights')}</p>}
        {!result.hasEnoughData && <p>{t('roi.notEnough')}</p>}
        {result.hasEnoughData && result.topPriorities.length === 0 && <p>{t('roi.maintenance')}</p>}
        {result.lowSampleTopics.length > 0 && <p className="small muted num-tabular">
          {t('roi.lowSample', { count: faNum(result.lowSampleTopics.length) })}
        </p>}
        <ul className="roi-priorities">
          {result.topPriorities.slice(0, DISPLAY_PRIORITIES).map((priority) => {
            const { subject, topic, attempts, accuracy, missionType, reasonKey, avgWrongSec } = priority;
            const practice = new URLSearchParams({ subject, topic, practice: '1' });
            return (
              <li key={JSON.stringify([subject, topic])} className="roi-priority stack">
                <span className="roi-mission" data-mission={missionType}>{t(`roi.mission.${missionType}`)}</span>
                <h3>{topic}</h3>
                <p className="small muted num-tabular">{subjectLabel(subject)} · {t('roi.accuracy', {
                  accuracy: faPercent(accuracy), count: faNum(attempts),
                })}</p>
                <p className="small">{t(`roi.reason.${reasonKey}`, {
                  low: faPercent(NEAR_MASTERY_MIN), high: faPercent(NEAR_MASTERY_MAX),
                  ...(avgWrongSec !== undefined && { time: faDuration(avgWrongSec, lang) }),
                })}</p>
                <Link className="btn" to={`/bank?${practice}`} aria-label={t('roi.practiceTopic', { topic })}>{t('roi.practice')}</Link>
              </li>
            );
          })}
        </ul>
      </>}
    </section>
  );
}
