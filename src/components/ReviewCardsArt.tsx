/** Stacked revision cards, drawn with the current feature palette. */
export default function ReviewCardsArt() {
  return (
    <svg viewBox="0 0 168 120" aria-hidden="true" focusable="false" className="review-art" fill="currentColor">
      <circle cx="87" cy="61" r="55" opacity=".08" />
      <circle cx="87" cy="61" r="47" fill="none" stroke="currentColor" opacity=".28" />
      <ellipse cx="87" cy="108" rx="64" ry="5" opacity=".14" />
      <g transform="rotate(-14 72 56)">
        <rect x="24" y="17" width="91" height="63" rx="8" opacity=".72" />
        <path d="M34 29h49M34 36h24" stroke="var(--feature-bg)" strokeWidth="3" strokeLinecap="round" opacity=".56" />
      </g>
      <g transform="rotate(-4 80 65)">
        <rect x="32" y="27" width="99" height="66" rx="8" fill="var(--feature-border)" stroke="currentColor" />
        <path d="M44 37h49" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="rotate(8 90 74)">
        <rect x="40" y="39" width="102" height="64" rx="8" fill="var(--feature-text)" />
        <g fill="none" stroke="var(--feature-bg)" strokeLinecap="round" strokeLinejoin="round">
          <path d="M52 56h36m-36 9h26m-26 20h58m-58 7h37" strokeWidth="3" opacity=".54" />
          <circle cx="117" cy="63" r="14" strokeWidth="3" />
          <path d="m110 63 5 5 9-11" strokeWidth="4" />
        </g>
      </g>
    </svg>
  );
}
