import { applyFontSize, FONT_SIZES, useFontSize } from '../lib/settings';
import { useI18n } from '../lib/i18n';

export const readingSizeLabels = { sm: 'settings.small', md: 'settings.normal', lg: 'settings.large' } as const;

export default function ReadingSize({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const current = useFontSize();
  if (compact) {
    const label = t('study.readingSize', { size: t(readingSizeLabels[current]) });
    return (
      <button type="button" className="btn study-font-button" aria-label={label} title={label}
        onClick={() => applyFontSize(FONT_SIZES[(FONT_SIZES.indexOf(current) + 1) % FONT_SIZES.length])}>
        <span aria-hidden="true">آ</span>
      </button>
    );
  }
  return (
    <div className="segmented-control" role="group" aria-label={t('settings.fontSize')}>
      {FONT_SIZES.map((size) => (
        <button key={size} type="button" aria-pressed={size === current} onClick={() => applyFontSize(size)}>
          {t(readingSizeLabels[size])}
        </button>
      ))}
    </div>
  );
}
