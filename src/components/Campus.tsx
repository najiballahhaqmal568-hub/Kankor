import { useId } from 'react';

/** A decorative campus in the foothills. The chosen university is identified by text. */
export default function Campus() {
  const id = useId();
  return <svg viewBox="0 0 190 144" className="plan-campus" aria-hidden="true" focusable="false" fill="currentColor">
    <defs>
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor="currentColor" stopOpacity="0" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".24" />
      </linearGradient>
      <pattern id={id + 'w'} width="11" height="17" patternUnits="userSpaceOnUse">
        <path d="M2 2h7v12H2Z" fill="var(--feature-bg)" />
        <path d="M5 2v12M2 6h7" stroke="currentColor" opacity=".5" />
      </pattern>
    </defs>
    <circle cx="73" cy="83" r="70" fill={`url(#${id})`} />
    <circle cx="47" cy="39" r="15" opacity=".84" />
    <path d="m0 66 19-18 11 4 14-6 15 10 26-23 10 9 10-5 21 16 9-4 40 27H0Z" opacity=".24" />
    <path d="m63 53 22-20 10 9 10-5 18 14-18-9-5 5-14-6-5 6-1-4Z" opacity=".55" />
    <path d="M0 64 24 52l32 18 19-10 8 2 26-10 43 18 19 25H0Z" fill="var(--feature-bg)" opacity=".7" />
    <path d="M0 69h143v53H0z" opacity=".7" />
    <path d="M0 74h143v43H0z" fill={`url(#${id}w)`} />
    <path d="M0 68h144v4H0zm0 29h143v2H0zm0 19h143v4H0z"/>
    <path d="M37 62 75 44l38 18v57H37Z" fill="var(--feature-bg)" />
    <path d="m33 63 42-21 42 21v4H33Zm10-2h64L75 46Z" fillRule="evenodd" />
    <circle cx="75" cy="55" r="4" />
    {[39, 51, 63, 82, 94, 106].map(x => <path key={x} transform={`translate(${x} 68)`} d="M-1 0h9v4H7v38h1v4h-9v-4h1V4h-1Z"/>)}
    <path d="M33 116h85v3H33zm-3 4h90v3H30zm-4 4h98v3H26zM0 128h164v1H0zm39 5h72v1H39z" opacity=".85" />
    {[8,23,127,144,157].map((x,i) => <g key={x} transform={`translate(${x} 126) scale(${[1.25,.76,.83,1.12,.58][i]})`}>
      <path d="M0-60C-5-48-14-4-2-6L0 0l2-6C16-3 4-52 0-60" fill="var(--feature-bg)" />
      <path d="M0-60Q-16-5-2-6L0-48Q3-24 6-17 6-41 0-60" opacity=".58" />
    </g>)}
    <path d="M105 21q6-2 9 3 2-7 8-7m-43 6q4-1 6 2 1-5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
  </svg>;
}
