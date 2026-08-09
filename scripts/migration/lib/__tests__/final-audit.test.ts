import type { LegacyTowerRecord, MigrationPreview, MigrationPreviewItem } from '../types.js';
import { auditMigrationCandidates, type FinalAuditInput } from '../final-audit.js';

const skill = {
  ability_id: 'A001',
  ability_name: '测试技能',
  levels: ['1'],
  description: '原始中文说明',
  damage_or_value_fields: { DataA1: '10' },
  raw_fields: { 'AbilityData.slk': { DataA1: '10' } },
  source_files: ['Units/AbilityData.slk', 'war3map.j'],
  needs_manual_review: false,
};

function legacyRecord(needsManualReview = false): LegacyTowerRecord {
  return {
    version: 'v1', tower_id: 'h001', tower_name: '测试塔', tower_type: 'growth_tower',
    needs_manual_review: needsManualReview,
    unit_data: {
      attack: '10-10', attack_interval: '1.2', attack_range: '700',
      raw_fields: { 'UnitBalance.slk': { level: '1', goldcost: '500' } },
    },
    skills: [skill],
  };
}

function candidate(needsManualReview = false): MigrationPreviewItem {
  return {
    action: 'add', reason: '', category: 'growth', sourceFile: 'growth_towers/growth_towers.json',
    sourceIndex: 0, needsManualReview, sourceValues: {}, fieldIssues: [],
    input: {
      mapId: 'map-1', internalId: 'h001', legacyId: null, towerName: '测试塔', towerType: 'growth_tower',
      level: 1, attack: 10, attackMin: 10, attackMax: 10, attackSpeed: null,
      attackInterval: 1.2, range: 700, skillData: { items: [skill] }, cost: 500, tags: [],
    },
  };
}

function input(needsManualReview = false): FinalAuditInput {
  const item = candidate(needsManualReview);
  const preview: MigrationPreview = {
    previewFingerprint: 'fingerprint', sourceVersion: 'v1', sourceFileHash: 'hash-1',
    targetMapId: 'map-1', createdAt: 'now', fieldMapping: [], duplicates: [], unresolved: [],
    missingFields: [], items: [item],
    summary: { totalSourceRecords: 1, growthRecognized: 1, heroRecognized: 0, duplicates: 0, missingFieldRecords: 0, unresolved: 0, willAdd: 1, willSkip: 0 },
  };
  return {
    preview,
    map: { id: 'map-1', fileHash: 'hash-1' },
    growthJson: [legacyRecord(needsManualReview)], heroJson: [],
    growthSummary: [{ 分类: '成长塔', 单位ID: 'h001', 名称: '测试塔', 等级: '1', 攻击力: '10-10', 攻击间隔: '1.2', 攻击范围: '700' }],
    heroSummary: [],
    growthSkills: [{ version: 'v1', tower_id: 'h001', tower_name: '测试塔', tower_type: 'growth', ability_id: 'A001', ability_name: '测试技能', levels: '1', description: '原始中文说明', value_fields: '{"DataA1":"10"}', source_files: 'Units/AbilityData.slk; war3map.j', needs_manual_review: 'false', source_map: 'qcloud.w3x' }],
    heroSkills: [],
    growthRaw: [{ tower_id: 'h001', tower_name: '测试塔', tower_type: 'growth', ability_id: 'A001', raw_field: 'DataA1', raw_value: '10', source_file: 'Units/AbilityData.slk', source_line: '' }],
    heroRaw: [],
  };
}

describe('正式迁移前最终数据审计', () => {
  it('字段全部一致时通过，需要人工理解时标记 WARNING', () => {
    const pass = auditMigrationCandidates(input(false));
    expect(pass.summary).toMatchObject({ pass: 1, warning: 0, fail: 0 });

    const warning = auditMigrationCandidates(input(true));
    expect(warning.summary).toMatchObject({ pass: 0, warning: 1, fail: 0 });
    expect(warning.records[0]?.warnings).toContain('旧数据标记为需要人工核对');
  });

  it('技能数组被改写或重新排序时标记 FAIL', () => {
    const data = input(false);
    const changedSkill = { ...skill, description: '被改写' };
    data.preview.items[0]!.input.skillData = { items: [changedSkill] };
    const result = auditMigrationCandidates(data);
    expect(result.summary.fail).toBe(1);
    expect(result.fieldMismatches.map((item) => item.field)).toContain('技能数组完整内容');
  });

  it('分类内部 ID 重复和组合重复时审计失败', () => {
    const data = input(false);
    const duplicate = structuredClone(data.preview.items[0]!) as MigrationPreviewItem;
    duplicate.sourceIndex = 1;
    data.preview.items.push(duplicate);
    const result = auditMigrationCandidates(data);
    expect(result.duplicateChecks.growthIdsUnique).toBe(false);
    expect(result.duplicateChecks.growthCompositesUnique).toBe(false);
    expect(result.summary.fail).toBe(2);
  });

  it('原始证据重复行不算内容丢失，但标记 WARNING', () => {
    const data = input(false);
    data.growthRaw.push({ ...data.growthRaw[0]! });
    const result = auditMigrationCandidates(data);
    expect(result.summary).toMatchObject({ pass: 0, warning: 1, fail: 0 });
    expect(result.records[0]?.warnings).toContain('旧原始证据包含重复行');
  });
});
