import {captureFieldRead} from '@/shared/capture-rule-coverage.js';
import { formatGameDataText } from '../../../shared/utils/game-data-text.js';
import { isMonsterGameplayAbility } from './monster-ability-visibility.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  MonsterAttackForm,
  MonsterAbilityView,
  MonsterCaptureRuleView,
  MonsterDataView,
  MonsterMapOption,
  MonsterPetBasicAttackView,
  MonsterPlayerStats,
  PetMonsterView,
  WaveMonsterView,
} from '../types/monster-data.js';
import { monsterModelLabel } from './monster-model-label.js';

interface MonsterMapRepository {
  listMaps(): MapRecord[];
  getByIds(ids: string[]): Map<string, MapRecord>;
}

interface InternalAttackForm {
  label?: unknown;
  damage?: unknown;
  attackType?: unknown;
  interval?: unknown;
  range?: unknown;
  targetText?: unknown;
  weaponType?: unknown;
  enabledState?: unknown;
  isDisplayed?: unknown;
  needsManualReview?: unknown;
  notes?: unknown;
  operationalStatus?: unknown;
  operationalStatusText?: unknown;
}

interface InternalScriptDamageEffect {
  centerText?: unknown;
  scalingText?: unknown;
  formula?: unknown;
  levelDamageText?: unknown;
  attackType?: unknown;
  damageType?: unknown;
  condition?: unknown;
  areaText?: unknown;
  delayText?: unknown;
}

interface InternalAbility {
  abilityId?: unknown;
  name?: unknown;
  description?: unknown;
  actualEffectText?: unknown;
  tooltipNote?: unknown;
  relationText?: unknown;
  nativeDamageTypeText?: unknown;
  nativeDamageBehaviorText?: unknown;
  nativeDamageSourceText?: unknown;
  levelCount?: unknown;
  cooldownText?: unknown;
  rangeText?: unknown;
  areaText?: unknown;
  durationText?: unknown;
  targetText?: unknown;
  scriptDamageEffects?: unknown;
  needsManualReview?: unknown;
  configurationKind?: unknown;
  sourceRequirements?: unknown;
  rawParameters?: unknown;
  reviewReasons?: unknown;
}

interface InternalAttackVariant {
  label?: unknown;
  chanceText?: unknown;
  attackForms?: unknown;
  notes?: unknown;
}

interface InternalRandomSkill {
  name?: unknown;
  chanceText?: unknown;
  description?: unknown;
  abilities?: unknown;
  needsManualReview?: unknown;
}

interface InternalRandomTalent {
  name?: unknown;
  effect?: unknown;
  chanceText?: unknown;
  needsManualReview?: unknown;
}

interface InternalConditionalBonusSkill {
  targetUnitId?: unknown;
  targetName?: unknown;
  abilityId?: unknown;
  abilityName?: unknown;
  chance?: unknown;
  effectText?: unknown;
  distinctSkillChanceText?: unknown;
  ability?: unknown;
  sourceFile?: unknown;
  sourceLine?: unknown;
  abilitySourceLine?: unknown;
  needsManualReview?: unknown;
}

interface InternalMonster {
  monsterId?: unknown;
  unitId?: unknown;
  modelPath?: unknown;
  name?: unknown;
  isSpecialMonster?: unknown;
  level?: unknown;
  health?: unknown;
  armorValue?: unknown;
  armorType?: unknown;
  moveSpeed?: unknown;
  attackForms?: unknown;
  basicAttackAudit?: unknown;
  appearance?: unknown;
  appearanceChance?: unknown;
  captureEligibility?: unknown;
  appearsInWaves?: unknown;
  skillCastTiming?: unknown;
  retainedAbilities?: unknown;
  petAttackVariants?: unknown;
  needsManualReview?: unknown;
  notes?: unknown;
}

function petBasicAttack(value: unknown): MonsterPetBasicAttackView {
  const audit = value && typeof value === 'object'
    ? value as { status?: unknown }
    : {};
  const status = text(audit.status);
  if (status === 'wandering') return { status, label: '逛街' };
  if (status === 'chance_wandering') return { status, label: '概率逛街' };
  return { status: 'attacks', label: '' };
}

interface InternalWave {
  waveNumber?: unknown;
  label?: unknown;
  isBoss?: unknown;
  scenario?: unknown;
  candidates?: unknown;
}

interface InternalCaptureRule {
  name?: unknown;
  tooltip?: unknown;
  boundTowerNames?: unknown;
  maximumTargetLevel?: unknown;
  maximumPets?: unknown;
  randomSkillPool?: unknown;
  conditionalBonusSkills?: unknown;
  randomTalents?: unknown;
  commonTraits?: unknown;
  captureCostText?: unknown;
  upkeepText?: unknown;
  growthText?: unknown;
  statScalingText?: unknown;
  controlText?: unknown;
  attackChoiceText?: unknown;
  baseAttackNote?: unknown;
  needsManualReview?: unknown;
  extractionCoverage?: unknown;
}

interface InternalRepository {
  schemaVersion?: unknown;
  mapSha256?: unknown;
  generatedFrom?: unknown;
  waves?: unknown;
  beastmasterPets?: unknown;
  fumoPets?: unknown;
  captureRules?: unknown;
  audit?: unknown;
}

export class MonsterDataServiceError extends Error {
  constructor(
    readonly code: 'MAP_NOT_FOUND' | 'MONSTER_DATA_NOT_READY' | 'MONSTER_DATA_INVALID',
    message: string,
  ) {
    super(message);
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? formatGameDataText(value) : '';
}

function integer(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : 0;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function numberList(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
    : [];
}

async function readJson(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8')) as unknown;
}

function internalRepository(value: unknown): InternalRepository {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MonsterDataServiceError('MONSTER_DATA_INVALID', '怪物数据格式无效');
  }
  return value as InternalRepository;
}

function attackForms(value: unknown, parentKey: string): MonsterAttackForm[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const form = item && typeof item === 'object' ? item as InternalAttackForm : {};
    return {
      key: `${parentKey}-attack-${index + 1}`,
      label: text(form.label) || `攻击方式${index + 1}`,
      damage: text(form.damage),
      attackType: text(form.attackType),
      interval: text(form.interval),
      range: text(form.range),
      targetText: text(form.targetText),
      weaponType: text(form.weaponType),
      enabledState: text(form.enabledState),
      isDisplayed: form.isDisplayed !== false,
      needsManualReview: form.needsManualReview === true,
      notes: text(form.notes),
      operationalStatus: text(form.operationalStatus),
      operationalStatusText: text(form.operationalStatusText),
    };
  });
}

function scriptDamageEffects(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const effect = item && typeof item === 'object' ? item as InternalScriptDamageEffect : {};
    return {
      formula: text(effect.formula),
      ...(text(effect.centerText) ? { centerText: text(effect.centerText) } : {}),
      ...(text(effect.scalingText) ? { scalingText: text(effect.scalingText) } : {}),
      levelDamageText: text(effect.levelDamageText),
      attackType: text(effect.attackType),
      damageType: armorHandlingText(effect.damageType),
      condition: text(effect.condition),
      areaText: text(effect.areaText),
      delayText: text(effect.delayText),
    };
  });
}

function armorHandlingText(value: unknown): string {
  const damageType = text(value);
  if (damageType === '加强伤害') return '无视护甲';
  if (damageType === '普通伤害') return '不无视护甲';
  return damageType;
}

function ability(value: unknown, key: string): MonsterAbilityView {
  const item = value && typeof value === 'object' ? value as InternalAbility : {};
  const description = text(item.description) || '游戏内中文说明未找到';
  const actualEffectText = text(item.actualEffectText);
  const reviewReasons = Array.isArray(item.reviewReasons)
    ? [...new Set(item.reviewReasons.filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => text(entry.trim())).filter(Boolean))] : [];
  const configurationKind = item.configurationKind === 'native_upgrade_link' || item.configurationKind === 'ability_object_parameters'
    ? item.configurationKind : undefined;
  const sourceParameters = item.rawParameters && typeof item.rawParameters === 'object' && !Array.isArray(item.rawParameters)
    ? Object.fromEntries(Object.entries(item.rawParameters).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {};
  return {
    key,
    name: text(item.name) || '中文名称未找到',
    description,
    actualEffectText,
    tooltipNote: text(item.tooltipNote) || (
      !actualEffectText && description !== '游戏内中文说明未找到'
        ? '当前版本只找到游戏内原说明，地图实际参数尚未重新核对。'
        : ''
    ),
    relationText: text(item.relationText),
    nativeDamageTypeText: text(item.nativeDamageTypeText),
    nativeDamageBehaviorText: text(item.nativeDamageBehaviorText),
    nativeDamageSourceText: text(item.nativeDamageSourceText),
    levelCount: integer(item.levelCount),
    cooldownText: text(item.cooldownText),
    rangeText: text(item.rangeText),
    areaText: text(item.areaText),
    durationText: text(item.durationText),
    targetText: text(item.targetText),
    scriptDamageEffects: scriptDamageEffects(item.scriptDamageEffects),
    configurationKind,
    sourceRequirements: text(item.sourceRequirements),
    sourceParameters,
    reviewReasons,
    needsManualReview: item.needsManualReview === true || reviewReasons.length > 0 || configurationKind === 'native_upgrade_link',
  };
}

function abilityList(value: unknown, parentKey: string): MonsterAbilityView[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isMonsterGameplayAbility).map((item, index) => ability(item, `${parentKey}-ability-${index + 1}`));
}

function attackVariants(value: unknown, parentKey: string) {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const variant = item && typeof item === 'object' ? item as InternalAttackVariant : {};
    const key = `${parentKey}-variant-${index + 1}`;
    return {
      key,
      label: text(variant.label) || `攻击方案${index + 1}`,
      chanceText: text(variant.chanceText),
      attackForms: attackForms(variant.attackForms, key),
      notes: text(variant.notes),
    };
  });
}

function operationalPetAttackForms(value: unknown, parentKey: string): MonsterAttackForm[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  return attackVariants(value, `${parentKey}-operational`)
    .flatMap((variant) => variant.attackForms)
    .filter((form) => {
      const signature = [
        form.label,
        form.damage,
        form.attackType,
        form.interval,
        form.range,
        form.targetText,
        form.weaponType,
        form.operationalStatus,
      ].join('\u0000');
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    });
}

function playerStats(item: InternalMonster, key: string): MonsterPlayerStats {
  return {
    key,
    name: text(item.name) || '中文名称未找到',
    isSpecialMonster: item.isSpecialMonster === true,
    level: text(item.level),
    health: text(item.health),
    armorValue: text(item.armorValue),
    armorType: text(item.armorType),
    moveSpeed: text(item.moveSpeed),
    attackForms: attackForms(item.attackForms, key),
    needsManualReview: item.needsManualReview === true,
    notes: text(item.notes),
  };
}

const appearanceLabels: Record<string, string> = {
  main: '主怪',
  random_main: '可能出现的主怪',
  extra: '同波额外怪',
  boss_unit: 'Boss单位',
};

function waveMonster(item: InternalMonster, key: string): WaveMonsterView {
  const eligibility = item.captureEligibility && typeof item.captureEligibility === 'object'
    ? item.captureEligibility as { eligible?: unknown; reason?: unknown }
    : {};
  const capturable = eligibility.eligible === true;
  const chance = item.appearanceChance && typeof item.appearanceChance === 'object'
    ? item.appearanceChance as { displayText?: unknown }
    : {};
  const stats = playerStats(item, key);
  const operationalAttackForms = operationalPetAttackForms(item.petAttackVariants, key);
  return {
    ...stats,
    attackForms: capturable && operationalAttackForms !== null
      ? operationalAttackForms
      : stats.attackForms,
    petBasicAttack: petBasicAttack(item.basicAttackAudit),
    appearance: appearanceLabels[text(item.appearance)] ?? '出现方式需要确认',
    appearanceChanceText: text(chance.displayText),
    capturable,
    captureText: capturable ? '兽王、伏魔均可驯化' : text(eligibility.reason) || '需要人工核对',
  };
}

function abilityIdentity(value: unknown): string {
  const item = value && typeof value === 'object' ? value as InternalAbility : {};
  return text(item.abilityId) || `name:${text(item.name)}`;
}

function petSkills(
  item: InternalMonster,
  key: string,
  conditionalBonusSkills: unknown,
): PetMonsterView['skills'] {
  const retained = Array.isArray(item.retainedAbilities)
    ? item.retainedAbilities.filter(isMonsterGameplayAbility)
    : [];
  const seen = new Set(retained.map(abilityIdentity));
  const result: PetMonsterView['skills'] = retained.map((rawAbility, index) => {
    const parsed = ability(rawAbility, `${key}-fixed-ability-${index + 1}`);
    return {
      key: `${key}-fixed-${index + 1}`,
      type: 'fixed',
      typeLabel: '固定技能',
      chanceText: '',
      effectText: '',
      distinctSkillChanceText: '',
      sourceText: '怪物单位固定能力',
      confirmationText: parsed.needsManualReview ? '待确认' : '已确认',
      ability: parsed,
      needsManualReview: parsed.needsManualReview,
    };
  });
  if (!Array.isArray(conditionalBonusSkills)) return result;

  const targetUnitId = text(item.monsterId) || text(item.unitId);
  for (const [index, rawSkill] of conditionalBonusSkills.entries()) {
    const skill = rawSkill && typeof rawSkill === 'object'
      ? rawSkill as InternalConditionalBonusSkill
      : {};
    if (!targetUnitId || text(skill.targetUnitId) !== targetUnitId) continue;
    const identity = text(skill.abilityId) || abilityIdentity(skill.ability);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const parsed = ability(skill.ability, `${key}-extra-ability-${index + 1}`);
    const needsManualReview = skill.needsManualReview === true || parsed.needsManualReview;
    const chance = skill.chance && typeof skill.chance === 'object'
      ? skill.chance as { displayText?: unknown }
      : {};
    result.push({
      key: `${key}-extra-${index + 1}`,
      type: needsManualReview ? 'pending' : 'extra',
      typeLabel: needsManualReview ? '待确认技能' : '额外技能',
      chanceText: text(chance.displayText),
      effectText: text(skill.effectText),
      distinctSkillChanceText: text(skill.distinctSkillChanceText),
      sourceText: text(skill.sourceFile)
        ? '地图脚本中的怪物类型条件与授予技能动作'
        : '怪物抓取规则',
      confirmationText: needsManualReview ? '待确认' : '已确认',
      ability: parsed,
      needsManualReview,
    });
  }
  return result;
}

function petMonster(
  item: InternalMonster,
  key: string,
  conditionalBonusSkills: unknown,
): PetMonsterView {
  const castTiming = item.skillCastTiming && typeof item.skillCastTiming === 'object'
    ? item.skillCastTiming as { castPoint?: unknown; castBackswing?: unknown }
    : {};
  const retainedAbilities = abilityList(item.retainedAbilities, `${key}-retained`);
  const skills = petSkills(item, key, conditionalBonusSkills);
  return {
    ...playerStats(item, key),
    petBasicAttack: petBasicAttack(item.basicAttackAudit),
    appearsInWaves: numberList(item.appearsInWaves),
    skillCastTiming: {
      castPoint: text(castTiming.castPoint),
      castBackswing: text(castTiming.castBackswing),
    },
    retainedAbilities,
    skills,
    needsManualReview: item.needsManualReview === true || retainedAbilities.some((entry) => entry.needsManualReview)
      || skills.some((entry) => entry.needsManualReview),
    petAttackVariants: attackVariants(item.petAttackVariants, key),
  };
}

interface CaptureTargetSummary {
  name: string;
  waves: Set<number>;
  modelPath: string;
  sameNameCount: number;
}

function captureTargetSummaries(waves: unknown[]): Map<string, CaptureTargetSummary> {
  const summaries = new Map<string, CaptureTargetSummary>();
  for (const rawWave of waves) {
    const wave = rawWave && typeof rawWave === 'object' ? rawWave as InternalWave : {};
    const waveNumber = integer(wave.waveNumber);
    if (!Array.isArray(wave.candidates)) continue;
    for (const rawCandidate of wave.candidates) {
      const candidate = rawCandidate && typeof rawCandidate === 'object'
        ? rawCandidate as InternalMonster
        : {};
      const unitId = text(candidate.monsterId) || text(candidate.unitId);
      if (!unitId) continue;
      const existing = summaries.get(unitId);
      if (existing) {
        if (waveNumber > 0) existing.waves.add(waveNumber);
        continue;
      }
      summaries.set(unitId, {
        name: text(candidate.name) || '名称未找到',
        waves: new Set(waveNumber > 0 ? [waveNumber] : []),
        modelPath: text(candidate.modelPath),
        sameNameCount: 1,
      });
    }
  }
  const nameCounts = new Map<string, number>();
  for (const target of summaries.values()) {
    nameCounts.set(target.name, (nameCounts.get(target.name) ?? 0) + 1);
  }
  for (const target of summaries.values()) {
    target.sameNameCount = nameCounts.get(target.name) ?? 1;
  }
  return summaries;
}

function captureTargetScopeText(
  targetName: string,
  targetUnitId: string,
  targets: Map<string, CaptureTargetSummary>,
): string {
  const target = targets.get(targetUnitId);
  if (!target) {
    return `仅适用于“${targetName}”对应的指定单位类型。`;
  }
  const waves = [...target.waves].sort((left, right) => left - right);
  const model = target.sameNameCount > 1
    ? monsterModelLabel(target.modelPath)
    : '';
  const waveText = waves.length > 0
    ? `${waves.map((wave) => `第${wave}波`).join('、')}${model ? '' : '的'}`
    : '';
  const modelText = model ? `使用${model}的` : '';
  return `仅适用于${waveText}${modelText}“${target.name}”。`;
}

function captureRule(
  value: unknown,
  targets: Map<string, CaptureTargetSummary>,
): MonsterCaptureRuleView {
  const rule = value && typeof value === 'object' ? value as InternalCaptureRule : {};
  return {
    name: text(rule.name),
    tooltip: text(rule.tooltip),
    boundTowerNames: stringList(rule.boundTowerNames),
    maximumTargetLevel: typeof rule.maximumTargetLevel==='number'&&Number.isInteger(rule.maximumTargetLevel)?rule.maximumTargetLevel:null,
    maximumPets: typeof rule.maximumPets==='number'&&Number.isInteger(rule.maximumPets)?rule.maximumPets:null,
    randomPoolRead: captureFieldRead(rule as Record<string,unknown>,'randomSkillPool'),
    randomSkills: Array.isArray(rule.randomSkillPool)
      ? rule.randomSkillPool.map((item, index) => {
          const skill = item && typeof item === 'object' ? item as InternalRandomSkill : {};
          const key = `random-skill-${index + 1}`;
          const abilities = abilityList(skill.abilities, key);
          return {
            key,
            name: text(skill.name) || '技能名称未找到',
            chanceText: text(skill.chanceText),
            description: text(skill.description) || '游戏内中文说明未找到',
            abilities,
            needsManualReview: skill.needsManualReview === true || abilities.some((entry) => entry.needsManualReview),
          };
        })
      : [],
    conditionalBonusSkills: Array.isArray(rule.conditionalBonusSkills)
      ? rule.conditionalBonusSkills.map((item, index) => {
          const skill = item && typeof item === 'object'
            ? item as InternalConditionalBonusSkill
            : {};
          const chance = skill.chance && typeof skill.chance === 'object'
            ? skill.chance as { displayText?: unknown }
            : {};
          const key = `conditional-bonus-skill-${index + 1}`;
          const targetName = text(skill.targetName) || '怪物名称未找到';
          const targetUnitId = text(skill.targetUnitId);
          const parsedAbility = ability(skill.ability, `${key}-ability`);
          return {
            key,
            targetName,
            targetScopeText: captureTargetScopeText(targetName, targetUnitId, targets),
            abilityName: text(skill.abilityName) || '技能名称未找到',
            chanceText: text(chance.displayText) || '额外技能概率需要核对',
            effectText: text(skill.effectText),
            distinctSkillChanceText: text(skill.distinctSkillChanceText),
            ability: parsedAbility,
            needsManualReview: skill.needsManualReview === true || parsedAbility.needsManualReview,
          };
        })
      : [],
    randomTalents: Array.isArray(rule.randomTalents)
      ? rule.randomTalents.map((item, index) => {
          const talent = item && typeof item === 'object' ? item as InternalRandomTalent : {};
          return {
            key: `random-talent-${index + 1}`,
            name: text(talent.name) || '天赋名称未找到',
            effect: text(talent.effect),
            chanceText: text(talent.chanceText),
            needsManualReview: talent.needsManualReview === true,
          };
        })
      : [],
    commonTraits: stringList(rule.commonTraits),
    captureCostText: text(rule.captureCostText),
    upkeepText: text(rule.upkeepText),
    growthText: text(rule.growthText),
    statScalingText: text(rule.statScalingText),
    controlText: text(rule.controlText),
    attackChoiceText: text(rule.attackChoiceText),
    baseAttackNote: text(rule.baseAttackNote),
    needsManualReview: rule.needsManualReview === true,
  };
}

function toView(document: InternalRepository, expectedHash: string): MonsterDataView {
  if (
    (document.schemaVersion !== 3 && document.schemaVersion !== 4 && document.schemaVersion !== 5 && document.schemaVersion !== 6 && document.schemaVersion !== 7 && document.schemaVersion !== 8 && document.schemaVersion !== 9 && document.schemaVersion !== 10) ||
    document.mapSha256 !== expectedHash ||
    document.generatedFrom !== 'fresh_map_unpack' ||
    !Array.isArray(document.waves) ||
    !Array.isArray(document.beastmasterPets) ||
    !Array.isArray(document.fumoPets)
  ) {
    throw new MonsterDataServiceError('MONSTER_DATA_INVALID', '怪物数据与当前地图不一致');
  }
  const scenariosPerWave = new Map<number, number>();
  for (const raw of document.waves) {
    const wave = raw && typeof raw === 'object' ? raw as InternalWave : {};
    const waveNumber = integer(wave.waveNumber);
    scenariosPerWave.set(waveNumber, (scenariosPerWave.get(waveNumber) ?? 0) + 1);
  }
  const waves = document.waves.map((raw, waveIndex) => {
    const wave = raw && typeof raw === 'object' ? raw as InternalWave : {};
    const waveNumber = integer(wave.waveNumber);
    const scenario = integer(wave.scenario) || 1;
    const waveKey = `wave-${waveIndex + 1}`;
    const candidates = Array.isArray(wave.candidates) ? wave.candidates : [];
    return {
      key: waveKey,
      waveNumber,
      label: text(wave.label) || `第${waveNumber}波`,
      isBoss: wave.isBoss === true,
      scenarioLabel: (scenariosPerWave.get(waveNumber) ?? 0) > 1 ? `可能阵容${scenario}` : null,
      monsters: candidates.map((item, index) =>
        waveMonster(item && typeof item === 'object' ? item as InternalMonster : {}, `${waveKey}-monster-${index + 1}`),
      ),
    };
  });
  const rules = document.captureRules && typeof document.captureRules === 'object'
    ? document.captureRules as Record<string, unknown>
    : {};
  const captureTargets = captureTargetSummaries(document.waves);
  const beastmasterRule = captureRule(rules.beastmaster, captureTargets);
  const fumoRule = captureRule(rules.fumo, captureTargets);
  const beastmasterRuleSource = rules.beastmaster && typeof rules.beastmaster === 'object'
    ? rules.beastmaster as InternalCaptureRule
    : {};
  const fumoRuleSource = rules.fumo && typeof rules.fumo === 'object'
    ? rules.fumo as InternalCaptureRule
    : {};
  const audit = document.audit && typeof document.audit === 'object'
    ? document.audit as Record<string, unknown>
    : {};
  return {
    mapSha256: expectedHash,
    waves,
    beastmasterPets: document.beastmasterPets.map((item, index) =>
      petMonster(
        item && typeof item === 'object' ? item as InternalMonster : {},
        `beastmaster-pet-${index + 1}`,
        beastmasterRuleSource.conditionalBonusSkills,
      ),
    ),
    fumoPets: document.fumoPets.map((item, index) =>
      petMonster(
        item && typeof item === 'object' ? item as InternalMonster : {},
        `fumo-pet-${index + 1}`,
        fumoRuleSource.conditionalBonusSkills,
      ),
    ),
    captureRules: {
      beastmaster: beastmasterRule,
      fumo: fumoRule,
    },
    summary: {
      waveCount: Array.isArray(audit.waveNumbers) ? audit.waveNumbers.length : 0,
      scenarioCount: integer(audit.waveScenarioCount),
      waveMonsterRecordCount: integer(audit.waveMonsterRecordCount),
      uniqueMonsterCount: integer(audit.uniqueMonsterCount),
      beastmasterPetCount: integer(audit.beastmasterPetCount),
      fumoPetCount: integer(audit.fumoPetCount),
      multiAttackMonsterCount: integer(audit.multiAttackMonsterCount),
      petWithRetainedAbilityCount: integer(audit.petWithRetainedAbilityCount),
      retainedAbilityBindingCount: integer(audit.retainedAbilityBindingCount),
      randomizedPetAttackVariantCount: integer(audit.randomizedPetAttackVariantCount),
    },
  };
}

export class MonsterDataService {
  constructor(private readonly repository: MonsterMapRepository) {}

  async listMaps(): Promise<MonsterMapOption[]> {
    const availableMaps = this.repository.listMaps()
      .filter((map) => (map.dataRole ?? 'user') !== 'bundled_history');
    const userMaps = availableMaps.filter((map) => (map.dataRole ?? 'user') === 'user');
    const maps = userMaps.length > 0
      ? userMaps
      : availableMaps.filter((map) => map.dataRole === 'baseline');
    return Promise.all(maps.map(async (map, index) => {
      try {
        const document = internalRepository(await readJson(
          path.join(map.dataDirectory, 'artifacts', 'monsters', 'monster_repository.json'),
        ));
        if (
          (document.schemaVersion !== 3 && document.schemaVersion !== 4 && document.schemaVersion !== 5 && document.schemaVersion !== 6 && document.schemaVersion !== 7 && document.schemaVersion !== 8 && document.schemaVersion !== 9 && document.schemaVersion !== 10) ||
          document.mapSha256 !== map.fileHash ||
          document.generatedFrom !== 'fresh_map_unpack'
        ) {
          throw new Error('mismatch');
        }
        const audit = document.audit && typeof document.audit === 'object'
          ? document.audit as Record<string, unknown>
          : {};
        return {
          mapId: map.id,
          mapName: map.name,
          mapVersion: map.version,
          fileModifiedAt: map.fileModifiedAt,
          isLatest: index === 0,
          status: 'ready' as const,
          waveCount: Array.isArray(audit.waveNumbers) ? audit.waveNumbers.length : 0,
          monsterCount: integer(audit.uniqueMonsterCount),
        };
      } catch {
        return {
          mapId: map.id,
          mapName: map.name,
          mapVersion: map.version,
          fileModifiedAt: map.fileModifiedAt,
          isLatest: index === 0,
          status: 'not_ready' as const,
          waveCount: 0,
          monsterCount: 0,
        };
      }
    }));
  }

  async getMapData(mapId: string): Promise<MonsterDataView> {
    const map = this.repository.getByIds([mapId]).get(mapId);
    if (!map) {
      throw new MonsterDataServiceError('MAP_NOT_FOUND', '地图不存在或已经归档');
    }
    let value: unknown;
    try {
      value = await readJson(
        path.join(map.dataDirectory, 'artifacts', 'monsters', 'monster_repository.json'),
      );
    } catch {
      throw new MonsterDataServiceError('MONSTER_DATA_NOT_READY', '这张地图的怪物数据尚未生成');
    }
    return toView(internalRepository(value), map.fileHash);
  }
}
