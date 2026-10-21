import type {
  CommonFactEntity,
  CommonFactLayerDocument,
  CommonFactRelation,
} from '@/shared/types/common-fact-layer.js';
import type {
  ClassifiedTowerComparisonReport,
  CommonFactComparisonReport,
  CommonFactStructureChange,
  CommonFactValueChange,
  MonsterComparisonReport,
  TowerComparisonReport,
} from '../../types/comparison.js';
import { buildCommonFactDomainCoverage } from '../common-fact-domain-adapter.js';

function entity(
  id: string,
  name: string,
  kind: string,
  roles: string[],
): CommonFactEntity {
  return {
    id,
    kind,
    nativeId: id.split(':').at(-1) ?? id,
    name,
    aliases: [],
    roles,
    status: 'confirmed',
    sourceIds: ['source:test'],
  };
}

function relation(
  id: string,
  type: string,
  fromEntityId: string,
  toEntityId: string,
): CommonFactRelation {
  return {
    id,
    type,
    fromEntityId,
    toEntityId,
    qualifier: '',
    status: 'confirmed',
    sourceIds: ['source:test'],
  };
}

function document(
  entities: CommonFactEntity[],
  relations: CommonFactRelation[],
): CommonFactLayerDocument {
  return {
    schemaVersion: 1,
    identityVersion: 1,
    builderVersion: '2',
    mapSha256: 'a'.repeat(64),
    generatedFrom: 'normalized_runtime_artifacts',
    sourceArtifacts: [],
    sources: [],
    entities,
    relations,
    facts: [],
    coverage: {
      sourceCoverageComplete: true,
      semanticCoverageStatus: 'diff_ready',
      sourceArtifactCount: 0,
      sourceArtifactKindCounts: {},
      entityCount: entities.length,
      entityKindCounts: {},
      relationCount: relations.length,
      relationTypeCounts: {},
      factCount: 0,
      factStatusCounts: {
        confirmed: 0,
        inferred: 0,
        conflicting: 0,
        unresolved: 0,
        unsupported: 0,
      },
      comparableFactCount: 0,
      rawCoverageArtifactCount: 0,
      rawCoverageFactCount: 0,
      issues: [],
      rules: [],
    },
  };
}

function valueChange(
  overrides: Partial<CommonFactValueChange>,
): CommonFactValueChange {
  return {
    factId: 'fact:test',
    subjectKind: 'entity',
    subjectId: 'skill:test',
    subjectType: 'skill',
    subjectName: '技能',
    fieldPath: 'skill.comparison.description',
    kind: 'modified',
    certainty: 'confirmed',
    comparisonClass: 'player',
    displayPolicy: 'detail',
    baselineStatus: 'confirmed',
    currentStatus: 'confirmed',
    oldValue: '伤害100',
    newValue: '伤容120',
    sourceArtifactIds: [],
    ...overrides,
  };
}

function commonReport(
  changes: CommonFactValueChange[],
  structureChanges: CommonFactStructureChange[] = [],
): CommonFactComparisonReport {
  return {
    availability: 'complete',
    coverageComplete: true,
    summary: {
      comparableFacts: changes.length,
      added: 0,
      removed: 0,
      modified: changes.length,
      uncertain: 0,
      rawChanges: changes.length,
      semanticChanges: changes.length,
      structureChanges: structureChanges.length,
      changedArtifacts: 1,
      unresolvedArtifacts: 0,
    },
    changes,
    rawChanges: [],
    structureChanges,
    artifacts: [],
    issues: [],
  };
}

function emptyTowerReport(): TowerComparisonReport {
  return {
    baselineLabel: '旧版',
    currentLabel: '新版',
    summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 },
    towers: [],
  };
}

function emptyClassifiedReport(): ClassifiedTowerComparisonReport {
  return {
    summary: {
      total: 0,
      added: 0,
      removed: 0,
      modified: 0,
      uncertain: 0,
      unchanged: 0,
      coverageOnly: 0,
    },
    towers: [],
  };
}

function emptyMonsterReport(): MonsterComparisonReport {
  return {
    summary: {
      baselineTotal: 0,
      currentTotal: 0,
      comparable: 0,
      added: 0,
      removed: 0,
      modified: 0,
      unchanged: 0,
    },
    monsters: [],
  };
}

describe('公共事实领域适配层', () => {
  it.each([false, true])('没有绑定证明的宝宝脚本引用变化保留待核实，不由中文公式猜测等价：%s', (damageChanged) => {
    const unit = entity('repository:monsters', '怪物公共规则', 'repository', ['monster_repository']);
    const graph = document([unit], []);
    const effect = { formula: '等级 × 10', rawFormula: 'level*10', centerText: '以技能目标的位置为中心', rawCenter: 'Qu', sourceLine: 10, sourceFunction: 'Aa' };
    const report = buildCommonFactDomainCoverage({
      baseline: graph, current: graph,
      commonReport: commonReport([valueChange({ subjectId: unit.id, fieldPath: 'captureRules.beastmaster.scriptDamageByAbility.A001', assessment: 'needs_review', certainty: 'uncertain', oldValue: [effect], newValue: [{ ...effect, rawCenter: 'Qw', sourceLine: 20, sourceFunction: 'Ab', rawFormula: damageChanged ? 'other*20' : 'other*10' }] })]),
      towerReport: emptyTowerReport(), classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport(),
    });
    expect(report.summary.supplemental).toBe(1);
    expect(report.groups[0].changes[0].assessment).toBe('needs_review');
  });
  it('底层物品栏配置不再补充为怪物可用能力变化', () => {
    const unit = entity('unit:monster', '测试怪物', 'unit', ['monster']);
    const inventory = entity('ability:Aion', '单位物品栏', 'ability', []);
    const graph = document([unit, inventory], [relation('bind', 'unit_retains_ability', unit.id, inventory.id)]);
    const report = buildCommonFactDomainCoverage({
      baseline: graph, current: graph,
      commonReport: commonReport([valueChange({ subjectId: inventory.id, fieldPath: 'ability.monster.actualEffectText', oldValue: '不允许使用物品', newValue: '允许使用物品' })]),
      towerReport: emptyTowerReport(), classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport(),
    });
    expect(report.groups).toEqual([]);
    expect(report.summary.supplemental).toBe(0);
  });
  it('机制公式变化归到具体技能且不铺开底层脚本', () => {
    const tower = entity('unit:tower', '测试塔', 'unit', ['tower:hero']);
    const skill = entity('skill:test', '学习分身', 'skill', ['tower_skill']);
    const graph = document([tower, skill], [relation('bind', 'tower_has_skill', tower.id, skill.id)]);
    const report = buildCommonFactDomainCoverage({
      baseline: graph, current: graph,
      commonReport: commonReport([valueChange({
        subjectId: skill.id, fieldPath: 'skill.mechanisms.resource_cost', certainty: 'uncertain',
        oldValue: [{ expression: 'v1*18' }], newValue: [{ expression: 'v1*20' }],
      })]),
      towerReport: emptyTowerReport(), classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport(),
    });
    expect(report.coverageComplete).toBe(true);
    expect(report.groups[0].changes[0]).toMatchObject({ subjectName: '学习分身', field: '资源扣除公式与条件', certainty: 'uncertain' });
    expect(report.groups[0].changes[0].newValue).toContain('条件或参数已变化');
    expect(report.groups[0].changes[0].newValue).not.toContain('v1');
  });

  it('共享战斗分支归塔本体而非任意技能', () => {
    const tower = entity('unit:phoenix', '凤凰', 'unit', ['tower:hero']);
    const graph = document([tower], []);
    const report = buildCommonFactDomainCoverage({
      baseline: graph, current: graph,
      commonReport: commonReport([valueChange({ subjectId: tower.id, fieldPath: 'tower.mechanisms.combat', oldValue: [{ expression: 'v1' }], newValue: [{ expression: 'v1*2' }] })]),
      towerReport: emptyTowerReport(), classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport(),
    });
    expect(report.groups[0]).toMatchObject({ domain: 'hero_tower', ownerName: '凤凰' });
    expect(report.summary.unassigned).toBe(0);
  });
  it.each(['50点魔法', '100金币', '20木材'])('资源消耗 %s 会进入公共补充对比', (cost) => {
    const tower = entity('unit:cost', '资源塔', 'unit', ['tower:hero']);
    const skill = entity('skill:cost', '施法', 'skill', ['tower_skill']);
    const graph = document([tower, skill], [relation('relation:cost', 'tower_has_skill', tower.id, skill.id)]);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        subjectId: skill.id,
        subjectName: skill.name,
        fieldPath: 'skill.actual.resource_cost',
        oldValue: '未找到',
        newValue: cost,
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });
    expect(report.summary).toMatchObject({ translated: 1, supplemental: 1 });
  });

  it('不重复展示主对比已包含的技能概率', () => {
    const tower = entity('unit:mammoth', '猛犸', 'unit', ['tower:hero']);
    const skill = entity('skill:stomp', '践踏', 'skill', ['tower_skill']);
    const graph = document(
      [tower, skill],
      [relation('relation:tower-skill', 'tower_has_skill', tower.id, skill.id)],
    );
    const towerReport = emptyTowerReport();
    towerReport.towers.push({
      towerName: '猛犸',
      category: '英雄塔',
      status: 'modified',
      changes: [{
        scope: '技能',
        skillName: '践踏',
        field: '实际效果',
        oldValue: '无额外触发',
        newValue: '5%几率造成20倍最大伤害',
        kind: 'modified',
        direction: 'buff',
        note: null,
      }],
    });
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        factId: 'fact:stomp-probability',
        subjectId: skill.id,
        subjectName: skill.name,
        fieldPath: 'ability.actual.probability',
        kind: 'modified',
        oldValue: '未找到',
        newValue: '5%',
      })]),
      towerReport,
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.summary).toMatchObject({ translated: 1, alreadyDisplayed: 1, supplemental: 0 });
  });

  it.each(['forward', 'reverse'] as const)('缺一侧来源的概率在%s主对比仍待核实，补充层不因知识增减单向重复', (direction) => {
    const tower = entity('unit:h05R', '猛犸', 'unit', ['tower:hero']);
    const skill = entity('skill:h05R:A0MA', '践踏', 'skill', ['tower_skill']);
    const graph = document([tower, skill], [relation('relation:stomp', 'tower_has_skill', tower.id, skill.id)]);
    const [oldValue, newValue] = direction === 'forward' ? ['未提取到', '5%'] : ['5%', '未提取到'];
    const main = {
      scope: '技能' as const, skillName: '践踏', field: '概率', oldValue, newValue,
      kind: 'uncertain' as const, assessment: 'needs_review' as const, direction: 'unknown' as const,
      note: '双方缺少可独立核验的来源账本。', identity: {entityId: 'h05R', skillId: 'A0MA', fieldId: 'probability'},
    };
    const unchanged = structuredClone(main);
    const towerReport = emptyTowerReport();
    towerReport.towers.push({towerName: '猛犸', category: '英雄塔', status: 'uncertain', changes: [main]});
    const report = buildCommonFactDomainCoverage({
      baseline: graph, current: graph,
      commonReport: commonReport([valueChange({
        subjectId: skill.id, fieldPath: 'skill.actual.probability', oldValue: oldValue.replace('未提取到', '未找到'),
        newValue: newValue.replace('未提取到', '未找到'), certainty: 'uncertain',
        baselineStatus: direction === 'forward' ? 'unresolved' : 'confirmed',
        currentStatus: direction === 'forward' ? 'confirmed' : 'unresolved',
      })]),
      sourceValidation: {confirmed: 0, pending: 1, blockedCandidates: 0, parserCorrections: 0, corrections: []},
      towerReport, classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport(),
    });
    expect(report.summary).toMatchObject({translated: 1, alreadyDisplayed: 1, supplemental: 0});
    expect(report.groups).toEqual([]);
    expect(main).toEqual(unchanged);
    expect(main.assessment).toBe('needs_review');
  });

  it.each(['other-skill', 'other-entity', 'other-value', 'scoped-form'] as const)('知识补充不能被%s的主行吞掉', (mode) => {
    const tower = entity('unit:h05R', '猛犸', 'unit', ['tower:hero']);
    const skill = entity('skill:h05R:A0MA', '践踏', 'skill', ['tower_skill']);
    const graph = document([tower, skill], [relation('relation:stomp', 'tower_has_skill', tower.id, skill.id)]);
    const identity = {entityId: mode === 'other-entity' ? 'hXXX' : 'h05R',
      skillId: mode === 'other-skill' ? 'A0XX' : 'A0MA', fieldId: 'probability',
      ...(mode === 'scoped-form' ? {formId: 'alternate'} : {})};
    const towerReport = emptyTowerReport();
    towerReport.towers.push({towerName: '猛犸', category: '英雄塔', status: 'uncertain', changes: [{
      scope: '技能', skillName: '践踏', field: '概率', oldValue: '未提取到',
      newValue: mode === 'other-value' ? '50%' : '5%', kind: 'uncertain', assessment: 'needs_review',
      direction: 'unknown', note: '来源待核实。', identity,
    }]});
    const report = buildCommonFactDomainCoverage({baseline: graph, current: graph,
      commonReport: commonReport([valueChange({subjectId: skill.id, fieldPath: 'skill.actual.probability',
        oldValue: '未找到', newValue: '5%', certainty: 'uncertain', baselineStatus: 'unresolved', currentStatus: 'confirmed'})]),
      sourceValidation: {confirmed: 0, pending: 1, blockedCandidates: 0, parserCorrections: 0, corrections: []},
      towerReport, classifiedTowerReport: emptyClassifiedReport(), monsterReport: emptyMonsterReport()});
    expect(report.summary).toMatchObject({translated: 1, supplemental: 1});
    expect(report.groups[0].changes[0].assessment).toBe('data_supplement');
  });

  it('保留怪物页未覆盖的出现概率变化', () => {
    const wave = entity('wave:9', '第9波', 'wave', ['wave']);
    const captain = entity('unit:captain', '船长', 'unit', ['monster']);
    const waveRelation = relation(
      'relation:wave-captain',
      'wave_contains_monster',
      wave.id,
      captain.id,
    );
    const graph = document([wave, captain], [waveRelation]);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        factId: 'fact:captain-chance',
        subjectKind: 'relation',
        subjectId: waveRelation.id,
        subjectType: waveRelation.type,
        subjectName: '第9波 -> 船长',
        fieldPath: 'appearance.chance.displayText',
        oldValue: '出现概率 43.75%（7/16）',
        newValue: '出现概率 18.75%（3/16）',
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.summary).toMatchObject({ supplemental: 1, unassigned: 0 });
    expect(report.groups[0]).toMatchObject({ domain: 'monster', ownerName: '船长' });
    expect(report.groups[0].changes[0]).toMatchObject({
      subjectName: '第9波',
      field: '触发概率',
      newValue: '出现概率 18.75%（3/16）',
    });
  });

  it('同名怪物变体的新增基础字段不会被误报为新怪物', () => {
    const sword = entity('unit:sword-variant', '剑士', 'unit', ['monster']);
    const graph = document([sword], []);
    const monsterReport = emptyMonsterReport();
    monsterReport.monsters.push({
      key: 'sword',
      monsterName: '剑士',
      appearsInWaves: [9],
      dataScopes: ['波次怪物'],
      status: 'modified',
      changes: [{ field: '攻击方式一攻击力', oldValue: '191-192', newValue: '191-192 / 1161-1162' }],
    });
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        factId: 'fact:sword-health',
        subjectId: sword.id,
        subjectName: sword.name,
        subjectType: sword.kind,
        fieldPath: 'monster.health',
        kind: 'added',
        oldValue: undefined,
        newValue: '270',
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport,
    });

    expect(report.summary).toMatchObject({ translated: 1, supplemental: 0, unassigned: 0 });
  });

  it('将宠物联动对象整理为可读文本', () => {
    const wolf = entity('unit:wolf', '小狼', 'unit', ['pet']);
    const graph = document([wolf], []);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        subjectId: wolf.id,
        subjectName: wolf.name,
        subjectType: wolf.kind,
        fieldPath: 'association.details',
        kind: 'removed',
        oldValue: [{ label: '普通天赋联动', effect: '风行塔增加80%攻击速度' }],
        newValue: undefined,
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.groups[0].changes[0]).toMatchObject({
      field: '联动效果',
      oldValue: '普通天赋联动：风行塔增加80%攻击速度',
      newValue: '未出现',
    });
  });

  it('技能绑定的结构变化会显示具体技能名', () => {
    const tower = entity('unit:tower', '测试塔', 'unit', ['tower:growth']);
    const skill = entity('skill:new', '新技能', 'skill', ['tower_skill']);
    const binding = relation('relation:new-skill', 'tower_has_skill', tower.id, skill.id);
    const graph = document([tower, skill], [binding]);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([], [{
        recordType: 'relation',
        recordId: binding.id,
        kind: 'added',
        certainty: 'confirmed',
        newValue: binding,
        sourceArtifactIds: [],
      }]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.groups[0]).toMatchObject({ domain: 'growth_tower', ownerName: '测试塔' });
    expect(report.groups[0].changes[0]).toMatchObject({
      subjectName: '新技能',
      field: '技能关联',
      oldValue: '未出现',
      newValue: '已出现',
    });
  });

  it('无法归属的变化会显式阻断完整标记', () => {
    const orphan = entity('ability:orphan', '孤立技能', 'ability', ['ability']);
    const graph = document([orphan], []);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        subjectId: orphan.id,
        subjectName: orphan.name,
        subjectType: orphan.kind,
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.coverageComplete).toBe(false);
    expect(report.summary.unassigned).toBe(1);
    expect(report.issues[0]).toContain('尚未归属');
  });

  it('怪物仓库的全局捕捉规则归入怪物领域', () => {
    const repository = entity(
      'repository:monsters',
      'monster repository',
      'repository',
      ['monster_repository'],
    );
    const graph = document([repository], []);
    const report = buildCommonFactDomainCoverage({
      baseline: graph,
      current: graph,
      commonReport: commonReport([valueChange({
        subjectId: repository.id,
        subjectName: repository.name,
        subjectType: repository.kind,
        fieldPath: 'captureRules.beastmaster.randomSkillPool',
        oldValue: ['技能甲'],
        newValue: ['技能甲', '技能乙'],
      })]),
      towerReport: emptyTowerReport(),
      classifiedTowerReport: emptyClassifiedReport(),
      monsterReport: emptyMonsterReport(),
    });

    expect(report.coverageComplete).toBe(true);
    expect(report.summary.unassigned).toBe(0);
    expect(report.groups[0]).toMatchObject({
      domain: 'monster',
      ownerName: '怪物公共规则',
    });
  });
});
