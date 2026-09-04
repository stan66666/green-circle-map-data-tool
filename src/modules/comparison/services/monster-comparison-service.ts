import type {
  MonsterComparisonReport,
  MonsterDataScope,
  MonsterFieldChange,
  PlayerMonsterComparison,
} from '../types/comparison.js';

interface ComparableAttack {
  slot: number;
  damage: string;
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
}

interface ComparableCaptureSkill {
  abilityId: string;
  name: string;
  roleDetails: Map<string, {
    chanceText: string;
    effectText: string;
    distinctSkillChanceText: string;
  }>;
}

interface ComparableMonster {
  internalId: string;
  name: string;
  isSpecialMonster: boolean;
  level: string;
  health: string;
  armorType: string;
  armorValue: string;
  moveSpeed: string;
  attacks: Map<number, ComparableAttack>;
  waves: Set<number>;
  appearances: Map<string, ComparableAppearance>;
  retainedAbilities: Map<string, ComparableAbility>;
  conditionalCaptureSkills: Map<string, ComparableCaptureSkill>;
  internalVariants: Map<string, ComparableMonster>;
  dataScopes: Set<MonsterDataScope>;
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
    result.set(slot, { slot, damage: stringValue(item.damage) });
  }
  return result;
}

function abilityDetail(value: Record<string, unknown>): string {
  return stringValue(value.actualEffectText)
    || stringValue(value.description)
    || '技能效果需要核对';
}

function abilities(value: unknown): Map<string, ComparableAbility> {
  const result = new Map<string, ComparableAbility>();
  if (!Array.isArray(value)) return result;
  for (const raw of value) {
    const item = record(raw);
    const abilityId = stringValue(item?.abilityId);
    if (!item || !abilityId) continue;
    result.set(abilityId, {
      abilityId,
      name: stringValue(item.name) || '技能名称未找到',
      detail: abilityDetail(item),
    });
  }
  return result;
}

function signature(monster: ComparableMonster): string {
  return JSON.stringify({
    health: monster.health,
    armorType: monster.armorType,
    armorValue: monster.armorValue,
    attacks: [...monster.attacks.values()]
      .sort((left, right) => left.slot - right.slot)
      .map((attack) => [attack.slot, attack.damage]),
    retainedAbilities: [...monster.retainedAbilities.values()]
      .sort((left, right) => left.abilityId.localeCompare(right.abilityId))
      .map((ability) => [ability.abilityId, ability.name, ability.detail]),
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
    name: stringValue(item.name) || '中文名称未找到',
    isSpecialMonster: item.isSpecialMonster === true,
    level: stringValue(item.level),
    health: stringValue(item.health),
    armorType: stringValue(item.armorType),
    armorValue: stringValue(item.armorValue),
    moveSpeed: stringValue(item.moveSpeed),
    attacks: attacks(item.attackForms),
    waves: new Set(waveNumbers),
    appearances: new Map(),
    retainedAbilities: abilities(item.retainedAbilities),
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
  for (const waveNumber of waveNumbers) existing.waves.add(waveNumber);
  for (const [key, appearance] of candidate.appearances) {
    existing.appearances.set(key, appearance);
  }
  existing.dataScopes.add(scope);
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
        chanceText: stringValue(chance?.displayText) || '额外技能概率需要核对',
        effectText: stringValue(item.effectText),
        distinctSkillChanceText: stringValue(item.distinctSkillChanceText),
      };
      if (existing) {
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
): void {
  if (oldValue === newValue) return;
  changes.push({
    field,
    oldValue: displayed(oldValue),
    newValue: displayed(newValue),
    ...(kind ? { kind } : {}),
  });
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

function retainedAbilityText(value: ComparableAbility): string {
  return `随怪物单位固定自带；${value.detail}`;
}

function compareRetainedAbilities(
  changes: MonsterFieldChange[],
  baseline: ComparableMonster,
  current: ComparableMonster,
): void {
  const ids = [...new Set([
    ...baseline.retainedAbilities.keys(),
    ...current.retainedAbilities.keys(),
  ])].sort();
  for (const id of ids) {
    const oldAbility = baseline.retainedAbilities.get(id);
    const newAbility = current.retainedAbilities.get(id);
    const name = newAbility?.name || oldAbility?.name || '技能名称未找到';
    addChange(
      changes,
      `原生自带技能 · ${name}`,
      oldAbility ? retainedAbilityText(oldAbility) : '未固定自带',
      newAbility ? retainedAbilityText(newAbility) : '未固定自带',
      oldAbility ? (newAbility ? 'modified' : 'removed') : 'added',
    );
  }
}

function captureSkillText(value: ComparableCaptureSkill): string {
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
  return [...(effectTexts.length === 1 ? effectTexts : []), ...roleTexts].join('；') + '。';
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
      oldSkill ? captureSkillText(oldSkill) : '没有该额外技能判定',
      newSkill ? captureSkillText(newSkill) : '没有该额外技能判定',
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
    .map((attack) => `攻击方式${attackNumbers[attack.slot] ?? attack.slot} ${attack.damage}`);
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
  addChange(changes, '名称', baseline.name, current.name);
  addChange(changes, '生命', baseline.health, current.health);
  addChange(changes, '护甲类型', baseline.armorType, current.armorType);
  addChange(changes, '护甲值', baseline.armorValue, current.armorValue);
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
    addChange(
      changes,
      `攻击方式${attackNumbers[slot] ?? slot}攻击力`,
      baseline.attacks.get(slot)?.damage ?? '',
      current.attacks.get(slot)?.damage ?? '',
    );
  }
  compareAppearances(changes, baseline, current);
  compareRetainedAbilities(changes, baseline, current);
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
  const compared = allIds.map((internalId, identityIndex) => {
    const oldMonster = baseline.get(internalId);
    const newMonster = current.get(internalId);
    if (!oldMonster) return { key: `monster-${identityIndex + 1}`, ...oneSidedMonster(newMonster!, 'added') };
    if (!newMonster) return { key: `monster-${identityIndex + 1}`, ...oneSidedMonster(oldMonster, 'removed') };
    return { key: `monster-${identityIndex + 1}`, ...compareMonster(oldMonster, newMonster) };
  });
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

  return {
    summary: {
      baselineTotal: baseline.size,
      currentTotal: current.size,
      comparable: monsters.filter((monster) => (
        monster.status === 'modified' || monster.status === 'unchanged'
      )).length,
      added: monsters.filter((monster) => monster.status === 'added').length,
      removed: monsters.filter((monster) => monster.status === 'removed').length,
      modified: monsters.filter((monster) => monster.status === 'modified').length,
      unchanged: monsters.filter((monster) => monster.status === 'unchanged').length,
    },
    monsters,
  };
}
