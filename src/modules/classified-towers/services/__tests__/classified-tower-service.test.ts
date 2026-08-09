import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import { ClassifiedTowerService } from '../classified-tower-service.js';

const hash = 'a'.repeat(64);

function mapRecord(dataDirectory: string): MapRecord {
  return {
    id: 'map-1',
    seriesId: 'series-1',
    name: '测试地图',
    version: 'V8.7.4',
    filePath: 'C:\\maps\\test.w3x',
    repositoryFilePath: 'C:\\data\\test.w3x',
    fileHash: hash,
    fileSize: 100,
    fileModifiedAt: '2026-07-22T10:00:00.000Z',
    dataDirectory,
    createdAt: '2026-07-22T10:00:00.000Z',
    updatedAt: '2026-07-22T10:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

function catalog() {
  const definitions = [
    ['original', '原始塔'],
    ['alternative', '另类塔'],
    ['aura', '光环塔'],
    ['divine', '神塔'],
    ['support', '辅助塔'],
  ];
  return {
    schemaVersion: 1,
    mapSha256: hash,
    sourceMode: 'verified_audit',
    categories: definitions.map(([id, label], index) => ({
      id,
      label,
      towerCount: index === 0 ? 1 : 0,
      towers: index === 0 ? [{
        key: '主分类:群攻塔',
        name: '群攻塔',
        subgroup: '主分类',
        bodyLevels: [{ level: '1级', attack: '130', attackType: '普通', attackInterval: '1.2', range: '900', cost: '800' }],
        skills: [{
          key: '群攻塔:成长攻击',
          name: '成长攻击',
          effect: '增加10%攻击力；增加20%攻击力；增加30%攻击力',
          levelOne: '',
          maximum: '',
          talents: '',
          damage: '',
          damageType: '',
          cooldown: '',
          range: '',
          probability: '',
          trigger: '',
          restrictions: '',
        }],
      }] : [],
      interactions: [],
    })),
  };
}

async function writeParsedProfiles(root: string): Promise<void> {
  const databaseRoot = path.join(root, 'artifacts', 'tower_database');
  const profileRoot = path.join(databaseRoot, 'classified_towers');
  await mkdir(profileRoot, { recursive: true });
  const entries = [
    ['n06I', '暗牧塔'],
    ['n03V', '魔法塔'],
    ['n00G', '精灵塔'],
    ['h08M', '荣誉光环'],
    ['n02S', '银行塔'],
    ['n0ZZ', '未来塔'],
  ] as const;
  await writeFile(path.join(databaseRoot, 'index.json'), JSON.stringify({
    map_sha256: hash,
    classified_towers: entries.map(([towerId, towerName]) => ({
      tower_id: towerId,
      tower_name: towerName,
      path: `classified_towers/${towerId}.json`,
    })),
  }), 'utf8');

  await writeFile(path.join(profileRoot, 'n06I.json'), JSON.stringify({
    tower: { stats: {}, actual_fields: {} },
    skills: [{
      name: '减速',
      summary_lines: [
        '减速()',
        '减慢目标单位60%的移动速度，持续6秒。直接扣除敌人当前最大生命的12%生命。（建造后需要释放8次技能才能造成伤害）',
      ],
      actual_data: {
        effect: '减速',
        cooldown: '一级 1秒',
        range: '一级 800',
        trigger: '主动施放',
      },
    }],
  }), 'utf8');
  await writeFile(path.join(profileRoot, 'n03V.json'), JSON.stringify({
    tower: {
      stats: {
        attack: '未找到',
        attackType: '穿刺',
        attackInterval: '0.8 秒',
        range: '800',
        cost: '10000 金币',
        description: '每秒增加0.7点魔法。可转移给成长塔。全场唯一',
      },
      actual_fields: {},
    },
    skills: [{
      name: '补充魔法',
      summary_lines: ['补充魔法()', '将魔法补充给成长塔。 [每次转移20点魔法]'],
      actual_data: {
        effect: '未找到',
        cooldown: '一级 1秒',
        range: '一级 600',
        trigger: '主动施放',
      },
    }],
  }), 'utf8');
  await writeFile(path.join(profileRoot, 'n00G.json'), JSON.stringify({
    tower: {
      stats: {
        attack: '30 至 30',
        attackType: '混乱',
        attackInterval: '0.8 秒',
        range: '1000',
        cost: '900 金币',
      },
      actual_fields: {
        'unit.form:n00I:name': '精灵塔MAX级',
        'unit.form:n00I:attack': '8000-8000',
        'unit.form:n00I:attack_type': '混乱',
        'unit.form:n00I:attack_interval': '0.5',
        'unit.form:n00I:attack_range': '1000',
        'unit.form:n00I:cost': '9500',
      },
    },
    skills: [{
      name: '召唤精灵',
      player_levels: [
        {
          label: '1级',
          summary_lines: ['召唤1个精灵；触碰敌人造成20点魔法伤害并纠缠200范围敌人0.6秒。冷却1.5秒'],
        },
        {
          label: '满级',
          summary_lines: ['召唤4个精灵；触碰敌人造成1000点魔法伤害并纠缠200范围敌人1.8秒。冷却3秒'],
        },
      ],
      summary_lines: [
        '满级：召唤4个精灵；触碰敌人造成1000点魔法伤害并纠缠200范围敌人1.8秒。冷却3秒',
        '满级：召唤4个精灵；触碰敌人造成1000点魔法伤害并纠缠200范围敌人1.8秒。冷却2.5秒',
      ],
      actual_data: { damage_type: '魔法伤害' },
    }, {
      name: '原始战速',
      player_levels: [
        {
          label: '1级',
          summary_lines: ['增加90%的攻击速度；不能与加速光环叠加。（下一等级增加100%攻击速度）'],
        },
        {
          label: '2级',
          summary_lines: ['增加100%的攻击速度；不能与加速光环叠加。（下一等级增加110%攻击速度）'],
        },
        {
          label: '7级',
          summary_lines: ['增加150%的攻击速度；不能与加速光环叠加。（最高等级）'],
        },
      ],
      summary_lines: [
        '满级：增加90%的攻击速度；不能与加速光环叠加。（下一等级增加100%攻击速度）',
        '满级：增加100%的攻击速度；不能与加速光环叠加。（下一等级增加110%攻击速度）',
        '满级：增加150%的攻击速度；不能与加速光环叠加。（最高等级）',
      ],
      actual_data: {},
    }],
  }), 'utf8');
  for (const [towerId] of entries.slice(3)) {
    await writeFile(path.join(profileRoot, `${towerId}.json`), JSON.stringify({
      tower: { stats: {}, actual_fields: {} },
      skills: [],
    }), 'utf8');
  }
}

describe('ClassifiedTowerService', () => {
  let root = '';

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('读取与地图哈希一致的五类审计目录并隐藏证据字段', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'classified-towers-'));
    const directory = path.join(root, 'artifacts', 'classified_towers');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'catalog.json'), JSON.stringify(catalog()), 'utf8');
    const map = mapRecord(root);
    const service = new ClassifiedTowerService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    expect(await service.listMaps()).toMatchObject([{ mapId: 'map-1', status: 'ready' }]);
    const result = await service.getMapData('map-1');

    expect(result.summary).toEqual({ primaryTowerCount: 1, displayTowerCount: 1, categoryCount: 5 });
    expect(result.categories[0]?.towers[0]?.bodyLevels[0]).toEqual({
      level: '1级', attack: '130', attackType: '普通', attackInterval: '1.2', range: '900', cost: '800',
    });
    expect(result.categories[0]?.towers[0]?.skills[0]?.effect).toBe('增加10%→30%攻击力');
    expect(JSON.stringify(result)).not.toContain('source_file');
    expect(JSON.stringify(result)).not.toContain('ability_id');
  });

  it('拒绝使用其他地图哈希的分类目录', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'classified-towers-'));
    const directory = path.join(root, 'artifacts', 'classified_towers');
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, 'catalog.json'),
      JSON.stringify({ ...catalog(), mapSha256: 'b'.repeat(64) }),
      'utf8',
    );
    const map = mapRecord(root);
    const service = new ClassifiedTowerService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    await expect(service.getMapData('map-1')).rejects.toMatchObject({
      code: 'CLASSIFIED_TOWER_DATA_INVALID',
    });
  });

  it('取消其他塔并把新增条目合并进五类，同时保留地图中的完整数值', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'classified-towers-'));
    const verifiedDirectory = path.join(root, 'artifacts', 'classified_towers');
    await mkdir(verifiedDirectory, { recursive: true });
    await writeFile(
      path.join(verifiedDirectory, 'catalog.json'),
      JSON.stringify(catalog()),
      'utf8',
    );
    await writeParsedProfiles(root);
    const map = mapRecord(root);
    const service = new ClassifiedTowerService({
      listMaps: () => [map],
      getByIds: () => new Map([[map.id, map]]),
    });

    const result = await service.getMapData('map-1');
    expect(result.categories.map((item) => item.id)).toEqual([
      'original',
      'alternative',
      'aura',
      'divine',
      'support',
      'unclassified',
    ]);
    expect(result.summary.categoryCount).toBe(6);

    const alternative = result.categories.find((item) => item.id === 'alternative');
    const aura = result.categories.find((item) => item.id === 'aura');
    const unclassified = result.categories.find((item) => item.id === 'unclassified');
    expect(alternative?.towers.map((item) => item.name)).toContain('精灵塔');
    expect(aura?.towers.map((item) => item.name)).toEqual(
      expect.arrayContaining(['荣誉光环', '银行塔', '魔法塔']),
    );
    expect(unclassified).toMatchObject({
      label: '待归类',
      towers: [
        expect.objectContaining({
          internalId: 'n0ZZ',
          name: '未来塔',
          subgroup: '自动发现',
        }),
      ],
    });

    const darkPriest = result.categories
      .find((item) => item.id === 'divine')
      ?.towers.find((item) => item.name === '暗牧塔');
    expect(darkPriest?.skills[0]).toMatchObject({
      damage: '第9次成功施放起，扣除目标当前生命的12%',
      trigger: '普通攻击时自动尝试施放',
      restrictions: '前8次成功施放不扣血；出售暗牧塔后计数归零',
    });

    const magic = aura?.towers.find((item) => item.name === '魔法塔');
    expect(magic?.skills.map((item) => item.name)).toEqual(['塔本体效果', '补充魔法']);
    expect(magic?.skills[0]?.effect).toContain('每秒增加0.7点魔法');
    expect(magic?.skills[1]).toMatchObject({
      effect: '每次向成长塔转移20点魔法。',
      cooldown: '1秒',
      range: '600',
    });

    const elf = alternative?.towers.find((item) => item.name === '精灵塔');
    expect(elf?.bodyLevels.at(-1)).toMatchObject({
      level: '满级',
      attack: '8000 至 8000',
      attackType: '混乱',
      attackInterval: '0.5',
      range: '1000',
      cost: '9500',
    });
    expect(elf?.skills[0]).toMatchObject({
      levelOne: expect.stringContaining('20点魔法伤害'),
      maximum: expect.stringContaining('冷却3秒（捷技2.5秒）'),
      damageType: '魔法伤害',
    });
    expect(elf?.skills[1]).toMatchObject({
      effect: '',
      levelOne: '增加90%的攻击速度；不能与加速光环叠加。（下一等级增加100%攻击速度）',
      maximum: '增加150%的攻击速度；不能与加速光环叠加。（最高等级）',
    });
    expect(elf?.skills[1]?.maximum).not.toContain('增加90%');
    expect(elf?.skills[1]?.maximum).not.toContain('增加100%');
  });
});
