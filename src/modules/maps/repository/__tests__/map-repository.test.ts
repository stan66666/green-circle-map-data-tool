import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { GrowthTowerRepository } from '@/modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '@/modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '../map-repository.js';

const firstMap = {
  seriesId: 'series-1',
  mapId: 'map-1',
  name: '绿色循环圈外传',
  version: '1.0',
  filePath: 'C:\\maps\\green-1.w3x',
  repositoryFilePath: 'C:\\app_data\\maps\\map-1\\source\\green-1.w3x',
  fileHash: 'hash-1',
  fileSize: 100,
  fileModifiedAt: '2026-07-02T06:46:50.000Z',
  dataDirectory: 'C:\\app_data\\maps\\map-1',
  notes: '',
  timestamp: '2026-07-11T10:00:00.000Z',
};

describe('地图仓库', () => {
  it('保存地图系列并能按哈希查回地图', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);

    repository.createNewSeries(firstMap);

    expect(repository.findByHash('hash-1')).toMatchObject({
      id: 'map-1',
      seriesId: 'series-1',
      name: '绿色循环圈外传',
      version: '1.0',
      repositoryFilePath: firstMap.repositoryFilePath,
    });
    database.close();
  });

  it('同一系列可以保存多个不同哈希的版本', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);

    repository.createVersion({
      ...firstMap,
      mapId: 'map-2',
      version: '1.1',
      filePath: 'C:\\maps\\green-2.w3x',
      repositoryFilePath: 'C:\\app_data\\maps\\map-2\\source\\green-2.w3x',
      fileHash: 'hash-2',
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
      dataDirectory: 'C:\\app_data\\maps\\map-2',
    });

    const maps = repository.listMaps();
    expect(maps).toHaveLength(2);
    expect(maps.map((map) => map.id)).toEqual(['map-2', 'map-1']);
    expect(maps.map((map) => map.fileModifiedAt)).toEqual([
      '2026-07-13T08:07:48.000Z',
      '2026-07-02T06:46:50.000Z',
    ]);
    expect(new Set(maps.map((map) => map.seriesId))).toEqual(new Set(['series-1']));
    database.close();
  });

  it('返回首页所需的真实计数', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);

    expect(repository.getDashboardSummary()).toMatchObject({
      mapCount: 1,
      growthTowerCount: 0,
      heroTowerCount: 0,
      battleRecordCount: 0,
    });
    database.close();
  });

  it('首页塔数量只统计修改时间最新的活动地图版本', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);
    repository.createVersion({
      ...firstMap,
      mapId: 'map-2',
      version: '1.1',
      fileHash: 'hash-2',
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
      dataDirectory: 'C:\\app_data\\maps\\map-2',
    });
    const common = {
      legacyId: null, level: 1, attack: 10, attackMin: 10, attackMax: 10,
      attackSpeed: null, attackInterval: 1, sourceFile: 'profile.json',
      needsManualReview: true, range: 700, skillData: {}, cost: 1000,
      tags: [], timestamp: '2026-07-14T00:00:00.000Z',
    };
    const growth = new GrowthTowerRepository(database);
    const heroes = new HeroTowerRepository(database);
    growth.create({ ...common, id: 'g-old', mapId: 'map-1', internalId: 'g001', identityKey: 'internal:g001', towerName: '旧成长塔', towerType: '成长塔' });
    growth.create({ ...common, id: 'g-new', mapId: 'map-2', internalId: 'g001', identityKey: 'internal:g001', towerName: '新成长塔', towerType: '成长塔' });
    heroes.create({ ...common, id: 'h-old', mapId: 'map-1', internalId: 'h001', identityKey: 'internal:h001', heroName: '旧英雄塔', heroType: '英雄塔' });
    heroes.create({ ...common, id: 'h-new-1', mapId: 'map-2', internalId: 'h001', identityKey: 'internal:h001', heroName: '新英雄塔一', heroType: '英雄塔' });
    heroes.create({ ...common, id: 'h-new-2', mapId: 'map-2', internalId: 'h002', identityKey: 'internal:h002', heroName: '新英雄塔二', heroType: '英雄塔' });

    expect(repository.getDashboardSummary()).toMatchObject({
      mapCount: 2,
      growthTowerCount: 1,
      heroTowerCount: 2,
    });
    database.close();
  });

  it('只更新地图展示版本号，不改变地图身份和文件信息', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);

    repository.updateVersion('map-1', 'V8.7.4');

    expect(repository.getById('map-1')).toMatchObject({
      id: 'map-1',
      version: 'V8.7.4',
      fileHash: 'hash-1',
      dataDirectory: firstMap.dataDirectory,
    });
    database.close();
  });

  it('默认隐藏已归档地图，显式范围和批量历史读取可以找到', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);
    database
      .prepare('UPDATE maps SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T02:00:00.000Z', 'map-1');

    expect(repository.findByHash('hash-1')).toBeNull();
    expect(repository.listMaps()).toEqual([]);
    expect(repository.findByHash('hash-1', 'withArchived')?.deletedAt).toBe(
      '2026-07-13T02:00:00.000Z',
    );
    expect(repository.listMaps('archivedOnly').map((map) => map.id)).toEqual([
      'map-1',
    ]);
    expect(repository.getByIds(['map-1'], 'withArchived').get('map-1')?.deletedAt).toBe(
      '2026-07-13T02:00:00.000Z',
    );
    expect(repository.getByIds([], 'withArchived')).toEqual(new Map());
    expect(repository.getDashboardSummary().mapCount).toBe(0);
    database.close();
  });

  it('移出和恢复地图只更新显示状态，不删除地图记录', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(firstMap);

    const archived = repository.archiveMap(
      'map-1',
      '2026-07-14T02:00:00.000Z',
    );

    expect(archived.deletedAt).toBe('2026-07-14T02:00:00.000Z');
    expect(repository.listMaps()).toEqual([]);
    expect(repository.listMaps('archivedOnly')).toHaveLength(1);
    expect(repository.findByHash('hash-1', 'withArchived')?.dataDirectory).toBe(
      firstMap.dataDirectory,
    );

    const restored = repository.restoreMap(
      'map-1',
      '2026-07-14T03:00:00.000Z',
    );

    expect(restored.deletedAt).toBeNull();
    expect(repository.listMaps()).toHaveLength(1);
    expect(repository.listMaps('archivedOnly')).toEqual([]);
    database.close();
  });
});
