import { useI18n } from '../lib/i18n';
import type { GradeLevel } from '../data/schema';
import { faNum } from '../lib/format';

export default function GradeLabel({ grade }: { grade?: GradeLevel }) {
  const { t } = useI18n();
  if (grade === undefined) return null;
  return <span className="grade-label num-tabular">{t('common.gradeNumber', { grade: faNum(grade) })}</span>;
}
