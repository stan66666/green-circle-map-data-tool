import {
  createTestDatabase,
  insertVersion4TowerCatalog,
} from '@/test/database-fixture.js';
import type {
  BattleRecordCreateRow,
  BattleRecordGrowthTowerCreateRow,
} from '../../types/battle-record.js';
import { BattleRecordRepositoryError } from '../../types/battle-record-error.js';
import { BattleRecordGrowthTowerRepository } from '../battle-record-growth-tower-repository.js';
import { BattleRecordRepository } from '../battle-record-repository.js';

const timestamp = '2026-07-13T01:00:00.000Z';

function battleRow(id = 'battle-1'): BattleRecordCreateRow {
  return {
    id,
    mapId: 'map-1',
    mapNameSnapshot: '绿色循环圈外传',
    mapVersionSnapshot: '1.0',
    mapFileHashSnapshot: 'hash-map-1',
    playedAt: timestamp,
    playerCount: null,
    difficulty: 'unknown',
    durationSeconds: null,
    result: 'success',
    towerDataStatus: 'recorded',
    notes: '',
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  };
}

function growthDetail(
  overrides: Partial<BattleRecordGrowthTowerCreateRow> = {},
): BattleRecordGrowthTowerCreateRow {
  return {
    id: 'growth-detail-1',
    battleRecordId: 'battle-1',
    growthTowerId: 'growth-1',
    towerNameSnapshot: '剑圣塔1级',
    towerInternalIdSnapshot: 'shared-internal-id',
    towerLegacyIdSnapshot: 'growth-legacy-1',
    towerIdentityKeySnapshot: 'internal:shared-internal-id',
    towerTypeSnapshot: '成长塔',
    towerUpdatedAtSnapshot: timestamp,
    finalLevel: null,
    totalDamage: null,
    kills: null,
    investment: null,
    extraData: { source: 'test' },
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

function setup() {
  const database = createTestDatabase();
  insertVersion4TowerCatalog(database);
  const battleRepository = new BattleRecordRepository(database);
  battleRepository.create(battleRow());
  return {
    database,
    battleRepository,
    repository: new BattleRecordGrowthTowerRepository(database),
  };
}

describe('BattleRecordGrowthTowerRepository', () => {
  it('创建并查询成长塔明细，NULL 数值和 JSON 原样返回', () => {
    const { database, repository } = setup();

    const created = repository.create(growthDetail());

    expect(created).toMatchObject({
      finalLevel: null,
      totalDamage: null,
      kills: null,
      investment: null,
      extraData: { source: 'test' },
    });
    expect(repository.findByRecordAndTower('battle-1', 'growth-1')).toEqual(created);
    expect(repository.listByBattleRecordId('battle-1')).toEqual([created]);
    database.close();
  });

  it('明确输入的 0 不会转换成 NULL', () => {
    const { database, repository } = setup();

    const created = repository.create(
      growthDetail({ finalLevel: 1, totalDamage: 0, kills: 0, investment: 0 }),
    );

    expect(created).toMatchObject({ totalDamage: 0, kills: 0, investment: 0 });
    database.close();
  });

  it('批量创建并按多个对局 ID 一次读取，空数组返回空 Map', () => {
    const { database, battleRepository, repository } = setup();
    battleRepository.create(battleRow('battle-2'));

    repository.createMany([
      growthDetail(),
      growthDetail({
        id: 'growth-detail-2',
        battleRecordId: 'battle-2',
        totalDamage: 50,
      }),
    ]);

    const grouped = repository.listByRecordIds(['battle-1', 'battle-2']);
    expect(grouped.get('battle-1')).toHaveLength(1);
    expect(grouped.get('battle-2')?.[0]?.totalDamage).toBe(50);
    expect(repository.listByRecordIds([])).toEqual(new Map());
    database.close();
  });

  it('同局同成长塔重复时返回稳定错误且不自动合并', () => {
    const { database, repository } = setup();
    repository.create(growthDetail());

    expect(() =>
      repository.create(growthDetail({ id: 'growth-detail-duplicate' })),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'DUPLICATE_GROWTH_TOWER_DETAIL',
      }),
    );
    expect(repository.listByBattleRecordId('battle-1')).toHaveLength(1);
    database.close();
  });

  it('不存在的成长塔外键返回稳定错误', () => {
    const { database, repository } = setup();

    expect(() =>
      repository.create(growthDetail({ growthTowerId: 'missing-growth' })),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'FOREIGN_KEY_VIOLATION',
      }),
    );
    database.close();
  });

  it('删除一局全部成长塔明细并支持替换', () => {
    const { database, repository } = setup();
    repository.create(growthDetail());

    expect(repository.deleteByBattleRecordId('battle-1')).toBe(1);
    expect(repository.listByBattleRecordId('battle-1')).toEqual([]);

    repository.replaceForRecord('battle-1', [growthDetail({ id: 'replacement' })]);
    expect(repository.listByBattleRecordId('battle-1').map((item) => item.id)).toEqual([
      'replacement',
    ]);
    database.close();
  });

  it('历史引用范围明确区分活动、包含删除和仅删除对局', () => {
    const { database, battleRepository, repository } = setup();
    repository.create(growthDetail());

    expect(repository.hasTowerReference('growth-1')).toBe(true);
    battleRepository.softDelete('battle-1', timestamp, '2026-07-13T02:00:00.000Z');
    expect(repository.hasTowerReference('growth-1')).toBe(false);
    expect(repository.hasTowerReference('growth-1', 'withDeleted')).toBe(true);
    expect(repository.hasTowerReference('growth-1', 'deletedOnly')).toBe(true);
    database.close();
  });

  it('无外部事务时批量创建中途失败会回滚本批全部记录', () => {
    const { database, repository } = setup();

    expect(() =>
      repository.createMany([
        growthDetail(),
        growthDetail({ id: 'growth-detail-2' }),
      ]),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'DUPLICATE_GROWTH_TOWER_DETAIL',
      }),
    );
    expect(repository.listByBattleRecordId('battle-1')).toEqual([]);
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });
});
