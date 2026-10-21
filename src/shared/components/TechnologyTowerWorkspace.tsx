import { useState, type ReactNode } from 'react';
import { NeuralOrb } from './NeuralOrb.js';

export function TechnologyTowerWorkspace({ entries, category, renderDetail, onExpand }: {
  entries: { id: string; name: string }[];
  category: string;
  renderDetail: (id: string) => ReactNode;
  onExpand?: (id: string, opener: HTMLButtonElement) => void;
}) {
  const [selectedId, select] = useState<string | null>(null);
  const selected = entries.find(entry => entry.id === selectedId) ?? entries[0];
  return <div className="technology-data-workspace">
    <aside className="technology-data-index">
      <header><div className="technology-index-orb" aria-hidden="true"><NeuralOrb /></div><strong>对象列表</strong><span>{entries.length}</span></header>
      <nav aria-label={`${category}对象索引`} className="technology-data-nodes">
        {entries.map(entry => <button key={entry.id} type="button" aria-label={`查看${entry.name}`} aria-pressed={selected?.id === entry.id} onClick={() => select(entry.id)}><span>{entry.name}</span><small aria-hidden="true">{selected?.id === entry.id ? '当前' : '查看'}</small></button>)}
      </nav>
    </aside>
    <section className="technology-data-reading" aria-label={`${category}阅读区`}>
      <header><span>属性与技能</span>{selected && onExpand && <button className="button button-secondary" type="button" onClick={event => onExpand(selected.id, event.currentTarget)}>展开档案</button>}</header>
      {selected ? renderDetail(selected.id) : <p>当前筛选条件下没有记录。</p>}
    </section>
  </div>;
}
