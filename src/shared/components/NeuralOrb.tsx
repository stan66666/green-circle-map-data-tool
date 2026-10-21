import { useEffect, useId, useRef, useState } from 'react';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

const vertices = Array.from({ length: 84 }, (_, i) => {
  const y = 1 - i / 83 * 2;
  const r = Math.sqrt(1 - y * y);
  const angle = i * 2.399963;
  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r };
});
const edges = vertices.flatMap((p, i) => vertices.slice(i + 1).flatMap((q, j) =>
  Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z) < .565 ? [[i,i+j+1] as const] : []));
function project(angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return vertices.map(p => {
    const x = p.x*cos + p.z*sin, z = p.z*cos - p.x*sin;
    const perspective = 260 / (260 - z * 30);
    return { x: 100 + x * 69 * perspective, y: 100 + p.y * 69 * perspective, z };
  });
}
const initial = project(0);

/** A rotating 3D mesh; decorative geometry never represents map evidence. */
export function NeuralOrb({ warm = false }: { warm?: boolean }) {
  const id = useId().replaceAll(':', '');
  const svg = useRef<SVGSVGElement>(null);
  const motion = useInterfaceSettingsStore(s => s.motionPreference);
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(media?.matches ?? false);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (motion !== 'standard' || systemReduced || !svg.current || typeof requestAnimationFrame !== 'function' || typeof cancelAnimationFrame !== 'function') return;
    const mesh = svg.current;
    const nodes = [...mesh.querySelectorAll<SVGCircleElement>('[data-vertex]')];
    const links = [...mesh.querySelectorAll<SVGPathElement>('[data-edge]')];
    let frame = 0, last = 0, inView = true;
    const start = performance.now();
    const tick = (time: number) => {
      if (!inView || document.visibilityState === 'hidden') return;
      frame = requestAnimationFrame(tick);
      if (time - last < 32) return;
      last = time;
      const points = project((time-start) * .00016);
      nodes.forEach((node,i) => {
        const p = points[i];
        node.setAttribute('cx',p.x.toFixed(2)); node.setAttribute('cy',p.y.toFixed(2));
        node.setAttribute('opacity',(.18+(p.z+1)*.3).toFixed(2));
      });
      links.forEach((link,i) => {
        const [a,b] = edges[i], p = points[a], q = points[b];
        link.setAttribute('d',`M${p.x.toFixed(2)} ${p.y.toFixed(2)}L${q.x.toFixed(2)} ${q.y.toFixed(2)}`);
        link.setAttribute('opacity',(.1+(p.z+q.z+2)*.09).toFixed(2));
      });
      mesh.dataset.rotation = ((time-start)*.00016).toFixed(3);
    };
    const resume = () => { cancelAnimationFrame(frame); if (inView && document.visibilityState !== 'hidden') frame = requestAnimationFrame(tick); };
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; resume(); }) : null;
    observer?.observe(mesh); document.addEventListener('visibilitychange', resume); resume();
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); document.removeEventListener('visibilitychange',resume); };
  }, [motion, systemReduced]);
  return <svg ref={svg} className={`neural-orb${warm ? ' neural-orb-warm' : ''}`} viewBox="0 0 200 200" aria-hidden="true">
    <defs><radialGradient id={`${id}-light`}><stop stopColor={warm ? '#ffda8f' : '#d6c8ff'} stopOpacity=".9" /><stop offset=".16" stopColor={warm ? '#dfa85a' : '#aa8cdf'} stopOpacity=".28" /><stop offset="1" stopColor="#161318" stopOpacity="0" /></radialGradient></defs>
    <circle className="neural-orb-aura" cx="100" cy="100" r="96" fill={`url(#${id}-light)`} />
    <g fill="none" stroke={warm ? '#c8bca6' : '#b6adc8'} strokeWidth=".45">
      {edges.map(([a,b],i) => <path data-edge={i} key={i} opacity={.1+(initial[a].z+initial[b].z+2)*.09} d={`M${initial[a].x} ${initial[a].y}L${initial[b].x} ${initial[b].y}`} />)}
    </g>
    {initial.map((p,i) => <circle data-vertex={i} key={i} cx={p.x} cy={p.y} r={p.z > .65 ? 1.2 : .65} fill="#ded8e8" opacity={.18+(p.z+1)*.3} />)}
    <g className="neural-orb-dust">{Array.from({length:16},(_,i)=><circle key={i} cx={100+Math.cos(i*2.39)*(82+i%3*7)} cy={100+Math.sin(i*2.39)*(82+i%3*7)} r={i%3===0?1.3:.7} fill={warm?'#dcc39b':'#c7b1e4'} opacity={.2+i%4*.12} />)}</g>
    <circle className="neural-orb-light" cx="100" cy="100" r="5" fill={warm ? '#ffe4b4' : '#e4d6ff'} />
  </svg>;
}
