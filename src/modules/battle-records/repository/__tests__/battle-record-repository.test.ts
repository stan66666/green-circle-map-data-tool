import {
  createTestDatabase,
  insertTestMap,
  insertVersion4TowerCatalog,
} from '@/test/database-fixture.js';
import type { BattleRecordCreateRow } from '../../types/battle-record.js';
import { BattleRecordRepositoryError } from '../../types/battle-record-error.js';
import { BattleRecordRepository } from '../battle-record-repository.js';

const timestamp = '2026-07-13T01:00:00.000Z';

function createRow(
  overrides: Partial<BattleRecordCreateRow> = {},
): BattleRecordCreateRow {
  return {
    id: 'battle-1',
    mapId: 'map-1',
    mapNameSnapshot: '绿色循环圈外传',
    mapVersionSnapshot: '1.0',
    mapFileHashSnapshot: 'hash-map-1',
    playedAt: timestamp,
    playerCount: null,
    difficulty: 'unknown',
    durationSeconds: 0,
    result: 'success',
    towerDataStatus: 'not_recorded',
    notes: '',
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    ...overrides,
  };
}

describe('BattleRecordRepository', () => {
  it('创建主记录并按 ID 查询活动记录，NULL 和 0 原样返回', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);

    const created = repository.create(createRow());

    expect(created).toMatchObject({
      id: 'battle-1',
      playerCount: null,
      durationSeconds: 0,
      deletedAt: null,
    });
    expect(repository.getActiveById('battle-1')).toEqual(created);
    expect(repository.getActiveById('missing')).toBeNull();
    database.close();
  });

  it('非法地图外键转换为稳定 Repository 错误', () => {
    const database = createTestDatabase();
    const repository = new BattleRecordRepository(database);

    expect(() => repository.create(createRow())).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'FOREIGN_KEY_VIOLATION',
        operation: 'battleRecord.create',
      }),
    );
    database.close();
  });

  it('列表支持已批准筛选、搜索和两类塔汇总', () => {
    const database = createTestDatabase();
    insertVersion4TowerCatalog(database);
    insertTestMap(database, 'map-2', 'series-1', '绿色循环圈外传', '2.0');
    const repository = new BattleRecordRepository(database);
    repository.create(createRow({ id: 'battle-a', difficulty: '普通' }));
    repository.create(
      createRow({
        id: 'battle-b',
        mapId: 'map-2',
        mapVersionSnapshot: '2.0',
        mapFileHashSnapshot: 'hash-map-2',
        playedAt: '2026-07-14T01:00:00.000Z',
        result: 'failure',
        difficulty: '困难',
        towerDataStatus: 'recorded',
        notes: '测试备注',
      }),
    );
    repository.create(
      createRow({
        id: 'battle-c',
        playedAt: '2026-07-15T01:00:00.000Z',
        result: 'unfinished',
      }),
    );
    database
      .prepare(`
        INSERT INTO battle_record_growth_towers (
          id, battle_record_id, growth_tower_id, tower_name_snapshot,
          tower_internal_id_snapshot, tower_legacy_id_snapshot,
          tower_identity_key_snapshot, tower_type_snapshot,
          tower_updated_at_snapshot, final_level, total_damage, kills,
          investment, extra_data, created_at, updated_at
        ) VALUES (
          'growth-detail', 'battle-b', 'growth-1', '剑圣塔1级',
          'shared-internal-id', 'growth-legacy-1', 'internal:shared-internal-id',
          '成长塔', ?, 1, 120, 3, 500, '{}', ?, ?
        )
      `)
      .run(timestamp, timestamp, timestamp);
    database
      .prepare(`
        INSERT INTO battle_record_hero_towers (
          id, battle_record_id, hero_tower_id, tower_name_snapshot,
          tower_internal_id_snapshot, tower_legacy_id_snapshot,
          tower_identity_key_snapshot, tower_type_snapshot,
          tower_updated_at_snapshot, final_level, total_damage, kills,
          investment, extra_data, created_at, updated_at
        ) VALUES (
          'hero-detail', 'battle-b', 'hero-1', '水魔',
          'shared-internal-id', 'hero-legacy-1', 'internal:shared-internal-id',
          '英雄塔', ?, 1, NULL, 2, 600, '{}', ?, ?
        )
      `)
      .run(timestamp, timestamp, timestamp);

    expect(repository.list({ mapId: 'map-2' }).items.map((item) => item.id)).toEqual([
      'battle-b',
    ]);
    expect(repository.list({ result: 'failure' }).items).toHaveLength(1);
    expect(repository.list({ towerDataStatus: 'recorded' }).items).toHaveLength(1);
    expect(repository.list({ difficulty: '困难' }).items).toHaveLength(1);
    expect(
      repository.list({
        dateFrom: '2026-07-14T00:00:00.000Z',
        dateTo: '2026-07-14T23:59:59.999Z',
      }).items,
    ).toHaveLength(1);
    expect(repository.list({ search: '测试备注' }).items).toHaveLength(1);
    expect(repository.list({ search: '剑圣塔' }).items).toHaveLength(1);
    expect(repository.list({ search: '水魔' }).items).toHaveLength(1);

    const summary = repository.list({ mapId: 'map-2' }).items[0];
    expect(summary).toMatchObject({
      growthTowerCount: 1,
      heroTowerCount: 1,
      growthKnownDamageTotal: 120,
      heroKnownDamageTotal: null,
      knownDamageTotal: 120,
    });
    database.close();
  });

  it('分页使用白名单排序和 ID 兜底，翻页不重复不遗漏', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);
    for (const id of ['battle-c', 'battle-a', 'battle-b']) {
      repository.create(createRow({ id }));
    }

    const first = repository.list({
      page: 1,
      pageSize: 2,
      sort: { field: 'playedAt', direction: 'desc' },
    });
    const second = repository.list({
      page: 2,
      pageSize: 2,
      sort: { field: 'playedAt', direction: 'desc' },
    });

    expect(first.items.map((item) => item.id)).toEqual(['battle-a', 'battle-b']);
    expect(second.items.map((item) => item.id)).toEqual(['battle-c']);
    expect(first).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    database.close();
  });

  it('更新保留未传字段，并区分显式 NULL、0 和乐观并发冲突', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);
    repository.create(createRow({ playerCount: 2, durationSeconds: 60 }));

    const updated = repository.update({
      id: 'battle-1',
      expectedUpdatedAt: timestamp,
      updatedAt: '2026-07-13T02:00:00.000Z',
      playerCount: null,
      durationSeconds: 0,
      notes: '更新后',
    });

    expect(updated).toMatchObject({
      playerCount: null,
      durationSeconds: 0,
      difficulty: 'unknown',
      notes: '更新后',
      createdAt: timestamp,
      updatedAt: '2026-07-13T02:00:00.000Z',
    });
    expect(() =>
      repository.update({
        id: 'battle-1',
        expectedUpdatedAt: timestamp,
        updatedAt: '2026-07-13T03:00:00.000Z',
        notes: '过期写入',
      }),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'CONCURRENT_UPDATE_CONFLICT',
      }),
    );
    expect(() =>
      repository.update({
        id: 'missing',
        expectedUpdatedAt: timestamp,
        updatedAt: '2026-07-13T03:00:00.000Z',
      }),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'RECORD_NOT_FOUND',
      }),
    );
    database.close();
  });

  it('软删除默认隐藏，显式范围可读取，重复删除返回稳定错误', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);
    repository.create(createRow());

    const deleted = repository.softDelete(
      'battle-1',
      timestamp,
      '2026-07-13T02:00:00.000Z',
    );

    expect(deleted.deletedAt).toBe('2026-07-13T02:00:00.000Z');
    expect(deleted.updatedAt).toBe('2026-07-13T02:00:00.000Z');
    expect(repository.getActiveById('battle-1')).toBeNull();
    expect(repository.getIncludingDeletedById('battle-1')).not.toBeNull();
    expect(repository.getDeletedById('battle-1')).not.toBeNull();
    expect(repository.list().items).toHaveLength(0);
    expect(repository.list({ deletionScope: 'withDeleted' }).items).toHaveLength(1);
    expect(repository.list({ deletionScope: 'deletedOnly' }).items).toHaveLength(1);
    expect(() =>
      repository.softDelete(
        'battle-1',
        '2026-07-13T02:00:00.000Z',
        '2026-07-13T03:00:00.000Z',
      ),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'ALREADY_DELETED',
      }),
    );
    expect(() =>
      repository.softDelete('missing', timestamp, '2026-07-13T03:00:00.000Z'),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'RECORD_NOT_FOUND',
      }),
    );
    database.close();
  });

  it('软删除数据库约束失败时转换为稳定错误', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);
    repository.create(createRow());

    expect(() => repository.softDelete('battle-1', timestamp, '   ')).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'CONSTRAINT_VIOLATION',
        operation: 'battleRecord.softDelete',
      }),
    );
    expect(repository.getActiveById('battle-1')).not.toBeNull();
    database.close();
  });

  it('低层快照方法保存并解析完整聚合快照', () => {
    const database = createTestDatabase();
    insertTestMap(database);
    const repository = new BattleRecordRepository(database);
    const record = repository.create(createRow());
    const snapshot = {
      schemaVersion: 1 as const,
      snapshotType: 'battle_record_update' as const,
      capturedAt: '2026-07-13T02:00:00.000Z',
      battleRecord: record,
      growthTowers: [],
      heroTowers: [],
    };

    repository.insertSnapshot(
      'snapshot-1',
      record.mapId,
      record.id,
      snapshot.snapshotType,
      snapshot,
      snapshot.capturedAt,
    );

    expect(repository.getSnapshot('snapshot-1')).toEqual(snapshot);
    expect(repository.listSnapshots('battle-1')).toEqual([snapshot]);
    expect(repository.getSnapshot('missing')).toBeNull();
    database.close();
  });
});
