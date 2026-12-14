/** Local artwork for the exam desk. Ink and paper follow the reading theme. */
export function FormSheetArt() {
  return <svg viewBox="0 0 174 110" className="form-sheet-art" aria-hidden="true" focusable="false" fill="currentColor">
    <ellipse cx="87" cy="99" rx="72" ry="7" opacity=".08" />
    <circle cx="87" cy="55" r="53" opacity=".06" />
    <g transform="rotate(9 100 53)">
      <rect x="67" y="12" width="66" height="85" rx="6" opacity=".25" />
      <path d="M119 23h8m-8 6h8m-8 6h8" stroke="currentColor" opacity=".4" />
    </g>
    <g transform="rotate(-9 79 54)">
      <rect x="43" y="9" width="72" height="90" rx="7" />
      <rect x="48" y="14" width="62" height="80" rx="3" fill="var(--surface)" />
      <rect x="63" y="6" width="32" height="13" rx="4" />
      <path d="M72 12h14" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
      <path d="M56 28h36m-36 7h22" stroke="currentColor" strokeWidth="3" opacity=".5" strokeLinecap="round" />
      {[1, 3, 0, 2].map((answer, row) => <g key={row} transform={`translate(60 ${47 + row * 12})`}>
        {[0, 1, 2, 3].map((option) => <circle key={option} cx={option * 12} cy="0" r="3.5" stroke="currentColor"
          strokeWidth="1.5" fill={option === answer ? 'currentColor' : 'none'} />)}
      </g>)}
    </g>
    <g transform="rotate(35 128 58)" stroke="var(--surface)" strokeWidth="2" strokeLinejoin="round">
      <path d="M121 84V25a7 7 0 0 1 14 0v59l-7 14Z" />
      <path d="M121 32h14m-14 52h14m-7-52v52" fill="none" />
    </g>
  </svg>;
}

export function MatchArt({ classroom }: { classroom: boolean }) {
  return <svg className="match-art" viewBox="0 0 94 80" aria-hidden="true" focusable="false" fill="currentColor">
    <circle cx="47" cy="40" r="38" opacity=".09" />
    {classroom ? <g transform="rotate(-8 47 40)">
      <rect x="19" y="20" width="64" height="40" rx="4" opacity=".4" />
      <rect x="12" y="14" width="67" height="42" rx="5" />
      <path d="M19 21h53v28H19z" fill="var(--feature-bg)" />
      <path d="M26 30h20M26 39h12m14 0 5 4 9-13" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
      <path d="M36 54 26 67m29-13 10 13" stroke="currentColor" strokeWidth="5" />
    </g> : <>
      <path d="M31 24H15q0 21 22 21m26-21h16q0 21-22 21" stroke="currentColor" strokeWidth="5" fill="none" />
      <path d="M27 16h40c0 22-4 32-17 35v7l13 5v4H31v-4l13-5v-7C31 48 27 38 27 16Z" />
      <path d="m47 22 3 7 8 1-6 6 2 8-7-4-7 4 1-8-5-6 8-1Z" fill="var(--feature-bg)" />
    </>}
  </svg>;
}
