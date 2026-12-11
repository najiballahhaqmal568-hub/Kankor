import { Link } from 'react-router-dom';
import { getLessonBrief, lessonPath } from '../data/lessonBriefs';
import { useI18n } from '../lib/i18n';

export default function LessonLink({ nodeId, className = 'btn lesson-link' }: { nodeId?: string; className?: string }) {
  const { t } = useI18n();
  const lesson = getLessonBrief(nodeId);
  if (!lesson) return null;
  return <Link className={className} to={lessonPath(lesson.nodeId)}>{t('lesson.brief')}</Link>;
}
