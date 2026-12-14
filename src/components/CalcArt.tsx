import type { CalcCategory } from '../data/calcClub';

/** A stopwatch and set square, using the reading theme's cover palette. */
export function CalcArt() {
  return <svg className="calc-art" viewBox="0 0 132 104" aria-hidden="true" focusable="false" fill="currentColor">
    <circle cx="68" cy="54" r="49" opacity=".07" />
    <g transform="rotate(-13 61 53)">
      <path d="M56 8h10v14H56zM82 25l8-9 8 7-9 10z" opacity=".7" />
      <rect x="49" y="3" width="24" height="9" rx="3" />
      <circle cx="61" cy="55" r="39" />
      <circle cx="61" cy="55" r="34" fill="var(--feature-bg)" />
      <path d="M61 55V25a30 30 0 0 1 25 46Z" opacity=".28" />
      <g stroke="currentColor" strokeLinecap="round">
        <path d="M61 26v4m0 50v4M32 55h4m50 0h4M41 35l2 2m0 36-2 2m40-40-2 2" strokeWidth="3" />
        <path d="m46 47 15 8 13-16" strokeWidth="4" />
      </g>
      <circle cx="61" cy="55" r="4" />
    </g>
    <g transform="rotate(9 92 77)">
      <path d="M62 96h56V40Z" stroke="var(--feature-bg)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M86 86h22V64Z" fill="var(--feature-bg)" />
      <path d="M79 94v-3m8 3v-3m8 3v-3m8 3v-3m8 3v-3" stroke="var(--feature-bg)" strokeWidth="2" />
    </g>
  </svg>;
}

const shapes: Record<CalcCategory, string> = {
  decimal_roots: 'M2 12h3l4 8 5-16h8M15 11l6 6m0-6-6 6',
  powers_of_ten: 'M3 20 20 3M10 3h10v10M3 14h6v6',
  logs_exponents: 'M3 3v18h18M6 18C8 8 12 6 21 5',
  trig_angles: 'M3 19h18M3 19 18 4M13 19a10 10 0 0 0-3-7M18 9v2m0 3v2',
  units_chem: 'M8 3h8m-6 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 13h8m-6 4h.1m3 1h.1',
  fast_percent_digits: 'M5 19 19 5M10 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m10 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
};

export function CalcIcon({ category }: { category: CalcCategory }) {
  return <svg className="calc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={shapes[category]} />
  </svg>;
}
