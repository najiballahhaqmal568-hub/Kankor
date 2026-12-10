import type { CSSProperties } from 'react';
import { getSubjectVisual } from '../data/subjectVisuals';
import { useI18n } from '../lib/i18n';
import MathText from './MathText';

export function SubjectIcon({ subject, size = 16 }: { subject: string; size?: 16 | 18 }) {
  const { path } = getSubjectVisual(subject);
  return <svg className="subject-icon" width={size} height={size} viewBox="0 0 18 18" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false"><path d={path} /></svg>;
}

export default function SubjectBadge({ subject, variant = 'pill', search }: {
  subject: string;
  variant?: 'pill' | 'inline' | 'icon';
  search?: string;
}) {
  const { subjectLabel } = useI18n();
  const { key } = getSubjectVisual(subject);
  const style = {
    '--subject-ink': `var(--subj-${key})`,
    '--subject-soft': `var(--subj-${key}-soft)`,
  } as CSSProperties;

  return <span className={`subject-badge subject-badge-${variant}`} style={style} data-subject-visual={key}>
    <SubjectIcon subject={subject} />
    <span className={variant === 'icon' ? 'sr-only' : undefined}>
      {search ? <MathText text={subjectLabel(subject)} search={search} /> : subjectLabel(subject)}
    </span>
  </span>;
}
