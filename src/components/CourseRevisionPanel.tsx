import { useRef, useState } from 'react';
import { getCurriculumByGrade, getCurriculumNode, getCurriculumTree } from '../data/curriculum';
import type { CurriculumNode, GradeLevel, SubjectId } from '../data/schema';
import { appendCourseRevisionTasks } from '../db/planner';
import { faNum } from '../lib/format';

const subjects = Object.keys(getCurriculumTree()).sort((a, b) => a.localeCompare(b, 'fa'));
const grades: GradeLevel[] = [10, 11, 12];

interface Props {
  commitmentId: string;
  todayIso: string;
  disabled?: boolean;
}

export default function CourseRevisionPanel({ commitmentId, todayIso, disabled }: Props) {
  const [subject, setSubject] = useState<SubjectId>(subjects[0]);
  const [grade, setGrade] = useState<GradeLevel>(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();
  const savingRef = useRef(false);

  function toggle(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function addRevisions() {
    if (disabled || savingRef.current || selected.length === 0) return;
    savingRef.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      const covered = selected.map(getCurriculumNode).filter((node): node is CurriculumNode => node !== undefined);
      const added = await appendCourseRevisionTasks(commitmentId, covered, todayIso);
      setSelected([]);
      setFeedback({ message: added.length
        ? `${faNum(added.length)} آزمون مرور به برنامهٔ فردا افزوده شد.`
        : 'درس‌های انتخاب‌شده از قبل در برنامهٔ فردا هستند.' });
    } catch {
      setFeedback({ message: 'ذخیرهٔ آزمون‌های مرور ممکن نشد. دوباره تلاش کن.', error: true });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="card stack">
      <h2>ثبت درس‌های خوانده‌شده در کورس</h2>
      <fieldset className="plan-course-fields" disabled={saving || disabled}>
        <div className="plan-course-filters">
          <label className="plan-input">
            <span id="course-subject-label">مضمون</span>
            <select aria-labelledby="course-subject-label" value={subject} onChange={(event) => setSubject(event.target.value)}>
              {subjects.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="plan-input">
            <span id="course-grade-label">صنف</span>
            <select aria-labelledby="course-grade-label" value={grade} onChange={(event) => {
              const next = grades.find((value) => String(value) === event.target.value);
              if (next !== undefined) setGrade(next);
            }}>
              {grades.map((value) => <option key={value} value={value}>صنف {faNum(value)}</option>)}
            </select>
          </label>
        </div>
        <div className="plan-course-chapters" role="group" aria-label="درس‌های کورس">
          {getCurriculumByGrade(subject, grade).map((node) => (
            <label key={node.id} className="plan-task-check">
              <input type="checkbox" checked={selected.includes(node.id)} onChange={() => toggle(node.id)} />
              <span>{node.title}</span>
            </label>
          ))}
        </div>
        {selected.length > 0 && (
          <ul className="plan-course-selections" aria-label="درس‌های انتخاب‌شده">
            {selected.map((id) => (
              <li key={id}>
                <button type="button" className="chip chip-btn" onClick={() => toggle(id)}
                  aria-label={`برداشتن انتخاب ${getCurriculumNode(id)?.title}`}>
                  {getCurriculumNode(id)?.title} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={addRevisions}>
          افزودن آزمون مرور فردا
        </button>
      </fieldset>
      {feedback && <p className="small" role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    </section>
  );
}
