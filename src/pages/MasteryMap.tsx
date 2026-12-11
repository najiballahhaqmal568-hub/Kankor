import BankNavigation from '../components/BankNavigation';
import ProgressRing from '../components/ProgressRing';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import LessonLink from '../components/LessonLink';
import { getLessonBrief } from '../data/lessonBriefs';
import GradeLabel from '../components/GradeLabel';
import PracticeSession from '../components/PracticeSession';
import SubjectBadge from '../components/SubjectBadge';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { Question } from '../data/schema';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faDate, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeMasteryMap, MASTERY_STATUSES, REPAIR_LIMIT, REPAIR_MINUTES, selectRepairQuestions, type MasteryStatus } from '../logic/masteryMap';

const STATUS_SIGNS: Record<MasteryStatus, string> = {
  mastered: '✓', rusting: '↻', fragile: '◐', unstarted: '○', no_content: '–',
};

export default function MasteryMap() {
  const { t, lang, subjectLabel } = useI18n();
  const [params, setParams] = useSearchParams();
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState('');
  const [run, setRun] = useState<{ questions: Question[]; repair: boolean }>();
  const [finished, setFinished] = useState(false);
  const day = useLocalStudyDay();
  const model = useLiveQuery(async () => {
    try {
      const evidence = await loadStudyEvidence();
      return { evidence, map: computeMasteryMap({ ...evidence, nodes: ALL_CURRICULUM_NODES }) };
    } catch { return null; }
  }, [day]);
  const title = t('mastery.title', { count: faNum(ALL_CURRICULUM_NODES.length) });
  const repairTitle = t('mastery.repairTitle', { minutes: faNum(REPAIR_MINUTES) });

  useEffect(() => {
    if (!params.has('repair') || !model) return;
    const { questions, answers, srsCards, nowMs } = model.evidence;
    const repair = model.map.rustingCount ? selectRepairQuestions(null, questions, answers, srsCards, nowMs) : [];
    if (repair.length) setRun({ questions: repair, repair: true });
    const next = new URLSearchParams(params);
    next.delete('repair');
    setParams(next, { replace: true });
  }, [model, params, setParams]);

  function start(questions: Question[], repair: boolean) {
    if (!questions.length) return;
    setFinished(false);
    setRun({ questions, repair });
  }
  if (run) return <PracticeSession questions={run.questions} repair={run.repair}
    title={run.repair ? repairTitle : t('mastery.practiceNode')} onEnd={({ answers }) => {
      setFinished(answers.size > 0);
      setRun(undefined);
    }} />;

  const map = model?.map;
  const evidence = model?.evidence;
  const select = (id: string | null) => evidence ? selectRepairQuestions(id, evidence.questions, evidence.answers, evidence.srsCards, evidence.nowMs) : [];
  const repair = map?.rustingCount ? select(null) : [];
  const matching = map?.entries.some((entry) => (!subject || entry.node.subject === subject) && (!status || entry.status === status));
  return (
    <div className="reading-list stack memory-page">
      <BankNavigation current="/mastery-map" heading={<h1 className="page-title">{title}</h1>} />
      {model === undefined && <p role="status">{t('common.loading')}</p>}
      {model === null && <p role="alert">{t('memory.loadError')}</p>}
      {finished && <p className="small muted" role="status">{t('mastery.saved')}</p>}
      {map && <>
        <section className="inset-group group-content stack" aria-labelledby="mastery-summary">
          <div className="mastery-summary-heading">
            <h2 id="mastery-summary">{t('mastery.summary', { count: faNum(map.installedNodesCount), total: faNum(map.totalNodesCount) })}</h2>
            <ProgressRing ratio={map.totalNodesCount ? map.masteredCount / map.totalNodesCount : 0} label={t('mastery.status.mastered')} />
          </div>
          <dl className="memory-metrics num-tabular">
            {([['mastered', map.masteredCount], ['rusting', map.rustingCount], ['fragile', map.fragileCount],
              ['unstarted', map.unstartedCount]] as const).map(([key, count]) => (
              <div key={key}><dt>{t(`mastery.status.${key}`)}</dt><dd>{faNum(count)}</dd></div>
            ))}
          </dl>
          {map.noContentCount > 0 && <p className="small muted">
            {t('mastery.missing', { count: faNum(map.noContentCount) })}{' '}
            <Link to="/settings#packs" className="memory-link">{t('packs.title')}</Link>
          </p>}
        </section>
        {repair.length > 0 && <section className="inset-group group-content stack mastery-action">
          <button type="button" className="btn btn-primary" onClick={() => start(repair, true)}>
            {t('mastery.repairAll', { minutes: faNum(REPAIR_MINUTES), count: faNum(repair.length) })}
          </button>
          <p className="small muted">{t('mastery.repairHint', { count: faNum(REPAIR_LIMIT, lang) })}</p>
        </section>}
        <div className="choice-filters">
          <label><span>{t('common.subject')}</span><select value={subject} onChange={(event) => setSubject(event.target.value)}>
            <option value="">{t('common.all')}</option>
            {[...map.bySubject.keys()].map((id) => <option key={id} value={id}>{subjectLabel(id)}</option>)}
          </select></label>
          <label><span>{t('mastery.filterStatus')}</span><select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{t('common.all')}</option>
            {MASTERY_STATUSES.map((key) => <option key={key} value={key}>{t(`mastery.status.${key}`)}</option>)}
          </select></label>
        </div>
        {!matching && <p className="card">{t('mastery.noMatches')}</p>}
        {[...map.bySubject].map(([id, grades]) => (!subject || id === subject) && (
          [...grades.values()].some((entries) => entries.some((entry) => !status || entry.status === status)) && (
            <section className="inset-group group-content stack" key={id} aria-label={subjectLabel(id)}>
              <h2><SubjectBadge subject={id} variant="inline" /></h2>
              {[...grades].map(([grade, entries]) => {
                const shown = entries.filter((entry) => !status || status === entry.status);
                if (!shown.length) return null;
                return <div key={grade} className="stack">
                  <h3>{t('common.gradeNumber', { grade: faNum(grade) })}</h3>
                  {shown.map((entry) => <details className="mastery-node" key={entry.node.id}>
                    <summary>
                      <span className="mastery-node-title">{entry.node.title}</span>
                      <span className="mastery-node-meta">
                        <GradeLabel grade={grade} />
                        <span className="mastery-status" data-mastery={entry.status}>
                          <span aria-hidden="true">{STATUS_SIGNS[entry.status]}</span> {t(`mastery.status.${entry.status}`)}
                        </span>
                        {getLessonBrief(entry.node.id) && <span className="chip">{t('lesson.brief')}</span>}
                        {entry.realFormCount > 0 && <span className="chip">{t('mastery.realForms', { count: faNum(entry.realFormCount) })}</span>}
                      </span>
                    </summary>
                    <div className="mastery-node-detail stack">
                      <dl className="memory-metrics num-tabular">
                        <div><dt>{t('common.questionCount')}</dt><dd>{faNum(entry.installedQuestionCount)}</dd></div>
                        <div><dt>{t('mastery.accuracy')}</dt><dd>{entry.accuracy === undefined ? '—' : faPercent(entry.accuracy, lang)}</dd></div>
                        <div><dt>{t('mastery.lastPracticed')}</dt><dd>{entry.lastPracticedAt !== undefined
                          ? faDate(entry.lastPracticedAt, { year: 'numeric', month: 'long', day: 'numeric' }, lang) : '—'}</dd></div>
                      </dl>
                      <LessonLink nodeId={entry.node.id} />
                      {entry.status === 'no_content' ? <Link className="btn" to="/settings#packs">{t('packs.title')}</Link> : (
                        <button className="btn" type="button" onClick={() => start(select(entry.node.id), entry.status === 'rusting')}>
                          {entry.status === 'rusting' ? repairTitle : t('mastery.practiceNode')}
                        </button>
                      )}
                    </div>
                  </details>)}
                </div>;
              })}
            </section>
          )
        ))}
      </>}
    </div>
  );
}
