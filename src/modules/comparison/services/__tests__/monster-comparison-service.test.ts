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
    modelPath: 'units\\human\\TheCaptain\\TheCaptain',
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
  it.each([false,true])('keeps lost capture coverage pending instead of a removed or zero-probability pool: %s',reverse=>{
    const known={randomSkillPool:[{name:'已定位技能',chanceText:'1/18'}],additionalRandomSkillRolls:[],extractionCoverage:{randomSkillPool:{status:'read'},additionalRandomSkillRolls:{status:'read'}}};
    const unread={randomSkillPool:[],additionalRandomSkillRolls:[],extractionCoverage:{randomSkillPool:{status:'unread'},additionalRandomSkillRolls:{status:'unread'}}};
    const pair=[repository([],[],[],{beastmaster:known}),repository([],[],[],{beastmaster:unread})];
    const changes=buildMonsterComparisonReport(pair[reverse?1:0],pair[reverse?0:1]).monsters.flatMap(m=>m.changes);
    expect(changes.some(c=>c.assessment==='needs_review'&&c.field==='随机技能池读取状态')).toBe(true);
    expect(changes.every(c=>c.kind!=='removed'&&c.kind!=='added')).toBe(true);
    expect(JSON.stringify(changes)).not.toContain('0%');
    expect(changes.find(c=>c.field==='双技能额外判定')?.[reverse?'oldValue':'newValue']).toContain('未完整读取');
  });
  it('同一技能的本体效果和冷却按场景独立比较，不覆盖另一种宝宝', () => {
    const unit = (damage: number, cooldown: number) => monster('u001', '同名怪物', {
      retainedAbilities: [{abilityId:'A001',name:'同名技能',actualEffectText:`伤害${damage}`,cooldownText:`${cooldown}秒`}],
    });
    const before = repository([unit(10,1)],[unit(20,2)],[unit(30,3)]);
    const after = repository([unit(10,1)],[unit(20,2)],[unit(40,4)]);
    const changes = buildMonsterComparisonReport(before,after).monsters[0].changes;
    expect(changes).toEqual([expect.objectContaining({field:'伏魔宝宝 · 同名技能',oldValue:'伤害30；冷却：3秒',newValue:'伤害40；冷却：4秒'})]);
    const removed = buildMonsterComparisonReport(after,repository([unit(10,1)],[unit(20,2)],[monster('u001','同名怪物')])).monsters[0].changes;
    expect(removed).toEqual([expect.objectContaining({field:'伏魔宝宝 · 同名技能',kind:'removed',newValue:'未携带该技能'})]);
  });
  it('物品栏和游荡配置不作为怪物可用技能比较', () => {
    const ability = (id: string, detail: string) => ({ abilityId: id, actualEffectText: detail });
    const before = repository([monster('u001', '测试怪物', { retainedAbilities: [ability('Aion', '不允许使用物品'), ability('Awan', '游荡')] })]);
    const after = repository([monster('u001', '测试怪物', { retainedAbilities: [ability('Aion', '允许使用物品')] })]);
    expect(buildMonsterComparisonReport(before, after).summary.modified).toBe(0);
  });
  it('同一怪物作为宝宝的追加伤害按用途比较', () => {
    const unit = (formula?: string) => monster('u001', '测试怪物', {
      retainedAbilities: [{ abilityId: 'A001', name: '测试技能', actualEffectText: '范围伤害',
        scriptDamageEffects: formula ? [{ formula }] : [] }],
    });
    const before = repository([unit()], [unit('等级 × 10')], [unit('等级 × 20')]);
    const after = repository([unit()], [unit('等级 × 30')], [unit('等级 × 20')]);
    const report = buildMonsterComparisonReport(before, after);
    expect(report.summary).toMatchObject({ currentTotal: 1, modified: 1 });
    expect(report.monsters[0].changes).toEqual([expect.objectContaining({ field: '兽王宝宝 · 测试技能', newValue: expect.stringContaining('等级 × 30') })]);
  });
  it('宝宝技能池独有的公式变化单独报告且不增加怪物数量', () => {
    const pool = (formula: string) => ({ beastmaster: { randomSkillPool: [{
      name: '测试技能', abilityId: 'A001', chanceText: '1/18',
      abilities: [{ name: '测试技能', actualEffectText: '范围伤害', scriptDamageEffects: [{ formula }] }],
    }] } });
    const report = buildMonsterComparisonReport(repository([], [], [], pool('等级 × 10')), repository([], [], [], pool('等级 × 20')));
    expect(report.summary).toMatchObject({ baselineTotal: 0, currentTotal: 0, modified: 0, ruleModified: 1 });
    expect(report.monsters[0]).toMatchObject({ monsterName: '兽王宝宝随机技能池', status: 'modified' });
    expect(report.monsters[0].changes.find(c=>c.field==='随机技能 · 测试技能')?.newValue).toContain('等级 × 20');
  });
  it('报告生命、护甲、移动速度和各攻击方式的参数变化', () => {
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
    expect(report.monsters[0]?.changes).toEqual(expect.arrayContaining([
      { field: '生命', oldValue: '100', newValue: '150' },
      { field: '护甲类型', oldValue: '物理', newValue: '魔法' },
      { field: '护甲值', oldValue: '5', newValue: '8' },
      { field: '攻击方式一攻击力', oldValue: '10-12', newValue: '20-24' },
      { field: '攻击方式二攻击力', oldValue: '未找到', newValue: '30-30', assessment: 'data_supplement' },
    ]));
    expect(JSON.stringify(report)).not.toMatch(/n001/);
  });

  it('报告单独变化的攻击类型、间隔、范围或移动速度', () => {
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
      modified: 1,
      unchanged: 0,
    });
    expect(report.monsters[0]).toMatchObject({
      monsterName: '测试怪物',
      status: 'modified',
      changes: expect.arrayContaining([
        { field: '移动速度', oldValue: '250', newValue: '350' },
        { field: '攻击方式一 · 攻击间隔', oldValue: '1', newValue: '0.25' },
        { field: '攻击方式一 · 攻击类型', oldValue: '普通', newValue: '混乱' },
        { field: '攻击方式一 · 攻击范围', oldValue: '100', newValue: '1200' },
      ]),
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
          newValue: '攻击方式一 100-120，间隔 0.5，类型 普通，范围 100',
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

    const sword = buildMonsterComparisonReport(baseline, current).monsters.find(m=>m.monsterName==='剑士')!;

    expect(sword.monsterName).toBe('剑士');
    expect(sword.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({
        field: '第1波出现概率',
        oldValue: '31.25%（5/16）',
        newValue: '37.5%（3/8）',
      }),
      expect.objectContaining({
        field: '波次怪物 · 雷霆一击',
        newValue: '未携带该技能',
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
    expect(captureChange?.newValue).toContain('适用目标：第1波的“剑士”');
    expect(captureChange?.newValue).not.toContain('人族队长模型');
    expect(captureChange?.newValue.match(/驯化成功后额外获得雷霆一击/u)).toHaveLength(1);
    expect(JSON.stringify(sword.changes)).not.toContain('10-12 / 100-120');

    const reverseSword = buildMonsterComparisonReport(current, baseline).monsters.find(m=>m.monsterName==='剑士')!;
    for (const field of ['波次怪物 · 雷霆一击', '驯化额外技能 · 雷霆一击']) {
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
