import { ModuleHeader } from '@/shared/components/ThemePresentation.js';
import { CompanionLayout } from '@/shared/components/ThemePresentation.js';
import { PolishSelect } from '@/shared/components/PolishSelect.js';
import { useEffect, useMemo, useState } from 'react';
import { Candy, Link2, RefreshCw, Search, Sparkles } from 'lucide-react';

import raccoonPortrait from '@/assets/pet-portraits/n037.png';
import turtlePortrait from '@/assets/pet-portraits/n038.png';
import cowPortrait from '@/assets/pet-portraits/n05P.png';
import pigPortrait from '@/assets/pet-portraits/n03G.png';
import wolfPortrait from '@/assets/pet-portraits/n03A.png';
import impPortrait from '@/assets/pet-portraits/n039.png';
import penguinPortrait from '@/assets/pet-portraits/n03E.png';
import eaglePortrait from '@/assets/pet-portraits/n03J.png';
import sheepPortrait from '@/assets/pet-portraits/n05A.png';
import fishPortrait from '@/assets/pet-portraits/n05B.png';
import horsePortrait from '@/assets/pet-portraits/n06G.png';
import frogPortrait from '@/assets/pet-portraits/n085.png';
import flyingSheepPortrait from '@/assets/pet-portraits/n086.png';
import rocketPortrait from '@/assets/pet-portraits/n08F.png';
import { buildMapDisplayLabel } from '@/modules/maps/utils/map-display.js';
import { usePetDataStore } from '../store/pet-data-store.js';
import type { PetSourceFilter } from '../types/pet-data.js';

const portraits: Record<string, string> = {
  浣熊: raccoonPortrait,
  海龟: turtlePortrait,
  小牛: cowPortrait,
  小猪: pigPortrait,
  小狼: wolfPortrait,
  小鬼: impPortrait,
  企鹅: penguinPortrait,
  鹰: eaglePortrait,
  绵羊: sheepPortrait,
  小鱼人: fishPortrait,
  马: horsePortrait,
  青蛙: frogPortrait,
  飞翔的绵羊: flyingSheepPortrait,
  小火箭: rocketPortrait,
};

function matches(value: string, search: string): boolean {
  return value.toLocaleLowerCase('zh-CN').includes(search.trim().toLocaleLowerCase('zh-CN'));
}

const filters: { value: PetSourceFilter; label: string }[] = [
  { value: 'all', label: '全部宠物' },
  { value: 'merchant', label: '商店宠物' },
  { value: 'random', label: '随机宠物' },
];

export function PetDataPage() {
  const state = usePetDataStore();
  const [branchSelection, setBranchSelection] = useState({ pet: '', ability: '' });

  useEffect(() => {
    void usePetDataStore.getState().initialize();
    return () => usePetDataStore.getState().reset();
  }, []);

  const visiblePets = useMemo(() => {
    if (!state.data) return [];
    return state.data.pets.filter((pet) => {
      const sourceMatches = state.sourceFilter === 'all'
        || (state.sourceFilter === 'merchant' && pet.sourceType === '宠物商店')
        || (state.sourceFilter === 'random' && pet.sourceType === '随机宠物');
      return sourceMatches && (!state.search.trim() || matches(pet.name, state.search));
    });
  }, [state.data, state.search, state.sourceFilter]);

  const selectedPet = visiblePets.find((pet) => pet.key === state.selectedPetKey) ?? visiblePets[0];
  const branchPetKey = `${state.selectedMapId}:${selectedPet?.key}`;
  const selectedSkill = selectedPet?.skillBranches?.find((branch) => branchSelection.pet === branchPetKey && branch.abilityId === branchSelection.ability)
    ?? selectedPet?.skillBranches?.[0] ?? selectedPet;

  function filterCount(filter: PetSourceFilter): number {
    if (!state.data) return 0;
    if (filter === 'merchant') return state.data.summary.merchantPetCount;
    if (filter === 'random') return state.data.summary.randomPetCount;
    return state.data.summary.petCount;
  }

  return (
    <section className="page pet-data-page">
      <ModuleHeader chapter="伙伴关系 / 天赋档案" className="page-header pet-page-header">
        <div>
          <p className="page-kicker">地图宠物仓库</p>
          <h1>宠物数据</h1>
          <p>宠物身体属性、普通天赋与糖果升级效果。</p>
        </div>
        {state.data && (
          <dl className="pet-header-summary" aria-label="宠物数量">
            <div><dt>全部</dt><dd>{state.data.summary.petCount}</dd></div>
            <div><dt>商店</dt><dd>{state.data.summary.merchantPetCount}</dd></div>
            <div><dt>随机</dt><dd>{state.data.summary.randomPetCount}</dd></div>
          </dl>
        )}
      </ModuleHeader>

      <section className="pet-map-controls" aria-busy={state.loading}>
        <label>
          <span>地图版本</span>
          <PolishSelect aria-label="地图版本" value={state.selectedMapId} onChange={(event) => void state.selectMap(event.target.value)}>
            <option value="">请选择地图</option>
            {state.maps.map((map) => (
              <option disabled={map.status !== 'ready'} key={map.mapId} value={map.mapId}>
                {buildMapDisplayLabel({ mapName: map.mapName, version: map.mapVersion, fileModifiedAt: map.fileModifiedAt, isLatest: map.isLatest })}
                {map.status === 'ready' ? '' : '（宠物数据未完成）'}
              </option>
            ))}
          </PolishSelect>
        </label>
        <label className="pet-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">搜索宠物</span>
          <input aria-label="搜索宠物" onChange={(event) => state.setSearch(event.target.value)} placeholder="搜索宠物" type="search" value={state.search} />
        </label>
      </section>

      {state.error && (
        <div className="page-error" role="alert">
          <span>{state.error}</span>
          <button className="button button-secondary" onClick={() => void state.retry()} type="button"><RefreshCw size={16} />重试</button>
        </div>
      )}

      {!state.loading && state.maps.length === 0 && <div className="empty-state"><strong>还没有可查看的地图</strong></div>}

      {state.data && (
        <>
          <div className="pet-filter-control" role="group" aria-label="宠物来源">
            {filters.map((filter) => (
              <button
                aria-label={`${filter.label} ${filterCount(filter.value)}`}
                aria-pressed={state.sourceFilter === filter.value}
                className={state.sourceFilter === filter.value ? 'is-active' : undefined}
                key={filter.value}
                onClick={() => state.setSourceFilter(filter.value)}
                type="button"
              >
                <span>{filter.label}</span>
                <strong>{filterCount(filter.value)}</strong>
              </button>
            ))}
          </div>

          <div className="pet-browser">
            <nav className="pet-roster" aria-label="宠物列表">
              {visiblePets.map((pet) => (
                <button
                  aria-pressed={selectedPet?.key === pet.key}
                  className={selectedPet?.key === pet.key ? 'is-active' : undefined}
                  key={pet.key}
                  onClick={() => state.selectPet(pet.key)}
                  type="button"
                >
                  {portraits[pet.portraitKey] ? <img alt={`${pet.name}头像`} src={portraits[pet.portraitKey]} /> : <Sparkles size={40} aria-label={`${pet.name}图标待补`} />}
                  <span><strong>{pet.name}</strong><small>{pet.sourceType}</small></span>
                </button>
              ))}
              {visiblePets.length === 0 && <p>没有符合条件的宠物</p>}
            </nav>

            {selectedPet && (
              <CompanionLayout>
                <header className="pet-profile-heading">
                  {portraits[selectedPet.portraitKey] ? <img alt="" src={portraits[selectedPet.portraitKey]} /> : <Sparkles size={48} aria-hidden="true" />}
                  <div><span>{selectedPet.sourceType}</span><h2>{selectedPet.name}</h2></div>
                  {selectedPet.needsManualReview && <em>需要人工核对</em>}
                </header>

                <dl className="pet-body-facts">
                  <div data-fact="health"><dt>生命</dt><dd>{selectedPet.body.health}</dd></div>
                  <div data-fact="armor"><dt>护甲</dt><dd>{`${selectedPet.body.armorType} ${selectedPet.body.armorValue}`}</dd></div>
                  <div data-fact="attack"><dt>攻击</dt><dd>{selectedPet.body.attackEnabled ? selectedPet.body.attackDamage : '不攻击'}</dd></div>
                  <div data-fact="attack-type"><dt>攻击类型</dt><dd>{selectedPet.body.attackEnabled ? selectedPet.body.attackType : '不攻击'}</dd></div>
                  <div data-fact="interval"><dt>攻击间隔</dt><dd>{selectedPet.body.attackEnabled ? `${selectedPet.body.attackInterval}秒` : '不攻击'}</dd></div>
                  <div data-fact="range"><dt>射程</dt><dd>{selectedPet.body.attackEnabled ? selectedPet.body.attackRange : '不攻击'}</dd></div>
                  <div data-fact="speed"><dt>移动速度</dt><dd>{selectedPet.body.moveSpeed}</dd></div>
                  <div data-fact="targets"><dt>攻击目标</dt><dd>{selectedPet.body.attackEnabled ? selectedPet.body.attackTargets : '不攻击'}</dd></div>
                </dl>

                <section className="pet-skill-summary">
                  {(selectedPet.skillBranches?.length ?? 0) > 1 && (
                    <label>随机技能分支
                      <PolishSelect aria-label="随机技能分支" value={'abilityId' in (selectedSkill ?? {}) ? (selectedSkill as { abilityId: string }).abilityId : ''} onChange={(event) => setBranchSelection({ pet: branchPetKey, ability: event.target.value })}>
                        {selectedPet.skillBranches?.map((branch) => <option key={branch.abilityId} value={branch.abilityId}>{branch.skillName}</option>)}
                      </PolishSelect>
                    </label>
                  )}
                  <span><Sparkles size={16} aria-hidden="true" />{selectedPet.effectStageLabel}</span>
                  <h3>{selectedSkill?.skillName}</h3>
                  <p>{selectedSkill?.ordinaryTalentEffect}</p>
                  {selectedSkill?.conditionalEffect && <aside>{selectedSkill.conditionalEffect}</aside>}
                  {(selectedSkill?.configurationStatus === 'partial' || Boolean(selectedSkill?.missingParameters?.length)) && <aside>部分等级参数待核实</aside>}
                  {selectedSkill?.tooltipConflict === true && <aside>旧说明与配置不一致</aside>}
                  {Boolean(selectedSkill?.reviewReasons?.length) && (
                    <aside aria-label="待核实原因"><ul>{selectedSkill?.reviewReasons?.map((reason) => <li key={reason}>{reason}</li>)}</ul></aside>
                  )}
                  {Boolean(selectedSkill?.missingParameters?.length) && (
                    <details><summary>配置来源详情</summary><p>缺少显式值的字段：{selectedSkill?.missingParameters?.join('、')}</p></details>
                  )}
                </section>

                <section className="pet-tower-associations">
                  <header><Link2 size={16} aria-hidden="true" /><h3>关联英雄与塔</h3></header>
                  <div className="pet-association-rules">
                    <p>{state.data.commonRules.associationActivationNote}</p>
                    <p>{state.data.commonRules.randomCaptureAssociationNote}</p>
                  </div>
                  {selectedPet.towerAssociations.length > 0 ? (
                    <div className="pet-association-list">
                      {selectedPet.towerAssociations.map((association) => (
                        <article key={`${association.towerCategory}-${association.towerName}-${association.direction}`}>
                          <header>
                            <span data-category={association.towerCategory}>{association.towerCategory}</span>
                            <strong>{association.towerName}</strong>
                            <small>{association.direction}</small>
                          </header>
                          <p className="pet-association-activation">{association.activationCondition}</p>
                          <dl>
                            {association.details.map((detail) => (
                              <div key={`${detail.label}-${detail.effect}`}>
                                <dt>{detail.label}</dt>
                                <dd>{detail.effect}</dd>
                              </div>
                            ))}
                          </dl>
                          {association.needsManualReview && <em>该关联存在需要人工核对的地图表达</em>}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="pet-association-empty">没有找到指定的英雄或成长塔关联</p>
                  )}
                </section>

                <section className="pet-upgrade-effects">
                  <header><span>糖果等级</span><strong>技能变化</strong></header>
                  <div>
                    {selectedSkill?.candyLevels.map((level) => (
                      <article key={level.level}><strong>{level.level}</strong><p>{level.effect}</p></article>
                    ))}
                  </div>
                </section>
              </CompanionLayout>
            )}
          </div>
          <section className="pet-candy-rules" aria-label="糖果升级规则">
            <header>
              <span><Candy size={18} aria-hidden="true" /></span>
              <div><strong>糖果升级</strong><p>{state.data.commonRules.heroEffectNote}</p></div>
            </header>
            <div className="pet-rule-notes">
              <span>{state.data.commonRules.targetDeathChanceText}</span>
              <span>{state.data.commonRules.extraLevelChanceText}</span>
            </div>
            <div className="pet-candy-stages">
              {state.data.commonRules.stages.map((stage) => (
                <div key={stage.level}><strong>{stage.level}</strong><span>{stage.randomChance}</span><small>{stage.pity}</small></div>
              ))}
            </div>
          </section>

        </>
      )}
    </section>
  );
}
