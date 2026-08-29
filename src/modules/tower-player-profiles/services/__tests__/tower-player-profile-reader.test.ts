import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { TowerPlayerProfileReader } from '../tower-player-profile-reader.js';

const mapHash = 'a'.repeat(64);

function documentFixture() {
  return {
    schema_version: 1,
    map_sha256: mapHash,
    hero_towers: [
      {
        tower_id: 'hero-a',
        tower_name: '月之女神',
        tower_type: '英雄塔',
        direct_only: false,
        direct_only_note: '',
        stats: {
          type: '英雄塔', level: '1', cost: '1500 金币', life: '80808', armor: '5',
          attack: '8 至 10', attackType: '普通', attackInterval: '1 秒', range: '700',
          description: '可随机获得天赋',
        },
        skills: [
          {
            name: '天赋[3]', related_names: ['精灵一击', '群体流星'],
            descriptions: ['攻击时触发天赋'], effect: '按游戏内说明执行', damage: '未找到',
            damage_type: '未找到', cooldown: '未找到', range: '未找到',
            probability: '未找到', trigger: '攻击时',
            detail_rows: [
              { key: 'family_talent', label: '家族召唤·加强天赋', value: '攻击力增加8000' },
            ],
          },
        ],
      },
    ],
    growth_towers: [],
  };
}

describe('TowerPlayerProfileReader', () => {
  it('按地图仓库记录读取该版本自己的解析档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-map-'));
    const artifactDirectory = path.join(directory, 'artifacts', 'player_profiles');
    await mkdir(artifactDirectory, { recursive: true });
    const currentDocument = documentFixture();
    currentDocument.schema_version = 2;
    await writeFile(
      path.join(artifactDirectory, 'player_profiles.json'),
      JSON.stringify(currentDocument),
      'utf8',
    );
    const reader = new TowerPlayerProfileReader({
      listMaps: () => [
        {
          fileHash: mapHash,
          dataDirectory: directory,
          deletedAt: null,
        },
      ],
    });

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神' });
  });

  it('读取当前生成器输出的第三版中文塔档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-v3-'));
    const filePath = path.join(directory, 'player_profiles.json');
    const currentDocument = documentFixture();
    currentDocument.schema_version = 3;
    await writeFile(filePath, JSON.stringify(currentDocument), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神' });
  });

  it('读取第四版成长塔逐等级技能资料', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-v4-'));
    const filePath = path.join(directory, 'player_profiles.json');
    const currentDocument = documentFixture();
    const growthProfile = currentDocument.hero_towers[0];
    if (!growthProfile) throw new Error('测试成长塔缺失');
    Object.assign(growthProfile.skills[0], {
      summary_lines: ['1级造成100点伤害'],
      levels: [
        {
          key: 'A001:1级', label: '1级', summary_lines: ['造成100点伤害'],
          descriptions: ['造成100点伤害'], effect: '按游戏内说明执行', damage: '造成100点伤害',
          damage_type: '普通伤害', cooldown: '1秒', range: '300', probability: '20%',
          trigger: '攻击时',
        },
      ],
      five_element_branches: [
        {
          element: '木',
          name: '强化五行',
          levels: [
            {
              key: 'A0E2:1级', label: '1级', summary_lines: ['造成300点普通伤害'],
              descriptions: ['攻击时造成300点普通伤害'], effect: '按游戏内说明执行',
              damage: '300点普通伤害', damage_type: '普通伤害', cooldown: '未找到',
              range: '未找到', probability: '12%', trigger: '攻击时',
            },
          ],
        },
      ],
    });
    await writeFile(filePath, JSON.stringify({
      ...currentDocument,
      schema_version: 4,
      hero_towers: [],
      growth_towers: [growthProfile],
    }), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'growth', towerId: 'hero-a' });

    expect(profile?.skills[0]?.summaryLines).toEqual(['1级造成100点伤害']);
    expect(profile?.skills[0]?.levels[0]).toMatchObject({
      key: 'A001:1级', label: '1级', damage: '造成100点伤害',
    });
    expect(profile?.skills[0]?.fiveElementBranches?.[0]).toMatchObject({
      element: '木', name: '强化五行',
    });
    expect(profile?.skills[0]?.fiveElementBranches?.[0]?.levels[0]?.damage).toBe('300点普通伤害');
  });

  it('当前全部地图中的英雄塔和成长塔中文档案都能逐条读取', async () => {
    const mapsDirectory = path.resolve('app_data', 'maps');
    const mapDirectories = await readdir(mapsDirectory);
    let profileCount = 0;

    for (const mapDirectory of mapDirectories) {
      const filePath = path.join(
        mapsDirectory,
        mapDirectory,
        'artifacts',
        'player_profiles',
        'player_profiles.json',
      );
      let raw: string;
      try {
        raw = await readFile(filePath, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      const document = JSON.parse(raw) as {
        map_sha256: string;
        hero_towers: Array<{ tower_id: string }>;
        growth_towers: Array<{ tower_id: string }>;
      };
      const reader = new TowerPlayerProfileReader(filePath);

      for (const [category, profiles] of [
        ['hero', document.hero_towers],
        ['growth', document.growth_towers],
      ] as const) {
        for (const storedProfile of profiles) {
          const profile = await reader.get({
            mapHash: document.map_sha256,
            category,
            towerId: storedProfile.tower_id,
          });
          expect(profile, `${mapDirectory}/${category}/${storedProfile.tower_id}`).not.toBeNull();
          profileCount += 1;
        }
      }
    }

    expect(profileCount).toBeGreaterThanOrEqual(351);
  }, 45_000);

  it('按地图哈希、分类和稳定身份读取档案，返回值不暴露稳定身份', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify(documentFixture()), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神', towerType: '英雄塔' });
    expect(profile?.skills[0]?.relatedNames).toEqual(['精灵一击', '群体流星']);
    expect(profile?.skills[0]?.detailRows).toEqual([
      { label: '家族召唤·加强天赋', value: '攻击力增加8000' },
    ]);
    expect(profile).not.toHaveProperty('towerId');
    expect(profile).not.toHaveProperty('sourceFile');
  });

  it('地图哈希不匹配时不串用当前档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify(documentFixture()), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    await expect(
      reader.get({ mapHash: 'b'.repeat(64), category: 'hero', towerId: 'hero-a' }),
    ).resolves.toBeNull();
  });

  it('损坏档案被明确拒绝', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify({ schema_version: 1 }), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    await expect(
      reader.get({ mapHash, category: 'hero', towerId: 'hero-a' }),
    ).rejects.toThrow('中文塔档案格式无效');
  });
});
