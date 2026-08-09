import {
  createTestDatabase,
  insertVersion4TowerCatalog,
} from '@/test/database-fixture.js';
import type {
  BattleRecordCreateRow,
  BattleRecordGrowthTowerCreateRow,
  BattleRecordHeroTowerCreateRow,
} from '../../types/battle-record.js';
import { BattleRecordRepositoryError } from '../../types/battle-record-error.js';
import { BattleRecordGrowthTowerRepository } from '../battle-record-growth-tower-repository.js';
import { BattleRecordHeroTowerRepository } from '../battle-record-hero-tower-repository.js';
import { BattleRecordRepository } from '../battle-record-repository.js';

const timestamp = '2026-07-13T01:00:00.000Z';

const battle: BattleRecordCreateRow = {
  id: 'battle-1',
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

const growth: BattleRecordGrowthTowerCreateRow = {
  id: 'growth-detail-1',
  battleRecordId: 'battle-1',
  growthTowerId: 'growth-1',
  towerNameSnapshot: '剑圣塔1级',
  towerInternalIdSnapshot: 'shared-internal-id',
  towerLegacyIdSnapshot: 'growth-legacy-1',
  towerIdentityKeySnapshot: 'internal:shared-internal-id',
  towerTypeSnapshot: '成长塔',
  towerUpdatedAtSnapshot: timestamp,
  finalLevel: 1,
  totalDamage: 0,
  kills: 0,
  investment: null,
  extraData: {},
  createdAt: timestamp,
  updatedAt: timestamp,
};

const hero: BattleRecordHeroTowerCreateRow = {
  id: 'hero-detail-1',
  battleRecordId: 'battle-1',
  heroTowerId: 'hero-1',
  towerNameSnapshot: '水魔',
  towerInternalIdSnapshot: 'shared-internal-id',
  towerLegacyIdSnapshot: 'hero-legacy-1',
  towerIdentityKeySnapshot: 'internal:shared-internal-id',
  towerTypeSnapshot: '英雄塔',
  towerUpdatedAtSnapshot: timestamp,
  finalLevel: 1,
  totalDamage: null,
  kills: null,
  investment: 0,
  extraData: {},
  createdAt: timestamp,
  updatedAt: timestamp,
};

function setup() {
  const database = createTestDatabase();
  insertVersion4TowerCatalog(database);
  return {
    database,
    battles: new BattleRecordRepository(database),
    growthTowers: new BattleRecordGrowthTowerRepository(database),
    heroTowers: new BattleRecordHeroTowerRepository(database),
  };
}

describe('对局 Repository 共享事务与表隔离', () => {
  it('外部事务提交后三类数据同时存在且相同文本内部 ID 不冲突', () => {
    const { database, battles, growthTowers, heroTowers } = setup();

    battles.withTransaction((transaction) => {
      battles.create(battle, transaction);
      growthTowers.create(growth, transaction);
      heroTowers.create(hero, transaction);
    });

    expect(battles.getActiveById('battle-1')).not.toBeNull();
    expect(growthTowers.listByBattleRecordId('battle-1')).toHaveLength(1);
    expect(heroTowers.listByBattleRecordId('battle-1')).toHaveLength(1);
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers').get(),
    ).toEqual({ count: 1 });
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers').get(),
    ).toEqual({ count: 1 });
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });

  it('外部事务异常时主记录和两类明细全部回滚', () => {
    const { database, battles, growthTowers, heroTowers } = setup();

    expect(() =>
      battles.withTransaction((transaction) => {
        battles.create(battle, transaction);
        growthTowers.create(growth, transaction);
        heroTowers.create(hero, transaction);
        throw new Error('强制回滚');
      }),
    ).toThrow('强制回滚');

    expect(battles.getIncludingDeletedById('battle-1')).toBeNull();
    expect(growthTowers.listByBattleRecordId('battle-1')).toEqual([]);
    expect(heroTowers.listByBattleRecordId('battle-1')).toEqual([]);
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });

  it('外部事务中的批量明细中途失败会回滚之前的所有 Repository 写入', () => {
    const { database, battles, growthTowers, heroTowers } = setup();

    expect(() =>
      battles.withTransaction((transaction) => {
        battles.create(battle, transaction);
        heroTowers.create(hero, transaction);
        growthTowers.createMany(
          [growth, { ...growth, id: 'growth-detail-duplicate' }],
          transaction,
        );
      }),
    ).toThrowError(
      expect.objectContaining<Partial<BattleRecordRepositoryError>>({
        code: 'DUPLICATE_GROWTH_TOWER_DETAIL',
      }),
    );

    expect(battles.getIncludingDeletedById('battle-1')).toBeNull();
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers').get(),
    ).toEqual({ count: 0 });
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers').get(),
    ).toEqual({ count: 0 });
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });
});
