import type { DatabaseSync } from 'node:sqlite';

import {
  createTestDatabase,
  insertTestMap,
  insertVersion4TowerCatalog,
} from '@/test/database-fixture.js';
import { GrowthTowerRepository } from '@/modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '@/modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '@/modules/maps/repository/map-repository.js';
import { BattleRecordGrowthTowerRepository } from '../../repository/battle-record-growth-tower-repository.js';
import { BattleRecordHeroTowerRepository } from '../../repository/battle-record-hero-tower-repository.js';
import { BattleRecordRepository } from '../../repository/battle-record-repository.js';
import type { BattleRecordCreateInput } from '../../types/battle-record.js';
import { BattleRecordServiceError } from '../../types/battle-record-service-error.js';
import type { BattleRecordServiceErrorCode } from '../../types/battle-record-service-error.js';
import {
  BattleRecordService,
  type BattleRecordServiceLogEntry,
} from '../battle-record-service.js';

interface Harness {
  database: DatabaseSync;
  service: BattleRecordService;
  battleRecords: BattleRecordRepository;
  growthUsages: BattleRecordGrowthTowerRepository;
  heroUsages: BattleRecordHeroTowerRepository;
  maps: MapRepository;
  growthTowers: GrowthTowerRepository;
  heroTowers: HeroTowerRepository;
  setNow(value: string): void;
  logs: BattleRecordServiceLogEntry[];
}

function createHarness(): Harness {
  const database = createTestDatabase();
  insertVersion4TowerCatalog(database);
  const battleRecords = new BattleRecordRepository(database);
  const growthUsages = new BattleRecordGrowthTowerRepository(database);
  const heroUsages = new BattleRecordHeroTowerRepository(database);
  let currentTime = '2026-07-13T01:00:00.000Z';
  let nextId = 0;
  const logs: BattleRecordServiceLogEntry[] = [];
  const maps = new MapRepository(database);
  const growthTowers = new GrowthTowerRepository(database);
  const heroTowers = new HeroTowerRepository(database);
  const service = new BattleRecordService({
    battleRecords,
    growthUsages,
    heroUsages,
    maps,
    growthTowers,
    heroTowers,
    createId: () => `generated-${++nextId}`,
    now: () => currentTime,
    log: (entry) => logs.push(entry),
  });
  return {
    database,
    service,
    battleRecords,
    growthUsages,
    heroUsages,
    maps,
    growthTowers,
    heroTowers,
    setNow(value) {
      currentTime = value;
    },
    logs,
  };
}

function insertSecondMapCatalog(harness: Harness): void {
  insertTestMap(harness.database, 'map-2', 'series-1', '地图二', '2.0');
  const timestamp = '2026-07-12T00:00:00.000Z';
  harness.growthTowers.create({
    id: 'growth-2',
    mapId: 'map-2',
    internalId: 'g002',
    legacyId: null,
    identityKey: 'internal:g002',
    towerName: '成长塔二',
    towerType: '成长塔',
    level: 1,
    attack: null,
    attackMin: 10,
    attackMax: 20,
    attackSpeed: null,
    attackInterval: 1,
    sourceFile: 'test.json',
    needsManualReview: false,
    range: 500,
    skillData: {},
    cost: 100,
    tags: [],
    timestamp,
  });
  harness.heroTowers.create({
    id: 'hero-2',
    mapId: 'map-2',
    internalId: 'h002',
    legacyId: null,
    identityKey: 'internal:h002',
    heroName: '英雄塔二',
    heroType: '英雄塔',
    level: 1,
    attack: null,
    attackMin: 30,
    attackMax: 40,
    attackSpeed: null,
    attackInterval: 1,
    sourceFile: 'test.json',
    needsManualReview: false,
    range: 500,
    skillData: {},
    cost: 100,
    tags: [],
    timestamp,
  });
}

function createInput(
  overrides: Partial<BattleRecordCreateInput> = {},
): BattleRecordCreateInput {
  return {
    mapId: 'map-1',
    playedAt: '2026-07-13T00:30:00.000Z',
    playerCount: null,
    difficulty: '  unknown  ',
    durationSeconds: 0,
    result: 'success',
    towerDataStatus: 'recorded',
    notes: '首局',
    growthTowers: [
      {
        growthTowerId: 'growth-1',
        finalLevel: 5,
        totalDamage: 0,
        kills: null,
        investment: 1000,
        extraData: { remark: '成长塔记录' },
      },
    ],
    heroTowers: [
      {
        heroTowerId: 'hero-1',
        finalLevel: null,
        totalDamage: 200,
        kills: 3,
        investment: null,
        extraData: {},
      },
    ],
    ...overrides,
  };
}

function expectCode(
  operation: () => unknown,
  code: BattleRecordServiceErrorCode,
): void {
  expect(operation).toThrowError(
    expect.objectContaining<Partial<BattleRecordServiceError>>({ code }),
  );
}

describe('BattleRecordService create/list/detail', () => {
  it('区分 not_recorded 与 recorded 零明细，两者都不伪造塔数据', () => {
    const harness = createHarness();
    const notRecorded = harness.service.createBattleRecord(
      createInput({
        towerDataStatus: 'not_recorded',
        growthTowers: [],
        heroTowers: [],
      }),
    );
    const recordedEmpty = harness.service.createBattleRecord(
      createInput({ growthTowers: [], heroTowers: [] }),
    );
    expect(notRecorded.record.towerDataStatus).toBe('not_recorded');
    expect(recordedEmpty.record.towerDataStatus).toBe('recorded');
    expect(notRecorded.growthTowers).toEqual([]);
    expect(recordedEmpty.heroTowers).toEqual([]);
    harness.database.close();
  });

  it('创建后从数据库读回的可空数值严格保留 NULL 和明确的 0', () => {
    const harness = createHarness();
    const detail = harness.service.createBattleRecord(
      createInput({
        playerCount: null,
        durationSeconds: 0,
        growthTowers: [{
          growthTowerId: 'growth-1',
          finalLevel: null,
          totalDamage: 0,
          kills: 0,
          investment: null,
          extraData: {},
        }],
        heroTowers: [],
      }),
    );
    expect(detail.record.playerCount).toBeNull();
    expect(detail.record.durationSeconds).toBe(0);
    expect(detail.growthTowers[0]).toMatchObject({
      finalLevel: null,
      totalDamage: 0,
      kills: 0,
      investment: null,
    });
    harness.database.close();
  });

  it('在单一事务中创建主记录和两类明细，并由真实资料生成快照字段', () => {
    const harness = createHarness();
    const detail = harness.service.createBattleRecord(createInput());

    expect(detail.record).toMatchObject({
      id: 'generated-1',
      mapId: 'map-1',
      mapVersionSnapshot: '1.0',
      mapFileHashSnapshot: 'hash-map-1',
      difficulty: 'unknown',
      playerCount: null,
      durationSeconds: 0,
    });
    expect(detail.growthTowers[0]).toMatchObject({
      id: 'generated-2',
      growthTowerId: 'growth-1',
      towerInternalIdSnapshot: 'shared-internal-id',
      towerLegacyIdSnapshot: 'growth-legacy-1',
      towerIdentityKeySnapshot: 'internal:shared-internal-id',
      finalLevel: 5,
      totalDamage: 0,
    });
    expect(detail.heroTowers[0]).toMatchObject({
      id: 'generated-3',
      heroTowerId: 'hero-1',
      towerInternalIdSnapshot: 'shared-internal-id',
      towerLegacyIdSnapshot: 'hero-legacy-1',
      totalDamage: 200,
    });
    expect(detail.currentMapStatus).toBe('active');
    expect(detail.currentGrowthTowerStatuses).toEqual({ 'growth-1': 'active' });
    expect(detail.currentHeroTowerStatuses).toEqual({ 'hero-1': 'active' });
    expect(harness.battleRecords.listSnapshots(detail.record.id)).toEqual([]);
    harness.database.close();
  });

  it('忽略调用者额外伪造的地图和塔快照字段', () => {
    const harness = createHarness();
    const input = createInput() as BattleRecordCreateInput & {
      mapNameSnapshot: string;
    };
    input.mapNameSnapshot = '伪造地图';
    Object.assign(input.growthTowers[0], {
      towerNameSnapshot: '伪造成长塔',
      towerIdentityKeySnapshot: 'fake',
    });
    const detail = harness.service.createBattleRecord(input);
    expect(detail.record.mapNameSnapshot).not.toBe('伪造地图');
    expect(detail.growthTowers[0].towerNameSnapshot).not.toBe('伪造成长塔');
    expect(detail.growthTowers[0].towerIdentityKeySnapshot).toBe('internal:shared-internal-id');
    harness.database.close();
  });

  it('拒绝不存在、已归档地图和已删除的塔', () => {
    const missing = createHarness();
    expectCode(
      () => missing.service.createBattleRecord(createInput({ mapId: 'missing' })),
      'MAP_NOT_FOUND',
    );
    missing.database.close();

    const archived = createHarness();
    archived.database
      .prepare('UPDATE maps SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T00:00:00.000Z', 'map-1');
    expectCode(
      () => archived.service.createBattleRecord(createInput()),
      'MAP_ARCHIVED',
    );
    archived.database.close();

    const deletedTower = createHarness();
    deletedTower.database
      .prepare('UPDATE growth_towers SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T00:00:00.000Z', 'growth-1');
    expectCode(
      () => deletedTower.service.createBattleRecord(createInput()),
      'GROWTH_TOWER_DELETED',
    );
    deletedTower.database.close();
  });

  it('分别拒绝不存在的成长塔、不存在和已删除的英雄塔', () => {
    const missingGrowth = createHarness();
    expectCode(
      () => missingGrowth.service.createBattleRecord(createInput({ growthTowers: [{ ...createInput().growthTowers[0], growthTowerId: 'missing' }] })),
      'GROWTH_TOWER_NOT_FOUND',
    );
    missingGrowth.database.close();

    const missingHero = createHarness();
    expectCode(
      () => missingHero.service.createBattleRecord(createInput({ heroTowers: [{ ...createInput().heroTowers[0], heroTowerId: 'missing' }] })),
      'HERO_TOWER_NOT_FOUND',
    );
    missingHero.database.close();

    const deletedHero = createHarness();
    deletedHero.database
      .prepare('UPDATE hero_towers SET deleted_at = ? WHERE id = ?')
      .run('2026-07-13T00:00:00.000Z', 'hero-1');
    expectCode(
      () => deletedHero.service.createBattleRecord(createInput()),
      'HERO_TOWER_DELETED',
    );
    deletedHero.database.close();
  });

  it('Service 对两类重复塔分别返回稳定错误', () => {
    const growth = createHarness();
    const growthItem = createInput().growthTowers[0];
    expectCode(
      () => growth.service.createBattleRecord(createInput({ growthTowers: [growthItem, { ...growthItem }] })),
      'DUPLICATE_GROWTH_TOWER',
    );
    growth.database.close();

    const hero = createHarness();
    const heroItem = createInput().heroTowers[0];
    expectCode(
      () => hero.service.createBattleRecord(createInput({ heroTowers: [heroItem, { ...heroItem }] })),
      'DUPLICATE_HERO_TOWER',
    );
    hero.database.close();
  });

  it('拒绝引用其他地图版本的成长塔和英雄塔', () => {
    const harness = createHarness();
    insertTestMap(harness.database, 'map-2', 'series-1', '地图二', '2.0');
    expectCode(
      () =>
        harness.service.createBattleRecord(
          createInput({ mapId: 'map-2', heroTowers: [] }),
        ),
      'GROWTH_TOWER_MAP_MISMATCH',
    );
    expectCode(
      () =>
        harness.service.createBattleRecord(
          createInput({ mapId: 'map-2', growthTowers: [] }),
        ),
      'HERO_TOWER_MAP_MISMATCH',
    );
    harness.database.close();
  });

  it('英雄明细写入失败时回滚主记录和已写成长塔明细', () => {
    const harness = createHarness();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expectCode(
      () =>
        harness.service.createBattleRecord(
          createInput({
            heroTowers: [
              {
                heroTowerId: 'hero-1',
                finalLevel: null,
                totalDamage: null,
                kills: null,
                investment: null,
                extraData: circular,
              },
            ],
          }),
        ),
      'TRANSACTION_FAILED',
    );
    expect(harness.database.prepare('SELECT COUNT(*) AS count FROM battle_records').get()).toEqual({ count: 0 });
    expect(harness.database.prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers').get()).toEqual({ count: 0 });
    expect(harness.database.prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers').get()).toEqual({ count: 0 });
    expect(harness.logs.at(-1)).toMatchObject({ code: 'TRANSACTION_FAILED' });
    expect(JSON.stringify(harness.logs)).not.toContain('skillData');
    harness.database.close();
  });

  it('详情保留历史名称，同时批量返回当前已归档和已删除状态', () => {
    const harness = createHarness();
    const created = harness.service.createBattleRecord(createInput());
    const oldGrowthName = created.growthTowers[0].towerNameSnapshot;
    const oldHeroName = created.heroTowers[0].towerNameSnapshot;
    harness.database.prepare("UPDATE maps SET name = '新地图名', deleted_at = ? WHERE id = 'map-1'").run('2026-07-13T02:00:00.000Z');
    harness.database.prepare("UPDATE growth_towers SET tower_name = '新成长塔名', deleted_at = ? WHERE id = 'growth-1'").run('2026-07-13T02:00:00.000Z');
    harness.database.prepare("UPDATE hero_towers SET hero_name = '新英雄塔名', deleted_at = ? WHERE id = 'hero-1'").run('2026-07-13T02:00:00.000Z');

    const detail = harness.service.getBattleRecordDetail(created.record.id);
    expect(detail.growthTowers[0].towerNameSnapshot).toBe(oldGrowthName);
    expect(detail.heroTowers[0].towerNameSnapshot).toBe(oldHeroName);
    expect(detail.currentMap).toMatchObject({ name: '新地图名' });
    expect(detail.currentMapStatus).toBe('archived');
    expect(detail.currentGrowthTowers['growth-1']).toMatchObject({ towerName: '新成长塔名' });
    expect(detail.currentGrowthTowerStatuses['growth-1']).toBe('deleted');
    expect(detail.currentHeroTowers['hero-1']).toMatchObject({ heroName: '新英雄塔名' });
    expect(detail.currentHeroTowerStatuses['hero-1']).toBe('deleted');
    harness.database.close();
  });

  it('聚合详情对地图和两类塔各执行一次批量读取，不逐塔查询', () => {
    const harness = createHarness();
    const created = harness.service.createBattleRecord(createInput());
    const mapBatch = vi.spyOn(harness.maps, 'getByIds');
    const growthBatch = vi.spyOn(harness.growthTowers, 'getByIds');
    const heroBatch = vi.spyOn(harness.heroTowers, 'getByIds');
    harness.service.getBattleRecordDetail(created.record.id);
    expect(mapBatch).toHaveBeenCalledTimes(1);
    expect(growthBatch).toHaveBeenCalledTimes(1);
    expect(heroBatch).toHaveBeenCalledTimes(1);
    harness.database.close();
  });

  it('读取不存在的对局返回稳定错误，不泄露 Repository 错误', () => {
    const harness = createHarness();
    expectCode(
      () => harness.service.getBattleRecordDetail('missing'),
      'BATTLE_RECORD_NOT_FOUND',
    );
    harness.database.close();
  });

  it('列表经过校验并保持默认只返回活动记录', () => {
    const harness = createHarness();
    const first = harness.service.createBattleRecord(createInput({ notes: '可搜索文本' }));
    harness.setNow('2026-07-13T02:00:00.000Z');
    harness.service.createBattleRecord(
      createInput({
        playedAt: '2026-07-14T00:00:00.000Z',
        result: 'unfinished',
        notes: '第二局',
      }),
    );
    harness.battleRecords.softDelete(first.record.id, first.record.updatedAt, '2026-07-13T03:00:00.000Z');

    expect(harness.service.listBattleRecords({ search: '第二局' }).total).toBe(1);
    expect(harness.service.listBattleRecords({}).total).toBe(1);
    expect(harness.service.listBattleRecords({ deletionScope: 'withDeleted' }).total).toBe(2);
    expectCode(() => harness.service.listBattleRecords({ page: 0 }), 'VALIDATION_FAILED');
    harness.database.close();
  });
});

describe('BattleRecordService update/delete/references', () => {
  it('编辑时区分不存在记录和已软删除记录', () => {
    const missing = createHarness();
    expectCode(
      () => missing.service.updateBattleRecord({ id: 'missing', expectedUpdatedAt: 'none' }),
      'BATTLE_RECORD_NOT_FOUND',
    );
    missing.database.close();

    const deleted = createHarness();
    const before = deleted.service.createBattleRecord(createInput());
    deleted.battleRecords.softDelete(before.record.id, before.record.updatedAt, '2026-07-13T01:30:00.000Z');
    expectCode(
      () => deleted.service.updateBattleRecord({ id: before.record.id, expectedUpdatedAt: '2026-07-13T01:30:00.000Z' }),
      'BATTLE_RECORD_ALREADY_DELETED',
    );
    deleted.database.close();
  });

  it('普通编辑保存完整旧聚合快照，未提交的塔数组保持不变', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.setNow('2026-07-13T02:00:00.000Z');

    const updated = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      notes: '修改后',
      playerCount: 2,
      durationSeconds: null,
    });

    expect(updated.record).toMatchObject({
      notes: '修改后',
      playerCount: 2,
      durationSeconds: null,
      updatedAt: '2026-07-13T02:00:00.000Z',
    });
    expect(updated.growthTowers.map((usage) => usage.id)).toEqual(
      before.growthTowers.map((usage) => usage.id),
    );
    expect(updated.heroTowers.map((usage) => usage.id)).toEqual(
      before.heroTowers.map((usage) => usage.id),
    );
    const snapshots = harness.service.listBattleRecordSnapshots(before.record.id);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      schemaVersion: 1,
      snapshotType: 'battle_record_update',
      capturedAt: '2026-07-13T02:00:00.000Z',
      battleRecord: before.record,
      growthTowers: before.growthTowers,
      heroTowers: before.heroTowers,
    });
    harness.database.close();
  });

  it('塔后来软删除时，普通字段编辑保留原身份快照且不把它当成新增塔校验', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.database.prepare("UPDATE growth_towers SET deleted_at = '2026-07-13T01:30:00.000Z' WHERE id = 'growth-1'").run();
    harness.database.prepare("UPDATE hero_towers SET deleted_at = '2026-07-13T01:30:00.000Z' WHERE id = 'hero-1'").run();
    harness.setNow('2026-07-13T02:00:00.000Z');
    const updated = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      notes: '仅修改备注',
    });
    expect(updated.record.notes).toBe('仅修改备注');
    expect(updated.growthTowers).toEqual(before.growthTowers);
    expect(updated.heroTowers).toEqual(before.heroTowers);
    expect(updated.currentGrowthTowerStatuses['growth-1']).toBe('deleted');
    expect(updated.currentHeroTowerStatuses['hero-1']).toBe('deleted');
    harness.database.close();
  });

  it('地图元数据后来改名时，普通编辑仍保留原地图身份快照', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.database.prepare("UPDATE maps SET name = '后来改名的地图' WHERE id = 'map-1'").run();
    harness.setNow('2026-07-13T02:00:00.000Z');
    const updated = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      notes: '只改备注',
    });
    expect(updated.record.mapNameSnapshot).toBe(before.record.mapNameSnapshot);
    expect(updated.record.mapVersionSnapshot).toBe(before.record.mapVersionSnapshot);
    expect(updated.record.mapFileHashSnapshot).toBe(before.record.mapFileHashSnapshot);
    expect(updated.currentMap?.name).toBe('后来改名的地图');
    harness.database.close();
  });

  it('显式替换两类明细，并在改为 not_recorded 时清空旧明细', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.setNow('2026-07-13T02:00:00.000Z');
    const replaced = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      growthTowers: [{ ...createInput().growthTowers[0], totalDamage: 999 }],
      heroTowers: [],
    });
    expect(replaced.growthTowers).toHaveLength(1);
    expect(replaced.growthTowers[0].totalDamage).toBe(999);
    expect(replaced.heroTowers).toEqual([]);

    harness.setNow('2026-07-13T03:00:00.000Z');
    const cleared = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: replaced.record.updatedAt,
      towerDataStatus: 'not_recorded',
      growthTowers: [],
      heroTowers: [],
    });
    expect(cleared.record.towerDataStatus).toBe('not_recorded');
    expect(cleared.growthTowers).toEqual([]);
    expect(cleared.heroTowers).toEqual([]);
    harness.database.close();
  });

  it('改为 not_recorded 时如仍提交塔明细则拒绝而非静默丢弃', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    expectCode(
      () => harness.service.updateBattleRecord({
        id: before.record.id,
        expectedUpdatedAt: before.record.updatedAt,
        towerDataStatus: 'not_recorded',
        growthTowers: createInput().growthTowers,
        heroTowers: [],
      }),
      'TOWER_DETAILS_NOT_ALLOWED_WHEN_NOT_RECORDED',
    );
    expect(harness.service.getBattleRecordDetail(before.record.id)).toEqual(before);
    harness.database.close();
  });

  it('归档地图上的历史对局可以读取，但普通编辑被拒绝', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.database.prepare("UPDATE maps SET deleted_at = '2026-07-13T01:30:00.000Z' WHERE id = 'map-1'").run();
    expect(harness.service.getBattleRecordDetail(before.record.id).currentMapStatus).toBe('archived');
    expectCode(
      () => harness.service.updateBattleRecord({
        id: before.record.id,
        expectedUpdatedAt: before.record.updatedAt,
        notes: '不应更新',
      }),
      'MAP_ARCHIVED',
    );
    harness.database.close();
  });

  it('更换地图必须确认，确认后默认清空旧塔并更新地图快照', () => {
    const harness = createHarness();
    insertTestMap(harness.database, 'map-2', 'series-1', '地图二', '2.0');
    const before = harness.service.createBattleRecord(createInput());
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          mapId: 'map-2',
        }),
      'MAP_CHANGE_CONFIRMATION_REQUIRED',
    );

    harness.setNow('2026-07-13T02:00:00.000Z');
    const changed = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      mapId: 'map-2',
      changeMapConfirmed: true,
    });
    expect(changed.record).toMatchObject({
      mapId: 'map-2',
      mapNameSnapshot: '地图二',
      mapVersionSnapshot: '2.0',
      mapFileHashSnapshot: 'hash-map-2',
    });
    expect(changed.growthTowers).toEqual([]);
    expect(changed.heroTowers).toEqual([]);
    expect(harness.service.listBattleRecordSnapshots(before.record.id)[0].snapshotType).toBe('battle_record_map_change');
    harness.database.close();
  });

  it('确认换图后可写入新地图的两类塔，并重新生成身份快照', () => {
    const harness = createHarness();
    insertSecondMapCatalog(harness);
    const before = harness.service.createBattleRecord(createInput());
    harness.setNow('2026-07-13T02:00:00.000Z');
    const changed = harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      mapId: 'map-2',
      changeMapConfirmed: true,
      growthTowers: [{
        growthTowerId: 'growth-2',
        finalLevel: 2,
        totalDamage: 10,
        kills: 0,
        investment: null,
        extraData: {},
      }],
      heroTowers: [{
        heroTowerId: 'hero-2',
        finalLevel: 1,
        totalDamage: null,
        kills: null,
        investment: 0,
        extraData: {},
      }],
    });
    expect(changed.growthTowers).toHaveLength(1);
    expect(changed.growthTowers[0]).toMatchObject({
      growthTowerId: 'growth-2',
      towerNameSnapshot: '成长塔二',
      towerIdentityKeySnapshot: 'internal:g002',
    });
    expect(changed.heroTowers[0]).toMatchObject({
      heroTowerId: 'hero-2',
      towerNameSnapshot: '英雄塔二',
      towerIdentityKeySnapshot: 'internal:h002',
    });
    harness.database.close();
  });

  it('更换地图时拒绝旧地图塔，原记录和旧明细保持不变', () => {
    const harness = createHarness();
    insertTestMap(harness.database, 'map-2', 'series-1', '地图二', '2.0');
    const before = harness.service.createBattleRecord(createInput());
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          mapId: 'map-2',
          confirmMapChange: true,
          growthTowers: createInput().growthTowers,
        }),
      'GROWTH_TOWER_MAP_MISMATCH',
    );
    expect(harness.service.getBattleRecordDetail(before.record.id)).toEqual(before);
    expect(harness.service.listBattleRecordSnapshots(before.record.id)).toEqual([]);
    harness.database.close();
  });

  it('更新明细中途失败时，快照、主记录和两类明细全部回滚', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    harness.setNow('2026-07-13T02:00:00.000Z');
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          notes: '不应保存',
          growthTowers: [{ ...createInput().growthTowers[0], totalDamage: 999 }],
          heroTowers: [{ ...createInput().heroTowers[0], extraData: circular }],
        }),
      'TRANSACTION_FAILED',
    );
    expect(harness.service.getBattleRecordDetail(before.record.id)).toEqual(before);
    expect(harness.service.listBattleRecordSnapshots(before.record.id)).toEqual([]);
    harness.database.close();
  });

  it('换图中途写入失败时恢复旧地图快照、旧塔和旧更新时间', () => {
    const harness = createHarness();
    insertSecondMapCatalog(harness);
    const before = harness.service.createBattleRecord(createInput());
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    harness.setNow('2026-07-13T02:00:00.000Z');
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          mapId: 'map-2',
          changeMapConfirmed: true,
          growthTowers: [{
            growthTowerId: 'growth-2', finalLevel: null, totalDamage: null,
            kills: null, investment: null, extraData: {},
          }],
          heroTowers: [{
            heroTowerId: 'hero-2', finalLevel: null, totalDamage: null,
            kills: null, investment: null, extraData: circular,
          }],
        }),
      'TRANSACTION_FAILED',
    );
    expect(harness.service.getBattleRecordDetail(before.record.id)).toEqual(before);
    expect(harness.service.listBattleRecordSnapshots(before.record.id)).toEqual([]);
    harness.database.close();
  });

  it('快照写入失败时编辑完整回滚并返回专用错误', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.database.prepare(`
      INSERT INTO data_snapshots (id, map_id, snapshot_type, target_id, snapshot_data, created_at)
      VALUES ('generated-4', 'map-1', 'battle_record_update', 'occupied', '{}', '2026-07-13T01:30:00.000Z')
    `).run();
    harness.setNow('2026-07-13T02:00:00.000Z');
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          notes: '不应保存',
        }),
      'SNAPSHOT_CREATION_FAILED',
    );
    expect(harness.service.getBattleRecordDetail(before.record.id)).toEqual(before);
    harness.database.close();
  });

  it('可按快照 ID 读取 schemaVersion 1 的完整历史聚合', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.setNow('2026-07-13T02:00:00.000Z');
    harness.service.updateBattleRecord({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      notes: '更新',
    });
    const row = harness.database.prepare(
      'SELECT id FROM data_snapshots WHERE target_id = ?',
    ).get(before.record.id) as { id: string };
    expect(harness.service.getBattleRecordSnapshot(row.id)).toMatchObject({
      schemaVersion: 1,
      battleRecord: before.record,
      growthTowers: before.growthTowers,
      heroTowers: before.heroTowers,
    });
    expect(harness.service.getBattleRecordSnapshot('missing')).toBeNull();
    harness.database.close();
  });

  it('Service 拒绝数据库中未知 schemaVersion 的快照', () => {
    const harness = createHarness();
    harness.database.prepare(`
      INSERT INTO data_snapshots (id, map_id, snapshot_type, target_id, snapshot_data, created_at)
      VALUES ('future-snapshot', 'map-1', 'battle_record_update', 'future', '{"schemaVersion":2}', '2026-07-13T01:30:00.000Z')
    `).run();
    expectCode(
      () => harness.service.getBattleRecordSnapshot('future-snapshot'),
      'VALIDATION_FAILED',
    );
    harness.database.close();
  });

  it('乐观并发冲突时不写快照、不覆盖较新数据', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.battleRecords.update({
      id: before.record.id,
      expectedUpdatedAt: before.record.updatedAt,
      updatedAt: '2026-07-13T01:30:00.000Z',
      notes: '其他操作已更新',
    });
    expectCode(
      () =>
        harness.service.updateBattleRecord({
          id: before.record.id,
          expectedUpdatedAt: before.record.updatedAt,
          notes: '过期修改',
        }),
      'CONCURRENT_UPDATE_CONFLICT',
    );
    expect(harness.battleRecords.getActiveById(before.record.id)?.notes).toBe('其他操作已更新');
    expect(harness.service.listBattleRecordSnapshots(before.record.id)).toEqual([]);
    harness.database.close();
  });

  it('软删除前保存完整快照、保留明细，默认隐藏且历史模式可读', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.setNow('2026-07-13T02:00:00.000Z');
    const deleted = harness.service.softDeleteBattleRecord(
      before.record.id,
      before.record.updatedAt,
      true,
    );
    expect(deleted.record.deletedAt).toBe('2026-07-13T02:00:00.000Z');
    expect(deleted.growthTowers).toHaveLength(1);
    expect(deleted.heroTowers).toHaveLength(1);
    expect(harness.service.listBattleRecords({}).total).toBe(0);
    expect(harness.service.getBattleRecordDetail(before.record.id, 'withDeleted').record.deletedAt).not.toBeNull();
    expect(harness.service.listBattleRecordSnapshots(before.record.id)[0]).toMatchObject({
      snapshotType: 'battle_record_delete',
      battleRecord: before.record,
      growthTowers: before.growthTowers,
      heroTowers: before.heroTowers,
    });
    expectCode(
      () => harness.service.softDeleteBattleRecord(before.record.id, deleted.record.updatedAt, true),
      'BATTLE_RECORD_ALREADY_DELETED',
    );
    harness.database.close();
  });

  it('软删除要求确认，并区分不存在记录和并发冲突', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    expectCode(
      () => harness.service.softDeleteBattleRecord(before.record.id, before.record.updatedAt, false),
      'VALIDATION_FAILED',
    );
    expectCode(
      () => harness.service.softDeleteBattleRecord('missing', before.record.updatedAt, true),
      'BATTLE_RECORD_NOT_FOUND',
    );
    expectCode(
      () => harness.service.softDeleteBattleRecord(before.record.id, 'stale', true),
      'CONCURRENT_UPDATE_CONFLICT',
    );
    expect(harness.service.listBattleRecordSnapshots(before.record.id)).toEqual([]);
    expect(harness.battleRecords.getActiveById(before.record.id)).not.toBeNull();
    harness.database.close();
  });

  it('删除快照失败时不执行软删除', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    harness.database.prepare(`
      INSERT INTO data_snapshots (id, map_id, snapshot_type, target_id, snapshot_data, created_at)
      VALUES ('generated-4', 'map-1', 'battle_record_update', 'occupied', '{}', '2026-07-13T01:30:00.000Z')
    `).run();
    harness.setNow('2026-07-13T02:00:00.000Z');
    expectCode(
      () => harness.service.softDeleteBattleRecord(before.record.id, before.record.updatedAt, true),
      'SNAPSHOT_CREATION_FAILED',
    );
    expect(harness.battleRecords.getActiveById(before.record.id)).not.toBeNull();
    harness.database.close();
  });

  it('活动和历史软删除对局都计入地图及两类塔引用保护', () => {
    const harness = createHarness();
    const before = harness.service.createBattleRecord(createInput());
    expect(harness.service.hasMapReference('map-1', 'active')).toBe(true);
    expect(harness.service.hasGrowthTowerReference('growth-1', 'active')).toBe(true);
    expect(harness.service.hasHeroTowerReference('hero-1', 'active')).toBe(true);
    expect(harness.service.hasMapReference('missing')).toBe(false);
    expect(harness.service.hasGrowthTowerReference('missing')).toBe(false);
    expect(harness.service.hasHeroTowerReference('missing')).toBe(false);

    harness.setNow('2026-07-13T02:00:00.000Z');
    harness.service.softDeleteBattleRecord(before.record.id, before.record.updatedAt, true);
    expect(harness.service.hasMapReference('map-1', 'active')).toBe(false);
    expect(harness.service.hasMapReference('map-1', 'withDeleted')).toBe(true);
    expect(harness.service.hasGrowthTowerReference('growth-1', 'active')).toBe(false);
    expect(harness.service.hasGrowthTowerReference('growth-1', 'withDeleted')).toBe(true);
    expect(harness.service.hasHeroTowerReference('hero-1', 'active')).toBe(false);
    expect(harness.service.hasHeroTowerReference('hero-1', 'withDeleted')).toBe(true);
    harness.database.close();
  });

  it('引用查询异常也只向上返回稳定 Service 错误', () => {
    const harness = createHarness();
    vi.spyOn(harness.growthUsages, 'hasTowerReference').mockImplementation(() => {
      throw new Error('raw database detail');
    });
    expectCode(
      () => harness.service.hasGrowthTowerReference('growth-1'),
      'TRANSACTION_FAILED',
    );
    expect(harness.logs.at(-1)).toMatchObject({
      operation: 'hasGrowthTowerReference',
      code: 'TRANSACTION_FAILED',
    });
    harness.database.close();
  });
});
