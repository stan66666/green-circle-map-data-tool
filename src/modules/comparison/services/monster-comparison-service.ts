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

interface ComparableMonster {
  internalId: string;
  name: string;
  health: string;
  armorType: string;
  armorValue: string;
  attacks: Map<number, ComparableAttack>;
  waves: Set<number>;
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

function signature(monster: ComparableMonster): string {
  return JSON.stringify({
    health: monster.health,
    armorType: monster.armorType,
    armorValue: monster.armorValue,
    attacks: [...monster.attacks.values()]
      .sort((left, right) => left.slot - right.slot)
      .map((attack) => [attack.slot, attack.damage]),
  });
}

function addMonster(
  result: Map<string, ComparableMonster>,
  rawMonster: unknown,
  scope: MonsterDataScope,
  waveNumbers: number[],
): void {
  const item = record(rawMonster);
  if (!item) return;
  const internalId = stringValue(item.monsterId) || stringValue(item.unitId);
  if (!internalId) throw new Error('怪物对比数据缺少稳定身份');

  const candidate: ComparableMonster = {
    internalId,
    name: stringValue(item.name) || '中文名称未找到',
    health: stringValue(item.health),
    armorType: stringValue(item.armorType),
    armorValue: stringValue(item.armorValue),
    attacks: attacks(item.attackForms),
    waves: new Set(waveNumbers),
    dataScopes: new Set([scope]),
  };
  const existing = result.get(internalId);
  if (!existing) {
    result.set(internalId, candidate);
    return;
  }
  if (signature(existing) !== signature(candidate)) {
    throw new Error(`同一怪物身份“${candidate.name}”存在互相冲突的数值`);
  }
  for (const waveNumber of waveNumbers) existing.waves.add(waveNumber);
  existing.dataScopes.add(scope);
}

function monsterIndex(value: unknown): Map<string, ComparableMonster> {
  const root = record(value);
  if (
    !root ||
    (root.schemaVersion !== 1 &&
      root.schemaVersion !== 2 &&
      root.schemaVersion !== 3 &&
      root.schemaVersion !== 4 &&
      root.schemaVersion !== 5 &&
      root.schemaVersion !== 6 &&
      root.schemaVersion !== 7 &&
      root.schemaVersion !== 8 &&
      root.schemaVersion !== 9) ||
    root.generatedFrom !== 'fresh_map_unpack' ||
    !Array.isArray(root.waves)
  ) {
    throw new Error('怪物对比数据不是当前地图重新生成的有效仓库');
  }

  const result = new Map<string, ComparableMonster>();
  for (const rawWave of root.waves) {
    const wave = record(rawWave);
    const waveNumber = positiveInteger(wave?.waveNumber);
    if (!wave || waveNumber === null || !Array.isArray(wave.candidates)) continue;
    for (const rawMonster of wave.candidates) {
      addMonster(result, rawMonster, '波次怪物', [waveNumber]);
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
  return result;
}

function displayed(value: string): string {
  return value || '未找到';
}

function addChange(
  changes: MonsterFieldChange[],
  field: string,
  oldValue: string,
  newValue: string,
): void {
  if (oldValue === newValue) return;
  changes.push({ field, oldValue: displayed(oldValue), newValue: displayed(newValue) });
}

const attackNumbers: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
};

function compareMonster(
  baseline: ComparableMonster,
  current: ComparableMonster,
): Omit<PlayerMonsterComparison, 'key'> {
  const changes: MonsterFieldChange[] = [];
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
  const baseline = monsterIndex(baselineRepository);
  const current = monsterIndex(currentRepository);
  const allIds = [...new Set([...baseline.keys(), ...current.keys()])];
  const compared = allIds.map((internalId) => {
    const oldMonster = baseline.get(internalId);
    const newMonster = current.get(internalId);
    if (!oldMonster) return oneSidedMonster(newMonster!, 'added');
    if (!newMonster) return oneSidedMonster(oldMonster, 'removed');
    return compareMonster(oldMonster, newMonster);
  });
  const statusPriority: Record<PlayerMonsterComparison['status'], number> = {
    added: 0,
    removed: 1,
    modified: 2,
    unchanged: 3,
  };
  compared.sort((left, right) => (
    statusPriority[left.status] - statusPriority[right.status] ||
    left.monsterName.localeCompare(right.monsterName, 'zh-CN')
  ));
  const monsters = compared.map((monster, index) => ({
    key: `monster-${index + 1}`,
    ...monster,
  }));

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
