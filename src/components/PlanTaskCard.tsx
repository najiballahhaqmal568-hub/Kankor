import { useEffect, useRef } from 'react';
import { useI18n } from '../lib/i18n';
import { Link } from 'react-router-dom';
import { getCurriculumNode } from '../data/curriculum';
import type { PlanTask } from '../data/plannerSchema';
import { activityLabels as dariActivities } from '../data/locales/fa-AF';
import { activityLabels as pashtoActivities } from '../data/locales/ps-AF';
import { localizePlanReason, localizePlanTaskTitle } from '../lib/planCopy';
import { faNum } from '../lib/format';
import SubjectBadge from './SubjectBadge';
import LessonLink from './LessonLink';
import { LESSON_BRIEFS } from '../data/lessonBriefs';
import GradeLabel from './GradeLabel';

interface Props {
  task: PlanTask;
  busy?: boolean;
  focused?: boolean;
  subjectQuestionCount?: number;
  onToggle: (id: string) => void;
}

export default function PlanTaskCard({ task, busy, focused, onToggle, subjectQuestionCount }: Props) {
  const { lang, t } = useI18n();
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) item.current?.focus();
  }, [focused]);
  const historical = task.status === 'rescheduled' || task.status === 'dropped';
  const node = task.nodeId ? getCurriculumNode(task.nodeId) : undefined;
  const activity = (lang === 'ps-AF' ? pashtoActivities : dariActivities)[task.activity];
  const title = node?.title ?? localizePlanTaskTitle(task.title, lang);
  const book = node?.kind === 'memorization' ? node.textbookRef : undefined;
  const chapterPractice = task.activity === 'study_practice' || task.activity === 'next_day_test' ||
    task.activity === 'course_revision_test';
  const targetedReview = task.activity === 'rapid_review' || task.activity === 'remediation';
  const formulaReview = task.activity === 'formula_review';
  const hasBank = (subjectQuestionCount ?? 0) > 0;
  const subjectBankPath = task.subject === 'mixed' ? '/bank' : `/bank?${new URLSearchParams({ subject: task.subject })}`;

  return (
    <li ref={item} tabIndex={focused ? -1 : undefined} aria-current={focused ? true : undefined} className={`inset-row plan-task-card${historical ? ' plan-task-historical' : ''}`}>
      <div className="plan-task-main">
        {historical ? (
          <strong>{title}</strong>
        ) : (
          <label className="plan-task-check">
            <input type="checkbox" checked={task.status === 'done'} disabled={busy}
              aria-label={node ? t('task.topicActivity', { topic: title, activity }) : title} onChange={() => onToggle(task.id)} />
            <span>{title}</span>
          </label>
        )}
        <span className="plan-duration small num-tabular">{t('task.minutes', { minutes: faNum(task.estMinutes) })}</span>
      </div>
      <div className="plan-meta small muted">
        {(node || targetedReview) && task.subject !== 'mixed' && <SubjectBadge subject={task.subject} variant="inline" />}
        {node && <GradeLabel grade={node.grade} />}
        <span>{activity}</span>
      </div>
      {book && <p className="small muted">{faNum(book.edition)}{book.pages ? ` · ${faNum(book.pages)}` : ''}</p>}

      {historical ? (
        <p className="small">
          <strong>{t(task.status === 'rescheduled' ? 'task.moved' : 'task.dropped')}</strong>
          {task.reason && <> · {localizePlanReason(task.reason, lang)}</>}
        </p>
      ) : (node || chapterPractice || targetedReview || formulaReview || task.activity === 'srs_review' ||
        task.activity === 'simulation') && (
        <div className="row">
          <LessonLink nodeId={node?.id} />
          {(task.activity === 'srs_review' || formulaReview) && <Link className="btn" to="/review">{t('common.goToReview')}</Link>}
          {formulaReview && <p className="small muted">{t('task.calmReview')}</p>}
          {formulaReview && LESSON_BRIEFS.length > 0 && <Link className="btn" to="/cheat-sheets">{t('lesson.sheets')}</Link>}
          {formulaReview && <Link className="btn" to="/survival">{t('survival.entry')}</Link>}
          {task.activity === 'simulation' && <Link className="btn" to="/exam">{t('task.goToExam')}</Link>}
          {targetedReview && <Link className="btn" to={subjectBankPath}>{t('task.goToBank')}</Link>}
          {chapterPractice && node && hasBank && (
            <Link className="btn" to={`/bank?${new URLSearchParams({ subject: task.subject, topic: node.title })}`}>
              {t('task.topicQuestions')}
            </Link>
          )}
          {chapterPractice && subjectQuestionCount === 0 && (
            <p className="small muted">{t('task.bankIncomplete')}</p>
          )}
        </div>
      )}
    </li>
  );
}
