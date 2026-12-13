import BankNavigation from '../components/BankNavigation';
import ProgressRing from '../components/ProgressRing';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import LessonLink from '../components/LessonLink';
import { getLessonBrief, lessonTitle } from '../data/lessonBriefs';
import { filterMasteryLessons } from '../lib/masteryFilters';
import PracticeSession from '../components/PracticeSession';
import { SubjectIcon } from '../components/SubjectBadge';
import { getSubjectVisual } from '../data/subjectVisuals';
import { ALL_CURRICULUM_NODES, CURRICULUM_GRADES } from '../data/curriculum';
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
  const [filters, setFilters] = useState({ query: '', grade: '', status: '' });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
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

  function changeFilters(patch: Partial<typeof filters>) {
    setFilters(current => ({ ...current, ...patch }));
    // Keep the learner's place when changing grades within an open subject.
    if (patch.query !== undefined || patch.status !== undefined) setExpanded({});
  }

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
  const { query, grade, status } = filters;
  const searching = !!query.trim();
  const filtered = !!(searching || status || grade);
  const results = map && filterMasteryLessons(map, filters, subjectLabel);
  const practicing = map && map.installedNodesCount > map.unstartedCount;

  return (
    <div className="reading-list stack memory-page curriculum-map num-tabular">
      <BankNavigation current="/mastery-map" heading={<h1 className="page-title">{title}</h1>}
        search={<div className="academic-search" role="search">
          <input type="search" value={query} placeholder={t('bank.subjectSearch')} aria-label={t('bank.subjectSearch')}
            onChange={event => changeFilters({ query: event.target.value })} />
        </div>} />
      {model === undefined && <p role="status">{t('common.loading')}</p>}
      {model === null && <p role="alert">{t('memory.loadError')}</p>}
      {finished && <p className="small muted" role="status">{t('mastery.saved')}</p>}
      {map && results && <>
        {!searching && <section className="inset-group mastery-overview" aria-labelledby="mastery-summary">
          <div className="mastery-summary-heading">
            <h2 id="mastery-summary">{practicing
              ? t('family.mastery', { installed: faNum(map.installedNodesCount), mastered: faNum(map.masteredCount) })
              : t('mastery.summary', { count: faNum(map.installedNodesCount), total: faNum(map.totalNodesCount) })}</h2>
            {practicing && <ProgressRing ratio={map.masteredCount / map.installedNodesCount} label={t('mastery.status.mastered')} />}
          </div>
          {map.noContentCount > 0 && <Link to="/settings#packs" className="mastery-packs">
            {t('mastery.missing', { count: faNum(map.noContentCount) })}<span className="row-chevron" aria-hidden="true" />
          </Link>}
        </section>}
        {!searching && repair.length > 0 && <section className="inset-group group-content stack mastery-action">
          <button type="button" className="btn btn-primary" onClick={() => start(repair, true)}>
            {t('mastery.repairAll', { minutes: faNum(REPAIR_MINUTES), count: faNum(repair.length) })}
          </button>
          <p className="small muted">{t('mastery.repairHint', { count: faNum(REPAIR_LIMIT, lang) })}</p>
        </section>}
        <div className="choice-filters mastery-filters">
          <select aria-label={t('common.grade')} value={grade} onChange={event => changeFilters({ grade: event.target.value })}>
            <option value="">{t('mastery.allGrades')}</option>
            {CURRICULUM_GRADES.map(grade => <option key={grade} value={grade}>
              {t('common.gradeNumber', { grade: faNum(grade) })}
            </option>)}
          </select>
          <select aria-label={t('mastery.filterStatus')} value={status} onChange={event => changeFilters({ status: event.target.value })}>
            <option value="">{t('mastery.allLessons', { count: faNum(results.candidateCount) })}</option>
            {MASTERY_STATUSES.map(key => <option key={key} value={key}>
              {t(`mastery.status.${key}`)} ({faNum(results.counts.get(key) ?? 0)})
            </option>)}
          </select>
        </div>
        {filtered && <div className="mastery-results">
          <span role="status">{results.resultCount
            ? t('mastery.matches', { count: faNum(results.resultCount) }) : t('mastery.noMatches')}</span>
          <button type="button" className="btn small" onClick={() => changeFilters({ query: '', grade: '', status: '' })}>
            {t('mastery.reset')}
          </button>
        </div>}
        {results.subjects.map(({ id, groups, total, available, exact }) => {
          const open = expanded[id] ?? (exact || results.subjects.length === 1);
          return <section className="inset-group mastery-subject" key={id} aria-label={subjectLabel(id)}>
            <button type="button" className="mastery-toggle" aria-expanded={open}
              onClick={() => setExpanded(current => ({ ...current, [id]: !open }))}>
              <span className="mastery-scene" data-art={getSubjectVisual(id).key} aria-hidden="true">
                <SubjectIcon subject={id} size={18} />
              </span>
              <span><strong>{subjectLabel(id)}</strong>
                <span className="quiet-meta">{status ? t('mastery.matches', { count: faNum(total) })
                  : available ? t('mastery.available', { count: faNum(available), total: faNum(total) })
                    : t('mastery.status.no_content')}</span>
              </span>
              <span className="row-chevron" aria-hidden="true" />
            </button>
            {open && groups.map(({ grade, shown }) => (
              <section className="mastery-grade" key={grade}>
                <h2>{t('common.gradeNumber', { grade: faNum(grade) })}</h2>
                {shown.map(entry => {
                  const lesson = getLessonBrief(entry.node.id);
                  return <details className="mastery-node" key={entry.node.id}>
                    <summary>
                      <span className="mastery-node-title">{lesson ? lessonTitle(lesson, lang) : entry.node.title}</span>
                      <span className="mastery-node-meta">
                        <span className="mastery-status" data-mastery={entry.status}>
                          <span aria-hidden="true">{STATUS_SIGNS[entry.status]}</span> {t(`mastery.status.${entry.status}`)}
                        </span>
                        {lesson && <span className="chip">{t('lesson.brief')}</span>}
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
                  </details>;
                })}
              </section>
            ))}
          </section>;
        })}
      </>}
    </div>
  );
}
