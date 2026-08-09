import { createTestDatabase, insertVersion4TowerCatalog } from '../../../test/database-fixture.js';
import { GrowthTowerRepository } from '../../../modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '../../../modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '../../../modules/maps/repository/map-repository.js';
import { BattleRecordGrowthTowerRepository } from '../../../modules/battle-records/repository/battle-record-growth-tower-repository.js';
import { BattleRecordHeroTowerRepository } from '../../../modules/battle-records/repository/battle-record-hero-tower-repository.js';
import { BattleRecordRepository } from '../../../modules/battle-records/repository/battle-record-repository.js';
import { BattleRecordService } from '../../../modules/battle-records/services/battle-record-service.js';
import { battleRecordsClient } from '../../../modules/battle-records/services/battle-records-client.js';
import { createDesktopApi } from '../../preload-api.js';
import type { IpcInvoke } from '../../../shared/types/desktop-api.js';
import { registerBattleRecordIpc } from '../battle-records-ipc.js';

describe('新增对局完整通信链', () => {
  it('经 renderer、preload、IPC 和 Service 写入临时数据库的两类独立明细', async () => {
    const database = createTestDatabase();
    insertVersion4TowerCatalog(database);
    let id = 0;
    const service = new BattleRecordService({
      battleRecords: new BattleRecordRepository(database),
      growthUsages: new BattleRecordGrowthTowerRepository(database),
      heroUsages: new BattleRecordHeroTowerRepository(database),
      maps: new MapRepository(database),
      growthTowers: new GrowthTowerRepository(database),
      heroTowers: new HeroTowerRepository(database),
      createId: () => `integration-${++id}`,
      now: () => '2026-07-14T01:00:00.000Z',
      log: vi.fn(),
    });
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    registerBattleRecordIpc({
      ipc: {
        removeHandler: (channel) => handlers.delete(channel),
        handle: (channel, handler) => handlers.set(channel, handler),
      },
      service,
      log: vi.fn(),
    });
    const invoke: IpcInvoke = async (channel, ...args) => {
      const handler = handlers.get(channel);
      if (!handler) throw new Error(`missing handler: ${channel}`);
      return handler({}, ...args);
    };
    window.desktopApi = createDesktopApi(invoke);

    const result = await battleRecordsClient.create({
      mapId: 'map-1',
      playedAt: '2026-07-14T00:30:00.000Z',
      difficulty: 'unknown',
      result: 'success',
      playerCount: null,
      durationSeconds: 0,
      notes: '',
      towerDataStatus: 'recorded',
      growthTowers: [{
        growthTowerId: 'growth-1',
        finalLevel: 1,
        totalDamage: 0,
        kills: null,
        investment: 0,
        extraData: {},
      }],
      heroTowers: [{
        heroTowerId: 'hero-1',
        finalLevel: null,
        totalDamage: null,
        kills: 0,
        investment: null,
        extraData: {},
      }],
    });

    expect(result).toEqual({ id: 'integration-1' });
    expect(database.prepare('SELECT COUNT(*) AS count FROM battle_records').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers').get()).toEqual({ count: 1 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM data_snapshots WHERE snapshot_type LIKE 'battle_record_%'").get()).toEqual({ count: 0 });
    database.close();
  });
});
