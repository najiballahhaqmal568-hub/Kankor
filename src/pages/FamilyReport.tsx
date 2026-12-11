import { ContextBackLink } from '../components/ContextNavigation';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import { getCutoffProgram } from '../data/cutoffs';
import { getCalcClubRecords } from '../db/calcClubRecords';
import { db } from '../db/db';
import { getActiveCommitment } from '../db/planner';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { shareTextOrCopy } from '../lib/shareHelper';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeFamilyReport, familyCalcBest, familyReportRange, familyReportTrend, formatFamilyReportText } from '../logic/familyReport';
import { computeMasteryMap } from '../logic/masteryMap';

export default function FamilyReport() {
  const { t, lang, fieldLabel, subjectLabel } = useI18n();
  const day = useLocalStudyDay();
  const [shareState, setShareState] = useState<'copied' | 'shared' | 'manual'>();
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (shareState === 'manual') {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [shareState]);

  const model = useLiveQuery(async () => {
    try {
      return await db.transaction('r', [db.questions, db.answers, db.attempts, db.srsCards, db.commitments, db.meta], async () => {
        const [evidence, goal, calcStats] = await Promise.all([loadStudyEvidence(), getActiveCommitment(), getCalcClubRecords()]);
        const masterySummary = computeMasteryMap({ ...evidence, nodes: ALL_CURRICULUM_NODES });
        return { report: computeFamilyReport({ answers: evidence.records, attempts: evidence.attempts,
          nowMs: evidence.nowMs, masterySummary, calcStats }), goal };
      });
    } catch { return null; }
  }, [day], undefined);

  const report = model?.report;
  const goal = model?.goal;
  const goalTitle = goal ? getCutoffProgram(goal.targetProgramId)?.program || fieldLabel(goal.targetField) : undefined;
  const reportText = report ? formatFamilyReportText(report, lang, goalTitle) : '';
  async function share() {
    const { status } = await shareTextOrCopy({ title: t('family.title'), text: reportText });
    setShareState(status === 'cancelled' ? undefined : status === 'unavailable' ? 'manual' : status);
  }

  return (
    <div className="reading-list stack family-page">
      <div className="family-back"><ContextBackLink to="/settings" label="context.backSettings" /></div>
      <article className="inset-group group-content stack family-sheet" aria-labelledby="family-heading">
        <header className="stack">
          <h1 id="family-heading" className="page-title">{t('family.title')}</h1>
          {report && <p className="small">{familyReportRange(report, lang)}</p>}
          {goalTitle && <p>{t('family.goal', { goal: faNum(goalTitle, lang) })}</p>}
        </header>
        {model === undefined && <p role="status">{t('common.loading')}</p>}
        {model === null && <p role="alert">{t('memory.loadError')}</p>}
        {report && <>
          {report.hasActivity ? <>
            <dl className="family-metrics">
              <div><dt>{t('family.activeDays')}</dt><dd>{faNum(report.activeDaysCount, lang)}</dd></div>
              <div><dt>{t('family.solved')}</dt><dd>{faNum(report.solvedCount, lang)}</dd></div>
              <div><dt>{t('family.timing')}</dt><dd>{report.hasTiming ? faDuration(report.studyTimeSec, lang) : '—'}</dd></div>
              <div><dt>{t('family.accuracy')}</dt><dd>{report.accuracy === null ? '—' : <bdi>{faPercent(report.accuracy, lang)}</bdi>}</dd></div>
            </dl>
            {report.accuracyDelta !== null && <p className="family-trend">{familyReportTrend(report.accuracyDelta, lang)}</p>}
            {report.topSubjects.length > 0 && <section className="stack family-subjects">
              <h2>{t('family.subjects')}</h2>
              <ul>
                {report.topSubjects.map(({ subject, solvedCount, accuracy }) => (
                  <li key={subject} className="row spread">
                    <strong>{subjectLabel(subject)}</strong>
                    <span><bdi>{faNum(solvedCount, lang)}</bdi> · <bdi>{faPercent(accuracy, lang)}</bdi></span>
                  </li>
                ))}
              </ul>
              {report.mostImprovedSubject && <p className="small">{t('family.improved', {
                subject: subjectLabel(report.mostImprovedSubject.subject),
                trend: familyReportTrend(report.mostImprovedSubject.delta, lang),
              })}</p>}
            </section>}
            <p className="small">{t('family.exams', { count: faNum(report.completedExamsCount, lang) })}</p>
          </> : <p>{t('family.empty', { days: faNum(report.windowDays, lang) })}</p>}
          <div className="stack family-curriculum">
            <p>{t('family.mastery', { mastered: faNum(report.masteredNodesCount, lang), installed: faNum(report.installedNodesCount, lang) })}</p>
            {report.calcBest && <p className="small">{familyCalcBest(report, lang)}</p>}
          </div>
          <footer className="small muted stack">
            {report.usesExamDuration && <p>{t('family.fallback')}</p>}
            {report.hasUntimedAnswers && <p>{t('family.untimed')}</p>}
            <p>{t('family.source')}</p>
          </footer>
        </>}
      </article>
      {report && <div className="stack family-actions">
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void share()}>{t('share.family')}</button>
          <button type="button" className="btn" onClick={() => window.print()}>{t('family.print')}</button>
          {!report.hasActivity && <Link className="btn" to="/bank">{t('common.practiceQuestions')}</Link>}
        </div>
        {(shareState === 'copied' || shareState === 'shared') && <p className="small muted" role="status">{t(`share.${shareState}`)}</p>}
        {shareState === 'manual' && <label className="stack">
          <span>{t('family.manual')}</span><textarea rows={7} readOnly ref={manual} value={reportText} />
        </label>}
      </div>}
    </div>
  );
}
