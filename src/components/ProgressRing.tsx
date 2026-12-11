import { faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function ProgressRing({ ratio, label }: { ratio: number; label?: string }) {
  const { lang } = useI18n();
  const percent = Math.max(0, Math.min(1, ratio));
  const text = faPercent(percent, lang);
  return <span className="progress-ring" role={label ? 'progressbar' : undefined}
    aria-label={label} aria-valuenow={label ? Math.round(percent * 100) : undefined}
    aria-valuetext={label ? text : undefined}>
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle className="progress-ring-track" cx="32" cy="32" r="28" />
      {percent > 0 && <circle className="progress-ring-fill" cx="32" cy="32" r="28" pathLength="100"
        strokeDasharray="100" strokeDashoffset={100 * (1 - percent)} transform="rotate(-90 32 32)" />}
    </svg>
    <bdi className="num-tabular">{text}</bdi>
  </span>;
}
