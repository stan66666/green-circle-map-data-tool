import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';

import type { MapRecord } from '@/modules/maps/types/map.js';
import { MonsterDataService } from '../monster-data-service.js';

function mapRecord(dataDirectory: string): MapRecord {
  return {
    id: 'map-1', seriesId: 'series-1', name: '测试地图', version: '1',
    filePath: 'C:\\maps\\test.w3x', repositoryFilePath: 'C:\\repo\\test.w3x',
    fileHash: 'a'.repeat(64), fileSize: 1, fileModifiedAt: '2026-07-15T08:00:00.000Z',
    dataDirectory, createdAt: '2026-07-15T08:00:00.000Z', updatedAt: '2026-07-15T08:00:00.000Z',
    notes: '', deletedAt: null,
  };
}

function repositoryDocument() {
  const activeAttack = { slot: 1, label: '攻击方式一', damage: '10-11', attackType: '普通', interval: '1.3', range: '100', targetText: '地面', weaponType: '近战', enabledState: '首次驯化后启用', isDisplayed: true, needsManualReview: false, notes: '' };
  const monster = {
    monsterId: 'n08Q', name: '蝙蝠', modelPath: 'units\\human\\TheCaptain\\TheCaptain', level: '1', health: '16', armorValue: '0', armorType: '物理', moveSpeed: '200',
    isSpecialMonster: true,
    basicAttackAudit: { status: 'wandering', label: '逛街', wanderingChance: 100, manualConfirmed: true, source: 'manual_confirmation' },
    attackForms: [
      activeAttack,
      { slot: 2, label: '攻击方式二', damage: '999-999', attackType: '混乱', interval: '0.25', range: '', targetText: '地面', weaponType: '', enabledState: '地图未直接标明', isDisplayed: true, needsManualReview: false, notes: '' },
    ],
    petAttackVariants: [{ label: '固定宝宝攻击方案', chanceText: '每局固定获得', attackForms: [activeAttack], notes: '首次驯化后启用。' }],
    retainedAbilities: [{ abilityId: 'A001', name: '硬化皮肤', description: '减少受到的伤害。', actualEffectText: '每次受到攻击最多减少12点伤害。', tooltipNote: '游戏内原说明可能保留旧数值。', relationText: '与醉酒云雾联动。', levelCount: 1, cooldownText: '', rangeText: '', areaText: '', durationText: '', targetText: '自身', scriptDamageEffects: [], needsManualReview: false }],
    captureEligibility: { eligible: true, reason: '满足条件' }, needsManualReview: false, notes: '', sourceLine: 123,
  };
  const rule = {
    abilityId: 'A0MN', name: '驯化野兽', tooltip: '中文说明', boundTowerNames: ['兽王塔'], maximumTargetLevel: 12, maximumPets: 3,
    randomSkillPool: [{ name: '火焰雨', chanceText: '1/18', description: '召唤火焰雨。', abilities: [{ abilityId: 'A002', name: '火焰雨', description: '召唤火焰雨。', actualEffectText: '每枚火雨造成300点伤害。', tooltipNote: '', relationText: '', levelCount: 5, cooldownText: '10秒', rangeText: '800', areaText: '1000', durationText: '0.1秒', targetText: '敌人', scriptDamageEffects: [{ formula: '随从等级 × 10至30随机值 × 主塔当前魔法', levelDamageText: '1至5级追加伤害范围：主塔当前魔法 × 10至30/20至60/30至90/40至120/50至150。', attackType: '普通', damageType: '无视护甲', condition: '技能释放时追加', areaText: '1200', delayText: '0.8秒' }], needsManualReview: false }], needsManualReview: false }],
    conditionalBonusSkills: [{ targetUnitId: 'n08Q', targetName: '剑士', abilityId: 'A004', abilityName: '雷霆一击', chance: { displayText: '额外技能判定 33.33%（1/3）' }, effectText: '驯化后额外获得雷霆一击。', distinctSkillChanceText: '获得两个不同技能的实际概率为31.48%（17/54）。', ability: { abilityId: 'A004', name: '雷霆一击', description: '造成范围伤害。', actualEffectText: '造成100点伤害。', needsManualReview: false }, sourceFile: 'war3map.j', sourceLine: 200, abilitySourceLine: 201, needsManualReview: false }],
    randomTalents: [{ name: '一级加攻天赋', effect: '攻击力增加8000', chanceText: '概率随训兽等级变化', needsManualReview: false }],
    commonTraits: ['无敌'], captureCostText: '消耗魔法', upkeepText: '每2秒消耗魔法', growthText: '可训练到5级', statScalingText: '随训兽等级提高', controlText: '每2秒下达攻击命令', attackChoiceText: '首次驯化确定攻击方案',
    baseAttackNote: '基础攻击按怪物单位数据列出。', needsManualReview: false, sourceLine: 456,
  };
  return {
    schemaVersion: 10, mapSha256: 'a'.repeat(64), generatedFrom: 'fresh_map_unpack',
    waves: [{ waveNumber: 1, label: '第1波', isBoss: false, scenario: 1, sourceLine: 100, candidates: [{ ...monster, appearance: 'main', appearanceChance: { status: 'exact', numerator: 1, denominator: 16, percentText: '6.25%', displayText: '出现概率 6.25%（1/16）', source: 'map_random_branch' } }] }],
    beastmasterPets: [{ ...monster, appearsInWaves: [1], skillCastTiming: { castPoint: '0.3', castBackswing: '0.51' } }],
    fumoPets: [{ ...monster, appearsInWaves: [1], skillCastTiming: { castPoint: '', castBackswing: '0.51' } }],
    captureRules: { beastmaster: rule, fumo: { ...rule, name: '感化魔兽', abilityId: 'A0NF' } },
    audit: { waveNumbers: [1], waveScenarioCount: 1, waveMonsterRecordCount: 1, uniqueMonsterCount: 1, beastmasterPetCount: 1, fumoPetCount: 1, multiAttackMonsterCount: 0, petWithRetainedAbilityCount: 1, retainedAbilityBindingCount: 1, randomizedPetAttackVariantCount: 0 },
  };
}

describe('怪物数据服务', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'green-circle-monsters-'));
    const directory = path.join(root, 'artifacts', 'monsters');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'monster_repository.json'), JSON.stringify(repositoryDocument()), 'utf8');
  });

  afterEach(async () => rm(root, { recursive: true, force: true }));

  it('严格读取新增复核元数据，并把升级关联的未知向上聚合', async () => {
    const doc = repositoryDocument();
    const linked = {
      ...doc.beastmasterPets[0].retainedAbilities[0], abilityId: 'Srtt', actualEffectText: '',
      configurationKind: 'native_upgrade_link', sourceRequirements: 'Rhrt',
      rawParameters: { UnitID1: 'hrtt', ignoredNumber: 10, ignoredObject: {} },
      reviewReasons: ['实际转换尚未核实。', null, false, {}, '实际转换尚未核实。'],
      needsManualReview: false,
    };
    await writeFile(path.join(root, 'artifacts', 'monsters', 'monster_repository.json'), JSON.stringify({
      ...doc, beastmasterPets: [{ ...doc.beastmasterPets[0], retainedAbilities: [linked] }],
    }), 'utf8');
    const map = mapRecord(root);
    const view = await new MonsterDataService({ listMaps: () => [map], getByIds: () => new Map([[map.id, map]]) }).getMapData(map.id);
    expect(view.beastmasterPets[0].retainedAbilities[0]).toMatchObject({
      configurationKind: 'native_upgrade_link', sourceRequirements: 'Rhrt',
      sourceParameters: { UnitID1: 'hrtt' }, reviewReasons: ['实际转换尚未核实。'], needsManualReview: true,
    });
    expect(view.beastmasterPets[0].retainedAbilities[0].sourceParameters).toEqual({ UnitID1: 'hrtt' });
    expect(view.beastmasterPets[0].skills[0].confirmationText).toBe('待确认');
    expect(view.beastmasterPets[0].needsManualReview).toBe(true);
    expect(view.fumoPets[0].retainedAbilities[0].configurationKind).toBeUndefined();
    expect(view.fumoPets[0].retainedAbilities[0].reviewReasons).toEqual([]);
  });

  it('不把未知分类或非数组原因解释为已核实的能力', async () => {
    const doc = repositoryDocument();
    const malformed = { ...doc.beastmasterPets[0].retainedAbilities[0], configurationKind: true,
      sourceRequirements: {}, rawParameters: ['UnitID1'], reviewReasons: '不是数组', needsManualReview: 'true' };
    await writeFile(path.join(root, 'artifacts', 'monsters', 'monster_repository.json'), JSON.stringify({
      ...doc, beastmasterPets: [{ ...doc.beastmasterPets[0], retainedAbilities: [malformed] }],
    }), 'utf8');
    const map = mapRecord(root);
    const view = await new MonsterDataService({ listMaps: () => [map], getByIds: () => new Map([[map.id, map]]) }).getMapData(map.id);
    expect(view.beastmasterPets[0].retainedAbilities[0]).toMatchObject({ sourceRequirements: '', sourceParameters: {}, reviewReasons: [] });
    expect(view.beastmasterPets[0].retainedAbilities[0].configurationKind).toBeUndefined();
  });

  it('只向页面返回中文玩家字段，不泄露原始编号和来源行', async () => {
    const map = mapRecord(root);
    const service = new MonsterDataService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    const options = await service.listMaps();
    const view = await service.getMapData(map.id);
    const serialized = JSON.stringify(view);

    expect(options[0]).toMatchObject({ status: 'ready', waveCount: 1, monsterCount: 1 });
    expect(view.waves[0]?.monsters[0]).toMatchObject({ name: '蝙蝠', appearance: '主怪', appearanceChanceText: '出现概率 6.25%（1/16）', capturable: true, isSpecialMonster: true });
    expect(view.beastmasterPets[0]?.isSpecialMonster).toBe(true);
    expect(view.waves[0]?.monsters[0]?.petBasicAttack).toEqual({ status: 'wandering', label: '逛街' });
    expect(view.waves[0]?.monsters[0]?.attackForms.map((form) => form.damage)).toEqual(['10-11']);
    expect(view.beastmasterPets[0]?.petBasicAttack).toEqual({ status: 'wandering', label: '逛街' });
    expect(view.beastmasterPets[0]?.attackForms[0]?.attackType).toBe('普通');
    expect(view.beastmasterPets[0]?.retainedAbilities[0]?.name).toBe('硬化皮肤');
    expect(view.beastmasterPets[0]?.retainedAbilities[0]?.actualEffectText).toBe('每次受到攻击最多减少12点伤害。');
    expect(view.beastmasterPets[0]?.retainedAbilities[0]?.tooltipNote).toBe('游戏内原说明可能保留旧数值。');
    expect(view.beastmasterPets[0]?.retainedAbilities[0]?.relationText).toBe('与醉酒云雾联动。');
    expect(view.beastmasterPets[0]?.skills).toMatchObject([
      { type: 'fixed', typeLabel: '固定技能', confirmationText: '已确认', ability: { name: '硬化皮肤' } },
      {
        type: 'extra', typeLabel: '额外技能', chanceText: '额外技能判定 33.33%（1/3）',
        sourceText: '地图脚本中的怪物类型条件与授予技能动作', confirmationText: '已确认',
        ability: { name: '雷霆一击' },
      },
    ]);
    expect(view.beastmasterPets[0]?.skillCastTiming).toEqual({ castPoint: '0.3', castBackswing: '0.51' });
    expect(view.fumoPets[0]?.skillCastTiming).toEqual({ castPoint: '', castBackswing: '0.51' });
    expect(view.beastmasterPets[0]?.petAttackVariants[0]?.attackForms[0]?.targetText).toBe('地面');
    expect(view.captureRules.beastmaster.randomSkills[0]?.abilities[0]?.scriptDamageEffects[0]).toEqual({
      formula: '随从等级 × 10至30随机值 × 主塔当前魔法',
      levelDamageText: '1至5级追加伤害范围：主塔当前魔法 × 10至30/20至60/30至90/40至120/50至150。',
      attackType: '普通',
      damageType: '无视护甲',
      condition: '技能释放时追加',
      areaText: '1200',
      delayText: '0.8秒',
    });
    expect(view.captureRules.beastmaster.conditionalBonusSkills[0]).toMatchObject({
      targetName: '剑士',
      targetScopeText: '仅适用于第1波的“蝙蝠”。',
      abilityName: '雷霆一击',
      chanceText: '额外技能判定 33.33%（1/3）',
      distinctSkillChanceText: '获得两个不同技能的实际概率为31.48%（17/54）。',
    });
    for (const forbidden of ['n08Q', 'A0MN', 'A0NF', 'sourceLine', 'monsterId', 'targets', 'manualConfirmed', 'manual_confirmation']) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('地图哈希不一致时拒绝把其他版本怪物数据交给页面', async () => {
    const map = { ...mapRecord(root), fileHash: 'b'.repeat(64) };
    const service = new MonsterDataService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    await expect(service.getMapData(map.id)).rejects.toMatchObject({ code: 'MONSTER_DATA_INVALID' });
  });
});
