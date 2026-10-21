import { Children, cloneElement, isValidElement, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { NeuralOrb } from './NeuralOrb.js';

/** Selection changes presentation only; original cards retain all data and handlers. */
export function NeuralCatalog({ children, entries, category }: { children: ReactNode; entries: { id: string; name: string }[]; category: string }) {
  const [selectedId, select] = useState<string | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const selected = Math.max(0, entries.findIndex(entry => entry.id === selectedId));
  const grid = Children.toArray(children).find(isValidElement) as ReactElement<{ children?: ReactNode; className?: string }> | undefined;
  const cards = Children.toArray(grid?.props.children);
  const height = Math.max(440, entries.length * 40 + 36);
  return <div className="tech-catalog-console neural-catalog">
    <div className="neural-catalog-graph">
      <div className="neural-catalog-sheet" style={{ height }}>
        <svg className="neural-catalog-links" viewBox={`0 0 600 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {entries.map((entry, i) => <path key={entry.id} className={selected === i ? 'is-selected' : ''} d={`M110 280 C240 280, 225 ${i*40+38}, 348 ${i*40+38}`} />)}
          {entries.length > 0 && <path className="neural-signal-flow" pathLength={1000} d={`M110 280 C240 280, 225 ${selected*40+38}, 348 ${selected*40+38}`} />}
        </svg>
        <div className="neural-catalog-origin"><NeuralOrb /><strong>{category}</strong><span>{entries.length} 个对象</span><small>选择节点 · 浏览档案</small></div>
        <nav className="tech-object-index neural-catalog-nodes" aria-label={`${category}对象索引`}>
          {entries.map((entry, i) => <button type="button" key={entry.id} aria-pressed={selected === i} onClick={() => select(entry.id)} onDoubleClick={() => preview.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click()}><i aria-hidden="true" /><span>{entry.name}</span></button>)}
        </nav>
      </div>
    </div>
    <div className="tech-object-array neural-catalog-preview" ref={preview}>
      <header><span>对象档案</span><small>{category}</small></header>
      {grid && cloneElement(grid, {}, cards.map((card, i) => <div className="neural-preview-slot" key={entries[i]?.id ?? i} hidden={i !== selected}>{card}</div>))}
      {entries.length > 0 && <p className="neural-preview-help">点击档案查看完整技能、等级参数与来源。</p>}
    </div>
  </div>;
}
