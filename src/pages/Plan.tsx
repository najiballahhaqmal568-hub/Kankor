import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import GoalCard from '../components/GoalCard';
import type { PlanCommitment, PlanTask } from '../data/plannerSchema';
import { getActiveCommitment, getTasksForDate } from '../db/planner';
import { faDate, faNum } from '../lib/format';

export default function Plan() {
  const navigate = useNavigate();
  const [planner, setPlanner] = useState<{ commitment?: PlanCommitment; tasks: PlanTask[] }>();
  const [error, setError] = useState(false);
  const todayIso = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const commitment = await getActiveCommitment();
      const tasks = commitment
        ? (await getTasksForDate(commitment.id, todayIso))
          .filter(({ status }) => status === 'pending' || status === 'done')
        : [];
      if (mounted) setPlanner({ commitment, tasks });
    }
    load().catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, [todayIso]);

  if (error) return <p className="card" role="alert">خواندن برنامهٔ مطالعه ممکن نشد.</p>;
  if (!planner) return <p className="muted" role="status">برنامه در حال بارگذاری است…</p>;

  return (
    <div className="stack">
      <h1 className="page-title">برنامهٔ مطالعه</h1>
      {planner.commitment ? (
        <>
          <GoalCard programId={planner.commitment.targetProgramId} onChangeGoal={() => navigate('/plan/setup')} />
          <section className="card stack">
            <div className="row spread">
              <h2>وظیفه‌های امروز</h2>
              <time className="small muted" dateTime={todayIso}>
                {faDate(Date.parse(todayIso), { month: 'long', day: 'numeric', timeZone: 'UTC' })}
              </time>
            </div>
            {planner.tasks.length ? (
              <ul className="plan-task-preview">
                {planner.tasks.map((task) => (
                  <li className="row spread" key={task.id}>
                    <span>{task.title}</span>
                    <span className="small muted">{faNum(task.estMinutes)} دقیقه</span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">برای امروز وظیفه‌ای در برنامه نیست.</p>}
            <Link to="/plan/setup" className="btn">ویرایش برنامه</Link>
          </section>
        </>
      ) : (
        <section className="card stack">
          <h2>برنامهٔ شخصی کانکور</h2>
          <p>رشته و پوهنتون دلخواهت را انتخاب کن. بر اساس وقت و شیوهٔ مطالعه‌ات، برنامهٔ روزانهٔ آفلاین بساز.</p>
          <Link to="/plan/setup" className="btn btn-primary">شروع برنامه‌ریزی شخصی</Link>
        </section>
      )}
    </div>
  );
}
