import { createTestDatabase, insertTestMap } from '@/test/database-fixture.js';
import { HeroTowerRepository } from '../hero-tower-repository.js';

const towerInput = {
  id: 'hero-1',
  mapId: 'map-1',
  internalId: 'h08O',
  legacyId: null,
  identityKey: 'internal:h08O',
  heroName: '地狱火',
  heroType: 'hero',
  level: 1,
  attack: 9,
  attackMin: 8,
  attackMax: 10,
  attackSpeed: 1.1,
  attackInterval: 1.4,
  sourceFile: 'hero_towers/hero_towers.json',
  needsManualReview: true,
  range: 700,
  skillData: { skills: [{ id: 'A04B' }] },
  cost: 1500,
  tags: ['召唤'],
  timestamp: '2026-07-11T10:00:00.000Z',
};

describe('HeroTowerRepository', () => {
  it('新增并按地图、搜索和费用排序读取英雄塔', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new HeroTowerRepository(database);
    repository.create(towerInput);
    repository.create({
      ...towerInput,
      id: 'hero-2',
      internalId: 'h098',
      identityKey: 'internal:h098',
      heroName: '巨人',
      cost: 1800,
    });

    const result = repository.list({
      mapId: 'map-1',
      search: '',
      sortBy: 'cost',
      sortDirection: 'desc',
    });
    expect(result.map((tower) => tower.id)).toEqual(['hero-2', 'hero-1']);
    expect(result[1]).toMatchObject({
      mapVersion: '1.0',
      skillData: { skills: [{ id: 'A04B' }] },
      tags: ['召唤'],
      attackMin: 8,
      attackMax: 10,
      attackInterval: 1.4,
      sourceFile: 'hero_towers/hero_towers.json',
      needsManualReview: true,
    });
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toMatchObject({ count: 0 });
    database.close();
  });

  it('同一身份键仅在同一地图版本内唯一', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    insertTestMap(database, 'map-2', 'series-1', '绿色循环圈外传', '1.1');
    const repository = new HeroTowerRepository(database);
    repository.create(towerInput);
    expect(() => repository.create({ ...towerInput, id: 'duplicate' })).toThrow();
    expect(() => repository.create({ ...towerInput, id: 'hero-map-2', mapId: 'map-2' })).not.toThrow();
    database.close();
  });

  it('更新和删除前保存英雄塔快照', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new HeroTowerRepository(database);
    repository.create(towerInput);

    repository.updateWithSnapshot(
      'hero-1',
      { ...towerInput, heroName: '地狱火觉醒', timestamp: '2026-07-11T11:00:00.000Z' },
      'hero-snapshot-update',
    );
    repository.deleteWithSnapshot(
      'hero-1',
      'hero-snapshot-delete',
      '2026-07-11T12:00:00.000Z',
    );

    const snapshots = database
      .prepare('SELECT snapshot_type AS type, snapshot_data AS data FROM data_snapshots ORDER BY created_at')
      .all() as Array<{ type: string; data: string }>;
    expect(snapshots.map((snapshot) => snapshot.type)).toEqual([
      'hero_tower_update',
      'hero_tower_delete',
    ]);
    expect(JSON.parse(snapshots[0].data).heroName).toBe('地狱火');
    expect(JSON.parse(snapshots[0].data).attackMax).toBe(10);
    expect(JSON.parse(snapshots[0].data).attackInterval).toBe(1.4);
    expect(JSON.parse(snapshots[0].data).sourceFile).toBe('hero_towers/hero_towers.json');
    expect(JSON.parse(snapshots[1].data).heroName).toBe('地狱火觉醒');
    database.close();
  });

  it('默认隐藏已删除塔，历史范围和批量读取保留归档地图关联', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new HeroTowerRepository(database);
    repository.create(towerInput);
    database
      .prepare('UPDATE hero_towers SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T02:00:00.000Z', 'hero-1');
    database
      .prepare('UPDATE maps SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T02:00:00.000Z', 'map-1');

    expect(repository.getById('hero-1')).toBeNull();
    expect(repository.findByIdentity('map-1', 'internal:h08O')).toBeNull();
    expect(repository.list()).toEqual([]);
    expect(repository.getById('hero-1', 'withDeleted')?.deletedAt).toBe(
      '2026-07-13T02:00:00.000Z',
    );
    expect(repository.list({ deletionScope: 'deletedOnly' })).toHaveLength(1);
    expect(repository.getByIds(['hero-1'], 'withDeleted').get('hero-1')).toMatchObject({
      mapName: '绿色循环圈外传',
      deletedAt: '2026-07-13T02:00:00.000Z',
    });
    expect(repository.getByIds([], 'withDeleted')).toEqual(new Map());
    database.close();
  });
});
