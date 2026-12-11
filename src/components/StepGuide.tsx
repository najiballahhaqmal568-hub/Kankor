import { faNum } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';

export default function StepGuide({ reason, steps }: {
  reason: TranslationKey;
  steps: readonly TranslationKey[];
}) {
  const { t, lang } = useI18n();

  return (
    <div className="step-guide">
      <p className="small muted guide-note">{t(reason)}</p>
      <ol className="step-guide-list" role="list" aria-label={t('guide.steps')}>
        {steps.map((key, index) => (
          <li key={key}>
            <bdi className="step-guide-number num-tabular">{faNum(index + 1, lang)}</bdi>
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
