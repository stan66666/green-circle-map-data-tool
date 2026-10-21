import { useId } from 'react';

/** Decorative circuit geometry only; no business values or actions. */
export function TechnologyNeonBackdrop() {
  const spectrumId = `neon-spectrum-${useId().replaceAll(':', '')}`;
  return <svg className="tech-neon-backdrop" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs><linearGradient id={spectrumId} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="var(--tech-route-color)" />
      <stop offset=".42" stopColor="var(--tech-route-color)" />
      <stop offset=".53" stopColor="#ff7caa" /><stop offset=".63" stopColor="#ffd27d" />
      <stop offset=".72" stopColor="#83f1ae" /><stop offset=".81" stopColor="#73deff" />
      <stop offset=".9" stopColor="#a39aff" /><stop offset="1" stopColor="#f39cff" />
    </linearGradient></defs>
    <g className="neon-circuit-traces" fill="none">
      <path d="M0 110H120L150 80H440L470 110H750M920 0V42L960 82H1200" />
      <path d="M0 610H74L112 648V740H360L400 780H690M1200 290H1160V550L1120 590V800" />
      <path d="M0 120H104L144 160H230M1200 300H1174V520L1136 558V760" />
    </g>
    <g className="neon-spectrum-traces" fill="none" stroke={`url(#${spectrumId})`}>
      <path d="M0 122H112L152 162H450L474 186H750M1200 305H1173V565L1133 605V800" />
      <path d="M0 622H65L100 662V751H355L390 790H685" />
    </g>
    <g className="neon-circuit-signals" fill="none">
      <path pathLength={1000} d="M0 110H120L150 80H440L470 110H750" />
      <path pathLength={1000} d="M1200 290H1160V550L1120 590V800" />
    </g>
    <g className="neon-circuit-terminals">
      {[[120,110],[440,80],[750,110],[74,610],[360,740],[1160,550],[920,42]].map(([x,y])=><circle key={`${x}-${y}`} cx={x} cy={y} r="3" />)}
    </g>
  </svg>;
}
