import {captureFieldRead} from '@/shared/capture-rule-coverage.js';
import type {
  MonsterComparisonReport,
  MonsterDataScope,
  MonsterFieldChange,
  PlayerMonsterComparison,
} from '../types/comparison.js';
import { monsterModelLabel } from '@/modules/monsters/services/monster-model-label.js';
import { assessDataChange } from '../utils/change-assessment.js';
import { isMonsterGameplayAbility } from '@/modules/monsters/services/monster-ability-visibility.js';

interface ComparableAttack {
  slot: number;
  damage: string;
  fields: Record<string, string>;
}

interface ComparableAppearance {
  waveNumber: number;
  scenario: number;
  numerator: number;
  denominator: number;
}

interface ComparableAbility {
  abilityId: string;
  name: string;
  detail: string;
  levelCount: string;
  cooldown: string;
  range: string;
  area: string;
  duration: string;
}

interface ComparableCaptureSkill {
  abilityId: string;
  name: string;
  roleDetails: Map<string, {
    captureAbilityId: string;
    declaredFraction: string;
    chanceText: string;
    effectText: string;
    distinctSkillChanceText: string;
  }>;
}

interface ComparableMonster {
  internalId: string;
  nativeUnitId: string | null;
  name: string;
  modelPath: string;
  sameNameCount: number;
  isSpecialMonster: boolean;
  level: string;
  health: string;
  armorType: string;
  armorValue: string;
  moveSpeed: string;
  attacks: Map<number, ComparableAttack>;
  waves: Set<number>;
  appearances: Map<string, ComparableAppearance>;
  scopedAbilities: Map<string, ComparableAbility>;
  conditionalCaptureSkills: Map<string, ComparableCaptureSkill>;
  internalVariants: Map<string, ComparableMonster>;
  dataScopes: Set<MonsterDataScope>;
}

// Producer associations stay local to the exact row until source validation.
// The ungated player report keeps its existing serialization contract.
const sourceFieldIdentities=new WeakMap<MonsterFieldChange,NonNullable<MonsterFieldChange['identity']>>();
export function monsterSourceFieldIdentity(change:MonsterFieldChange){return sourceFieldIdentities.get(change)??null;}
const ordinaryUnitSources=new WeakMap<PlayerMonsterComparison,string>();
export function nativeAbilityListCandidate(monster:PlayerMonsterComparison,oldValue:string,newValue:string):MonsterFieldChange|null {
 const entityId=ordinaryUnitSources.get(monster);if(!entityId)return null;const change:MonsterFieldChange={field:'原始技能名单配置',oldValue,newValue,kind:'modified'};sourceFieldIdentities.set(change,Object.freeze({entityId,fieldId:'unit.ability_list'}));return change;
}
export function monsterOrdinaryUnitSource(monster:PlayerMonsterComparison){return ordinaryUnitSources.get(monster)??null;}
type CaptureSourceAssociation={entityId:string;abilityId:string;captureAbilityId:string;oldProjection:string;newProjection:string};
const captureSourceAssociations=new WeakMap<PlayerMonsterComparison,{entityId:string;associations:readonly CaptureSourceAssociation[]}>();
export function monsterCaptureUnitSource(monster:PlayerMonsterComparison){return captureSourceAssociations.get(monster)?.entityId??null;}
export function nativeCaptureConditionCandidate(monster:PlayerMonsterComparison,captureAbilityId:string,abilityId:string):MonsterFieldChange|null {
 const entityId=monsterCaptureUnitSource(monster);if(!entityId)return null;const change:MonsterFieldChange={field:'额外技能随机判定配置',oldValue:'原图声明待核对',newValue:'原图声明待核对',kind:'modified'};sourceFieldIdentities.set(change,Object.freeze({entityId,fieldId:`unit.capture:${captureAbilityId}:${abilityId}:random_condition`}));return change;
}
export function monsterCaptureSourceCandidates(monster:PlayerMonsterComparison):MonsterFieldChange[] {
 return (captureSourceAssociations.get(monster)?.associations??[]).map(source=>{const change:MonsterFieldChange={field:'额外技能随机判定配置',oldValue:source.oldProjection,newValue:source.newProjection,kind:'modified'};sourceFieldIdentities.set(change,Object.freeze({entityId:source.entityId,fieldId:`unit.capture:${source.captureAbilityId}:${source.abilityId}:random_condition`}));return change;});
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function positiveIntegers(value: unknown): number[] {
  return Array.isArray(value)
    ? value.map(positiveInteger).filter((item): item is number => item !== null)
    : [];
}

function attacks(value: unknown): Map<number, ComparableAttack> {
  const result = new Map<number, ComparableAttack>();
  if (!Array.isArray(value)) return result;
  for (const raw of value) {
    const item = record(raw);
    const slot = positiveInteger(item?.slot);
    if (!item || slot === null) continue;
    result.set(slot, { slot, damage: stringValue(item.damage), fields: Object.fromEntries(
      ['interval', 'attackType', 'range', 'targetText', 'weaponType', 'enabledState']
        .map(key => [key, stringValue(item[key])]),
    ) });
  }
  return result;
}

function abilityDetail(value: Record<string, unknown>, includeScript = true): string {
  const effect = stringValue(value.actualEffectText)
    || stringValue(value.description)
    || '技能效果需要核对';
  const labels: Record<string, string> = { cooldownText: '冷却', rangeText: '施法范围', areaText: '作用范围', durationText: '持续时间', targetText: '目标', nativeDamageTypeText: '伤害类型' };
  const details = Object.entries(labels).flatMap(([key, label]) => stringValue(value[key]) ? [`${label}：${stringValue(value[key])}`] : []);
  const damage = includeScript && Array.isArray(value.scriptDamageEffects) ? value.scriptDamageEffects.flatMap(raw => {
    const row = record(raw);
    return row ? [['condition', '条件'], ['formula', '追加伤害'], ['areaText', '范围'], ['delayText', '延迟'], ['centerText', '中心'], ['attackType', '攻击类型'], ['damageType', '护甲结算'], ['scalingText', '计算说明']]
      .flatMap(([key, label]) => stringValue(row[key]) ? [`${label}：${stringValue(row[key])}`] : []) : [];
  }) : [];
  return [effect, ...details, ...damage].join('；');
}

function abilities(value: unknown, includeScript = false): Map<string, ComparableAbility> {
  const result = new Map<string, ComparableAbility>();
  if (!Array.isArray(value)) return result;
  for (const raw of value) {
    const item = record(raw);
    const abilityId = stringValue(item?.abilityId);
    if (!item || !abilityId || !isMonsterGameplayAbility(item)) continue;
    result.set(abilityId, {
      abilityId,
      name: stringValue(item.name) || '技能名称未找到',
      detail: abilityDetail(item, includeScript),
      levelCount: positiveInteger(item.levelCount)?.toString()??'',
      cooldown: stringValue(item.cooldownText),
      range: stringValue(item.rangeText),
      area: stringValue(item.areaText),
      duration: stringValue(item.durationText),
    });
  }
  return result;
}

function signature(monster: ComparableMonster): string {
  return JSON.stringify({
    level: monster.level,
    moveSpeed: monster.moveSpeed,
    health: monster.health,
    armorType: monster.armorType,
    armorValue: monster.armorValue,
    attacks: [...monster.attacks.values()]
      .sort((left, right) => left.slot - right.slot)
      .map((attack) => [attack.slot, attack.damage, attack.fields]),
  });
}

function hasSharedWave(left: ComparableMonster, right: ComparableMonster): boolean {
  return [...left.waves].some((waveNumber) => right.waves.has(waveNumber));
}

function hasSameVariantBody(left: ComparableMonster, right: ComparableMonster): boolean {
  return (
    left.isSpecialMonster === right.isSpecialMonster
    && left.level === right.level
    && left.health === right.health
    && left.armorType === right.armorType
    && left.armorValue === right.armorValue
    && left.moveSpeed === right.moveSpeed
    && [...left.attacks.keys()].sort().join(',') === [...right.attacks.keys()].sort().join(',')
  );
}

function mergeInternalVariant(target: ComparableMonster, variant: ComparableMonster): void {
  target.internalVariants.set(variant.internalId, variant);
  for (const waveNumber of variant.waves) target.waves.add(waveNumber);
  for (const scope of variant.dataScopes) target.dataScopes.add(scope);
}

function mergeCoWaveInternalVariants(
  baseline: Map<string, ComparableMonster>,
  current: Map<string, ComparableMonster>,
): { baseline: number; current: number } {
  let baselineMerged = 0;
  let currentMerged = 0;
  for (const [internalId, variant] of current) {
    if (baseline.has(internalId)) continue;
    const anchors = [...current.values()].filter((candidate) => (
      candidate.internalId !== internalId
      && baseline.has(candidate.internalId)
      && candidate.name === variant.name
      && hasSharedWave(candidate, variant)
      && hasSameVariantBody(candidate, variant)
    ));
    if (anchors.length !== 1) continue;
    mergeInternalVariant(anchors[0]!, variant);
    current.delete(internalId);
    currentMerged += 1;
  }

  for (const [internalId, variant] of baseline) {
    if (current.has(internalId)) continue;
    const anchors = [...baseline.values()].filter((candidate) => (
      candidate.internalId !== internalId
      && current.has(candidate.internalId)
      && candidate.name === variant.name
      && hasSharedWave(candidate, variant)
      && hasSameVariantBody(candidate, variant)
    ));
    if (anchors.length !== 1) continue;
    mergeInternalVariant(anchors[0]!, variant);
    baseline.delete(internalId);
    baselineMerged += 1;
  }
  return { baseline: baselineMerged, current: currentMerged };
}

function addAppearance(
  monster: ComparableMonster,
  item: Record<string, unknown>,
  waveNumber: number,
  scenario: number,
): void {
  const chance = record(item.appearanceChance);
  const numerator = positiveInteger(chance?.numerator);
  const denominator = positiveInteger(chance?.denominator);
  if (chance?.status !== 'exact' || numerator === null || denominator === null) return;
  monster.appearances.set(`${waveNumber}:${scenario}`, {
    waveNumber,
    scenario,
    numerator,
    denominator,
  });
}

function addMonster(
  result: Map<string, ComparableMonster>,
  rawMonster: unknown,
  scope: MonsterDataScope,
  waveNumbers: number[],
  scenario = 1,
): void {
  const item = record(rawMonster);
  if (!item) return;
  const internalId = stringValue(item.monsterId) || stringValue(item.unitId);
  if (!internalId) throw new Error('怪物对比数据缺少稳定身份');

  const candidate: ComparableMonster = {
    internalId,
    nativeUnitId: /^[\x20-\x7e]{4}$/u.test(internalId)&&(!stringValue(item.unitId)||stringValue(item.unitId)===internalId)?internalId:null,
    name: stringValue(item.name) || '中文名称未找到',
    modelPath: stringValue(item.modelPath),
    sameNameCount: 1,
    isSpecialMonster: item.isSpecialMonster === true,
    level: stringValue(item.level),
    health: stringValue(item.health),
    armorType: stringValue(item.armorType),
    armorValue: stringValue(item.armorValue),
    moveSpeed: stringValue(item.moveSpeed),
    attacks: attacks(item.attackForms),
    waves: new Set(waveNumbers),
    appearances: new Map(),
    scopedAbilities: new Map([...abilities(item.retainedAbilities, true)]
      .map(([id, ability]) => [`${scope}:${id}`, { ...ability, name: `${scope} · ${ability.name}` }])),
    conditionalCaptureSkills: new Map(),
    internalVariants: new Map(),
    dataScopes: new Set([scope]),
  };
  if (waveNumbers.length === 1) {
    addAppearance(candidate, item, waveNumbers[0]!, scenario);
  }
  const existing = result.get(internalId);
  if (!existing) {
    result.set(internalId, candidate);
    return;
  }
  if (signature(existing) !== signature(candidate)) {
    throw new Error(`同一怪物身份“${candidate.name}”存在互相冲突的数值`);
  }
  if(existing.nativeUnitId!==candidate.nativeUnitId)existing.nativeUnitId=null;
  if (existing.dataScopes.has(scope)) {
    const previousIds = [...existing.scopedAbilities.keys()].filter(key => key.startsWith(`${scope}:`)).sort();
    const currentIds = [...candidate.scopedAbilities.keys()].sort();
    if (JSON.stringify(previousIds) !== JSON.stringify(currentIds)) {
      throw new Error(`同一场景“${scope}”中的怪物“${candidate.name}”技能列表不一致`);
    }
  }
  for (const waveNumber of waveNumbers) existing.waves.add(waveNumber);
  for (const [key, appearance] of candidate.appearances) {
    existing.appearances.set(key, appearance);
  }
  existing.dataScopes.add(scope);
  for (const [key, ability] of candidate.scopedAbilities) {
    const previous = existing.scopedAbilities.get(key);
    if (previous && (previous.detail !== ability.detail || previous.levelCount !== ability.levelCount || previous.cooldown !== ability.cooldown)) {
      throw new Error(`同一场景的技能“${ability.name}”存在互相冲突的数值`);
    }
    existing.scopedAbilities.set(key, ability);
  }
}

function roleLabel(value: string): string {
  if (value === 'beastmaster') return '兽王';
  if (value === 'fumo') return '伏魔';
  return value || '驯化';
}

function addConditionalCaptureSkills(
  result: Map<string, ComparableMonster>,
  captureRules: unknown,
): void {
  const rules = record(captureRules);
  if (!rules) return;
  for (const [role, rawRule] of Object.entries(rules)) {
    const rule = record(rawRule);
    if (!Array.isArray(rule?.conditionalBonusSkills)) continue;
    for (const raw of rule.conditionalBonusSkills) {
      const item = record(raw);
      const targetUnitId = stringValue(item?.targetUnitId);
      const abilityId = stringValue(item?.abilityId);
      const monster = result.get(targetUnitId);
      if (!item || !monster || !abilityId) continue;
      const chance = record(item.chance);
      const existing = monster.conditionalCaptureSkills.get(abilityId);
      const detail = {
        captureAbilityId: stringValue(rule.abilityId),
        declaredFraction: chance?.numerator===1&&Number.isSafeInteger(chance.denominator)&&Number(chance.denominator)>0?'1/'+chance.denominator:'',
        chanceText: stringValue(chance?.displayText) || '额外技能概率需要核对',
        effectText: stringValue(item.effectText),
        distinctSkillChanceText: stringValue(item.distinctSkillChanceText),
      };
      if (existing) {
        const previous=existing.roleDetails.get(roleLabel(role));if(previous&&JSON.stringify(previous)!==JSON.stringify(detail))throw new Error('Conflicting conditional capture details for the same unit, ability and role');
        existing.roleDetails.set(roleLabel(role), detail);
        continue;
      }
      monster.conditionalCaptureSkills.set(abilityId, {
        abilityId,
        name: stringValue(item.abilityName) || '技能名称未找到',
        roleDetails: new Map([[roleLabel(role), detail]]),
      });
    }
  }
}

function monsterIndex(value: unknown): Map<string, ComparableMonster> {
  const root = record(value);
  const schemaVersion = typeof root?.schemaVersion === 'number' ? root.schemaVersion : 0;
  if (
    !root
    || schemaVersion < 1
    || schemaVersion > 10
    || root.generatedFrom !== 'fresh_map_unpack'
    || !Array.isArray(root.waves)
  ) {
    throw new Error('怪物对比数据不是当前地图重新生成的有效仓库');
  }

  const result = new Map<string, ComparableMonster>();
  for (const rawWave of root.waves) {
    const wave = record(rawWave);
    const waveNumber = positiveInteger(wave?.waveNumber);
    const scenario = positiveInteger(wave?.scenario) ?? 1;
    if (!wave || waveNumber === null || !Array.isArray(wave.candidates)) continue;
    for (const rawMonster of wave.candidates) {
      addMonster(result, rawMonster, '波次怪物', [waveNumber], scenario);
    }
  }

  for (const [field, scope] of [
    ['beastmasterPets', '兽王宝宝'],
    ['fumoPets', '伏魔宝宝'],
  ] as const) {
    const pets = root[field];
    if (!Array.isArray(pets)) continue;
    for (const rawMonster of pets) {
      const item = record(rawMonster);
      addMonster(result, rawMonster, scope, positiveIntegers(item?.appearsInWaves));
    }
  }
  addConditionalCaptureSkills(result, root.captureRules);
  const nameCounts = new Map<string, number>();
  for (const monster of result.values()) {
    nameCounts.set(monster.name, (nameCounts.get(monster.name) ?? 0) + 1);
  }
  for (const monster of result.values()) {
    monster.sameNameCount = nameCounts.get(monster.name) ?? 1;
  }
  return result;
}

interface ComparableMonsterIndexes {
  baseline: Map<string, ComparableMonster>;
  current: Map<string, ComparableMonster>;
  baselineRawTotal: number;
  currentRawTotal: number;
  absorbedBaselineInternalVariants: number;
  absorbedCurrentInternalVariants: number;
}

function comparableMonsterIndexes(
  baselineRepository: unknown,
  currentRepository: unknown,
): ComparableMonsterIndexes {
  const baseline = monsterIndex(baselineRepository);
  const current = monsterIndex(currentRepository);
  const baselineRawTotal = baseline.size;
  const currentRawTotal = current.size;
  const merged = mergeCoWaveInternalVariants(baseline, current);
  return {
    baseline,
    current,
    baselineRawTotal,
    currentRawTotal,
    absorbedBaselineInternalVariants: merged.baseline,
    absorbedCurrentInternalVariants: merged.current,
  };
}

export interface MonsterComparisonCoverage {
  baselineRawTotal: number;
  currentRawTotal: number;
  baselinePlayerTotal: number;
  currentPlayerTotal: number;
  absorbedBaselineInternalVariants: number;
  absorbedCurrentInternalVariants: number;
}

export function buildMonsterComparisonCoverage(
  baselineRepository: unknown,
  currentRepository: unknown,
): MonsterComparisonCoverage {
  const indexes = comparableMonsterIndexes(baselineRepository, currentRepository);
  return {
    baselineRawTotal: indexes.baselineRawTotal,
    currentRawTotal: indexes.currentRawTotal,
    baselinePlayerTotal: indexes.baseline.size,
    currentPlayerTotal: indexes.current.size,
    absorbedBaselineInternalVariants: indexes.absorbedBaselineInternalVariants,
    absorbedCurrentInternalVariants: indexes.absorbedCurrentInternalVariants,
  };
}

function displayed(value: string): string {
  return value || '未找到';
}

function addChange(
  changes: MonsterFieldChange[],
  field: string,
  oldValue: string,
  newValue: string,
  kind?: MonsterFieldChange['kind'],
  identity?: MonsterFieldChange['identity'],
): void {
  if (oldValue === newValue) return;
  const change:MonsterFieldChange={
    field,
    oldValue: displayed(oldValue),
    newValue: displayed(newValue),
    ...(kind ? { kind } : {}),
    ...(assessDataChange(oldValue, newValue) === 'confirmed_change' ? {} : { assessment: assessDataChange(oldValue, newValue) }),
  };
  if(identity)sourceFieldIdentities.set(change,Object.freeze({...identity}));
  changes.push(change);
}

const attackNumbers: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
};

function gcd(left: number, right: number): number {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b !== 0) [a, b] = [b, a % b];
  return a || 1;
}

function addFractions(
  left: { numerator: number; denominator: number } | undefined,
  right: { numerator: number; denominator: number },
): { numerator: number; denominator: number } {
  if (!left) return { numerator: right.numerator, denominator: right.denominator };
  const numerator = left.numerator * right.denominator + right.numerator * left.denominator;
  const denominator = left.denominator * right.denominator;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

function aggregateAppearances(monster: ComparableMonster): Map<string, ComparableAppearance> {
  const totals = new Map<string, ComparableAppearance>();
  for (const candidate of [monster, ...monster.internalVariants.values()]) {
    for (const [key, appearance] of candidate.appearances) {
      const total = addFractions(totals.get(key), appearance);
      totals.set(key, { ...appearance, ...total });
    }
  }
  return totals;
}

function chanceText(value: ComparableAppearance | undefined): string {
  if (!value) return '未出现';
  const percent = value.numerator / value.denominator * 100;
  const percentText = `${percent.toFixed(2).replace(/\.00$/u, '').replace(/(\.\d)0$/u, '$1')}%`;
  return value.denominator === 1
    ? percentText
    : `${percentText}（${value.numerator}/${value.denominator}）`;
}

function compareAppearances(
  changes: MonsterFieldChange[],
  baseline: ComparableMonster,
  current: ComparableMonster,
): void {
  const oldAppearances = aggregateAppearances(baseline);
  const newAppearances = aggregateAppearances(current);
  const keys = [...new Set([...oldAppearances.keys(), ...newAppearances.keys()])]
    .sort((left, right) => {
      const [leftWave, leftScenario] = left.split(':').map(Number);
      const [rightWave, rightScenario] = right.split(':').map(Number);
      return leftWave! - rightWave! || leftScenario! - rightScenario!;
    });
  const waveCounts = new Map<number, number>();
  for (const key of keys) {
    const wave = Number(key.split(':')[0]);
    waveCounts.set(wave, (waveCounts.get(wave) ?? 0) + 1);
  }
  for (const key of keys) {
    const oldValue = oldAppearances.get(key);
    const newValue = newAppearances.get(key);
    const sample = newValue ?? oldValue!;
    const scenarioText = (waveCounts.get(sample.waveNumber) ?? 0) > 1
      ? `可能阵容${sample.scenario}`
      : '';
    addChange(
      changes,
      `第${sample.waveNumber}波${scenarioText}出现概率`,
      chanceText(oldValue),
      chanceText(newValue),
    );
  }
}

function captureTargetText(monster: ComparableMonster): string {
  const waves = [...monster.waves].sort((left, right) => left - right);
  const model = monster.sameNameCount > 1
    ? monsterModelLabel(monster.modelPath)
    : '';
  const waveText = waves.length > 0
    ? `${waves.map((wave) => `第${wave}波`).join('、')}${model ? '' : '的'}`
    : '';
  const modelText = model ? `使用${model}的` : '';
  return `适用目标：${waveText}${modelText}“${monster.name}”。`;
}

function captureSkillText(value: ComparableCaptureSkill, monster: ComparableMonster): string {
  const details = [...value.roleDetails.entries()]
    .sort(([left], [right]) => left.localeCompare(right, 'zh-CN'));
  const effectTexts = [...new Set(details
    .map(([, detail]) => detail.effectText.replace(/[。；]+$/u, ''))
    .filter(Boolean))];
  const roleTexts = details.map(([role, detail]) => {
    const chance = detail.chanceText.replace(/[。；]+$/u, '');
    const distinct = detail.distinctSkillChanceText.replace(/[。；]+$/u, '');
    const roleEffect = effectTexts.length > 1
      ? detail.effectText.replace(/[。；]+$/u, '')
      : '';
    return `${role}：${[chance, distinct, roleEffect].filter(Boolean).join('；')}`;
  });
  return [
    captureTargetText(monster),
    ...effectTexts.map((effect) => `${effect}。`),
    ...roleTexts.map((role) => `${role}。`),
  ].join('');
}

function compareConditionalCaptureSkills(
  changes: MonsterFieldChange[],
  baseline: ComparableMonster,
  current: ComparableMonster,
): void {
  const ids = [...new Set([
    ...baseline.conditionalCaptureSkills.keys(),
    ...current.conditionalCaptureSkills.keys(),
  ])].sort();
  for (const id of ids) {
    const oldSkill = baseline.conditionalCaptureSkills.get(id);
    const newSkill = current.conditionalCaptureSkills.get(id);
    const name = newSkill?.name || oldSkill?.name || '技能名称未找到';
    addChange(
      changes,
      `驯化额外技能 · ${name}`,
      oldSkill ? captureSkillText(oldSkill, baseline) : '没有该额外技能判定',
      newSkill ? captureSkillText(newSkill, current) : '没有该额外技能判定',
      oldSkill ? (newSkill ? 'modified' : 'removed') : 'added',
    );
  }
}

function variantText(value: ComparableMonster): string {
  const appearances = [...value.appearances.values()]
    .sort((left, right) => left.waveNumber - right.waveNumber || left.scenario - right.scenario)
    .map((appearance) => `第${appearance.waveNumber}波 ${chanceText(appearance)}`);
  const damage = [...value.attacks.values()]
    .sort((left, right) => left.slot - right.slot)
    .map((attack) => {
      const labels: Record<string, string> = { interval: '间隔', attackType: '类型', range: '范围', targetText: '目标', weaponType: '武器类型', enabledState: '启用状态' };
      const details = Object.entries(attack.fields).filter(([, value]) => value).map(([key, value]) => `${labels[key] ?? key} ${value}`);
      return [`攻击方式${attackNumbers[attack.slot] ?? attack.slot} ${attack.damage}`, ...details].join('，');
    });
  return [...appearances, ...damage].join('，') || '存在同名内部分支';
}

function internalVariantsText(monster: ComparableMonster): string {
  return [...monster.internalVariants.values()]
    .sort((left, right) => left.internalId.localeCompare(right.internalId))
    .map(variantText)
    .join('；');
}

function compareMonster(
  baseline: ComparableMonster,
  current: ComparableMonster,
): Omit<PlayerMonsterComparison, 'key'> {
  const changes: MonsterFieldChange[] = [];
  const attribute=(label:string,before:string,after:string,fieldId:string)=>addChange(changes,label,before,after,undefined,baseline.nativeUnitId&&baseline.nativeUnitId===current.nativeUnitId?{entityId:baseline.nativeUnitId,fieldId}:undefined);
  addChange(changes, '名称', baseline.name, current.name);
  attribute('等级', baseline.level, current.level,'unit.level');
  attribute('移动速度', baseline.moveSpeed, current.moveSpeed,'unit.movement');
  attribute('生命', baseline.health, current.health,'unit.life');
  attribute('护甲类型', baseline.armorType, current.armorType,'unit.armor_type');
  attribute('护甲值', baseline.armorValue, current.armorValue,'unit.armor');
  addChange(
    changes,
    '收录位置',
    [...baseline.dataScopes].join('、'),
    [...current.dataScopes].join('、'),
  );

  const slots = [...new Set([
    ...baseline.attacks.keys(),
    ...current.attacks.keys(),
  ])].sort((left, right) => left - right);
  for (const slot of slots) {
    attribute(
      `攻击方式${attackNumbers[slot] ?? slot}攻击力`,
      baseline.attacks.get(slot)?.damage ?? '',
      current.attacks.get(slot)?.damage ?? '',
      `unit.weapon:${slot}:damage`,
    );
    const labels: Record<string, string> = { interval: '攻击间隔', attackType: '攻击类型', range: '攻击范围', targetText: '攻击目标', weaponType: '武器类型', enabledState: '启用状态' };
    const fields:Record<string,string>={interval:'attack_interval',attackType:'attack_type',range:'attack_range',weaponType:'weapon_type'};
    for (const [key, label] of Object.entries(labels)) {
      const before=baseline.attacks.get(slot)?.fields[key]??'',after=current.attacks.get(slot)?.fields[key]??'';
      if(fields[key]&&(slot===1||slot===2))attribute(`攻击方式${attackNumbers[slot]} · ${label}`,before,after,`unit.weapon:${slot}:${fields[key]}`);
      else addChange(changes,`攻击方式${attackNumbers[slot]??slot} · ${label}`,before,after);
    }
  }
  compareAppearances(changes, baseline, current);
  for (const key of new Set([...baseline.scopedAbilities.keys(), ...current.scopedAbilities.keys()])) {
    const before = baseline.scopedAbilities.get(key), after = current.scopedAbilities.get(key);
    addChange(changes, `${after?.name || before?.name}`,
      before?.detail || '未携带该技能', after?.detail || '未携带该技能',
      before ? (after ? 'modified' : 'removed') : 'added');
    if(before&&after&&key.startsWith('波次怪物:')&&before.abilityId===after.abilityId&&/^[\x20-\x7e]{4}$/u.test(after.abilityId)){
      attribute(`${after.name} · 技能等级数`,before.levelCount,after.levelCount,`unit.ability:${after.abilityId}:levels`);
      attribute(`${after.name} · 冷却配置`,before.cooldown,after.cooldown,`unit.ability:${after.abilityId}:cooldown`);
      for(const [field,label] of [['range','施法距离配置'],['area','作用范围配置'],['duration','持续时间配置']] as const)attribute(`${after.name} · ${label}`,before[field],after[field],`unit.ability:${after.abilityId}:${field}`);
    }
  }
  compareConditionalCaptureSkills(changes, baseline, current);
  addChange(
    changes,
    '同名怪物分支',
    internalVariantsText(baseline) || '没有额外同名分支',
    internalVariantsText(current) || '没有额外同名分支',
  );

  return {
    monsterName: current.name || baseline.name,
    appearsInWaves: [...current.waves].sort((left, right) => left - right),
    dataScopes: [...current.dataScopes],
    status: changes.length > 0 ? 'modified' : 'unchanged',
    changes,
  };
}

function oneSidedMonster(
  monster: ComparableMonster,
  status: 'added' | 'removed',
): Omit<PlayerMonsterComparison, 'key'> {
  return {
    monsterName: monster.name,
    appearsInWaves: [...monster.waves].sort((left, right) => left - right),
    dataScopes: [...monster.dataScopes],
    status,
    changes: [{
      field: '怪物状态',
      oldValue: status === 'added' ? '旧版本不存在' : '旧版本存在',
      newValue: status === 'added' ? '新版本新增' : '新版本已删除',
      kind: status,
    }],
  };
}

export function buildMonsterComparisonReport(
  baselineRepository: unknown,
  currentRepository: unknown,
): MonsterComparisonReport {
  const { baseline, current } = comparableMonsterIndexes(
    baselineRepository,
    currentRepository,
  );
  const allIds = [...new Set([...baseline.keys(), ...current.keys()])].sort();
  const compared: PlayerMonsterComparison[] = allIds.map((internalId, identityIndex) => {
    const oldMonster = baseline.get(internalId);
    const newMonster = current.get(internalId);
    if (!oldMonster) return { key: `monster-${identityIndex + 1}`, ...oneSidedMonster(newMonster!, 'added') };
    if (!newMonster) return { key: `monster-${identityIndex + 1}`, ...oneSidedMonster(oldMonster, 'removed') };
    const row={ key: `monster-${identityIndex + 1}`, ...compareMonster(oldMonster, newMonster) };
    if(oldMonster.nativeUnitId&&oldMonster.nativeUnitId===newMonster.nativeUnitId){
     const captures=new Map<string,CaptureSourceAssociation>();
     for(const [abilityId,beforeSkill]of oldMonster.conditionalCaptureSkills){const afterSkill=newMonster.conditionalCaptureSkills.get(abilityId);if(!afterSkill)continue;for(const [role,before]of beforeSkill.roleDetails){const after=afterSkill.roleDetails.get(role),captureAbilityId=before.captureAbilityId;if(!after||after.captureAbilityId!==captureAbilityId||!/^[\x20-\x7e]{4}$/u.test(captureAbilityId)||!/^[\x20-\x7e]{4}$/u.test(abilityId))continue;const key=captureAbilityId+':'+abilityId,existing=captures.get(key);captures.set(key,Object.freeze({entityId:oldMonster.nativeUnitId,abilityId,captureAbilityId,oldProjection:existing&&existing.oldProjection!==before.declaredFraction?'冲突投影':before.declaredFraction,newProjection:existing&&existing.newProjection!==after.declaredFraction?'冲突投影':after.declaredFraction}));}}
     captureSourceAssociations.set(row,{entityId:oldMonster.nativeUnitId,associations:Object.freeze([...captures.values()])});
    }
    if(oldMonster.nativeUnitId&&oldMonster.nativeUnitId===newMonster.nativeUnitId&&oldMonster.dataScopes.has('波次怪物')&&newMonster.dataScopes.has('波次怪物'))ordinaryUnitSources.set(row,oldMonster.nativeUnitId);
    return row;
  });
  for (const [role, label] of [['beastmaster', '兽王宝宝'], ['fumo', '伏魔宝宝']] as const) {
    const rules = [baselineRepository, currentRepository].map(repository => record(record(record(repository)?.captureRules)?.[role]));
    if(!rules.some(Boolean))continue;
    const additionalRollText = (rule: Record<string, unknown> | null): string => {
      if(!captureFieldRead(rule,'additionalRandomSkillRolls'))return '额外随机技能判定未完整读取，待核实';
      if (!Array.isArray(rule?.additionalRandomSkillRolls) || rule.additionalRandomSkillRolls.length === 0) {
        return '没有额外随机技能判定';
      }
      return rule.additionalRandomSkillRolls.flatMap((raw) => {
        const roll = record(raw);
        const chance = record(roll?.chance);
        const pool = Array.isArray(roll?.randomSkillPool)
          ? roll.randomSkillPool.map((item) => stringValue(record(item)?.name)).filter(Boolean)
          : [];
        return roll ? [[
          stringValue(chance?.displayText) || '概率需要核对',
          stringValue(roll.effectText),
          pool.length > 0 ? `技能池与常规随机池一致，共${pool.length}种` : '',
        ].filter(Boolean).join('；')] : [];
      }).join('；');
    };
    const pools = rules.map(rule => {
      const result = new Map<string, { name: string; detail: string }>();
      for (const raw of Array.isArray(rule?.randomSkillPool) ? rule.randomSkillPool : []) {
        const skill = record(raw);
        if (!skill) continue;
        const name = stringValue(skill.name);
        const details = Array.isArray(skill.abilities) ? skill.abilities.flatMap(rawAbility => {
          const ability = record(rawAbility);
          return ability ? [abilityDetail(ability)] : [];
        }) : [];
        const id = stringValue(skill.abilityId) || name;
        result.set(id, { name, detail: [stringValue(record(skill.chance)?.displayText) || stringValue(skill.chanceText), ...details].filter(Boolean).join('；') });
      }
      return result;
    });
    const changes: MonsterFieldChange[] = [];
    for(const field of ['randomSkillPool','additionalRandomSkillRolls'] as const){
      const read=rules.map(rule=>captureFieldRead(rule,field));
      if(!read.every(Boolean))changes.push({field:field==='randomSkillPool'?'随机技能池读取状态':'额外判定读取状态',oldValue:read[0]?'已完整读取':'未完整读取，内容未知',newValue:read[1]?'已完整读取':'未完整读取，内容未知',kind:'modified',assessment:'needs_review',note:'读取缺口不等于空名单、概率为0或技能删除；需补齐双方来源。'});
    }
    const declarations=rules.map(rule=>Array.isArray(rule?.randomDeclarations)?rule.randomDeclarations.map(raw=>{const d=record(raw);return {expression:stringValue(d?.expression),text:d?.kind==='dynamic_bound'?'按等级等条件确定抽样边界':`抽样${d?.drawCount??'未知'}次，声明结果范围${d?.lower??'未知'}至${d?.upper??'未知'}`};}):null);
    if(JSON.stringify(declarations[0]?.map(d=>d.expression))!==JSON.stringify(declarations[1]?.map(d=>d.expression))){
      const text=declarations.map(rows=>rows?rows.map((d,i)=>`第${i+1}项：${d.text}`).join('；'):'随机声明未读取');
      changes.push({field:'随机判定声明',oldValue:text[0],newValue:text[1]+(text[0]===text[1]?'（原始声明结构不同）':''),kind:'modified',assessment:'needs_review',note:'原始表达式及调用顺序保留在来源证据中；静态权重相同不能证明游戏随机序列或运行结果等价。'});
    }
    addChange(
      changes,
      '双技能额外判定',
      additionalRollText(rules[0]),
      additionalRollText(rules[1]),
      'modified',
    );
    for (const id of new Set([...pools[0].keys(), ...pools[1].keys()])) {
      const before = pools[0].get(id), after = pools[1].get(id);
      const read=rules.map(rule=>captureFieldRead(rule,'randomSkillPool'));
      addChange(changes, `随机技能 · ${after?.name || before?.name}`,
        before?.detail || (read[0]?'已读取池中未列出':'未完整读取，内容未知'), after?.detail || (read[1]?'已读取池中未列出':'未完整读取，内容未知'), 'modified');
    }
    if (changes.length) compared.push({ key: `monster-rule-${role}`, monsterName: `${label}随机技能池`, appearsInWaves: [], dataScopes: [label], status: 'modified', changes });
  }
  const statusPriority: Record<PlayerMonsterComparison['status'], number> = {
    added: 0,
    removed: 1,
    modified: 2,
    unchanged: 3,
  };
  compared.sort((left, right) => (
    statusPriority[left.status] - statusPriority[right.status]
    || left.monsterName.localeCompare(right.monsterName, 'zh-CN')
  ));
  const monsters = compared;
  const unitEntries = monsters.filter((monster) => !monster.key.startsWith('monster-rule-'));

  return {
    summary: {
      ...(monsters.length > unitEntries.length ? { ruleModified: monsters.length - unitEntries.length } : {}),
      baselineTotal: baseline.size,
      currentTotal: current.size,
      comparable: unitEntries.filter((monster) => (
        monster.status === 'modified' || monster.status === 'unchanged'
      )).length,
      added: unitEntries.filter((monster) => monster.status === 'added').length,
      removed: unitEntries.filter((monster) => monster.status === 'removed').length,
      modified: unitEntries.filter((monster) => monster.status === 'modified').length,
      unchanged: unitEntries.filter((monster) => monster.status === 'unchanged').length,
    },
    monsters,
  };
}
