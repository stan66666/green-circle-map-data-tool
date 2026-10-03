import { useState } from 'react';
import { Shield, Swords } from 'lucide-react';
import { getGrowthTowerModel } from './growth-tower-models.js';
import { getHeroTowerModel } from './hero-tower-models.js';

interface TowerModelCardProps {
  category: 'growth' | 'hero';
  presentation?: 'default' | 'technology' | 'anime';
  towerId: string | null;
  name: string;
  level?: number | null;
  attack?: number | null;
  attackMin?: number | null;
  attackMax?: number | null;
  disabled: boolean;
  selected?: boolean;
  onOpen: (button: HTMLButtonElement) => void;
}

export function TowerModelCard({ category, presentation = 'default', towerId, name, level = null, attack = null, attackMin = null, attackMax = null, disabled, selected = false, onOpen }: TowerModelCardProps) {
  const model = category === 'hero' ? getHeroTowerModel(towerId) : getGrowthTowerModel(towerId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageReady = model && model.url !== failedUrl;
  const CategoryIcon = category === 'hero' ? Swords : Shield;
  const categoryLabel = category === 'hero' ? '英雄塔' : '成长塔';
  const attackText = attackMin !== null && attackMax !== null
    ? `${attackMin}–${attackMax}`
    : attack !== null ? String(attack) : null;
  const isStructuredGrowthRecord = category === 'growth' && presentation !== 'default';
  const isHeroRecord = category === 'hero' && presentation !== 'default';

  const artwork = (
    <span className="tower-model-art">
      {imageReady
        ? <img className="tower-model-image" src={model.url} alt={`${name}模型展示图`} width={640} height={720} loading="lazy" decoding="async" draggable="false" onError={() => setFailedUrl(model.url)} />
        : <span className="tower-model-unavailable"><CategoryIcon size={48} aria-hidden="true" /><span>模型图未收录</span></span>}
    </span>
  );

  return (
    <article className="tower-model-item" role="listitem" aria-label={name}>
      <button
        className={`tower-model-card${isStructuredGrowthRecord ? ' tower-model-card-structured' : ''}${isHeroRecord ? ' tower-model-card-hero' : ''}`}
        data-tower-id={towerId ?? undefined}
        data-record-kind={category}
        data-record-state={disabled ? 'loading' : 'ready'}
        data-record-presentation={presentation}
        data-selected={selected || undefined}
        type="button"
        aria-label={`查看中文技能 ${name}`}
        aria-haspopup="dialog"
        aria-pressed={isStructuredGrowthRecord || isHeroRecord ? selected : undefined}
        title={disabled ? '地图资料正在加载' : `查看${name}中文技能`}
        disabled={disabled}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        {presentation === 'technology' ? <>
          <span className="tech-object-rack"><span className="tech-object-address"><CategoryIcon size={14} />{towerId || 'ID 未记录'}</span><span className="tech-object-signal">{disabled ? '待载入' : '可读取'}</span></span>
          <span className={`tech-entity-body tech-entity-${category}`}><span className="tech-entity-viewport">{artwork}</span><span className="tech-entity-console"><strong className="tower-model-name tower-catalog-name">{name}</strong><span className="tech-object-data"><span>等级 <b>{level ?? '未记录'}</b></span><span>攻击 <b>{attackText ?? '未记录'}</b></span></span><span className="tech-open-command">读取技能档案 ↗</span></span></span>
        </> : presentation === 'anime' ? <>
          <span className="fantasy-entry-bookmark">{category === 'hero' ? '角色档案' : '实体图鉴'}</span>
          <span className={`fantasy-entry-body fantasy-entry-${category}`}><span className="fantasy-entry-illustration">{artwork}</span><span className="fantasy-entry-inscription"><small>{categoryLabel}</small><strong className="tower-model-name tower-catalog-name">{name}</strong><span>{level !== null ? `${level}级` : '等级未记录'}{attackText ? ` · 攻击 ${attackText}` : ''}</span><span className="fantasy-entry-invitation">翻阅技能卷 ↗</span></span></span>
        </> : <>
        <span className="tower-model-header"><span className="tower-model-category"><CategoryIcon size={13} aria-hidden="true" />{categoryLabel}</span>{model && <span className="tower-model-index" aria-hidden="true">{String(model.ordinal).padStart(2, '0')} / {model.total}</span>}</span>
        <span className="tower-hero-stage">{artwork}</span>
        <span className="tower-model-footer"><span className="tower-model-identity"><strong className="tower-model-name tower-catalog-name">{name}</strong><small>{level !== null ? `${level}级` : '等级未记录'}{attackText ? ` · 攻击 ${attackText}` : ''}</small></span><span className="tower-model-action" aria-hidden="true">打开档案 ↗</span></span>
        </> }
      </button>
    </article>
  );
}
