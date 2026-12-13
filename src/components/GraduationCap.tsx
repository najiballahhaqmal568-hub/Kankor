import { useId } from 'react';

/** Decorative illustration for the university shortlist. */
export default function GraduationCap() {
  const id = useId();
  return (
    <svg className="choice-cap" aria-hidden="true" focusable="false" viewBox="0 0 160 128" fill="currentColor">
      <defs>
        <linearGradient id={id} x2=".8" y2="1">
          <stop stopColor="var(--feature-text)" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".55" />
        </linearGradient>
      </defs>
      <circle cx="78" cy="70" r="51" opacity=".08" />
      <circle cx="78" cy="70" r="59" fill="none" stroke="currentColor" opacity=".18" />
      <ellipse cx="78" cy="117" rx="58" ry="5" opacity=".1" />
      <g transform="rotate(-10 80 98)">
        <path d="M33 90h91c8 0 8 19 0 19H33Z" fill={`url(#${id})`} />
        <ellipse cx="33" cy="99.5" rx="5" ry="9.5" fill="var(--feature-bg)" stroke="currentColor" strokeWidth="2" />
        <path d="M69 99l-5 17 7-3 5 5 3-15 4 14 4-5 7 2-7-15" fill="var(--feature-border)" />
        <path d="M68 90q7 9 0 19h17q7-10 0-19" fill="var(--feature-secondary)" />
        <path d="M73 90q7 9 0 19" stroke="currentColor" fill="none" />
      </g>
      <path d="M39 46v26q37 26 78 0V46" fill={`url(#${id})`} />
      <path d="M39 46v11l39 17 39-17V46" fill="var(--feature-bg)" opacity=".5" />
      <path d="M11 43v4l67 25 68-25v-4" />
      <path d="M11 43 78 18l68 25-68 25Z" fill={`url(#${id})`} stroke="var(--feature-text)" />
      <path d="M78 43l54 8" stroke="var(--feature-bg)" strokeWidth="2" />
      <ellipse cx="78" cy="42" rx="5" ry="2.5" fill="var(--feature-secondary)" />
      <path d="M132 51v19" stroke="var(--feature-text)" strokeWidth="2" />
      <circle cx="132" cy="71" r="3" />
      <path d="M130 74h4l3 15h-10Z" />
    </svg>
  );
}
