import type { DatabaseSync } from 'node:sqlite';

import type {
  BattleRecord,
  BattleRecordCreateRow,
  BattleRecordFilters,
  BattleRecordGrowthTowerCreateRow,
  BattleRecordHeroTowerCreateRow,
  BattleRecordResult,
  PaginatedResult,
  RepositoryTransactionContext,
  TowerDataStatus,
} from '../battle-record.js';

describe('对局记录类型契约', () => {
  it('严格区分枚举、NULL 和明确的 0', () => {
    const result: BattleRecordResult = 'unfinished';
    const towerDataStatus: TowerDataStatus = 'recorded';
    const record: BattleRecord = {
      id: 'battle-1',
      mapId: 'map-1',
      mapNameSnapshot: '绿色循环圈外传',
      mapVersionSnapshot: '1.0',
      mapFileHashSnapshot: 'hash-map-1',
      playedAt: '2026-07-13T00:00:00.000Z',
      playerCount: null,
      difficulty: 'unknown',
      durationSeconds: 0,
      result,
      towerDataStatus,
      notes: '',
      createdAt: '2026-07-13T00:00:00.000Z',
      updatedAt: '2026-07-13T00:00:00.000Z',
      deletedAt: null,
    };
    const page: PaginatedResult<BattleRecord> = {
      items: [record],
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    };

    expect(page.items[0]?.playerCount).toBeNull();
    expect(page.items[0]?.durationSeconds).toBe(0);
  });

  it('持久化输入、筛选和事务上下文使用明确类型', () => {
    const createRow = {
      id: 'battle-1',
      mapId: 'map-1',
      mapNameSnapshot: '绿色循环圈外传',
      mapVersionSnapshot: '1.0',
      mapFileHashSnapshot: 'hash-map-1',
      playedAt: '2026-07-13T00:00:00.000Z',
      playerCount: null,
      difficulty: 'unknown',
      durationSeconds: null,
      result: 'success',
      towerDataStatus: 'not_recorded',
      notes: '',
      createdAt: '2026-07-13T00:00:00.000Z',
      updatedAt: '2026-07-13T00:00:00.000Z',
      deletedAt: null,
    } satisfies BattleRecordCreateRow;
    const detailBase = {
      battleRecordId: createRow.id,
      towerNameSnapshot: '塔',
      towerInternalIdSnapshot: null,
      towerLegacyIdSnapshot: null,
      towerIdentityKeySnapshot: 'internal:h001',
      towerTypeSnapshot: 'tower',
      towerUpdatedAtSnapshot: createRow.updatedAt,
      finalLevel: null,
      totalDamage: 0,
      kills: null,
      investment: 0,
      extraData: {},
      createdAt: createRow.createdAt,
      updatedAt: createRow.updatedAt,
    };
    const growth = {
      ...detailBase,
      id: 'growth-detail-1',
      growthTowerId: 'growth-1',
    } satisfies BattleRecordGrowthTowerCreateRow;
    const hero = {
      ...detailBase,
      id: 'hero-detail-1',
      heroTowerId: 'hero-1',
    } satisfies BattleRecordHeroTowerCreateRow;
    const filters: BattleRecordFilters = {
      page: 1,
      pageSize: 20,
      result: 'success',
      deletionScope: 'active',
      sort: { field: 'playedAt', direction: 'desc' },
    };
    const transaction = {
      database: {} as DatabaseSync,
    } satisfies RepositoryTransactionContext;

    expect(growth.totalDamage).toBe(0);
    expect(hero.kills).toBeNull();
    expect(filters.sort?.field).toBe('playedAt');
    expect(transaction.database).toBeDefined();
  });
});
