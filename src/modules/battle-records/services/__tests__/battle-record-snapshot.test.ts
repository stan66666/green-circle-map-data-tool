import type {
  BattleRecord,
  BattleRecordGrowthTower,
  BattleRecordHeroTower,
} from '../../types/battle-record.js';
import { BattleRecordServiceError } from '../../types/battle-record-service-error.js';
import {
  createBattleRecordSnapshot,
  parseBattleRecordSnapshot,
} from '../battle-record-snapshot.js';

const record: BattleRecord = {
  id: 'battle-1',
  mapId: 'map-1',
  mapNameSnapshot: '地图一',
  mapVersionSnapshot: '1.0',
  mapFileHashSnapshot: 'hash-1',
  playedAt: '2026-07-13T01:00:00.000Z',
  playerCount: null,
  difficulty: 'unknown',
  durationSeconds: 0,
  result: 'unfinished',
  towerDataStatus: 'recorded',
  notes: '',
  createdAt: '2026-07-13T01:00:00.000Z',
  updatedAt: '2026-07-13T01:00:00.000Z',
  deletedAt: null,
};

const growthTower: BattleRecordGrowthTower = {
  id: 'growth-usage-1',
  battleRecordId: 'battle-1',
  growthTowerId: 'growth-1',
  towerNameSnapshot: '成长塔一',
  towerInternalIdSnapshot: 'g001',
  towerLegacyIdSnapshot: null,
  towerIdentityKeySnapshot: 'map-1:g001',
  towerTypeSnapshot: '成长塔',
  towerUpdatedAtSnapshot: '2026-07-12T00:00:00.000Z',
  finalLevel: 5,
  totalDamage: 0,
  kills: null,
  investment: 100,
  extraData: { source: 'manual' },
  createdAt: '2026-07-13T01:00:00.000Z',
  updatedAt: '2026-07-13T01:00:00.000Z',
};

const heroTower: BattleRecordHeroTower = {
  id: 'hero-usage-1',
  battleRecordId: 'battle-1',
  heroTowerId: 'hero-1',
  towerNameSnapshot: '英雄塔一',
  towerInternalIdSnapshot: 'h001',
  towerLegacyIdSnapshot: null,
  towerIdentityKeySnapshot: 'map-1:h001',
  towerTypeSnapshot: '英雄塔',
  towerUpdatedAtSnapshot: '2026-07-12T00:00:00.000Z',
  finalLevel: null,
  totalDamage: 200,
  kills: 3,
  investment: null,
  extraData: {},
  createdAt: '2026-07-13T01:00:00.000Z',
  updatedAt: '2026-07-13T01:00:00.000Z',
};

describe('battle record snapshot', () => {
  it('保存修改前的完整对局聚合，且不复制整份塔资料', () => {
    const snapshot = createBattleRecordSnapshot({
      snapshotType: 'battle_record_update',
      capturedAt: '2026-07-13T02:00:00.000Z',
      record,
      growthTowers: [growthTower],
      heroTowers: [heroTower],
    });

    expect(snapshot).toEqual({
      schemaVersion: 1,
      snapshotType: 'battle_record_update',
      capturedAt: '2026-07-13T02:00:00.000Z',
      battleRecord: record,
      growthTowers: [growthTower],
      heroTowers: [heroTower],
    });
    expect(JSON.stringify(snapshot)).not.toContain('skillData');
  });

  it('解析 schemaVersion 1 快照', () => {
    const snapshot = createBattleRecordSnapshot({
      snapshotType: 'battle_record_delete',
      capturedAt: '2026-07-13T02:00:00.000Z',
      record,
      growthTowers: [growthTower],
      heroTowers: [heroTower],
    });
    expect(parseBattleRecordSnapshot(snapshot)).toEqual(snapshot);
    expect(parseBattleRecordSnapshot(JSON.stringify(snapshot))).toEqual(snapshot);
  });

  it('拒绝未知快照版本和损坏内容', () => {
    for (const value of [{ schemaVersion: 2 }, '{bad json']) {
      expect(() => parseBattleRecordSnapshot(value)).toThrowError(
        expect.objectContaining<Partial<BattleRecordServiceError>>({
          code: 'VALIDATION_FAILED',
        }),
      );
    }
  });
});
