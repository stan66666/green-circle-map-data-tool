import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import { PetDataService } from '../pet-data-service.js';

function mapRecord(dataDirectory: string, fileHash = 'a'.repeat(64)): MapRecord {
  return {
    id: 'map-1', seriesId: 'series-1', name: '测试地图', version: 'V8.7.9',
    filePath: 'C:\\maps\\test.w3x', repositoryFilePath: null, fileHash, fileSize: 1,
    fileModifiedAt: '2026-08-03T13:10:00.000Z', dataDirectory,
    createdAt: '2026-08-03T13:10:00.000Z', updatedAt: '2026-08-03T13:10:00.000Z',
    notes: '', deletedAt: null,
  };
}

function document() {
  return {
    schemaVersion: 2,
    mapSha256: 'a'.repeat(64),
    generatedFrom: 'fresh_map_unpack',
    commonRules: {
      ordinaryTalentRequired: true,
      maximumLevel: 4,
      targetDeathChanceText: '每次使用有1/30概率使目标小精灵死亡，本次不升级',
      extraLevelChanceText: '升级后另有15%概率再升1级',
      heroEffectNote: '糖果只强化宠物本体技能。',
      associationActivationNote: '商店宠物购买成功后立即启用固定联动。',
      randomCaptureAssociationNote: '随机捕获时独立随机主塔联动。',
      stages: [{ level: '1级', randomChance: '20%', pity: '最多5次' }],
    },
    pets: [{
      order: 1, unitId: 'n037', abilityId: 'A0DJ', name: '浣熊', sourceType: '宠物商店',
      body: { health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.6', attackRange: '300', attackTargets: '地面、敌人、空中' },
      skillName: '重击', effectStageLabel: '普通天赋', ordinaryTalentEffect: '25%概率眩晕2秒',
      candyLevels: [{ level: '1级', effect: '25%概率眩晕2.5秒' }],
      towerAssociations: [{ towerName: '天神塔', towerCategory: '成长塔', direction: '宠物强化塔', effect: '增加攻击上限', activationCondition: '购买该宠物后立即生效，无需普通天赋或糖果升级', details: [{ label: '增加攻击上限', effect: '攻击上限额外增加：技能等级 × 80' }], needsManualReview: false, sourceFile: 'war3map.j', sourceItemId: 'I01Z' }],
      conditionalEffect: '', candyEnhancesLinkedHero: false, needsManualReview: false,
    }],
    audit: { petCount: 1, merchantPetCount: 1, randomPetCount: 0, manualReviewCount: 0 },
  };
}

describe('宠物数据服务', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'green-circle-pets-'));
    const directory = path.join(root, 'artifacts', 'pets');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'pet_repository.json'), JSON.stringify(document()), 'utf8');
  });

  afterEach(async () => rm(root, { recursive: true, force: true }));

  it('返回玩家可读数据并隐藏底层编号与来源字段', async () => {
    const map = mapRecord(root);
    const service = new PetDataService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    const maps = await service.listMaps();
    const view = await service.getMapData(map.id);
    const serialized = JSON.stringify(view);

    expect(maps[0]).toMatchObject({ status: 'ready', petCount: 1, mapVersion: 'V8.7.9' });
    expect(view.pets[0]).toMatchObject({
      name: '浣熊', skillName: '重击', sourceType: '宠物商店',
      effectStageLabel: '普通天赋',
      towerAssociations: [{ towerName: '天神塔', towerCategory: '成长塔', direction: '宠物强化塔', effect: '增加攻击上限', activationCondition: '购买该宠物后立即生效，无需普通天赋或糖果升级', details: [{ label: '增加攻击上限', effect: '攻击上限额外增加：技能等级 × 80' }], needsManualReview: false }],
    });
    expect(view.commonRules.maximumLevel).toBe(4);
    expect(view.commonRules.associationActivationNote).toBe('商店宠物购买成功后立即启用固定联动。');
    expect(serialized).not.toContain('n037');
    expect(serialized).not.toContain('A0DJ');
    expect(serialized).not.toContain('sourceFile');
    expect(serialized).not.toContain('I01Z');
  });

  it('读取新增随机分支，同时不把对象字段或脚本证据送到玩家页面', async () => {
    const doc = document();
    const branch = { abilityId: 'A0RL', skillName: '爆冰术', ordinaryTalentEffect: '范围伤害300点', candyLevels: [{ level: 'MAX', effect: '范围伤害2000点' }], conditionalEffect: '说明冲突', needsManualReview: true, objectData: { DataA1: '100' }, sourceEvidence: [{ sourceFile: 'raw/war3map.j', sourceLine: 7791 }] };
    await writeFile(path.join(root, 'artifacts', 'pets', 'pet_repository.json'), JSON.stringify({ ...doc, pets: [{ ...doc.pets[0], skillBranches: [branch] }] }), 'utf8');
    const map = mapRecord(root);
    const view = await new PetDataService({ listMaps: () => [map], getByIds: () => new Map([[map.id, map]]) }).getMapData(map.id);
    expect(view.pets[0].skillBranches?.[0]).toMatchObject({ skillName: '爆冰术', needsManualReview: true, candyLevels: [{ level: 'MAX', effect: '范围伤害2000点' }] });
    expect(JSON.stringify(view)).not.toContain('sourceEvidence');
    expect(JSON.stringify(view)).not.toContain('DataA1');
  });

  it('地图哈希不一致时拒绝串用其他版本宠物数据', async () => {
    const map = mapRecord(root, 'b'.repeat(64));
    const service = new PetDataService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    await expect(service.getMapData(map.id)).rejects.toMatchObject({ code: 'PET_DATA_INVALID' });
  });

  it('分级缺证和说明冲突单列，复核状态向宠物与统计聚合', async () => {
    const doc = document();
    const branch = {
      abilityId: 'A0RN', skillName: '嗜血术', ordinaryTalentEffect: '部分配置已读',
      candyLevels: [], conditionalEffect: '', needsManualReview: false,
      configurationStatus: 'partial', missingParameters: ['DataA6', 6, null, 'DataA6'],
      tooltipConflict: true, reviewReasons: ['  部分等级参数缺证。 ', false, {}, '部分等级参数缺证。'],
    };
    await writeFile(path.join(root, 'artifacts', 'pets', 'pet_repository.json'), JSON.stringify({ ...doc, pets: [{ ...doc.pets[0], skillBranches: [branch] }] }), 'utf8');
    const map = mapRecord(root);
    const view = await new PetDataService({ listMaps: () => [map], getByIds: () => new Map([[map.id, map]]) }).getMapData(map.id);
    expect(view.pets[0]?.skillBranches?.[0]).toMatchObject({
      configurationStatus: 'partial', missingParameters: ['DataA6'], tooltipConflict: true,
      reviewReasons: ['部分等级参数缺证。'], needsManualReview: true,
    });
    expect(view.pets[0]?.needsManualReview).toBe(true);
    expect(view.summary.manualReviewCount).toBe(1);
  });

  it('旧资料不自动变为已读，字符串布尔和非数组原因不被强制转换', async () => {
    const doc = document();
    const branches = [{ abilityId: 'old', skillName: '旧技能' }, {
      abilityId: 'bad', configurationStatus: true, tooltipConflict: 'true',
      missingParameters: 'DataA6', reviewReasons: { reason: '不能作为数组' }, needsManualReview: 'true',
    }];
    await writeFile(path.join(root, 'artifacts', 'pets', 'pet_repository.json'), JSON.stringify({ ...doc, pets: [{ ...doc.pets[0], skillBranches: branches }] }), 'utf8');
    const map = mapRecord(root);
    const view = await new PetDataService({ listMaps: () => [map], getByIds: () => new Map([[map.id, map]]) }).getMapData(map.id);
    for (const branch of view.pets[0]?.skillBranches ?? []) {
      expect(branch.configurationStatus).toBeUndefined();
      expect(branch.tooltipConflict).toBeUndefined();
      expect(branch.reviewReasons).toEqual([]);
      expect(branch.missingParameters).toEqual([]);
    }
  });
});
