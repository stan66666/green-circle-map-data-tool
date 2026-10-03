import { ModuleHeader } from '@/shared/components/ThemePresentation.js';
import { CatalogSurface } from '@/shared/components/ThemePresentation.js';
import { PolishSelect } from '@/shared/components/PolishSelect.js';
import { ReadingStatus } from '@/shared/components/ReadingStatus.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Search, Shield, Swords } from 'lucide-react';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
} from '@/modules/tower-player-profiles/types/tower-player-profile.js';
import { TowerPlayerProfileDialog } from './TowerPlayerProfileDialog.js';
import { getTowerPortraitUrl } from './tower-portraits.js';
import { TowerModelCard } from './TowerModelCard.js';

export interface TowerDisplayRecord {
  id: string;
  mapId: string;
  mapName: string;
  mapVersion: string;
  mapHash: string;
  internalId: string | null;
  legacyId: string | null;
  name: string;
  type: string;
  level: number | null;
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
  attackSpeed: number | null;
  attackInterval: number | null;
  sourceFile: string;
  needsManualReview: boolean;
  range: number | null;
  skillData: Record<string, unknown>;
  cost: number | null;
  tags: string[];
}

interface TowerManagementPageProps {
  categoryLabel: '成长塔' | '英雄塔';
  towers: TowerDisplayRecord[];
  maps: MapRecord[];
  loading: boolean;
  error: string | null;
  initialMapId?: string;
  onLoad: (query: { mapId?: string; search?: string; sortBy?: string; sortDirection?: 'asc' | 'desc' }) => Promise<void>;
  loadPlayerProfile: (input: TowerPlayerProfileRequest) => Promise<TowerPlayerProfile | null>;
}

function displayTowerName(name: string, categoryLabel: '成长塔' | '英雄塔'): string {
  return categoryLabel === '成长塔'
    ? name.replace(/\s*(?:1\s*级|一级)$/u, '').trim()
    : name;
}

export function TowerManagementPage(props: TowerManagementPageProps) {
  const isHero = props.categoryLabel === '英雄塔';
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const structuredGrowth = !isHero && theme !== 'minimal';
  const themedHero = isHero && theme !== 'minimal';
  const useModelCards = true;
  const CatalogIcon = isHero ? Swords : Shield;
  const [search, setSearch] = useState('');
  const [mapId, setMapId] = useState(props.initialMapId ?? '');
  const [detailTower, setDetailTower] = useState<TowerDisplayRecord | null>(null);
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null);
  const modelCardOpener = useRef<HTMLButtonElement | null>(null);

  function closeDetail() {
    setDetailTower(null);
    const opener = modelCardOpener.current;
    modelCardOpener.current = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  useEffect(() => {
    setMapId(props.initialMapId ?? '');
  }, [props.initialMapId]);

  const query = useMemo(() => ({
    mapId: mapId || undefined,
    search: search || undefined,
    sortBy: 'updatedAt',
    sortDirection: 'desc' as const,
  }), [mapId, search]);
  const selectedMap = useMemo(
    () => props.maps.find((map) => map.id === mapId) ?? null,
    [mapId, props.maps],
  );
  async function reload(next = query) { await props.onLoad(next); }

  return (
    <section className={`page tower-page ${isHero ? 'tower-page-hero' : 'tower-page-growth'}`}>
      <ModuleHeader chapter="对象目录 / 数据范围" className="page-header tower-page-header">
        <div>
          <p className="page-kicker">{theme === 'anime' ? '冒险图鉴' : theme === 'technology' ? '数据档案' : '塔资料'}</p>
          <h1>{props.categoryLabel}</h1>
          {structuredGrowth && <p className="tower-page-subtitle">检索地图中的成长实体、基础属性与技能档案。</p>}
          {themedHero && <p className="tower-page-subtitle">浏览地图收录的英雄单位、模型与技能档案。</p>}
        </div>
        {(structuredGrowth || themedHero) && (
          <div className="tower-page-context" aria-label={`当前${props.categoryLabel}资料范围`}>
            <span>当前范围</span>
            <strong>{selectedMap ? `${selectedMap.name} ${selectedMap.version}` : '全部地图'}</strong>
            <small>{props.towers.length} 座{props.categoryLabel}</small>
          </div>
        )}
      </ModuleHeader>
      <div className="tower-toolbar">
        <label className="search-control"><Search size={16} /><span>塔名检索</span><input aria-label={`搜索${props.categoryLabel}`} value={search} onChange={(event) => { const value = event.target.value; setSearch(value); void reload({ ...query, search: value || undefined }); }} placeholder={`输入${props.categoryLabel}名称`} /></label>
        <label><span>地图版本</span><PolishSelect value={mapId} onChange={(event) => { setMapId(event.target.value); void reload({ ...query, mapId: event.target.value || undefined }); }}><option value="">全部地图</option>{props.maps.map((map) => <option key={map.id} value={map.id}>{map.name} {map.version}</option>)}</PolishSelect></label>
      </div>
        {props.error && <div className="page-error" role="alert">{props.error}</div>}
        {props.loading && <ReadingStatus />}
      <section className="table-section tower-catalog-section" aria-busy={props.loading}>
        <header className="tower-catalog-summary" data-catalog-state={props.loading ? 'loading' : 'ready'}>
          <div className="tower-catalog-heading">
            <span className="tower-catalog-heading-icon" aria-hidden="true"><CatalogIcon size={18} /></span>
            <div>
              <small>{isHero ? '英雄档案' : '成长档案'}</small>
              <strong>{props.categoryLabel}目录</strong>
              {structuredGrowth && <span className="tower-catalog-description">按模型与名称查找成长塔</span>}
              {themedHero && <span className="tower-catalog-description">按角色形象与名称查找英雄塔</span>}
            </div>
          </div>
          {structuredGrowth || themedHero
            ? <span className="tower-catalog-count"><small>收录</small><b>{props.towers.length}</b><span>座</span></span>
            : <span className="tower-catalog-count"><b>{props.towers.length}</b> 座</span>}
        </header>
        <CatalogSurface entries={props.towers.map(t => ({ id: t.id, name: displayTowerName(t.name, props.categoryLabel) }))} category={props.categoryLabel}>
        <div className={`tower-catalog-grid${useModelCards ? ' tower-model-grid' : ''}`} role="list" aria-label={`${props.categoryLabel}目录`}>
          {props.towers.map((tower) => {
            const displayName = displayTowerName(tower.name, props.categoryLabel);
            if (useModelCards) {
              return <TowerModelCard key={tower.id} category={isHero ? 'hero' : 'growth'} presentation={structuredGrowth || themedHero ? theme : 'default'} towerId={tower.internalId} name={displayName} level={tower.level} attack={tower.attack} attackMin={tower.attackMin} attackMax={tower.attackMax} disabled={!tower.mapHash} selected={(structuredGrowth || themedHero) && selectedTowerId === tower.id} onOpen={(button) => { modelCardOpener.current = button; if (structuredGrowth || themedHero) setSelectedTowerId(tower.id); setDetailTower(tower); }} />;
            }
            const portraitUrl = getTowerPortraitUrl(tower.internalId);
            return (
              <article
                className="tower-catalog-card"
                key={tower.id}
                role="listitem"
                aria-label={displayName}
              >
                <span className="tower-catalog-avatar">
                  {portraitUrl
                    ? <img src={portraitUrl} alt={`${displayName}头像`} draggable="false" loading="lazy" />
                    : <CatalogIcon size={22} aria-label={`${displayName}头像未找到`} />}
                </span>
                <div className="tower-catalog-identity">
                  <strong className="tower-catalog-name">{displayName}</strong>
                </div>
                <button
                  className="button button-secondary tower-profile-button"
                  type="button"
                  aria-label={`查看中文技能 ${displayName}`}
                  title={tower.mapHash ? `查看${displayName}中文技能` : '地图资料正在加载'}
                  disabled={!tower.mapHash}
                  onClick={() => setDetailTower(tower)}
                >
                  <Eye size={15} aria-hidden="true" />
                  <span>技能</span>
                </button>
              </article>
            );
          })}
        </div>
        </CatalogSurface>
        {!props.loading && !props.towers.length && <div className="empty-state"><strong>暂无{props.categoryLabel}</strong><span>当前筛选条件下没有记录。</span></div>}
      </section>
      {detailTower && <TowerPlayerProfileDialog categoryLabel={props.categoryLabel} category={props.categoryLabel === '英雄塔' ? 'hero' : 'growth'} tower={detailTower} loadProfile={props.loadPlayerProfile} onClose={closeDetail} />}
    </section>
  );
}
