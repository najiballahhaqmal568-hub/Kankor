import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import GradeLabel from '../components/GradeLabel';
import { getCurriculumNode } from '../data/curriculum';
import { getPracticeRecalls } from '../db/practiceRecall';
import { faDate } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function RecallShelf() {
  const { t, lang, subjectLabel } = useI18n();
  const tasks = useLiveQuery(() => getPracticeRecalls().catch(() => []));
  const [now, setNow] = useState(Date.now);
  const nextDue = tasks?.find((task) => task.dueAt > now)?.dueAt;

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = nextDue === undefined ? undefined : window.setTimeout(refresh,
      Math.min(2_147_483_647, Math.max(0, nextDue - Date.now())));
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [nextDue]);

  if (!tasks?.length) return null;
  return (
    <section className="inset-group practice-recall" aria-labelledby="home-recall-title">
      <h2 id="home-recall-title">{t('recall.title')}</h2>
      <ul className="practice-topic-list">
        {tasks.map((task) => {
          const node = getCurriculumNode(task.nodeId);
          const due = task.dueAt <= now;
          return (
            <li key={task.id}>
              {node && <span className="small muted">{subjectLabel(node.subject)} <GradeLabel grade={node.grade} /></span>}
              <strong>{task.title}</strong>
              {due
                ? <Link className="btn btn-primary" to={`/bank?${new URLSearchParams({ recall: task.id })}`}>
                  {t(task.selections.some((selection) => selection !== null) ? 'recall.resume' : 'recall.start')}
                </Link>
                : <p className="small muted">{t('recall.availableOn', { date: faDate(task.dueAt, { dateStyle: 'medium', timeStyle: 'short' }, lang) })}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
