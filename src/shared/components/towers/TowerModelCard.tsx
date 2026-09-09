import { useState } from 'react';
import { Shield, Swords } from 'lucide-react';
import { getGrowthTowerModel } from './growth-tower-models.js';
import { getHeroTowerModel } from './hero-tower-models.js';

interface TowerModelCardProps {
  category: 'growth' | 'hero';
  towerId: string | null;
  name: string;
  disabled: boolean;
  onOpen: (button: HTMLButtonElement) => void;
}

export function TowerModelCard({ category, towerId, name, disabled, onOpen }: TowerModelCardProps) {
  const model = category === 'hero' ? getHeroTowerModel(towerId) : getGrowthTowerModel(towerId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageReady = model && model.url !== failedUrl;
  const CategoryIcon = category === 'hero' ? Swords : Shield;
  const categoryLabel = category === 'hero' ? '英雄塔' : '成长塔';

  return (
    <article className="tower-model-item" role="listitem" aria-label={name}>
      <button
        className="tower-model-card"
        data-tower-id={towerId ?? undefined}
        type="button"
        aria-label={`查看中文技能 ${name}`}
        aria-haspopup="dialog"
        title={disabled ? '地图资料正在加载' : `查看${name}中文技能`}
        disabled={disabled}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <span className="tower-model-header">
          <span className="tower-model-category"><CategoryIcon size={13} aria-hidden="true" />{categoryLabel}</span>
          {model && <span className="tower-model-index" aria-hidden="true">{String(model.ordinal).padStart(2, '0')} / {model.total}</span>}
        </span>
        <span className="tower-model-art">
          <strong className="tower-model-name tower-catalog-name">{name}</strong>
          {imageReady
            ? <img className="tower-model-image" src={model.url} alt={`${name}模型展示图`} width={640} height={720} loading="lazy" decoding="async" draggable="false" onError={() => setFailedUrl(model.url)} />
            : <span className="tower-model-unavailable"><CategoryIcon size={48} aria-hidden="true" /><span>模型图未收录</span></span>}
        </span>
      </button>
    </article>
  );
}
