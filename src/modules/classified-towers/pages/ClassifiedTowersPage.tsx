import {ReconstructionStructureView,ReconstructionLegacyArchive} from '@/shared/components/towers/ReconstructionStructureView.js';
import { ClassificationCard } from '@/shared/components/ThemePresentation.js';
import { ModuleHeader } from '@/shared/components/ThemePresentation.js';
import { PolishSelect } from '@/shared/components/PolishSelect.js';
import { useEffect, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';

import { buildMapDisplayLabel } from '@/modules/maps/utils/map-display.js';
import { useClassifiedTowersStore } from '../store/classified-towers-store.js';
import type {
  ClassifiedTower,
  ClassifiedTowerCategoryId,
  ClassifiedTowerSkill,
} from '../types/classified-tower.js';

const factLabels: Array<[keyof ClassifiedTowerSkill, string]> = [
  ['damage', '伤害'],
  ['damageType', '伤害类型'],
  ['cooldown', '冷却'],
  ['range', '范围'],
  ['probability', '概率'],
  ['trigger', '触发'],
  ['restrictions', '限制'],
];

function TowerBody({ tower }: { tower: ClassifiedTower }) {
  if (tower.bodyLevels.length === 0) return null;
  return (
    <div className="classified-tower-body">
      {tower.bodyLevels.map((level) => (
        <div className="classified-tower-level" key={`${tower.key}:${level.level}`}>
          <header><strong>{level.level}</strong><small>等级档案</small></header>
          <div className="classified-level-facts">
            <span data-fact="attack"><small>攻击</small><b>{level.attack}</b></span>
            <span data-fact="attack-type"><small>攻击类型</small><b>{level.attackType}</b></span>
            <span data-fact="interval"><small>攻击间隔</small><b>{level.attackInterval}</b></span>
            <span data-fact="range"><small>攻击范围</small><b>{level.range}</b></span>
            {level.cost !== '未找到' && <span data-fact="cost"><small>建造费用</small><b>{level.cost}</b></span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function SkillDetails({ value }: { value: ClassifiedTowerSkill }) {
  const facts = factLabels.filter(([key]) => value[key]);
  return (
    <section className="classified-tower-skill">
      <header>
        <strong>{value.name}</strong>
        {value.scope && <span>{value.scope}</span>}
      </header>
      {value.levelOne && <p><b>1级</b><span>{value.levelOne}</span></p>}
      {value.maximum && <p><b>满级</b><span>{value.maximum}</span></p>}
      {value.talents && <p><b>天赋</b><span>{value.talents}</span></p>}
      {!value.levelOne && !value.maximum && <p className="classified-tower-effect">{value.effect}</p>}
      {value.sourceDetails && <details className="classified-source-appendix"><summary>来源对照与等级规则</summary><p className="classified-tower-effect" aria-label="来源对照与等级规则">{value.sourceDetails}</p></details>}
      {facts.length > 0 && (
        <div className="classified-skill-facts">
          {facts.map(([key, label]) => (
            <span key={key}><small>{label}</small>{value[key]}</span>
          ))}
        </div>
      )}
    </section>
  );
}

function TowerCard({ tower }: { tower: ClassifiedTower }) {
  return (
    <ClassificationCard>
      <header>
        <h3>{tower.name}</h3>
        {tower.subgroup !== '主分类' && <span>{tower.subgroup}</span>}
      </header>
      {tower.reconstruction && <ReconstructionStructureView value={tower.reconstruction}/>}
      <ReconstructionLegacyArchive active={!!tower.reconstruction}>
      <TowerBody tower={tower} />
      {tower.skills.length > 0 ? (
        <div className="classified-tower-skills">
          {tower.skills.map((item) => <SkillDetails key={item.key} value={item} />)}
        </div>
      ) : tower.bodyLevels.length === 0 ? (
        <p className="classified-tower-empty">该地图版本未找到可确认的数据</p>
      ) : null}
      </ReconstructionLegacyArchive>
    </ClassificationCard>
  );
}

export function ClassifiedTowersPage() {
  const state = useClassifiedTowersStore();

  useEffect(() => {
    void useClassifiedTowersStore.getState().initialize();
    return () => useClassifiedTowersStore.getState().reset();
  }, []);

  const selectedCategory = state.data?.categories.find(
    (item) => item.id === state.selectedCategoryId,
  );
  const selectedMap = state.maps.find((map) => map.mapId === state.selectedMapId);
  const groups = useMemo(() => {
    const result = new Map<string, ClassifiedTower[]>();
    for (const tower of selectedCategory?.towers ?? []) {
      const group = result.get(tower.subgroup) ?? [];
      group.push(tower);
      result.set(tower.subgroup, group);
    }
    return [...result.entries()];
  }, [selectedCategory]);

  return (
    <section className="page classified-towers-page">
      <ModuleHeader chapter="分类目录 / 塔系卷" className="page-header">
        <div>
          <p className="page-kicker">地图塔分类仓库</p>
          <h1>分类塔数据</h1>
        </div>
      </ModuleHeader>

      <section className="classified-tower-controls" aria-busy={state.loading}>
        <label>
          <span>地图版本</span>
          <PolishSelect
            aria-label="地图版本"
            onChange={(event) => void state.selectMap(event.target.value)}
            value={state.selectedMapId}
          >
            <option value="">请选择地图</option>
            {state.maps.map((map) => (
              <option disabled={map.status !== 'ready'} key={map.mapId} value={map.mapId}>
                {buildMapDisplayLabel({
                  mapName: map.mapName,
                  version: map.mapVersion,
                  fileModifiedAt: map.fileModifiedAt,
                  isLatest: map.isLatest,
                })}
                {map.status === 'ready' ? '' : '（分类数据未完成）'}
              </option>
            ))}
          </PolishSelect>
        </label>
        <label>
          <span>塔类别</span>
          <PolishSelect
            aria-label="塔类别"
            onChange={(event) => state.selectCategory(event.target.value as ClassifiedTowerCategoryId)}
            value={state.selectedCategoryId}
          >
            {(state.data?.categories ?? []).map((item) => (
              <option key={item.id} value={item.id}>{`${item.label}（${item.towerCount}）`}</option>
            ))}
          </PolishSelect>
        </label>
      </section>

      {state.error && (
        <div className="classified-tower-error" role="alert">
          <span>{state.error}</span>
          <button className="button button-secondary" onClick={() => void state.retry()} type="button">
            <RefreshCw size={15} aria-hidden="true" />重试
          </button>
        </div>
      )}

      {!state.loading && !state.error && state.maps.length === 0 && (
        <div className="empty-state"><strong>还没有可用地图</strong><span>添加并解析地图后即可查看分类塔数据。</span></div>
      )}

      {state.data && selectedCategory && (
        <>
          <section className="classified-tower-summary" aria-label="当前分类摘要">
            <span><small>当前地图</small><strong>{selectedMap?.mapVersion || '未找到版本'}</strong></span>
            <span><small>当前分类</small><strong>{selectedCategory.label}</strong></span>
            <span><small>塔条目</small><strong>{selectedCategory.towerCount}</strong></span>
            <span><small>联动规则</small><strong>{selectedCategory.interactions.length}</strong></span>
          </section>

          {groups.length > 0 ? groups.map(([groupName, towers]) => (
            <section className="classified-tower-group" key={groupName}>
              {groups.length > 1 && (
                <header className="classified-group-heading">
                  <h2>{groupName}</h2><span>{`${towers.length}项`}</span>
                </header>
              )}
              <div className="classified-tower-grid">
                {towers.map((tower) => <TowerCard key={tower.key} tower={tower} />)}
              </div>
            </section>
          )) : (
            <div className="empty-state"><strong>这个版本没有该分类数据</strong><span>不会用其他地图的数值代替。</span></div>
          )}

          {selectedCategory.interactions.length > 0 && (
            <section className="classified-interactions">
              <header className="classified-group-heading"><h2>联动关系</h2><span>{`${selectedCategory.interactions.length}项`}</span></header>
              <div>
                {selectedCategory.interactions.map((item) => (
                  <article key={item.key}>
                    <strong>{item.name}</strong>
                    {item.requirements.length > 0 && <small>{item.requirements.join(' + ')}</small>}
                    {item.result && <b>{item.result}</b>}
                    <p>{item.effect}</p>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
