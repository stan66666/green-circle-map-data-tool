import { mapLegacyData } from '../legacy-mapper.js';
import type { LegacyTowerRecord } from '../types.js';

function record(overrides: Partial<LegacyTowerRecord> = {}): LegacyTowerRecord {
  return {
    version: 'map-v1',
    tower_id: 'h001',
    tower_name: '测试塔',
    tower_type: 'growth_tower',
    needs_manual_review: true,
    unit_data: {
      attack: '50-50',
      attack_interval: '0.8',
      attack_range: '700',
      raw_fields: { 'UnitBalance.slk': { level: '1', goldcost: '500' } },
    },
    skills: [{ ability_id: 'A001', description: '原始说明' }],
    ...overrides,
  };
}

describe('旧塔数据字段映射', () => {
  it('只把相同上下限的攻击映射为单值，攻击间隔不冒充攻击速度', () => {
    const result = mapLegacyData([record()], []);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.input).toMatchObject({
      internalId: 'h001',
      attack: 50,
      attackMin: 50,
      attackMax: 50,
      attackSpeed: null,
      attackInterval: 0.8,
      range: 700,
      cost: 500,
      level: 1,
    });
    expect(result.candidates[0]?.fieldIssues).not.toContainEqual(
      expect.objectContaining({ field: 'attackSpeed' }),
    );
  });

  it('攻击上下限不相等时不写入错误单值，并保留原始值供核对', () => {
    const result = mapLegacyData([record({ unit_data: { ...record().unit_data, attack: '40-60' } })], []);
    expect(result.candidates[0]?.input.attack).toBeNull();
    expect(result.candidates[0]?.input.attackMin).toBe(40);
    expect(result.candidates[0]?.input.attackMax).toBe(60);
    expect(result.candidates[0]?.input.attackInterval).toBe(0.8);
    expect(result.candidates[0]?.sourceValues.attack).toBe('40-60');
    expect(result.candidates[0]?.fieldIssues).not.toContainEqual(
      expect.objectContaining({ field: 'attack' }),
    );
  });

  it('完整保留旧技能数组原文', () => {
    const skill = { ability_id: 'A001', description: '原始说明', raw_fields: { source: 'war3map.j' } };
    const result = mapLegacyData([record({ skills: [skill] })], []);
    expect(result.candidates[0]?.input.skillData).toEqual({ items: [skill] });
  });

  it('跨分类重复 ID 必须按明确覆盖规则处理，不自动猜测', () => {
    const growth = record({ tower_id: 'h02S', tower_name: '剑圣塔1级' });
    const hero = record({ tower_id: 'h02S', tower_name: '剑圣塔1级', tower_type: 'hero_tower' });

    const unresolved = mapLegacyData([growth], [hero]);
    expect(unresolved.candidates).toHaveLength(0);
    expect(unresolved.unresolved).toHaveLength(2);

    const confirmed = mapLegacyData([growth], [hero], { classificationOverrides: { h02S: 'growth' } });
    expect(confirmed.candidates).toHaveLength(1);
    expect(confirmed.candidates[0]?.category).toBe('growth');
    expect(confirmed.duplicates).toHaveLength(1);
  });
});
