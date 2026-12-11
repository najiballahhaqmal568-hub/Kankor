import { Link, Navigate } from 'react-router-dom';
import { ContextBackLink } from '../components/ContextNavigation';
import MathText from '../components/MathText';
import SubjectBadge from '../components/SubjectBadge';
import { LESSON_BRIEFS, lessonPath, lessonTitle } from '../data/lessonBriefs';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function CheatSheets() {
  const { lang, t } = useI18n();
  if (!LESSON_BRIEFS.length) return <Navigate to="/bank" replace />;
  return <div className="reading-list stack lesson-page">
    <ContextBackLink to="/bank" label="context.backBank" />
    <h1 className="page-title">{t('lesson.sheets')}</h1>
    <p className="small muted">{t('lesson.catalogIntro', { count: faNum(LESSON_BRIEFS.length) })}</p>
    <ul className="quiet-list inset-group">
      {LESSON_BRIEFS.map((lesson) => <li key={lesson.nodeId}>
        <Link className="quiet-link inset-row lesson-catalog-row" to={lessonPath(lesson.nodeId)}>
          <div className="lesson-catalog-copy">
            <strong><MathText text={faNum(lessonTitle(lesson, lang))} /></strong>
            <div className="row small muted">
              <SubjectBadge subject={lesson.node.subject} />
              <span>{t('common.gradeNumber', { grade: faNum(lesson.node.grade) })}</span>
            </div>
          </div>
          <span className="row-chevron" aria-hidden="true" />
        </Link>
      </li>)}
    </ul>
  </div>;
}
