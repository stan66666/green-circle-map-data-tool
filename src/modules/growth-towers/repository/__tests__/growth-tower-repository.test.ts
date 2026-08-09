import { createTestDatabase, insertTestMap } from '@/test/database-fixture.js';
import { GrowthTowerRepository } from '../growth-tower-repository.js';

const towerInput = {
  id: 'growth-1',
  mapId: 'map-1',
  internalId: 'n041',
  legacyId: null,
  identityKey: 'internal:n041',
  towerName: '风行塔1级',
  towerType: 'growth',
  level: 1,
  attack: 90,
  attackMin: 80,
  attackMax: 100,
  attackSpeed: 1.2,
  attackInterval: 1.6,
  sourceFile: 'growth_towers/growth_towers.json',
  needsManualReview: true,
  range: 1000,
  skillData: { skills: [{ id: 'A05G' }] },
  cost: 1000,
  tags: ['远程'],
  timestamp: '2026-07-11T10:00:00.000Z',
};

describe('GrowthTowerRepository', () => {
  it('新增并按地图、搜索和费用排序读取成长塔', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new GrowthTowerRepository(database);

    repository.create(towerInput);
    repository.create({
      ...towerInput,
      id: 'growth-2',
      internalId: 'h02S',
      identityKey: 'internal:h02S',
      towerName: '剑圣塔1级',
      cost: 500,
    });

    const result = repository.list({
      mapId: 'map-1',
      search: '塔1级',
      sortBy: 'cost',
      sortDirection: 'desc',
    });
    expect(result.map((tower) => tower.id)).toEqual(['growth-1', 'growth-2']);
    expect(result[0]).toMatchObject({
      mapName: '绿色循环圈外传',
      mapVersion: '1.0',
      skillData: { skills: [{ id: 'A05G' }] },
      tags: ['远程'],
      attackMin: 80,
      attackMax: 100,
      attackInterval: 1.6,
      sourceFile: 'growth_towers/growth_towers.json',
      needsManualReview: true,
    });
    database.close();
  });

  it('同一身份键可以存在于不同地图版本但不能在同一地图重复', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    insertTestMap(database, 'map-2', 'series-1', '绿色循环圈外传', '1.1');
    const repository = new GrowthTowerRepository(database);
    repository.create(towerInput);

    expect(() => repository.create({ ...towerInput, id: 'duplicate' })).toThrow();
    expect(() =>
      repository.create({ ...towerInput, id: 'growth-map-2', mapId: 'map-2' }),
    ).not.toThrow();
    expect(repository.list({ mapId: 'map-1' })).toHaveLength(1);
    expect(repository.list({ mapId: 'map-2' })).toHaveLength(1);
    database.close();
  });

  it('更新和删除前在同一事务中保存历史快照', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new GrowthTowerRepository(database);
    repository.create(towerInput);

    const updated = repository.updateWithSnapshot(
      'growth-1',
      { ...towerInput, towerName: '风行塔2级', level: 2, timestamp: '2026-07-11T11:00:00.000Z' },
      'snapshot-update',
    );
    expect(updated.towerName).toBe('风行塔2级');

    repository.deleteWithSnapshot(
      'growth-1',
      'snapshot-delete',
      '2026-07-11T12:00:00.000Z',
    );
    expect(repository.getById('growth-1')).toBeNull();

    const snapshots = database
      .prepare(
        'SELECT id, snapshot_type AS snapshotType, snapshot_data AS snapshotData FROM data_snapshots ORDER BY created_at',
      )
      .all() as Array<{ id: string; snapshotType: string; snapshotData: string }>;
    expect(snapshots.map((snapshot) => snapshot.id)).toEqual([
      'snapshot-update',
      'snapshot-delete',
    ]);
    expect(JSON.parse(snapshots[0].snapshotData).towerName).toBe('风行塔1级');
    expect(JSON.parse(snapshots[0].snapshotData).attackMin).toBe(80);
    expect(JSON.parse(snapshots[0].snapshotData).attackInterval).toBe(1.6);
    expect(JSON.parse(snapshots[0].snapshotData).needsManualReview).toBe(true);
    expect(JSON.parse(snapshots[1].snapshotData).towerName).toBe('风行塔2级');
    database.close();
  });

  it('默认隐藏已删除塔，历史范围和批量读取保留归档地图关联', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new GrowthTowerRepository(database);
    repository.create(towerInput);
    database
      .prepare('UPDATE growth_towers SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T02:00:00.000Z', 'growth-1');
    database
      .prepare('UPDATE maps SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T02:00:00.000Z', 'map-1');

    expect(repository.getById('growth-1')).toBeNull();
    expect(repository.findByIdentity('map-1', 'internal:n041')).toBeNull();
    expect(repository.list()).toEqual([]);
    expect(repository.getById('growth-1', 'withDeleted')?.deletedAt).toBe(
      '2026-07-13T02:00:00.000Z',
    );
    expect(repository.list({ deletionScope: 'deletedOnly' })).toHaveLength(1);
    expect(repository.getByIds(['growth-1'], 'withDeleted').get('growth-1')).toMatchObject({
      mapName: '绿色循环圈外传',
      deletedAt: '2026-07-13T02:00:00.000Z',
    });
    expect(repository.getByIds([], 'withDeleted')).toEqual(new Map());
    database.close();
  });
});
