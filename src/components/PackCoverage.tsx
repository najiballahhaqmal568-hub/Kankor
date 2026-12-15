import { CURRICULUM_GRADES } from '../data/curriculum';
import type { QuestionPackMeta } from '../data/packSchema';
import type { GradeLevel } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function PackSize({ bytes }: { bytes: number }) {
  const { t, lang } = useI18n();
  return bytes < 1024 * 1024
    ? t('packs.kilobytes', { size: faNum(Math.ceil(bytes / 1024), lang) })
    : t('packs.megabytes', { size: faNum((bytes / (1024 * 1024)).toFixed(1).replace('.', '٫'), lang) });
}

export default function PackCoverage({ pack, selected }: { pack: QuestionPackMeta; selected?: GradeLevel }) {
  const { lang, t } = useI18n();
  const counts = pack.gradeCounts;
  if (!counts) return <p className="small muted">{t('packs.unknownGrades')}</p>;
  return (
    <dl className="pack-coverage num-tabular">
      {CURRICULUM_GRADES.map(grade => (
        <div key={grade} data-selected={selected === grade || undefined}>
          <dt>{t('common.gradeNumber', { grade: faNum(grade, lang) })}</dt>
          <dd>{t('packs.count', { count: faNum(counts[grade], lang) })}</dd>
        </div>
      ))}
    </dl>
  );
}
