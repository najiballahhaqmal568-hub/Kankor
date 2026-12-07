import { useI18n } from '../lib/i18n';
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
  const { t, subjectLabel } = useI18n();
  const [subject, setSubject] = useState<SubjectId>(subjects[0]);
  const [grade, setGrade] = useState<GradeLevel>(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ count: number } | { error: true }>();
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
      setFeedback({ count: added.length });
    } catch {
      setFeedback({ error: true });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="card stack">
      <h2>{t('course.title')}</h2>
      <fieldset className="plan-course-fields" disabled={saving || disabled}>
        <div className="plan-course-filters">
          <label className="plan-input">
            <span id="course-subject-label">{t('common.subject')}</span>
            <select aria-labelledby="course-subject-label" value={subject} onChange={(event) => setSubject(event.target.value)}>
              {subjects.map((name) => <option key={name} value={name}>{subjectLabel(name)}</option>)}
            </select>
          </label>
          <label className="plan-input">
            <span id="course-grade-label">{t('common.grade')}</span>
            <select aria-labelledby="course-grade-label" value={grade} onChange={(event) => {
              const next = grades.find((value) => String(value) === event.target.value);
              if (next !== undefined) setGrade(next);
            }}>
              {grades.map((value) => <option key={value} value={value}>{t('common.gradeNumber', { grade: faNum(value) })}</option>)}
            </select>
          </label>
        </div>
        <div className="plan-course-chapters" role="group" aria-label={t('course.lessons')}>
          {getCurriculumByGrade(subject, grade).map((node) => (
            <label key={node.id} className="plan-task-check">
              <input type="checkbox" checked={selected.includes(node.id)} onChange={() => toggle(node.id)} />
              <span>{node.title}</span>
            </label>
          ))}
        </div>
        {selected.length > 0 && (
          <ul className="plan-course-selections" aria-label={t('course.selectedLessons')}>
            {selected.map((id) => (
              <li key={id}>
                <button type="button" className="chip chip-btn" onClick={() => toggle(id)}
                  aria-label={t('course.removeLesson', { lesson: getCurriculumNode(id)?.title ?? id })}>
                  {getCurriculumNode(id)?.title} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={addRevisions}>
          {t('course.addTomorrowReview')}
        </button>
      </fieldset>
      {feedback && (
        <p className="small" role={'error' in feedback ? 'alert' : 'status'}>
          {'error' in feedback ? t('course.saveError') : feedback.count
            ? t('course.reviewsAdded', { count: faNum(feedback.count) })
            : t('course.alreadyScheduled')}
        </p>
      )}
    </section>
  );
}
