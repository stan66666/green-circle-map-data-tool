import type {
  ActualMapEvidenceDocument,
  ActualTowerEvidence,
  InternalPlayerProfileDocument,
  InternalTowerProfile,
  MapArtifactManifest,
} from '../../types/map-artifact.js';
import { buildTowerComparisonReport } from '../tower-comparison-service.js';

function tower(
  towerId: string,
  towerName: string,
  overrides: Partial<InternalTowerProfile> = {},
): InternalTowerProfile {
  return {
    tower_id: towerId,
    tower_name: towerName,
    tower_type: '英雄塔',
    direct_only: false,
    direct_only_note: '',
    stats: {
      type: '英雄塔',
      level: '1',
      cost: '1500 金币',
      life: '80000',
      armor: '5',
      attack: '8 至 10',
      attackType: '普通',
      attackInterval: '1 秒',
      range: '700',
      description: '测试塔说明',
    },
    skills: [
      {
        skill_key: 'A001',
        name: '火焰冲击',
        related_names: [],
        descriptions: ['造成100点伤害'],
        effect: '对目标造成伤害',
        damage: '100',
        damage_type: '魔法伤害',
        cooldown: '5秒',
        range: '600',
        probability: '100%',
        trigger: '主动施放',
      },
    ],
    ...overrides,
  };
}

function profiles(
  heroTowers: InternalTowerProfile[],
  growthTowers: InternalTowerProfile[] = [],
): InternalPlayerProfileDocument {
  return {
    schema_version: 2,
    map_sha256: 'a'.repeat(64),
    hero_towers: heroTowers,
    growth_towers: growthTowers,
  };
}

function actualTower(
  towerKey: string,
  towerName: string,
  fields: Record<string, string> = {},
): ActualTowerEvidence {
  return { tower_key: towerKey, tower_name: towerName, fields, skills: [] };
}

function evidenceTowerFromProfile(item: InternalTowerProfile): ActualTowerEvidence {
  return {
    tower_key: item.tower_id,
    tower_name: item.tower_name,
    fields: { 'unit.attack': item.stats.attack },
    skills: item.skills.map((skill) => ({
      skill_key: skill.skill_key ?? skill.name,
      name: skill.name,
      fields: {
        name: skill.name,
        description: skill.descriptions.join('；'),
        'value.damage': skill.damage,
        'value.probability': skill.probability,
      },
    })),
  };
}

function evidence(
  heroTowers: ActualTowerEvidence[],
  growthTowers: ActualTowerEvidence[] = [],
): ActualMapEvidenceDocument {
  return {
    schema_version: 1,
    map_sha256: 'a'.repeat(64),
    hero_towers: heroTowers,
    growth_towers: growthTowers,
  };
}

function manifest(
  completeness: Partial<MapArtifactManifest['completeness']> = {},
): MapArtifactManifest {
  return {
    schemaVersion: 1,
    profileSchemaVersion: 2,
    parserVersion: '1',
    mapId: 'map-1',
    mapSha256: 'a'.repeat(64),
    sourceFile: 'map.w3x',
    parsedAt: '2026-07-15T01:00:00.000Z',
    status: 'ready',
    counts: { heroTowers: 1, growthTowers: 0, skills: 1 },
    completeness: {
      towerInventory: true,
      skillText: true,
      skillValues: true,
      ...completeness,
    },
  };
}

function compare(
  baseline: InternalPlayerProfileDocument,
  current: InternalPlayerProfileDocument,
  currentManifest = manifest(),
  baselineEvidence: ActualMapEvidenceDocument = evidence(
    baseline.hero_towers.map(evidenceTowerFromProfile),
    baseline.growth_towers.map(evidenceTowerFromProfile),
  ),
  currentEvidence: ActualMapEvidenceDocument = evidence(
    current.hero_towers.map(evidenceTowerFromProfile),
    current.growth_towers.map(evidenceTowerFromProfile),
  ),
) {
  return buildTowerComparisonReport({
    baselineLabel: '旧地图 1.0',
    currentLabel: '新地图 2.0',
    baselineManifest: manifest(),
    currentManifest: {...currentManifest,mapSha256:'b'.repeat(64)},
    baselineProfiles: baseline,
    currentProfiles: current,
    baselineEvidence,
    currentEvidence,
  });
}

describe('纯中文塔版本差异', () => {
  it('保留邪冰 A0FZ 的公式原值，并用稳定塔/技能/字段身份精确反转', () => {
    const profile = profiles([tower('h035', '邪冰')]);
    const makeEvidence = (effect: string): ActualMapEvidenceDocument => evidence([{
      tower_key: 'h035',
      tower_name: '邪冰',
      fields: {},
      skills: [{
        skill_key: 'A0FZ',
        name: '疯狂爆冰术',
        fields: { effect },
        sources: [{
          ability_id: 'A0FZ',
          source_file: 'war3map.j',
          source_line: effect.includes('=40') ? '200' : '300',
          source_type: 'script_expression',
          raw_field: 'effect',
        }],
      }],
    }]);
    const oldEffect = '敏捷>400 X=40；敏捷>300 X=120；敏捷>200 X=80';
    const newEffect = '敏捷>400 X=90；敏捷>300 X=240；敏捷>200 X=120';
    const forward = compare(profile, profile, manifest(), makeEvidence(oldEffect), makeEvidence(newEffect))
      .towers[0]!.changes[0]!;
    const reverse = compare(profile, profile, manifest(), makeEvidence(newEffect), makeEvidence(oldEffect))
      .towers[0]!.changes[0]!;

    expect(forward).toMatchObject({
      identity: expect.objectContaining({ entityId: 'h035', skillId: 'A0FZ', fieldId: 'effect' }),
      field: '实际效果',
      oldValue: oldEffect,
      newValue: newEffect,
      kind: 'modified',
    });
    expect(reverse).toMatchObject({
      identity: expect.objectContaining({ entityId: 'h035', skillId: 'A0FZ', fieldId: 'effect' }),
      oldValue: newEffect,
      newValue: oldEffect,
      kind: 'modified',
    });
    expect(forward.direction).toBe(
      reverse.direction === 'buff' ? 'nerf'
        : reverse.direction === 'nerf' ? 'buff'
          : reverse.direction,
    );
    expect(forward.identity?.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ side: 'baseline', sourceFile: 'war3map.j', rawField: 'effect' }),
      expect.objectContaining({ side: 'current', sourceFile: 'war3map.j', rawField: 'effect' }),
    ]));
  });

  it('脚本证据指纹变化只属于来源变化，不生成业务改动', () => {
    const profile = profiles([tower('h001', '测试塔')]);
    const actual = (fingerprint: string): ActualMapEvidenceDocument => evidence([{
      tower_key: 'h001',
      tower_name: '测试塔',
      fields: {},
      skills: [{
        skill_key: 'A001',
        name: '测试技能',
        fields: { 'script.fingerprint': fingerprint },
      }],
    }]);

    const report = compare(profile, profile, manifest(), actual('old'), actual('new'));

    expect(report.summary).toMatchObject({ modified: 0, uncertain: 0, unchanged: 1 });
    expect(report.towers[0]?.changes).toEqual([]);
  });

  it('释魂公式和狂暴猫范围变化使用明确中文字段名', () => {
    const profile = profiles([tower('h06T', '先知')]);
    const actual = (
      soulFormula: string,
      attackRange: string,
      damageArea: string,
    ): ActualMapEvidenceDocument =>
      evidence([
        {
          tower_key: 'h06T',
          tower_name: '先知',
          fields: {},
          skills: [
            {
              skill_key: 'A0PT',
              name: '释魂术',
              fields: {
                'soul_absorb:normal:min': soulFormula,
                'family_summon:variant:火焰:attack_range': attackRange,
                'family_summon:variant:火焰:damage_area': damageArea,
              },
            },
          ],
        },
      ]);

    const report = compare(
      profile,
      profile,
      manifest(),
      actual('（吸收个数＋1）×100＋80', '450', '80'),
      actual('（吸收个数＋1）×110＋80', '500', '100'),
    );

    expect(report.towers[0].changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: '释魂·普通怪最小攻击' }),
        expect.objectContaining({ field: '狂暴猫·火焰攻击距离' }),
        expect.objectContaining({ field: '狂暴猫·火焰伤害范围' }),
      ]),
    );
  });

  it('按稳定身份识别塔属性、技能改名和技能数值变化', () => {
    const oldTower = tower('h001', '火焰塔');
    const newTower = tower('h001', '火焰塔', {
      stats: { ...oldTower.stats, attack: '10 至 12' },
      skills: [
        {
          ...oldTower.skills[0],
          name: '强化火焰冲击',
          damage: '120',
        },
      ],
    });

    const report = compare(profiles([oldTower]), profiles([newTower]));
    const module = report.towers[0];

    expect(module.towerName).toBe('火焰塔');
    expect(module.category).toBe('英雄塔');
    expect(module.status).toBe('modified');
    expect(module.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: '攻击', oldValue: '8 至 10', newValue: '10 至 12' }),
        expect.objectContaining({ field: '技能名称', oldValue: '火焰冲击', newValue: '强化火焰冲击' }),
        expect.objectContaining({ field: '实际伤害', oldValue: '100', newValue: '120' }),
      ]),
    );
  });

  it('英雄塔和成长塔分开统计新增与删除', () => {
    const growth = tower('n001', '成长塔', { tower_type: '成长塔' });
    const report = compare(
      profiles([tower('h001', '旧英雄')]),
      profiles([tower('h002', '新英雄')], [growth]),
    );

    expect(report.summary).toMatchObject({ added: 2, removed: 1, uncertain: 0 });
    expect(report.towers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ towerName: '旧英雄', category: '英雄塔', status: 'removed' }),
        expect.objectContaining({ towerName: '新英雄', category: '英雄塔', status: 'added' }),
        expect.objectContaining({ towerName: '成长塔', category: '成长塔', status: 'added' }),
      ]),
    );
    for (const added of report.towers.filter((item) => item.status === 'added')) {
      expect(added.changes).toEqual([
        expect.objectContaining({ scope: '塔', field: '塔状态', kind: 'added' }),
      ]);
    }
  });

  it('新地图塔清单不完整时不把缺失塔误报为删除', () => {
    const report = compare(
      profiles([tower('h001', '旧英雄')]),
      profiles([]),
      manifest({ towerInventory: false }),
    );

    expect(report.towers[0]).toMatchObject({
      towerName: '旧英雄',
      status: 'uncertain',
    });
    expect(report.towers[0].changes[0]).toMatchObject({
      field: '塔状态',
      oldValue: '存在',
      newValue: '当前无法确认',
    });
  });

  it('技能数值证据不完整时不把原值变成未找到报告为确定删除', () => {
    const oldTower = tower('h001', '火焰塔');
    const newTower = tower('h001', '火焰塔', {
      skills: [{ ...oldTower.skills[0], damage: '未找到' }],
    });
    const report = compare(
      profiles([oldTower]),
      profiles([newTower]),
      manifest({ skillValues: false }),
    );

    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        field: '实际伤害',
        oldValue: '100',
        newValue: '未找到',
        kind: 'uncertain',
        assessment: 'needs_review',
      }),
    );
  });

  it('保留零值与未找到的区别', () => {
    const oldTower = tower('h001', '火焰塔');
    const newTower = tower('h001', '火焰塔', {
      skills: [{ ...oldTower.skills[0], probability: '0' }],
    });
    oldTower.skills[0].probability = '未找到';

    const report = compare(profiles([oldTower]), profiles([newTower]));

    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        field: '概率',
        oldValue: '未找到',
        newValue: '0',
        assessment: 'data_supplement',
        direction: 'neutral',
      }),
    );
  });

  it('共用天赋池的概率变化显示具体条目并合并重复天赋位', () => {
    const moon = tower('h097', '月之女神');
    const oldEffect = [
      '[精灵一击]增加12%概率释放2次',
      '[精灵一击]增加8%概率会召唤一道流星',
      '[怒吼之箭]增加10%概率',
      '[大地之力]增加4%几率伤害为无视护甲<上限5',
      '[火焰之箭]增加2%概率',
      '[火焰之箭]增加4%概率<上限5',
    ].join('；');
    const newEffect = oldEffect.replace(
      '[大地之力]增加4%几率伤害为无视护甲',
      '[大地之力]增加2%几率伤害为无视护甲',
    );
    const talentSkills = (effect: string, probability: string) => [1, 2, 3].map((slot) => ({
      skill_key: `talent-${slot}`,
      name: `天赋[${slot}]`,
      fields: { effect, probability },
    }));
    const oldActual = actualTower('h097', '月之女神');
    oldActual.skills = talentSkills(oldEffect, '12%；8%；10%；4%；2%');
    const newActual = actualTower('h097', '月之女神');
    newActual.skills = talentSkills(newEffect, '12%；8%；10%；2%；4%');

    const report = compare(
      profiles([moon]),
      profiles([moon]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );
    const probabilityChanges = report.towers[0].changes.filter((change) =>
      /概率/u.test(change.field),
    );

    expect(probabilityChanges).toEqual([
      expect.objectContaining({
        skillName: '天赋[1、2、3]',
        field: '具体概率',
        oldValue: '大地之力：增加4%几率使伤害变为无视护甲（上限5）',
        newValue: '大地之力：增加2%几率使伤害变为无视护甲（上限5）',
        direction: 'nerf',
      }),
    ]);
    expect(JSON.stringify(probabilityChanges)).not.toContain('12%；8%；10%');
  });

  it('清理 Warcraft 显示标记后不产生虚假变化', () => {
    const oldTower = tower('h001', '火焰塔');
    const newTower = tower('h001', '火焰塔');
    oldTower.skills[0].descriptions = ['|cffffcc00造成100点伤害|r'];

    const report = compare(profiles([oldTower]), profiles([newTower]));

    expect(report.towers[0].status).toBe('unchanged');
    expect(report.towers[0].changes).toEqual([]);
  });

  it('输出不包含内部编号、来源、行号或程序片段', () => {
    const oldTower = tower('h001', '火焰塔');
    const newTower = tower('h001', '火焰塔', {
      skills: [{ ...oldTower.skills[0], damage: '120' }],
    });

    const serialized = JSON.stringify(compare(profiles([oldTower]), profiles([newTower])), (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value);

    for (const forbidden of ['h001', 'A001', 'source_file', 'source_line', 'war3map.j']) {
      expect(serialized).not.toContain(forbidden);
    }
  });


  it('中文档案未变化时仍按地图实际技能数值报告变化', () => {
    const profile = tower('h001', '火焰塔');
    const oldActual = actualTower('h001', '火焰塔');
    oldActual.skills = [
      { skill_key: 'A001', name: '火焰冲击', fields: { 'value.DataA1': '100' } },
    ];
    const newActual = actualTower('h001', '火焰塔');
    newActual.skills = [
      { skill_key: 'A001', name: '火焰冲击', fields: { 'value.DataA1': '120' } },
    ];

    const report = compare(
      profiles([profile]),
      profiles([profile]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );

    expect(report.towers[0]).toMatchObject({ towerName: '火焰塔', status: 'modified' });
    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        skillName: '火焰冲击',
        field: '实际数值',
        oldValue: '100',
        newValue: '120',
      }),
    );
    const serialized = JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value);
    expect(serialized).not.toContain('A001');
    expect(serialized).not.toContain('DataA1');
  });

  it('剑圣实际触发和伤害变化使用纯中文展示', () => {
    const sword = tower('h02S', '剑圣塔1级', { tower_type: '成长塔' });
    const oldActual = actualTower('h02S', '剑圣塔1级');
    oldActual.skills = [{
      skill_key: 'A01H',
      name: '风暴之魂',
      fields: {
        description: '每攻击8次，对附近敌人造成50混乱伤害。',
      },
    }];
    const newActual = actualTower('h02S', '剑圣塔1级');
    newActual.skills = [{
      skill_key: 'A01H',
      name: '风暴之魂',
      fields: {
        description: '每攻击6次，对附近敌人造成200混乱伤害。',
      },
    }];

    const report = compare(
      profiles([], [sword]),
      profiles([], [sword]),
      manifest(),
      evidence([], [oldActual]),
      evidence([], [newActual]),
    );

    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        skillName: '风暴之魂',
        field: '游戏内中文说明',
        oldValue: expect.stringContaining('每攻击8次'),
        newValue: expect.stringContaining('每攻击6次'),
      }),
    );
    expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toMatch(/A01H|war3map|source_line|function\s/i);
  });

  it('关联子技能变化使用子技能中文名并隐藏重复的整段说明', () => {
    const totem = tower('h06L', '图腾');
    const oldActual = actualTower('h06L', '图腾');
    oldActual.skills = [{
      skill_key: 'A0AJ',
      name: '随机学习技能',
      fields: {
        'ability:A0AH:name': '混乱伤害[*1],混乱伤害[*2],混乱伤害[*3],混乱伤害[*4]',
        'ability:A0AH:description': '传送概率为技能等级乘12%。',
        'ability:A0AH:probability': '技能每级12%',
      },
    }];
    const newActual = actualTower('h06L', '图腾');
    newActual.skills = [{
      skill_key: 'A0AJ',
      name: '随机学习技能',
      fields: {
        'ability:A0AH:name': '混乱伤害[*1],混乱伤害[*2],混乱伤害[*3],混乱伤害[*4]',
        'ability:A0AH:description': '传送概率为技能等级乘25%。',
        'ability:A0AH:probability': '技能每级25%',
      },
    }];

    const report = compare(
      profiles([totem]),
      profiles([totem]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );

    expect(report.towers[0].changes).toEqual([
      expect.objectContaining({
        skillName: '混乱伤害',
        field: '概率',
        oldValue: '技能每级12%',
        newValue: '技能每级25%',
      }),
    ]);
  });

  it('不同原始字段各自保留完整差异值', () => {
    const mammoth = tower('h001', '猛犸');
    const oldActual = actualTower('h001', '猛犸');
    oldActual.skills = [{
      skill_key: 'A001',
      name: '雷霆',
      fields: {
        description: '降低30%移动速度；造成100点伤害；15%概率造成10倍伤害',
        effect: '降低30%-60%移动速度；降低30%移动速度；造成100点伤害',
        'ability:A002:name': '雷霆',
        'ability:A002:effect': '降低30%移动速度；造成100点伤害',
      },
    }];
    const newActual = actualTower('h001', '猛犸');
    newActual.skills = [{
      skill_key: 'A001',
      name: '雷霆',
      fields: {
        description: '降低30%移动速度；降低4点护甲；造成100点伤害；15%概率造成10倍伤害',
        effect: '降低30%-60%移动速度；降低4点护甲；降低30%移动速度；造成100点伤害',
        'ability:A002:name': '雷霆',
        'ability:A002:effect': '降低30%移动速度；降低4点护甲；造成100点伤害',
      },
    }];

    const report = compare(
      profiles([mammoth]),
      profiles([mammoth]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );
    const thunderChanges = report.towers[0].changes.filter(
      (change) => change.skillName === '雷霆',
    );

    expect(thunderChanges).toEqual(expect.arrayContaining([
      expect.objectContaining({
        field: '游戏内中文说明',
        oldValue: '降低30%移动速度；造成100点伤害；15%概率造成10倍伤害',
        newValue: '降低30%移动速度；降低4点护甲；造成100点伤害；15%概率造成10倍伤害',
      }),
      expect.objectContaining({
        field: '实际效果',
        oldValue: '降低30%-60%移动速度；降低30%移动速度；造成100点伤害',
        newValue: '降低30%-60%移动速度；降低4点护甲；降低30%移动速度；造成100点伤害',
      }),
    ]));
    expect(thunderChanges).toHaveLength(2);
  });

  it('既有技能只在新解析工件中补出的字段不算地图改动', () => {
    const towerProfile = tower('h001', '测试塔');
    const oldActual = actualTower('h001', '测试塔');
    oldActual.skills = [{
      skill_key: 'A001',
      name: '测试技能',
      fields: { description: '造成100点伤害' },
    }];
    const newActual = actualTower('h001', '测试塔');
    newActual.skills = [{
      skill_key: 'A001',
      name: '测试技能',
      fields: {
        description: '造成100点伤害',
        effect: '造成100点伤害',
        trigger: '主动施放',
      },
    }];

    const report = compare(
      profiles([towerProfile]),
      profiles([towerProfile]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );

    expect(report.towers[0]).toMatchObject({ status: 'uncertain' });
    expect(report.towers[0]?.changes).toHaveLength(2);
    expect(report.towers[0]?.changes.every(change => change.kind === 'uncertain')).toBe(true);
  });

  it('相同语义聚合一次并保留两条原字段证据', () => {
    const towerProfile = tower('h001', '测试塔');
    const oldActual = actualTower('h001', '测试塔');
    oldActual.skills = [{
      skill_key: 'A001',
      name: '测试技能',
      fields: {
        description: '造成100点伤害',
        effect: '造成100点伤害',
      },
    }];
    const newActual = actualTower('h001', '测试塔');
    newActual.skills = [{
      skill_key: 'A001',
      name: '测试技能',
      fields: {
        description: '造成120点伤害',
        effect: '造成120点伤害',
      },
    }];

    const report = compare(
      profiles([towerProfile]),
      profiles([towerProfile]),
      manifest(),
      evidence([oldActual]),
      evidence([newActual]),
    );

    const evidenceRows = [...report.towers[0].changes, ...report.towers[0].semanticProjections ?? []];
    expect(evidenceRows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        skillName: '测试技能',
        field: '实际效果',
        oldValue: '造成100点伤害',
        newValue: '造成120点伤害',
      }),
      expect.objectContaining({
        skillName: '测试技能',
        field: '游戏内中文说明',
        oldValue: '造成100点伤害',
        newValue: '造成120点伤害',
      }),
    ]));
    expect(report.towers[0].changes).toHaveLength(1);
    expect(report.towers[0].rawCandidateCount).toBe(2);
    expect(new Set(report.towers[0].changes.map(change => change.identity?.mechanicId)).size).toBe(1);
    expect(JSON.parse(JSON.stringify(report.towers[0].changes))).toEqual(report.towers[0].changes);
    expect(evidenceRows.map((change) => change.identity?.fieldId).sort()).toEqual([
      'description',
      'effect',
    ]);
  });

  it('成长塔只比较1级和满级，并标记每项加强或削弱', () => {
    const sword = tower('h02S', '剑圣塔1级', { tower_type: '成长塔' });
    const oldActual = actualTower('h02S', '剑圣塔1级', {
      'unit.attack': '40-40',
      'unit.form:h008:name': '剑圣塔7级',
      'unit.form:h008:attack': '1300-1300',
      'unit.form:h02V:name': '剑圣塔Max',
      'unit.form:h02V:weapon:1:attack': '2000-2000',
      'unit.form:h02V:weapon:1:attack_interval': '0.3',
      'unit.form:h02V:weapon:1:weapon_type': 'missile',
      'unit.form:h02V:weapon:2:attack': '2000-2000',
      'unit.form:h02V:weapon:2:attack_interval': '0.8',
      'unit.form:h02V:weapon:2:weapon_type': 'msplash',
    });
    const newActual = actualTower('h02S', '剑圣塔1级', {
      'unit.attack': '50-50',
      'unit.form:h008:name': '剑圣塔7级',
      'unit.form:h008:attack': '1500-1500',
      'unit.form:h02V:name': '剑圣塔Max',
      'unit.form:h02V:weapon:1:attack': '3000-3000',
      'unit.form:h02V:weapon:1:attack_interval': '0.35',
      'unit.form:h02V:weapon:1:weapon_type': 'missile',
      'unit.form:h02V:weapon:2:attack': '3000-3000',
      'unit.form:h02V:weapon:2:attack_interval': '0.7',
      'unit.form:h02V:weapon:2:weapon_type': 'msplash',
    });

    const report = compare(
      profiles([], [sword]),
      profiles([], [sword]),
      manifest(),
      evidence([], [oldActual]),
      evidence([], [newActual]),
    );

    expect(report.towers[0].changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: '1级攻击',
          oldValue: '40-40',
          newValue: '50-50',
          direction: 'buff',
        }),
        expect.objectContaining({
          field: '满级单体攻击伤害',
          oldValue: '2000-2000',
          newValue: '3000-3000',
          direction: 'buff',
        }),
        expect.objectContaining({
          field: '满级单体攻击间隔',
          oldValue: '0.3',
          newValue: '0.35',
          direction: 'nerf',
        }),
        expect.objectContaining({
          field: '满级范围攻击伤害',
          oldValue: '2000-2000',
          newValue: '3000-3000',
          direction: 'buff',
        }),
        expect.objectContaining({
          field: '满级范围攻击间隔',
          oldValue: '0.8',
          newValue: '0.7',
          direction: 'buff',
        }),
      ]),
    );
    expect(report.towers[0].changes).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: expect.stringContaining('7级') }),
      ]),
    );
    expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toMatch(/h008|h02V|unit\.form/);
  });
});
