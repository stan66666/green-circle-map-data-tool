import {
  buildMonsterComparisonCoverage,
  buildMonsterComparisonReport,
} from '../monster-comparison-service.js';

function monster(
  monsterId: string,
  name: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    monsterId,
    unitId: monsterId,
    name,
    health: '100',
    armorType: '物理',
    armorValue: '5',
    moveSpeed: '250',
    attackForms: [
      {
        slot: 1,
        label: '攻击方式一',
        damage: '10-12',
        attackType: '普通',
        interval: '1',
        range: '100',
      },
    ],
    ...overrides,
  };
}

function repository(
  candidates: unknown[],
  beastmasterPets: unknown[] = [],
  fumoPets: unknown[] = [],
  captureRules: Record<string, unknown> = {},
) {
  return {
    schemaVersion: 1,
    mapSha256: 'a'.repeat(64),
    generatedFrom: 'fresh_map_unpack',
    waves: [
      {
        waveNumber: 1,
        label: '第1波',
        scenario: 1,
        candidates,
      },
    ],
    beastmasterPets,
    fumoPets,
    captureRules,
  };
}

describe('怪物数值对比', () => {
  it('只报告生命、护甲和各攻击方式的攻击力变化', () => {
    const baseline = repository([monster('n001', '测试怪物')]);
    const current = repository([
      monster('n001', '测试怪物', {
        health: '150',
        armorType: '魔法',
        armorValue: '8',
        moveSpeed: '400',
        attackForms: [
          {
            slot: 1,
            label: '攻击方式一',
            damage: '20-24',
            attackType: '混乱',
            interval: '0.5',
            range: '900',
          },
          {
            slot: 2,
            label: '攻击方式二',
            damage: '30-30',
            attackType: '穿刺',
            interval: '2',
            range: '600',
          },
        ],
      }),
    ]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toEqual({
      baselineTotal: 1,
      currentTotal: 1,
      comparable: 1,
      added: 0,
      removed: 0,
      modified: 1,
      unchanged: 0,
    });
    expect(report.monsters[0]?.changes).toEqual([
      { field: '生命', oldValue: '100', newValue: '150' },
      { field: '护甲类型', oldValue: '物理', newValue: '魔法' },
      { field: '护甲值', oldValue: '5', newValue: '8' },
      { field: '攻击方式一攻击力', oldValue: '10-12', newValue: '20-24' },
      { field: '攻击方式二攻击力', oldValue: '未找到', newValue: '30-30' },
    ]);
    expect(JSON.stringify(report)).not.toMatch(/n001|移动速度|攻击类型|攻击间隔|范围/);
  });

  it('忽略只有攻击类型、间隔、范围或移动速度发生的变化', () => {
    const baseline = repository([monster('n001', '测试怪物')]);
    const current = repository([
      monster('n001', '测试怪物', {
        moveSpeed: '350',
        attackForms: [
          {
            slot: 1,
            label: '攻击方式一',
            damage: '10-12',
            attackType: '混乱',
            interval: '0.25',
            range: '1200',
          },
        ],
      }),
    ]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toEqual({
      baselineTotal: 1,
      currentTotal: 1,
      comparable: 1,
      added: 0,
      removed: 0,
      modified: 0,
      unchanged: 1,
    });
    expect(report.monsters[0]).toMatchObject({
      monsterName: '测试怪物',
      status: 'unchanged',
      changes: [],
    });
  });

  it('明确报告只存在于一个版本的新增和删除怪物', () => {
    const baseline = repository([
      monster('n001', '共同怪物'),
      monster('n002', '旧版独有'),
    ]);
    const current = repository([
      monster('n001', '共同怪物'),
      monster('n003', '新版独有'),
    ]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toEqual({
      baselineTotal: 2,
      currentTotal: 2,
      comparable: 1,
      added: 1,
      removed: 1,
      modified: 0,
      unchanged: 1,
    });
    expect(report.monsters.map((item) => [item.monsterName, item.status])).toEqual([
      ['新版独有', 'added'],
      ['旧版独有', 'removed'],
      ['共同怪物', 'unchanged'],
    ]);
  });

  it('保留同名同波次内部变体但不把其攻击力拼进主体', () => {
    const baseline = repository([monster('h07X', '剑士')]);
    const current = repository([
      monster('h07X', '剑士'),
      monster('h09I', '剑士', {
        attackForms: [
          {
            slot: 1,
            label: '攻击方式一',
            damage: '100-120',
            attackType: '普通',
            interval: '0.5',
            range: '100',
          },
        ],
      }),
    ]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toEqual({
      baselineTotal: 1,
      currentTotal: 1,
      comparable: 1,
      added: 0,
      removed: 0,
      modified: 1,
      unchanged: 0,
    });
    expect(report.monsters).toEqual([
      expect.objectContaining({
        monsterName: '剑士',
        status: 'modified',
        changes: [{
          field: '同名怪物分支',
          oldValue: '没有额外同名分支',
          newValue: '攻击方式一 100-120',
        }],
      }),
    ]);
    expect(buildMonsterComparisonCoverage(baseline, current)).toEqual({
      baselineRawTotal: 1,
      currentRawTotal: 2,
      baselinePlayerTotal: 1,
      currentPlayerTotal: 1,
      absorbedBaselineInternalVariants: 0,
      absorbedCurrentInternalVariants: 1,
    });
  });

  it('汇总同波同名分支概率并分别报告固定技能和驯化额外技能', () => {
    const retained = [{
      abilityId: 'A0MK',
      name: '雷霆一击',
      actualEffectText: '造成伤害并减速。',
    }];
    const baseline = repository([
      monster('h07X', '剑士', {
        appearanceChance: { status: 'exact', numerator: 1, denominator: 16 },
        retainedAbilities: retained,
      }),
      monster('h09I', '剑士', {
        appearanceChance: { status: 'exact', numerator: 1, denominator: 4 },
        attackForms: [{ slot: 1, damage: '100-120' }],
      }),
    ]);
    const bonus = {
      targetUnitId: 'h07X',
      abilityId: 'A0MK',
      abilityName: '雷霆一击',
      chance: { displayText: '额外技能判定 33.33%（1/3）' },
      effectText: '驯化成功后额外获得雷霆一击。',
      distinctSkillChanceText: '获得两个不同技能的实际概率为31.48%（17/54）。',
    };
    const current = repository([
      monster('h07X', '剑士', {
        appearanceChance: { status: 'exact', numerator: 3, denominator: 8 },
        retainedAbilities: [],
      }),
    ], [], [], {
      beastmaster: { conditionalBonusSkills: [{ ...bonus, role: 'beastmaster' }] },
      fumo: { conditionalBonusSkills: [{ ...bonus, role: 'fumo' }] },
    });

    const sword = buildMonsterComparisonReport(baseline, current).monsters[0]!;

    expect(sword.monsterName).toBe('剑士');
    expect(sword.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({
        field: '第1波出现概率',
        oldValue: '31.25%（5/16）',
        newValue: '37.5%（3/8）',
      }),
      expect.objectContaining({
        field: '原生自带技能 · 雷霆一击',
        newValue: '未固定自带',
      }),
      expect.objectContaining({
        field: '驯化额外技能 · 雷霆一击',
        oldValue: '没有该额外技能判定',
      }),
    ]));
    const captureChange = sword.changes.find((change) =>
      change.field === '驯化额外技能 · 雷霆一击');
    expect(captureChange?.newValue).toContain('兽王：额外技能判定 33.33%（1/3）');
    expect(captureChange?.newValue).toContain('伏魔：额外技能判定 33.33%（1/3）');
    expect(captureChange?.newValue.match(/驯化成功后额外获得雷霆一击/u)).toHaveLength(1);
    expect(JSON.stringify(sword.changes)).not.toContain('10-12 / 100-120');

    const reverseSword = buildMonsterComparisonReport(current, baseline).monsters[0]!;
    for (const field of ['原生自带技能 · 雷霆一击', '驯化额外技能 · 雷霆一击']) {
      const forward = sword.changes.find((change) => change.field === field)!;
      const reverse = reverseSword.changes.find((change) => change.field === field)!;
      expect([reverse.newValue, reverse.oldValue]).toEqual([forward.oldValue, forward.newValue]);
    }
  });

  it('同名同波次但主体数值不同的单位仍按真正新增处理', () => {
    const baseline = repository([monster('ninf', '地狱火')]);
    const current = repository([
      monster('ninf', '地狱火'),
      monster('n09K', '地狱火', { health: '200' }),
    ]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      baselineTotal: 1,
      currentTotal: 2,
      comparable: 1,
      added: 1,
      removed: 0,
      modified: 0,
      unchanged: 1,
    });
    expect(report.monsters).toEqual(expect.arrayContaining([
      expect.objectContaining({ monsterName: '地狱火', status: 'added' }),
      expect.objectContaining({ monsterName: '地狱火', status: 'unchanged' }),
    ]));
  });

  it('内部身份不随排序和显示名称变化，并单独报告改名', () => {
    const baseline = repository([monster('u001', '旧名称')]);
    const current = repository([monster('u001', '新名称')]);

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.monsters[0]).toMatchObject({
      key: 'monster-1',
      monsterName: '新名称',
      status: 'modified',
      changes: [expect.objectContaining({
        field: '名称',
        oldValue: '旧名称',
        newValue: '新名称',
      })],
    });
  });

  it('会把只存在于宝宝数据中的后续新增怪物纳入对比', () => {
    const baseline = repository([], [monster('nbld', '强盗领主')], [monster('nbld', '强盗领主')]);
    const current = repository(
      [],
      [monster('nbld', '强盗领主'), monster('n09J', '强盗领主', { health: '10000' })],
      [monster('nbld', '强盗领主'), monster('n09J', '强盗领主', { health: '10000' })],
    );

    const report = buildMonsterComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      baselineTotal: 1,
      currentTotal: 2,
      added: 1,
      removed: 0,
    });
    expect(report.monsters).toEqual(expect.arrayContaining([
      expect.objectContaining({
        monsterName: '强盗领主',
        status: 'added',
        dataScopes: ['兽王宝宝', '伏魔宝宝'],
      }),
    ]));
  });
});
