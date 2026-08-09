import type { LegacyTowerRecord, MigrationPreview, MigrationPreviewItem, TowerCategory } from './types.js';

export type AuditStatus = 'PASS' | 'WARNING' | 'FAIL';
export type CsvRow = Record<string, string>;

export interface FinalAuditInput {
  preview: MigrationPreview;
  map: { id: string; fileHash: string };
  growthJson: LegacyTowerRecord[];
  heroJson: LegacyTowerRecord[];
  growthSummary: CsvRow[];
  heroSummary: CsvRow[];
  growthSkills: CsvRow[];
  heroSkills: CsvRow[];
  growthRaw: CsvRow[];
  heroRaw: CsvRow[];
}

export interface AuditCheck {
  field: string;
  source: string;
  expected: string;
  actual: string;
  matches: boolean;
}

export interface CandidateAuditRecord {
  category: TowerCategory;
  towerId: string;
  towerName: string;
  status: AuditStatus;
  warnings: string[];
  checks: AuditCheck[];
  skillCount: number;
  rawEvidenceCount: number;
}

export interface FieldMismatch extends AuditCheck {
  category: TowerCategory;
  towerId: string;
  towerName: string;
}

export interface DuplicateChecks {
  growthIdsUnique: boolean;
  heroIdsUnique: boolean;
  growthCompositesUnique: boolean;
  heroCompositesUnique: boolean;
  bladeMasterGrowthCount: number;
  bladeMasterHeroCount: number;
  bladeMasterOnlyInGrowth: boolean;
  duplicateGrowthIds: string[];
  duplicateHeroIds: string[];
  duplicateGrowthComposites: string[];
  duplicateHeroComposites: string[];
}

export interface FinalAuditResult {
  auditedAt: string;
  records: CandidateAuditRecord[];
  fieldMismatches: FieldMismatch[];
  duplicateChecks: DuplicateChecks;
  summary: {
    total: number;
    pass: number;
    warning: number;
    fail: number;
    growthPassed: number;
    heroPassed: number;
    sameAttackBounds: number;
    differentAttackBounds: number;
    attackIntervalsMapped: number;
    attackSpeedWritten: number;
    exactSkillArrays: number;
    readyForFormalMigration: boolean;
  };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value ?? null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(canonical(value));
}

function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseAttack(value: string): { attack: number | null; minimum: number | null; maximum: number | null } {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!match) return { attack: null, minimum: null, maximum: null };
  const minimum = Number(match[1]);
  const maximum = Number(match[2]);
  return { attack: minimum === maximum ? minimum : null, minimum, maximum };
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return { invalidJson: value };
  }
}

function splitList(value: string): string[] {
  return value ? value.split(';').map((item) => item.trim()).filter(Boolean) : [];
}

function normalizeJsonSkills(skills: unknown[]): unknown[] {
  return skills.map((item) => {
    const skill = item as Record<string, unknown>;
    return {
      abilityId: skill.ability_id ?? '',
      abilityName: skill.ability_name ?? '',
      levels: Array.isArray(skill.levels) ? skill.levels.map(String) : [],
      description: skill.description ?? '',
      valueFields: skill.damage_or_value_fields ?? {},
      sourceFiles: Array.isArray(skill.source_files) ? skill.source_files.map(String) : [],
      needsManualReview: skill.needs_manual_review === true,
    };
  });
}

function normalizeSkillRows(rows: CsvRow[]): unknown[] {
  return rows.map((row) => ({
    abilityId: row.ability_id ?? '',
    abilityName: row.ability_name ?? '',
    levels: splitList(row.levels ?? ''),
    description: row.description ?? '',
    valueFields: parseJson(row.value_fields ?? '{}'),
    sourceFiles: splitList(row.source_files ?? ''),
    needsManualReview: (row.needs_manual_review ?? '').toLowerCase() === 'true',
  }));
}

function rawSignature(row: CsvRow): string {
  return JSON.stringify([
    row.ability_id ?? '', row.raw_field ?? '', row.raw_value ?? '',
    row.source_file ?? '', row.source_line ?? '',
  ]);
}

function expectedRawSignatures(skills: unknown[]): string[] {
  const rows: CsvRow[] = [];
  for (const item of skills) {
    const skill = item as Record<string, unknown>;
    const abilityId = String(skill.ability_id ?? '');
    const rawFields = skill.raw_fields && typeof skill.raw_fields === 'object'
      ? skill.raw_fields as Record<string, unknown>
      : {};
    const sourceNames: Record<string, string> = {
      'AbilityData.slk': 'Units/AbilityData.slk',
      'war3map.w3a': 'war3map.w3a',
    };
    for (const [group, sourceFile] of Object.entries(sourceNames)) {
      const values = rawFields[group];
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
      for (const [rawField, rawValue] of Object.entries(values as Record<string, unknown>)) {
        const expandedValues = Array.isArray(rawValue)
          ? rawValue.map((entry) => entry && typeof entry === 'object' ? (entry as Record<string, unknown>).value : entry)
          : [rawValue];
        for (const expandedValue of expandedValues) {
          rows.push({ ability_id: abilityId, raw_field: rawField, raw_value: String(expandedValue ?? ''), source_file: sourceFile, source_line: '' });
        }
      }
    }
    const references = Array.isArray(skill.script_evidence_refs) ? skill.script_evidence_refs : [];
    for (const reference of references) {
      const evidence = reference as Record<string, unknown>;
      rows.push({
        ability_id: abilityId,
        raw_field: String(evidence.reason ?? ''),
        raw_value: String(evidence.code ?? ''),
        source_file: String(evidence.source_file ?? ''),
        source_line: String(evidence.line ?? ''),
      });
    }
  }
  return [...new Set(rows.map(rawSignature))].sort();
}

function duplicateValues(values: string[]): string[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].filter(([, count]) => count > 1).map(([value]) => value).sort();
}

function composite(item: MigrationPreviewItem): string {
  return `${item.input.internalId ?? ''}|${item.input.towerName.trim()}|${item.input.level ?? ''}`;
}

export function auditMigrationCandidates(input: FinalAuditInput): FinalAuditResult {
  const growthItems = input.preview.items.filter((item) => item.category === 'growth');
  const heroItems = input.preview.items.filter((item) => item.category === 'hero');
  const duplicateGrowthIds = duplicateValues(growthItems.map((item) => item.input.internalId ?? ''));
  const duplicateHeroIds = duplicateValues(heroItems.map((item) => item.input.internalId ?? ''));
  const duplicateGrowthComposites = duplicateValues(growthItems.map(composite));
  const duplicateHeroComposites = duplicateValues(heroItems.map(composite));
  const bladeMasterGrowthCount = growthItems.filter((item) => item.input.internalId === 'h02S').length;
  const bladeMasterHeroCount = heroItems.filter((item) => item.input.internalId === 'h02S').length;
  const duplicateChecks: DuplicateChecks = {
    growthIdsUnique: duplicateGrowthIds.length === 0,
    heroIdsUnique: duplicateHeroIds.length === 0,
    growthCompositesUnique: duplicateGrowthComposites.length === 0,
    heroCompositesUnique: duplicateHeroComposites.length === 0,
    bladeMasterGrowthCount,
    bladeMasterHeroCount,
    bladeMasterOnlyInGrowth: bladeMasterGrowthCount === 1 && bladeMasterHeroCount === 0,
    duplicateGrowthIds,
    duplicateHeroIds,
    duplicateGrowthComposites,
    duplicateHeroComposites,
  };

  const records = input.preview.items.map((candidate): CandidateAuditRecord => {
    const towerId = candidate.input.internalId ?? '';
    const jsonRows = candidate.category === 'growth' ? input.growthJson : input.heroJson;
    const summaryRows = candidate.category === 'growth' ? input.growthSummary : input.heroSummary;
    const skillRows = candidate.category === 'growth' ? input.growthSkills : input.heroSkills;
    const rawRows = candidate.category === 'growth' ? input.growthRaw : input.heroRaw;
    const source = jsonRows.find((row) => row.tower_id === towerId);
    const summary = summaryRows.find((row) => row['单位ID'] === towerId);
    const towerSkillRows = skillRows.filter((row) => row.tower_id === towerId);
    const towerRawRows = rawRows.filter((row) => row.tower_id === towerId);
    const sourceSkills = source && Array.isArray(source.skills) ? source.skills : [];
    const sourceBalance = source?.unit_data?.raw_fields?.['UnitBalance.slk'] ?? {};
    const parsedAttack = parseAttack(source?.unit_data?.attack ?? '');
    const expectedCategory = candidate.category === 'growth' ? 'growth_tower' : 'hero_tower';
    const expectedSummaryCategory = candidate.category === 'growth' ? '成长塔' : '英雄塔';
    const expectedSkillCategory = candidate.category === 'growth' ? 'growth' : 'hero';
    const checks: AuditCheck[] = [];
    const addCheck = (field: string, sourceName: string, expected: unknown, actual: unknown) => {
      checks.push({ field, source: sourceName, expected: text(expected), actual: text(actual), matches: equal(expected, actual) });
    };

    addCheck('分类', candidate.sourceFile, expectedCategory, candidate.input.towerType);
    addCheck('塔 ID', candidate.sourceFile, source?.tower_id ?? null, candidate.input.internalId);
    addCheck('塔名称', candidate.sourceFile, source?.tower_name ?? null, candidate.input.towerName);
    addCheck('类型', candidate.sourceFile, source?.tower_type ?? null, candidate.input.towerType);
    addCheck('等级', candidate.sourceFile, numberOrNull(sourceBalance.level), candidate.input.level);
    addCheck('attack', candidate.sourceFile, parsedAttack.attack, candidate.input.attack);
    addCheck('attack_min', candidate.sourceFile, parsedAttack.minimum, candidate.input.attackMin);
    addCheck('attack_max', candidate.sourceFile, parsedAttack.maximum, candidate.input.attackMax);
    addCheck('attack_interval', candidate.sourceFile, numberOrNull(source?.unit_data?.attack_interval), candidate.input.attackInterval);
    addCheck('attack_speed', '映射规则', null, candidate.input.attackSpeed);
    addCheck('射程', candidate.sourceFile, numberOrNull(source?.unit_data?.attack_range), candidate.input.range);
    addCheck('费用', candidate.sourceFile, numberOrNull(sourceBalance.goldcost), candidate.input.cost);
    addCheck('技能数组数量', candidate.sourceFile, sourceSkills.length, Array.isArray(candidate.input.skillData.items) ? candidate.input.skillData.items.length : -1);
    addCheck('技能数组完整内容', candidate.sourceFile, sourceSkills, candidate.input.skillData.items ?? null);
    addCheck('来源文件', 'dry-run', candidate.category === 'growth' ? 'growth_towers/growth_towers.json' : 'hero_towers/hero_towers.json', candidate.sourceFile);
    addCheck('地图 ID', 'SQLite maps', input.map.id, candidate.input.mapId);
    addCheck('地图哈希', 'SQLite maps', input.map.fileHash, input.preview.sourceFileHash);

    addCheck('中文汇总表分类', '旧中文汇总表', expectedSummaryCategory, summary?.['分类'] ?? null);
    addCheck('中文汇总表塔 ID', '旧中文汇总表', towerId, summary?.['单位ID'] ?? null);
    addCheck('中文汇总表名称', '旧中文汇总表', candidate.input.towerName, summary?.['名称'] ?? null);
    addCheck('中文汇总表等级', '旧中文汇总表', candidate.input.level, numberOrNull(summary?.['等级']));
    addCheck('中文汇总表攻击', '旧中文汇总表', source?.unit_data?.attack ?? null, summary?.['攻击力'] ?? null);
    addCheck('中文汇总表攻击间隔', '旧中文汇总表', candidate.input.attackInterval, numberOrNull(summary?.['攻击间隔']));
    addCheck('中文汇总表射程', '旧中文汇总表', candidate.input.range, numberOrNull(summary?.['攻击范围']));

    addCheck('旧技能明细数量', '旧技能明细数据', sourceSkills.length, towerSkillRows.length);
    addCheck('旧技能明细内容', '旧技能明细数据', normalizeJsonSkills(sourceSkills), normalizeSkillRows(towerSkillRows));
    addCheck('旧技能明细归属', '旧技能明细数据', true, towerSkillRows.every((row) => row.tower_id === towerId && row.tower_name === candidate.input.towerName && row.tower_type === expectedSkillCategory));

    const actualRawSignatures = towerRawRows.map(rawSignature);
    addCheck('旧原始证据内容', '旧原始证据数据', expectedRawSignatures(sourceSkills), [...new Set(actualRawSignatures)].sort());
    addCheck('旧原始证据归属', '旧原始证据数据', true, towerRawRows.every((row) => row.tower_id === towerId && row.tower_name === candidate.input.towerName && row.tower_type === expectedSkillCategory && Boolean(row.source_file)));

    const duplicateId = candidate.category === 'growth' ? duplicateGrowthIds.includes(towerId) : duplicateHeroIds.includes(towerId);
    const duplicateComposite = candidate.category === 'growth' ? duplicateGrowthComposites.includes(composite(candidate)) : duplicateHeroComposites.includes(composite(candidate));
    addCheck('分类内部 ID 唯一', 'dry-run candidates', false, duplicateId);
    addCheck('分类内部 ID、名称、等级组合唯一', 'dry-run candidates', false, duplicateComposite);
    if (towerId === 'h02S') addCheck('剑圣只在成长塔候选', 'dry-run candidates', 'growth', candidate.category);

    const warnings: string[] = [];
    if (candidate.needsManualReview) warnings.push('旧数据标记为需要人工核对');
    if (candidate.input.attackMin !== candidate.input.attackMax) warnings.push('攻击为区间值，attack 按规则留空');
    if (actualRawSignatures.length !== new Set(actualRawSignatures).size) warnings.push('旧原始证据包含重复行');
    const status: AuditStatus = checks.some((check) => !check.matches)
      ? 'FAIL'
      : warnings.length ? 'WARNING' : 'PASS';
    return { category: candidate.category, towerId, towerName: candidate.input.towerName, status, warnings, checks, skillCount: sourceSkills.length, rawEvidenceCount: towerRawRows.length };
  });

  const fieldMismatches = records.flatMap((record) =>
    record.checks.filter((check) => !check.matches).map((check) => ({ ...check, category: record.category, towerId: record.towerId, towerName: record.towerName })));
  const pass = records.filter((record) => record.status === 'PASS').length;
  const warning = records.filter((record) => record.status === 'WARNING').length;
  const fail = records.filter((record) => record.status === 'FAIL').length;
  const exactSkillArrays = records.filter((record) => record.checks.find((check) => check.field === '技能数组完整内容')?.matches).length;
  return {
    auditedAt: new Date().toISOString(),
    records,
    fieldMismatches,
    duplicateChecks,
    summary: {
      total: records.length,
      pass,
      warning,
      fail,
      growthPassed: records.filter((record) => record.category === 'growth' && record.status !== 'FAIL').length,
      heroPassed: records.filter((record) => record.category === 'hero' && record.status !== 'FAIL').length,
      sameAttackBounds: input.preview.items.filter((item) => item.input.attackMin !== null && item.input.attackMin === item.input.attackMax).length,
      differentAttackBounds: input.preview.items.filter((item) => item.input.attackMin !== item.input.attackMax).length,
      attackIntervalsMapped: input.preview.items.filter((item) => item.input.attackInterval !== null).length,
      attackSpeedWritten: input.preview.items.filter((item) => item.input.attackSpeed !== null).length,
      exactSkillArrays,
      readyForFormalMigration: fail === 0 && duplicateChecks.growthIdsUnique && duplicateChecks.heroIdsUnique && duplicateChecks.growthCompositesUnique && duplicateChecks.heroCompositesUnique && duplicateChecks.bladeMasterOnlyInGrowth,
    },
  };
}
