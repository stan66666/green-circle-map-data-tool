import type {
  FieldIssue,
  FieldMapping,
  LegacyAnalysis,
  LegacyProblemRecord,
  LegacyTowerRecord,
  MigrationCandidate,
  TowerCategory,
} from './types.js';

export const fieldMapping: FieldMapping[] = [
  { sourceField: 'tower_id', targetField: 'internal_id', rule: '地图内部四字符 ID，直接映射', status: 'direct' },
  { sourceField: 'tower_name', targetField: 'tower_name / hero_name', rule: '按已确认分类直接映射', status: 'direct' },
  { sourceField: 'tower_type', targetField: 'tower_type / hero_type', rule: '仅接受 growth_tower 或 hero_tower', status: 'direct' },
  { sourceField: 'unit_data.raw_fields.UnitBalance.slk.level', targetField: 'level', rule: '可解析为有限数字时映射', status: 'conditional' },
  { sourceField: 'unit_data.attack', targetField: 'attack / attack_min / attack_max', rule: '上下限都保存；相等时同时写 attack，不等时 attack 留空', status: 'conditional' },
  { sourceField: 'unit_data.attack_interval', targetField: 'attack_interval', rule: '按真实攻击间隔直接映射，不写入 attack_speed', status: 'direct' },
  { sourceField: 'unit_data.attack_range', targetField: 'range', rule: '可解析为有限数字时映射', status: 'conditional' },
  { sourceField: 'skills', targetField: 'skill_data.items', rule: '保留旧 JSON 中的技能证据数组，不改写内容', status: 'direct' },
  { sourceField: 'unit_data.raw_fields.UnitBalance.slk.goldcost', targetField: 'cost', rule: '可解析为有限数字时映射', status: 'conditional' },
  { sourceField: 'classification_* / script_evidence / notes', targetField: '无', rule: '当前数据库没有对应独立字段，仅进入分析报告', status: 'not-mapped' },
];

interface MapOptions {
  classificationOverrides?: Record<string, TowerCategory>;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function problem(record: LegacyTowerRecord, category: TowerCategory | 'unknown', sourceFile: string, sourceIndex: number, reason: string): LegacyProblemRecord {
  return { category, sourceFile, sourceIndex, towerId: typeof record.tower_id === 'string' ? record.tower_id : null, towerName: typeof record.tower_name === 'string' ? record.tower_name : null, reason };
}

function mapRecord(record: LegacyTowerRecord, category: TowerCategory, sourceFile: string, sourceIndex: number): MigrationCandidate {
  const issues: FieldIssue[] = [];
  const balance = record.unit_data?.raw_fields?.['UnitBalance.slk'] ?? {};
  const attackText = record.unit_data?.attack ?? '';
  const attackMatch = /^\s*(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)\s*$/.exec(attackText);
  let attack: number | null = null;
  let attackMin: number | null = null;
  let attackMax: number | null = null;
  if (attackMatch) {
    attackMin = Number(attackMatch[1]);
    attackMax = Number(attackMatch[2]);
    if (attackMin === attackMax) attack = attackMin;
  } else if (attackText) {
    issues.push({ field: 'attack', sourceValue: attackText, reason: '攻击值格式无法无损解析' });
  }
  const attackInterval = numberOrNull(record.unit_data?.attack_interval);
  if (record.unit_data?.attack_interval && attackInterval === null) {
    issues.push({ field: 'attackInterval', sourceValue: record.unit_data.attack_interval, reason: '攻击间隔不是有效数字' });
  }
  const level = numberOrNull(balance.level);
  const range = numberOrNull(record.unit_data?.attack_range);
  const cost = numberOrNull(balance.goldcost);
  if (level === null) issues.push({ field: 'level', sourceValue: balance.level, reason: '等级缺失或不是有效数字' });
  if (range === null) issues.push({ field: 'range', sourceValue: record.unit_data?.attack_range, reason: '射程缺失或不是有效数字' });
  if (cost === null) issues.push({ field: 'cost', sourceValue: balance.goldcost, reason: '费用缺失或不是有效数字' });
  return {
    category,
    sourceFile,
    sourceIndex,
    needsManualReview: record.needs_manual_review === true,
    sourceValues: { attack: attackText, attackInterval: record.unit_data?.attack_interval ?? null, level: balance.level ?? null, range: record.unit_data?.attack_range ?? null, cost: balance.goldcost ?? null },
    fieldIssues: issues,
    input: {
      mapId: '', internalId: record.tower_id ?? null, legacyId: null, towerName: record.tower_name ?? '', towerType: record.tower_type ?? '',
      level, attack, attackMin, attackMax, attackSpeed: null, attackInterval,
      range, skillData: { items: Array.isArray(record.skills) ? record.skills : [] }, cost, tags: [],
    },
  };
}

export function mapLegacyData(growthRecords: LegacyTowerRecord[], heroRecords: LegacyTowerRecord[], options: MapOptions = {}): Pick<LegacyAnalysis, 'candidates' | 'duplicates' | 'unresolved' | 'missingFields'> {
  const candidates: MigrationCandidate[] = [];
  const duplicates: LegacyProblemRecord[] = [];
  const unresolved: LegacyProblemRecord[] = [];
  const missingFields: LegacyProblemRecord[] = [];
  const all = [
    ...growthRecords.map((record, sourceIndex) => ({ record, category: 'growth' as const, sourceFile: 'growth_towers/growth_towers.json', sourceIndex })),
    ...heroRecords.map((record, sourceIndex) => ({ record, category: 'hero' as const, sourceFile: 'hero_towers/hero_towers.json', sourceIndex })),
  ];
  const groups = new Map<string, typeof all>();
  for (const item of all) {
    const id = typeof item.record.tower_id === 'string' ? item.record.tower_id.trim() : '';
    const name = typeof item.record.tower_name === 'string' ? item.record.tower_name.trim() : '';
    if (!id || !name) {
      missingFields.push(problem(item.record, item.category, item.sourceFile, item.sourceIndex, !id ? '缺少 tower_id' : '缺少 tower_name'));
      continue;
    }
    const list = groups.get(id) ?? [];
    list.push(item);
    groups.set(id, list);
  }
  for (const [towerId, items] of groups) {
    const categories = new Set(items.map((item) => item.category));
    let selected = items;
    if (categories.size > 1) {
      const confirmed = options.classificationOverrides?.[towerId];
      if (!confirmed) {
        unresolved.push(...items.map((item) => problem(item.record, item.category, item.sourceFile, item.sourceIndex, '同一塔 ID 同时出现在成长塔和英雄塔，未提供人工分类确认')));
        continue;
      }
      selected = items.filter((item) => item.category === confirmed);
      duplicates.push(...items.filter((item) => item.category !== confirmed).map((item) => problem(item.record, item.category, item.sourceFile, item.sourceIndex, `按人工确认保留 ${confirmed === 'growth' ? '成长塔' : '英雄塔'} 分类，此记录跳过`)));
    }
    const seenCategory = new Set<TowerCategory>();
    for (const item of selected) {
      if (seenCategory.has(item.category)) {
        duplicates.push(problem(item.record, item.category, item.sourceFile, item.sourceIndex, '同一分类内 tower_id 重复'));
        continue;
      }
      seenCategory.add(item.category);
      const expectedType = item.category === 'growth' ? 'growth_tower' : 'hero_tower';
      if (item.record.tower_type !== expectedType) {
        unresolved.push(problem(item.record, item.category, item.sourceFile, item.sourceIndex, `来源目录与 tower_type 不一致：${String(item.record.tower_type ?? '未填写')}`));
        continue;
      }
      candidates.push(mapRecord(item.record, item.category, item.sourceFile, item.sourceIndex));
    }
  }
  return { candidates, duplicates, unresolved, missingFields };
}
