import { Link } from 'react-router-dom';
import { getCurriculumNode } from '../data/curriculum';
import type { PlanTask, TaskActivity } from '../data/plannerSchema';
import { SUBJECTS } from '../data/subjects';
import { faNum } from '../lib/format';
import GradeLabel from './GradeLabel';

const activities: Record<TaskActivity, string> = {
  study_practice: 'مطالعه و تمرین',
  next_day_test: 'آزمون روز بعد',
  memorize_read: 'مطالعه حفظی',
  next_day_recall: 'یادآوری روز بعد',
  course_revision_test: 'آزمون درس کورس',
  srs_review: 'مرور فاصله‌دار',
  simulation: 'شبیه‌ساز آزمون',
  rapid_review: 'مرور سریع',
  remediation: 'رفع ضعف هدفمند',
  formula_review: 'مرور فرمول‌ها و نکات',
};

interface Props {
  task: PlanTask;
  busy?: boolean;
  onToggle: (id: string) => void;
}

export default function PlanTaskCard({ task, busy, onToggle }: Props) {
  const historical = task.status === 'rescheduled' || task.status === 'dropped';
  const node = task.nodeId ? getCurriculumNode(task.nodeId) : undefined;
  const book = node?.kind === 'memorization' ? node.textbookRef : undefined;
  const chapterPractice = task.activity === 'study_practice' || task.activity === 'next_day_test' ||
    task.activity === 'course_revision_test';
  const targetedReview = task.activity === 'rapid_review' || task.activity === 'remediation';
  const formulaReview = task.activity === 'formula_review';
  const hasBank = SUBJECTS.some(({ id }) => id === task.subject);
  const subjectBankPath = task.subject === 'mixed' ? '/bank' : `/bank?${new URLSearchParams({ subject: task.subject })}`;

  return (
    <li className={`plan-task-card${historical ? ' plan-task-historical' : ''}`}>
      <div className="row spread">
        <span className="chip">{activities[task.activity]}</span>
        <span className="small muted">{faNum(task.estMinutes)} دقیقه</span>
      </div>
      {historical ? (
        <strong>{node?.title ?? task.title}</strong>
      ) : (
        <label className="plan-task-check">
          <input type="checkbox" checked={task.status === 'done'} disabled={busy}
            aria-label={node ? `${node.title} — ${activities[task.activity]}` : task.title} onChange={() => onToggle(task.id)} />
          <span>{node?.title ?? task.title}</span>
        </label>
      )}
      {node && <div className="small muted">{task.subject} <GradeLabel grade={node.grade} /></div>}
      {targetedReview && task.subject !== 'mixed' && <p className="small muted">{task.subject}</p>}
      {book && <p className="small muted">{faNum(book.edition)}{book.pages ? ` · ${faNum(book.pages)}` : ''}</p>}
      {historical ? (
        <p className="small">
          <strong>{task.status === 'rescheduled' ? 'منتقل شد' : 'از برنامه برداشته شد'}</strong>
          {task.reason && <> · {task.reason}</>}
        </p>
      ) : (chapterPractice || targetedReview || formulaReview || task.activity === 'srs_review' ||
        task.activity === 'simulation') && (
        <div className="row">
          {(task.activity === 'srs_review' || formulaReview) && <Link className="btn" to="/review">رفتن به مرور</Link>}
          {formulaReview && <p className="small muted">چند نکتهٔ آشنا را به‌آرامی مرور کن و برای استراحت وقت بگذار.</p>}
          {task.activity === 'simulation' && <Link className="btn" to="/exam">رفتن به آزمون</Link>}
          {targetedReview && <Link className="btn" to={subjectBankPath}>رفتن به بانک سؤالات</Link>}
          {chapterPractice && node && hasBank && (
            <Link className="btn" to={`/bank?${new URLSearchParams({ subject: task.subject, topic: node.title })}`}>
              سؤالات این مبحث
            </Link>
          )}
          {chapterPractice && !hasBank && (
            <p className="small muted">بانک سؤالات این مضمون در حال تکمیل است — از کتاب درسی تمرین کنید</p>
          )}
        </div>
      )}
    </li>
  );
}
