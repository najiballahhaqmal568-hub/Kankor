/** Ruled revision pad and pencil, tinted by the cover in each reading theme. */
export default function BookletArt() {
  return <svg className="booklet-art" viewBox="0 0 116 88" fill="currentColor" aria-hidden="true" focusable="false">
    <circle cx="57" cy="44" r="42" opacity=".08" />
    <g transform="rotate(-10 54 44)">
      <rect x="26" y="12" width="56" height="68" rx="7" opacity=".41" />
      <rect x="23" y="8" width="56" height="68" rx="6" />
      <g stroke="var(--feature-bg)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M26 17h50" opacity=".2" />
        <path d="M32 6v8m9-8v8m9-8v8m9-8v8m9-8v8" strokeWidth="3" />
        <path d="M33 28h34M33 37h28M33 46h18M33 62h12" strokeWidth="2.5" opacity=".47" />
        <path d="m52 59 5 5 10-12" strokeWidth="3" />
      </g>
    </g>
    <g transform="rotate(30 86 48)" stroke="var(--feature-bg)" strokeWidth="2" strokeLinejoin="round">
      <path d="M80 66V20q0-4 4-4h4q4 0 4 4v46l-6 11Z" />
      <path d="M80 25h12M80 66h12M86 25v41" fill="none" />
    </g>
  </svg>;
}
