import { useId, type ReactNode } from 'react';

/** Decorative geometry has no data meaning; identity and commands remain caller-owned. */
export function ArchiveGeometry({ variant = 'technology' }: { variant?: 'technology' | 'anime' }) {
  const id = useId().replaceAll(':', '');
  return <svg className={`archive-geometry archive-geometry-${variant}`} viewBox="0 0 600 600" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id={`${id}-halo`}><stop stopColor={variant === 'technology' ? '#42e8cf' : '#ecc382'} stopOpacity=".25" /><stop offset="1" stopColor="#536cff" stopOpacity="0" /></radialGradient>
      <linearGradient id={`${id}-edge`} x1="70" y1="70" x2="520" y2="510" gradientUnits="userSpaceOnUse"><stop stopColor="#66f2de" /><stop offset=".5" stopColor="#81b9ff" /><stop offset="1" stopColor="#b194ff" /></linearGradient>
      <linearGradient id={`${id}-core`} x1="210" y1="180" x2="400" y2="410" gradientUnits="userSpaceOnUse"><stop stopColor="#42e8cf" stopOpacity=".3" /><stop offset="1" stopColor="#5867bd" stopOpacity=".05" /></linearGradient>
      <linearGradient id={`${id}-energy`} x1="140" y1="135" x2="440" y2="470" gradientUnits="userSpaceOnUse"><stop stopColor="#9affeb" /><stop offset=".46" stopColor="#57d8ff" /><stop offset="1" stopColor="#bc97ff" /></linearGradient>
      <radialGradient id={`${id}-reactor`}><stop stopColor="#b5fff1" stopOpacity=".75" /><stop offset=".4" stopColor="#55e7d9" stopOpacity=".28" /><stop offset="1" stopColor="#2cbdd2" stopOpacity="0" /></radialGradient>
      <filter id={`${id}-bloom`} x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="3" /></filter>
      <clipPath id={`${id}-instrument`}><circle cx="300" cy="300" r="208" /></clipPath>
    </defs>
    <circle cx="300" cy="300" r="295" fill={`url(#${id}-halo)`} />
    <g className="geometry-observation-cage" stroke={`url(#${id}-energy)`}>
      <path d="M151 85h55M394 85h55l66 66v55M515 394v55l-66 66h-55M206 515h-55l-66-66v-55M85 206v-55l66-66" strokeWidth="2" strokeOpacity=".65" />
      <path d="M172 101h256l71 71v256l-71 71H172l-71-71V172l71-71Z" strokeOpacity=".18" />
      <path d="M153 144h38m-19-19v38M409 144h38m-19-19v38M153 456h38m-19-19v38M409 456h38m-19-19v38" strokeOpacity=".55" />
      <path d="M101 275h27m-27 10h13m-13 10h13m-13 10h13m-13 10h27M472 275h27m-13 10h13m-13 10h13m-13 10h13m-27 10h27" strokeOpacity=".55" />
      <ellipse cx="300" cy="462" rx="129" ry="25" fill={`url(#${id}-core)`} strokeOpacity=".5" />
      <path d="M171 462h258M300 437v50" strokeOpacity=".2" />
      <path d="M236 80h128M236 520h128" strokeWidth="3" strokeDasharray="18 6 2 6" strokeOpacity=".4" />
    </g>
    <circle className="geometry-reactor-light" cx="300" cy="300" r="180" fill={`url(#${id}-reactor)`} />
    <g className="geometry-instrument-rim" stroke={`url(#${id}-energy)`}>
      <circle cx="300" cy="300" r="237" strokeWidth="9" strokeOpacity=".15" />
      <circle cx="300" cy="300" r="237" strokeWidth="2" strokeDasharray="145 42 18 22 70 35" />
      {Array.from({ length: 48 }, (_, index) => <path key={index} d={index % 4 === 0 ? 'M300 50v15' : 'M300 54v6'} transform={`rotate(${index * 7.5} 300 300)`} strokeWidth={index % 4 === 0 ? 2 : 1} strokeOpacity={index % 4 === 0 ? .85 : .35} />)}
      <g className="geometry-energy-spin"><circle cx="300" cy="300" r="183" strokeWidth="3" strokeDasharray="95 47 4 47" /><circle cx="300" cy="300" r="192" strokeOpacity=".4" strokeDasharray="1 10" /></g>
    </g>
    <g clipPath={`url(#${id}-instrument)`}><g className="geometry-scan"><path d="M88 182h424" stroke="#97fff0" strokeOpacity=".7" /><path d="M88 184h424" stroke="#64e8da" strokeWidth="14" strokeOpacity=".08" /></g></g>
    <g stroke={`url(#${id}-energy)`} strokeWidth="3" filter={`url(#${id}-bloom)`} opacity=".6"><path d="m300 177 107 62v122l-107 62-107-62V239l107-62Z" /><ellipse cx="300" cy="300" rx="255" ry="94" transform="rotate(-28 300 300)" /></g>
    <g stroke={`url(#${id}-edge)`}>
      <circle cx="300" cy="300" r="229" strokeOpacity=".22" />
      <circle cx="300" cy="300" r="211" strokeOpacity=".3" strokeDasharray="2 12" />
      <g className="geometry-orbit"><ellipse cx="300" cy="300" rx="255" ry="94" transform="rotate(-28 300 300)" strokeOpacity=".65" /><ellipse cx="300" cy="300" rx="255" ry="94" transform="rotate(48 300 300)" strokeOpacity=".3" /><path d="M65 206 167 133M442 127 525 249M406 483 285 536" strokeWidth="3" strokeLinecap="round" /></g>
      <g strokeOpacity=".25"><path d="M300 51v91m0 316v91M51 300h91m316 0h91M121 121l59 59m240 240 59 59M121 479l59-59m240-240 59-59" /><circle cx="300" cy="300" r="157" /><ellipse cx="300" cy="300" rx="157" ry="48" /><ellipse cx="300" cy="300" rx="65" ry="157" /></g>
      <path d="m300 177 107 62v122l-107 62-107-62V239l107-62Z" fill={`url(#${id}-core)`} strokeOpacity=".75" />
      <path d="m193 239 107 62 107-62M300 301v122M300 177v124" strokeOpacity=".55" />
      <path d="m245 266 55-32 55 32v65l-55 32-55-32v-65Z" fill="#101f36" fillOpacity=".5" strokeOpacity=".9" />
      <path d="m245 266 55 32 55-32M300 298v65" />
    </g>
    <g fill={variant === 'technology' ? '#8dfff0' : '#f5dca9'}><circle cx="76" cy="395" r="4" /><circle cx="526" cy="203" r="4" /><circle cx="300" cy="71" r="3" /><circle cx="300" cy="529" r="3" /></g>
  </svg>;
}

export function ArchiveStage({ theme, identity, actions, status }: {
  theme: 'minimal' | 'technology' | 'anime'; identity: ReactNode; actions: ReactNode; status: ReactNode;
}) {
  if (theme === 'minimal') return <header className="archive-cover"><span className="cover-chapter" aria-hidden="true">WORKSPACE / 本地资料索引</span>{identity}{actions}{status}</header>;
  if (theme === 'technology') return <header className="archive-cover command-observatory">
    <div className="observatory-field"><ArchiveGeometry /><span className="observatory-projection projection-archive" aria-hidden="true"><i />MAP ARCHIVE<span>地图馆藏</span></span><span className="observatory-projection projection-records" aria-hidden="true"><i />OBJECT RECORDS<span>对象档案</span></span><span className="observatory-axis" aria-hidden="true">MAP / OBJECT / REVISION</span></div>
    <div className="observatory-introduction"><span className="cover-chapter" aria-hidden="true">GREEN CIRCLE / LOCAL ARCHIVE</span>{identity}{actions}</div>
    <div className="observatory-status-dock">{status}</div>
  </header>;
  return <header className="archive-cover atlas-gateway">
    <div className="atlas-landscape"><img className="fresh-hero-art" src={new URL('../../assets/theme/fresh/atlas-observatory.webp', import.meta.url).href} alt="世界图鉴馆中的环形地图台、观测仪与远方浮岛" /><span className="atlas-landscape-caption" aria-hidden="true">THE ATLAS OF GREEN CIRCLE</span></div>
    <div className="atlas-title-page"><span className="cover-chapter" aria-hidden="true">世界图鉴 · 序章</span>{identity}{actions}{status}<span className="atlas-title-ornament" aria-hidden="true">✧</span></div>
  </header>;
}
