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
  formula?: unknown;
  levelDamageText?: unknown;
  attackType?: unknown;
  damageType?: unknown;
  condition?: unknown;
  areaText?: unknown;
  delayText?: unknown;
}

interface InternalAbility {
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
  targetName?: unknown;
  abilityName?: unknown;
  chance?: unknown;
  effectText?: unknown;
  distinctSkillChanceText?: unknown;
  ability?: unknown;
  needsManualReview?: unknown;
}

interface InternalMonster {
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
  return typeof value === 'string' ? value : '';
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
    needsManualReview: item.needsManualReview === true,
  };
}

function abilityList(value: unknown, parentKey: string): MonsterAbilityView[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => ability(item, `${parentKey}-ability-${index + 1}`));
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

function petMonster(item: InternalMonster, key: string): PetMonsterView {
  const castTiming = item.skillCastTiming && typeof item.skillCastTiming === 'object'
    ? item.skillCastTiming as { castPoint?: unknown; castBackswing?: unknown }
    : {};
  return {
    ...playerStats(item, key),
    petBasicAttack: petBasicAttack(item.basicAttackAudit),
    appearsInWaves: numberList(item.appearsInWaves),
    skillCastTiming: {
      castPoint: text(castTiming.castPoint),
      castBackswing: text(castTiming.castBackswing),
    },
    retainedAbilities: abilityList(item.retainedAbilities, `${key}-retained`),
    petAttackVariants: attackVariants(item.petAttackVariants, key),
  };
}

function captureRule(value: unknown): MonsterCaptureRuleView {
  const rule = value && typeof value === 'object' ? value as InternalCaptureRule : {};
  return {
    name: text(rule.name),
    tooltip: text(rule.tooltip),
    boundTowerNames: stringList(rule.boundTowerNames),
    maximumTargetLevel: integer(rule.maximumTargetLevel),
    maximumPets: integer(rule.maximumPets),
    randomSkills: Array.isArray(rule.randomSkillPool)
      ? rule.randomSkillPool.map((item, index) => {
          const skill = item && typeof item === 'object' ? item as InternalRandomSkill : {};
          const key = `random-skill-${index + 1}`;
          return {
            key,
            name: text(skill.name) || '技能名称未找到',
            chanceText: text(skill.chanceText),
            description: text(skill.description) || '游戏内中文说明未找到',
            abilities: abilityList(skill.abilities, key),
            needsManualReview: skill.needsManualReview === true,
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
          return {
            key,
            targetName: text(skill.targetName) || '怪物名称未找到',
            abilityName: text(skill.abilityName) || '技能名称未找到',
            chanceText: text(chance.displayText) || '额外技能概率需要核对',
            effectText: text(skill.effectText),
            distinctSkillChanceText: text(skill.distinctSkillChanceText),
            ability: ability(skill.ability, `${key}-ability`),
            needsManualReview: skill.needsManualReview === true,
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
  const audit = document.audit && typeof document.audit === 'object'
    ? document.audit as Record<string, unknown>
    : {};
  return {
    mapSha256: expectedHash,
    waves,
    beastmasterPets: document.beastmasterPets.map((item, index) =>
      petMonster(item && typeof item === 'object' ? item as InternalMonster : {}, `beastmaster-pet-${index + 1}`),
    ),
    fumoPets: document.fumoPets.map((item, index) =>
      petMonster(item && typeof item === 'object' ? item as InternalMonster : {}, `fumo-pet-${index + 1}`),
    ),
    captureRules: {
      beastmaster: captureRule(rules.beastmaster),
      fumo: captureRule(rules.fumo),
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
