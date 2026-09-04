import { useEffect, useMemo } from 'react';
import { PawPrint, RefreshCw, Search, Sparkles, Waves } from 'lucide-react';

import { buildMapDisplayLabel } from '@/modules/maps/utils/map-display.js';
import { MonsterAbilityDetails } from '../components/MonsterAbilityDetails.js';
import { MonsterAttackDetails } from '../components/MonsterAttackDetails.js';
import { useMonsterDataStore } from '../store/monster-data-store.js';
import type {
  MonsterCaptureRuleView,
  MonsterPetBasicAttackView,
  MonsterViewTab,
  PetMonsterView,
} from '../types/monster-data.js';

const tabLabels: Record<MonsterViewTab, string> = {
  waves: '波次怪物',
  beastmaster: '兽王宝宝',
  fumo: '伏魔宝宝',
};

const tabIcons = {
  waves: Waves,
  beastmaster: PawPrint,
  fumo: Sparkles,
} satisfies Record<MonsterViewTab, typeof Waves>;

function matches(value: string, search: string): boolean {
  return value.toLocaleLowerCase('zh-CN').includes(search.trim().toLocaleLowerCase('zh-CN'));
}

function wavesText(waves: number[]): string {
  return waves.map((wave) => `第${wave}波`).join('、') || '未找到波次';
}

function PetBasicAttackBadge({ value }: { value: MonsterPetBasicAttackView }) {
  if (value.status === 'attacks') return null;
  return (
    <span className={`monster-pet-basic-attack is-${value.status}`}>
      {value.label}
    </span>
  );
}

function SpecialMonsterBadge({ visible, chanceText = '' }: { visible: boolean; chanceText?: string }) {
  if (!visible) return null;
  return (
    <span className="monster-special-line">
      <span className="monster-special-badge">特殊怪</span>
      {chanceText && <span className="monster-special-chance">{chanceText}</span>}
    </span>
  );
}

function CaptureRule({ title, rule }: { title: string; rule: MonsterCaptureRuleView }) {
  return (
    <section className="monster-rule-band" aria-label={`${title}规则`}>
      <div>
        <span>{title}</span>
        <strong>{rule.name || '驯化技能名称未找到'}</strong>
      </div>
      <p>{rule.tooltip || '游戏内中文说明未找到'}</p>
      <p>{rule.baseAttackNote}</p>
      <div className="monster-rule-facts">
        <p><strong>抓取限制</strong><span>{`最多${rule.maximumPets || 3}只，目标等级不超过${rule.maximumTargetLevel || 12}级`}</span></p>
        <p><strong>抓取消耗</strong><span>{rule.captureCostText || '未找到'}</span></p>
        <p><strong>维持与控制</strong><span>{rule.upkeepText || '未找到'}</span></p>
        <p><strong>成长方式</strong><span>{rule.growthText || '未找到'}</span></p>
        <p><strong>属性联动</strong><span>{rule.statScalingText || '未找到'}</span></p>
        <p><strong>攻击方案</strong><span>{rule.attackChoiceText || '未找到'}</span></p>
        <p><strong>共同特性</strong><span>{rule.commonTraits.join('、') || '未找到'}</span></p>
        <p><strong>跟随规则</strong><span>{rule.controlText || '未找到'}</span></p>
      </div>
      <details className="monster-rule-details">
        <summary>{`查看随机技能池（${rule.randomSkills.length}种）`}</summary>
        <div className="monster-random-skill-list">
          {rule.randomSkills.map((skill) => (
            <article className={skill.needsManualReview ? 'needs-review' : undefined} key={skill.key}>
              <header><strong>{skill.name}</strong><span>{skill.chanceText}</span></header>
              <MonsterAbilityDetails abilities={skill.abilities} emptyText={skill.description} />
            </article>
          ))}
        </div>
      </details>
      {rule.conditionalBonusSkills.length > 0 && (
        <details className="monster-rule-details">
          <summary>{`查看特定怪物额外技能（${rule.conditionalBonusSkills.length}项）`}</summary>
          <div className="monster-random-skill-list">
            {rule.conditionalBonusSkills.map((skill) => (
              <article className={skill.needsManualReview ? 'needs-review' : undefined} key={skill.key}>
                <header><strong>{`${skill.targetName} · ${skill.abilityName}`}</strong><span>{skill.chanceText}</span></header>
                <p>{skill.effectText}</p>
                <small>{skill.distinctSkillChanceText}</small>
                <MonsterAbilityDetails abilities={[skill.ability]} emptyText="技能效果需要核对" />
              </article>
            ))}
          </div>
        </details>
      )}
      <details className="monster-rule-details">
        <summary>{`查看额外随机天赋（${rule.randomTalents.length}种）`}</summary>
        <div className="monster-talent-list">
          {rule.randomTalents.map((talent) => (
            <p key={talent.key}><strong>{talent.name}</strong><span>{talent.effect}</span><small>{talent.chanceText}</small></p>
          ))}
        </div>
      </details>
    </section>
  );
}

interface PetWaveGroup {
  key: string;
  waves: number[];
  pets: PetMonsterView[];
}

function groupPetsByWave(pets: PetMonsterView[]): PetWaveGroup[] {
  const groups = new Map<string, PetWaveGroup>();

  for (const pet of pets) {
    const waves = [...pet.appearsInWaves].sort((left, right) => left - right);
    const key = waves.join(',') || 'unknown';
    const group = groups.get(key);
    if (group) {
      group.pets.push(pet);
    } else {
      groups.set(key, { key, waves, pets: [pet] });
    }
  }

  return [...groups.values()].sort((left, right) =>
    (left.waves[0] ?? Number.MAX_SAFE_INTEGER) - (right.waves[0] ?? Number.MAX_SAFE_INTEGER),
  );
}

function PetTable({ pets, search }: { pets: PetMonsterView[]; search: string }) {
  const visible = pets.filter((pet) => !search.trim() || matches(pet.name, search));
  const waveGroups = groupPetsByWave(visible);
  if (visible.length === 0) return <div className="empty-state compact"><strong>没有符合条件的宝宝</strong></div>;

  return (
    <div className="pet-wave-scroll">
      {waveGroups.map((group) => (
        <section
          className="pet-wave-group"
          data-testid={`pet-wave-group-${group.key}`}
          key={group.key}
        >
          <header className="pet-wave-heading">
            <strong>{wavesText(group.waves)}</strong>
            <span>{`${group.pets.length}种怪物`}</span>
          </header>
          <div className="pet-wave-grid">
            {group.pets.map((pet) => (
              <article className="pet-monster-card" key={pet.key}>
                <header className="pet-monster-card-heading">
                  <div>
                    <strong>{pet.name}</strong>
                    <SpecialMonsterBadge visible={pet.isSpecialMonster} />
                    <PetBasicAttackBadge value={pet.petBasicAttack} />
                    {pet.notes && <small>{pet.notes}</small>}
                  </div>
                  <div className="pet-monster-facts">
                    <span><small>等级</small><strong>{pet.level || '未找到'}</strong></span>
                    <span><small>生命</small><strong>{pet.health || '未找到'}</strong></span>
                    <span><small>护甲</small><strong>{pet.armorType || '未找到'}</strong><small>{pet.armorValue || '未找到'}</small></span>
                  </div>
                </header>
                <div className="monster-pet-cast-timing">
                  <strong>技能施放动作</strong>
                  <span>{`技能前摇 ${pet.skillCastTiming.castPoint ? `${pet.skillCastTiming.castPoint}秒` : '未找到'}`}</span>
                  <span>{`技能后摇 ${pet.skillCastTiming.castBackswing ? `${pet.skillCastTiming.castBackswing}秒` : '未找到'}`}</span>
                </div>
                {pet.petBasicAttack.status !== 'wandering' && pet.petAttackVariants.length > 1 && (
                  <div className="monster-pet-choice-hint">
                    {[...new Set(pet.petAttackVariants.map((variant) => variant.chanceText).filter(Boolean))].map((chanceText) => (
                      <span key={chanceText}>{chanceText}</span>
                    ))}
                  </div>
                )}
                {pet.petBasicAttack.status !== 'wandering' && (
                  <div className="monster-pet-variants">
                    {pet.petAttackVariants.map((variant) => (
                      <section key={variant.key}>
                        <MonsterAttackDetails forms={variant.attackForms} showExtendedDetails={false} />
                      </section>
                    ))}
                  </div>
                )}
                {pet.retainedAbilities.length > 0 && (
                  <details className="monster-pet-ability-details">
                    <summary>{`查看保留能力（${pet.retainedAbilities.length}项）`}</summary>
                    <MonsterAbilityDetails abilities={pet.retainedAbilities} />
                  </details>
                )}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function MonsterDataPage() {
  const state = useMonsterDataStore();

  useEffect(() => {
    void useMonsterDataStore.getState().initialize();
    return () => useMonsterDataStore.getState().reset();
  }, []);

  const waveGroups = useMemo(() => {
    if (!state.data) return [];
    const selectedWave = state.waveFilter ? Number(state.waveFilter) : null;
    return state.data.waves
      .filter((wave) => selectedWave === null || wave.waveNumber === selectedWave)
      .map((wave) => ({
        wave,
        monsters: wave.monsters.filter((monster) =>
          (state.waveScope === 'all' || monster.isSpecialMonster)
          && (!state.search.trim() || matches(monster.name, state.search)),
        ),
      }))
      .filter((group) => group.monsters.length > 0);
  }, [state.data, state.search, state.waveFilter, state.waveScope]);

  const specialMonsterCount = useMemo(() => {
    if (!state.data) return 0;
    return new Set(
      state.data.waves.flatMap((wave) =>
        wave.monsters.filter((monster) => monster.isSpecialMonster).map((monster) => monster.name),
      ),
    ).size;
  }, [state.data]);

  const selectedMap = state.maps.find((map) => map.mapId === state.selectedMapId);

  return (
    <section className="page monster-data-page">
      <header className="page-header monster-controls monster-page-header" aria-busy={state.loading}>
        <div className="monster-page-identity">
          <p className="page-kicker">地图怪物仓库</p>
          <h1>怪物数据</h1>
        </div>
        <label className="monster-map-picker">
          <span className="sr-only">地图版本</span>
          <select value={state.selectedMapId} onChange={(event) => void state.selectMap(event.target.value)}>
            <option value="">请选择地图</option>
            {state.maps.map((map) => (
              <option disabled={map.status !== 'ready'} key={map.mapId} value={map.mapId}>
                {buildMapDisplayLabel({ mapName: map.mapName, version: map.mapVersion, fileModifiedAt: map.fileModifiedAt, isLatest: map.isLatest })}
                {map.status === 'ready' ? '' : '（怪物数据未完成）'}
              </option>
            ))}
          </select>
        </label>
        <div className="monster-tab-control" role="tablist" aria-label="怪物数据分类">
          {(Object.keys(tabLabels) as MonsterViewTab[]).map((tab) => {
            const TabIcon = tabIcons[tab];
            return (
              <button
                aria-selected={state.activeTab === tab}
                className={state.activeTab === tab ? 'is-active' : undefined}
                data-tab={tab}
                key={tab}
                onClick={() => state.setActiveTab(tab)}
                role="tab"
                type="button"
              >
                <TabIcon aria-hidden="true" className="anime-tab-icon" size={16} />
                <span>{tabLabels[tab]}</span>
              </button>
            );
          })}
        </div>
      </header>

      {state.error && (
        <div className="page-error monster-error" role="alert">
          <span>{state.error}</span>
          <button className="button button-secondary" onClick={() => void state.retry()} type="button">
            <RefreshCw size={16} />重试
          </button>
        </div>
      )}

      {!state.loading && state.maps.length === 0 && (
        <div className="empty-state"><strong>还没有可查看的地图</strong></div>
      )}

      {state.data && selectedMap && (
        <>
          <section className="monster-summary" aria-label="怪物数据统计">
            <span>波次 <strong>{state.data.summary.waveCount}</strong></span>
            <span>可能阵容 <strong>{state.data.summary.scenarioCount}</strong></span>
            <span>怪物种类 <strong>{state.data.summary.uniqueMonsterCount}</strong></span>
            <span>多种攻击方式 <strong>{state.data.summary.multiAttackMonsterCount}</strong></span>
            <span>有保留能力的宝宝 <strong>{state.data.summary.petWithRetainedAbilityCount}</strong></span>
            <span>随机攻击方案 <strong>{state.data.summary.randomizedPetAttackVariantCount}</strong></span>
          </section>

          <section className="monster-filters">
            <label className="monster-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">搜索怪物名称</span>
              <input
                aria-label="搜索怪物名称"
                onChange={(event) => state.setSearch(event.target.value)}
                placeholder="搜索怪物名称"
                type="search"
                value={state.search}
              />
            </label>
            {state.activeTab === 'waves' && (
              <>
                <label>
                  <span className="sr-only">怪物范围</span>
                  <select
                    aria-label="怪物范围"
                    value={state.waveScope}
                    onChange={(event) => state.setWaveScope(event.target.value === 'special' ? 'special' : 'all')}
                  >
                    <option value="all">全部怪物</option>
                    <option value="special">{`只看特殊怪（${specialMonsterCount}种）`}</option>
                  </select>
                </label>
                <label>
                  <span className="sr-only">波次</span>
                  <select value={state.waveFilter} onChange={(event) => state.setWaveFilter(event.target.value)}>
                    <option value="">全部波次</option>
                    {Array.from({ length: state.data.summary.waveCount }, (_, index) => index + 1).map((wave) => (
                      <option key={wave} value={wave}>{`第${wave}波`}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </section>

          {state.activeTab === 'waves' && state.waveScope === 'special' && (
            <section className="monster-special-overview" aria-live="polite">
              <strong>{`当前版本共 ${specialMonsterCount} 种特殊怪`}</strong>
              <span>按出怪波次排列，概率为整波出现概率</span>
            </section>
          )}

          {state.activeTab === 'waves' && (
            waveGroups.length > 0 ? (
              <div className="pet-wave-scroll wave-monster-scroll">
                {waveGroups.map(({ wave, monsters }) => (
                  <section
                    className="pet-wave-group"
                    data-testid={`wave-monster-group-${wave.waveNumber}`}
                    key={wave.key}
                  >
                    <header className={`pet-wave-heading${wave.isBoss ? ' is-boss-wave' : ''}`}>
                      <strong>{wave.label}</strong>
                      {wave.scenarioLabel && <span>{wave.scenarioLabel}</span>}
                      <span>{`${monsters.length}种怪物`}</span>
                    </header>
                    <div className="pet-wave-grid">
                      {monsters.map((monster) => (
                        <article className="pet-monster-card wave-monster-card" key={monster.key}>
                          <header className="pet-monster-card-heading">
                            <div>
                              <strong>{monster.name}</strong>
                              <SpecialMonsterBadge visible={monster.isSpecialMonster} chanceText={monster.appearanceChanceText} />
                              {monster.capturable && <PetBasicAttackBadge value={monster.petBasicAttack} />}
                              <small>{monster.appearance}</small>
                              {monster.notes && <small>{monster.notes}</small>}
                            </div>
                            <div className="pet-monster-facts">
                              <span><small>等级</small><strong>{monster.level || '未找到'}</strong></span>
                              <span><small>生命</small><strong>{monster.health || '未找到'}</strong></span>
                              <span><small>护甲</small><strong>{monster.armorType || '未找到'}</strong><small>{monster.armorValue || '未找到'}</small></span>
                              <span><small>移速</small><strong>{monster.moveSpeed || '未找到'}</strong></span>
                            </div>
                          </header>
                          <MonsterAttackDetails forms={monster.attackForms} />
                          <p className={monster.capturable ? 'wave-monster-capture is-capturable' : 'wave-monster-capture'}>
                            {monster.captureText}
                          </p>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : <div className="empty-state compact"><strong>没有符合条件的怪物</strong></div>
          )}

          {state.activeTab === 'beastmaster' && (
            <>
              <CaptureRule title="兽王宝宝" rule={state.data.captureRules.beastmaster} />
              <PetTable pets={state.data.beastmasterPets} search={state.search} />
            </>
          )}
          {state.activeTab === 'fumo' && (
            <>
              <CaptureRule title="伏魔宝宝" rule={state.data.captureRules.fumo} />
              <PetTable pets={state.data.fumoPets} search={state.search} />
            </>
          )}
        </>
      )}
    </section>
  );
}
