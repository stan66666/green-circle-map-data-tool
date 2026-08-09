import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { runMigrations } from '@/database/migrations/migrate.js';
import { GrowthTowerRepository } from '@/modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '@/modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '../../repository/map-repository.js';
import { MapTowerCatalogSyncService } from '../map-tower-catalog-sync-service.js';

const mapHash = 'a'.repeat(64);

function profileDocument(hash = mapHash) {
  const stats = {
    type: '测试塔',
    level: '1',
    cost: '1500 金币',
    life: '80000',
    armor: '5',
    attack: '8 至 10',
    attackType: '普通',
    attackInterval: '1.2 秒',
    range: '700',
    description: '地图内说明',
  };
  return {
    schema_version: 4,
    map_sha256: hash,
    hero_towers: [
      {
        tower_id: 'h001', tower_name: '测试英雄', tower_type: '英雄塔',
        direct_only: false, direct_only_note: '', stats,
        skills: [{ skill_key: 'A001', name: '测试技能', descriptions: ['真实说明'] }],
      },
    ],
    growth_towers: [
      {
        tower_id: 'n001', tower_name: '测试成长塔', tower_type: '成长塔',
        direct_only: false, direct_only_note: '',
        stats: { ...stats, cost: '500 金币', attack: '50 至 50', attackInterval: '0.8 秒' },
        skills: [{ skill_key: 'A002', name: '成长技能', descriptions: ['真实说明'] }],
      },
    ],
  };
}

describe('地图塔档案同步到正式塔表', () => {
  let directory: string;
  let database: DatabaseSync;
  let maps: MapRepository;
  let heroes: HeroTowerRepository;
  let growth: GrowthTowerRepository;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'green-circle-tower-sync-'));
    database = new DatabaseSync(':memory:');
    runMigrations(database);
    maps = new MapRepository(database);
    heroes = new HeroTowerRepository(database);
    growth = new GrowthTowerRepository(database);
    maps.createNewSeries({
      seriesId: 'series-1', mapId: 'map-1', name: '测试地图', version: 'V8.7.4',
      filePath: 'C:\\maps\\test.w3x', repositoryFilePath: 'C:\\repo\\test.w3x',
      fileHash: mapHash, fileSize: 100, fileModifiedAt: '2026-07-18T00:00:00.000Z',
      dataDirectory: directory, notes: '', timestamp: '2026-07-18T01:00:00.000Z',
    });
    const artifactDirectory = path.join(directory, 'artifacts', 'player_profiles');
    await mkdir(artifactDirectory, { recursive: true });
    await writeFile(
      path.join(artifactDirectory, 'player_profiles.json'),
      JSON.stringify(profileDocument()),
      'utf8',
    );
  });

  afterEach(async () => {
    database.close();
    await rm(directory, { recursive: true, force: true });
  });

  function createService() {
    let id = 0;
    return new MapTowerCatalogSyncService({
      database,
      maps,
      heroes,
      growth,
      createId: () => `tower-${++id}`,
      now: () => '2026-07-18T02:00:00.000Z',
    });
  }

  it('保存两类塔的稳定身份、基础数值和完整技能数组', async () => {
    const result = await createService().run();

    expect(result).toMatchObject({
      mapsSynced: 1, heroInserted: 1, growthInserted: 1, failed: 0,
    });
    expect(heroes.list({ mapId: 'map-1' })[0]).toMatchObject({
      internalId: 'h001', heroName: '测试英雄', level: 1,
      attack: null, attackMin: 8, attackMax: 10,
      attackSpeed: null, attackInterval: 1.2, range: 700, cost: 1500,
      sourceFile: 'artifacts/player_profiles/player_profiles.json',
      needsManualReview: true,
    });
    expect(heroes.list({ mapId: 'map-1' })[0]?.skillData).toEqual({
      schemaVersion: 4,
      items: profileDocument().hero_towers[0]?.skills,
    });
    expect(growth.list({ mapId: 'map-1' })[0]).toMatchObject({
      internalId: 'n001', towerName: '测试成长塔', attack: 50,
      attackMin: 50, attackMax: 50, attackInterval: 0.8, cost: 500,
    });
  });

  it('重复运行按地图和内部 ID 防重，不重复写入塔记录', async () => {
    const service = createService();
    await service.run();
    const second = await service.run();

    expect(second).toMatchObject({ heroInserted: 0, growthInserted: 0, skipped: 2 });
    expect(heroes.list({ mapId: 'map-1' })).toHaveLength(1);
    expect(growth.list({ mapId: 'map-1' })).toHaveLength(1);
  });

  it('updates an existing hero when regenerated map data changes', async () => {
    const service = createService();
    await service.run();
    const document = profileDocument();
    document.hero_towers[0]!.stats.attackInterval = '0.95 秒';
    await writeFile(
      path.join(directory, 'artifacts', 'player_profiles', 'player_profiles.json'),
      JSON.stringify(document),
      'utf8',
    );

    const second = await service.run();

    expect(second).toMatchObject({
      heroInserted: 0,
      heroUpdated: 1,
      growthUpdated: 0,
      skipped: 1,
    });
    expect(heroes.list({ mapId: 'map-1' })).toHaveLength(1);
    expect(heroes.list({ mapId: 'map-1' })[0]?.attackInterval).toBe(0.95);
  });

  it('旧逻辑写入的分类塔保留在数据库但不再出现在成长塔查询', async () => {
    const base = {
      mapId: 'map-1', legacyId: null, level: 1, attack: 10, attackMin: 10,
      attackMax: 10, attackSpeed: null, attackInterval: 1, sourceFile: '旧解析工件',
      needsManualReview: false, range: 700, skillData: { items: [] }, cost: 100,
      tags: ['自动解析'], timestamp: '2026-07-18T01:30:00.000Z',
    };
    growth.create({
      ...base, id: 'old-growth', internalId: 'n001', identityKey: 'internal:n001',
      towerName: '测试成长塔', towerType: '成长塔',
    });
    growth.create({
      ...base, id: 'old-classified', internalId: 'n999', identityKey: 'internal:n999',
      towerName: '测试分类塔', towerType: '成长塔',
    });

    await createService().run();

    expect(growth.list({ mapId: 'map-1' }).map((tower) => tower.internalId)).toEqual(['n001']);
    const retained = database.prepare(
      'SELECT tags FROM growth_towers WHERE id = ?',
    ).get('old-classified') as { tags: string };
    expect(JSON.parse(retained.tags)).toContain('分类塔');
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 2 });
    expect(maps.getDashboardSummary().growthTowerCount).toBe(1);
  });

  it('地图档案出现新英雄塔和新成长塔时自动写入并可供页面查询', async () => {
    const document = profileDocument();
    document.hero_towers.push({
      ...document.hero_towers[0],
      tower_id: 'hNEW',
      tower_name: '新增英雄塔',
      skills: [{ skill_key: 'ANEW', name: '新增英雄技能', descriptions: ['地图内说明'] }],
    });
    document.growth_towers.push({
      ...document.growth_towers[0],
      tower_id: 'nNEW',
      tower_name: '新增成长塔',
      skills: [{ skill_key: 'GNEW', name: '新增成长技能', descriptions: ['地图内说明'] }],
    });
    await writeFile(
      path.join(directory, 'artifacts', 'player_profiles', 'player_profiles.json'),
      JSON.stringify(document),
      'utf8',
    );

    const result = await createService().run();

    expect(result).toMatchObject({ heroInserted: 2, growthInserted: 2, failed: 0 });
    expect(heroes.list({ mapId: 'map-1' }).map((tower) => tower.internalId)).toContain('hNEW');
    expect(growth.list({ mapId: 'map-1' }).map((tower) => tower.internalId)).toContain('nNEW');
  });

  it('地图哈希不一致时整张地图拒绝同步，不产生部分数据', async () => {
    await writeFile(
      path.join(directory, 'artifacts', 'player_profiles', 'player_profiles.json'),
      JSON.stringify(profileDocument('b'.repeat(64))),
      'utf8',
    );

    const result = await createService().run();

    expect(result).toMatchObject({ mapsSynced: 0, failed: 1 });
    expect(result.failures[0]?.reason).toContain('哈希');
    expect(heroes.list({ mapId: 'map-1' })).toEqual([]);
    expect(growth.list({ mapId: 'map-1' })).toEqual([]);
  });

  it('任一类塔写入失败时回滚同一地图已经写入的全部记录', async () => {
    const service = new MapTowerCatalogSyncService({
      database,
      maps,
      heroes,
      growth: {
        findByIdentity: (mapId, identityKey, scope) =>
          growth.findByIdentity(mapId, identityKey, scope),
        create: () => {
          throw new Error('模拟成长塔写入失败');
        },
        replaceFromArtifact: () => {
          throw new Error('unexpected artifact update');
        },
      },
      createId: () => 'rollback-tower',
      now: () => '2026-07-18T02:00:00.000Z',
    });

    const result = await service.run();

    expect(result).toMatchObject({ mapsSynced: 0, failed: 1 });
    expect(heroes.list({ mapId: 'map-1' })).toEqual([]);
    expect(growth.list({ mapId: 'map-1' })).toEqual([]);
  });
});
