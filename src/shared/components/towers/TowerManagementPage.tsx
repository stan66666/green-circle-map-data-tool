import { useEffect, useMemo, useState } from 'react';
import { Eye, Search } from 'lucide-react';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
} from '@/modules/tower-player-profiles/types/tower-player-profile.js';
import { TowerPlayerProfileDialog } from './TowerPlayerProfileDialog.js';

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

function attackRangeText(tower: TowerDisplayRecord): string {
  if (tower.attackMin === null || tower.attackMax === null) return '未填写';
  return `${tower.attackMin} - ${tower.attackMax}`;
}

function displayTowerName(name: string, categoryLabel: '成长塔' | '英雄塔'): string {
  return categoryLabel === '成长塔'
    ? name.replace(/\s*(?:1\s*级|一级)$/u, '').trim()
    : name;
}

export function TowerManagementPage(props: TowerManagementPageProps) {
  const [search, setSearch] = useState('');
  const [mapId, setMapId] = useState(props.initialMapId ?? '');
  const [detailTower, setDetailTower] = useState<TowerDisplayRecord | null>(null);

  useEffect(() => {
    setMapId(props.initialMapId ?? '');
  }, [props.initialMapId]);

  const query = useMemo(() => ({
    mapId: mapId || undefined,
    search: search || undefined,
    sortBy: 'updatedAt',
    sortDirection: 'desc' as const,
  }), [mapId, search]);
  async function reload(next = query) { await props.onLoad(next); }

  return (
    <section className="page tower-page">
      <header className="page-header"><div><p className="page-kicker">独立数据表</p><h1>{props.categoryLabel}管理</h1></div></header>
      <div className="tower-toolbar">
        <label className="search-control"><Search size={16} /><span className="sr-only">搜索</span><input aria-label={`搜索${props.categoryLabel}`} value={search} onChange={(event) => { const value = event.target.value; setSearch(value); void reload({ ...query, search: value || undefined }); }} placeholder="输入塔名称" /></label>
        <label><span>地图版本</span><select value={mapId} onChange={(event) => { setMapId(event.target.value); void reload({ ...query, mapId: event.target.value || undefined }); }}><option value="">全部地图</option>{props.maps.map((map) => <option key={map.id} value={map.id}>{map.name} {map.version}</option>)}</select></label>
      </div>
      {props.error && <div className="page-error" role="alert">{props.error}</div>}
      <section className="table-section" aria-busy={props.loading}>
        <div className="table-scroll"><table className="tower-table tower-catalog-table"><colgroup><col className="tower-catalog-name-column" /><col className="tower-catalog-version-column" /><col className="tower-catalog-action-column" /></colgroup><thead><tr><th>{props.categoryLabel === '英雄塔' ? '英雄名' : '成长塔名'}</th><th>地图版本</th><th className="tower-catalog-action">技能</th></tr></thead><tbody>{props.towers.map((tower) => {
          const displayName = displayTowerName(tower.name, props.categoryLabel);
          return <tr key={tower.id}><td className="primary-cell"><div className="tower-name-cell"><span>{displayName}</span></div></td><td className="tower-catalog-version">{tower.mapVersion}</td><td className="tower-catalog-action"><button className="button button-secondary tower-profile-button" type="button" aria-label={`查看中文技能 ${displayName}`} title={tower.mapHash ? undefined : '地图资料正在加载'} disabled={!tower.mapHash} onClick={() => setDetailTower(tower)}><Eye size={15} />查看中文技能</button></td></tr>;
        })}</tbody></table></div>
        {!props.loading && !props.towers.length && <div className="empty-state"><strong>暂无{props.categoryLabel}</strong><span>当前筛选条件下没有记录。</span></div>}
      </section>
      {detailTower && <TowerPlayerProfileDialog categoryLabel={props.categoryLabel} category={props.categoryLabel === '英雄塔' ? 'hero' : 'growth'} tower={detailTower} loadProfile={props.loadPlayerProfile} onClose={() => setDetailTower(null)} />}
    </section>
  );
}
