import type { SubjectId } from '../data/schema';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import SubjectBadge from './SubjectBadge';
import ScaleProgress from './ScaleProgress';
import { SkeletonBar } from './Skeleton';

export function SubjectAccuracySkeleton({ count = 3 }: { count?: number }) {
  const { t } = useI18n();
  return (
    <div className="inset-group" aria-hidden="true">
      <h2 className="inset-row group-heading">{t('report.subjectBreakdown')}</h2>
      <div className="subject-accuracy">
        {Array.from({ length: count }, (_, index) => (
          <div className="inset-row subject-accuracy-row" key={index}>
            <SkeletonBar width="70%" /><SkeletonBar className="subject-progress" /><SkeletonBar width="2rem" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SubjectAccuracy({ rows, showCount = false }: {
  rows: readonly { subject: SubjectId; correct: number; total: number }[];
  showCount?: boolean;
}) {
  const { t, subjectLabel, lang } = useI18n();
  const ordered = [...rows].sort((a, b) => subjectLabel(a.subject).localeCompare(subjectLabel(b.subject), lang));

  return (
    <section className="inset-group" aria-label={t('report.subjectBreakdown')}>
      <h2 className="inset-row group-heading">{t('report.subjectBreakdown')}</h2>
      <ul className="subject-accuracy">
        {ordered.map(({ subject, correct, total }) => {
          const label = subjectLabel(subject);
          const percent = faPercent(total > 0 ? correct / total : 0);
          return (
            <li className="inset-row subject-accuracy-row" key={subject}>
              <SubjectBadge subject={subject} variant="inline" />
              <ScaleProgress className="subject-progress" value={correct} max={total}
                label={t('report.subjectPercent', { subject: label, percent })} />
              <bdi className="num-tabular">{showCount ? `${faNum(correct)} / ${faNum(total)}` : percent}</bdi>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
