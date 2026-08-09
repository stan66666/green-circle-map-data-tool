import { BattleRecordGrowthTowerRepository } from '../../repository/battle-record-growth-tower-repository.js';
import { BattleRecordHeroTowerRepository } from '../../repository/battle-record-hero-tower-repository.js';
import { BattleRecordRepository } from '../../repository/battle-record-repository.js';
import { GrowthTowerRepository } from '../../../growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '../../../hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '../../../maps/repository/map-repository.js';
import {
  createTestDatabase,
  insertTestMap,
  insertVersion4TowerCatalog,
} from '../../../../test/database-fixture.js';
import { BattleRecordService } from '../battle-record-service.js';

describe('BattleRecordService 创建选项', () => {
  it('只返回活动地图和指定地图下未删除的两类塔', () => {
    const database = createTestDatabase();
    insertVersion4TowerCatalog(database);
    insertTestMap(database, 'map-2', 'series-1', '已归档版本', '2.0');
    database.prepare("UPDATE maps SET deleted_at = '2026-07-14T00:00:00.000Z' WHERE id = 'map-2'").run();
    const service = new BattleRecordService({
      battleRecords: new BattleRecordRepository(database),
      growthUsages: new BattleRecordGrowthTowerRepository(database),
      heroUsages: new BattleRecordHeroTowerRepository(database),
      maps: new MapRepository(database),
      growthTowers: new GrowthTowerRepository(database),
      heroTowers: new HeroTowerRepository(database),
      createId: () => 'unused',
      now: () => '2026-07-14T00:00:00.000Z',
      log: vi.fn(),
    });

    expect(service.listActiveMapOptions()).toEqual([
      { id: 'map-1', name: '绿色循环圈外传', version: '1.0' },
    ]);
    expect(service.listActiveGrowthTowerOptions('map-1')).toEqual([
      expect.objectContaining({ id: 'growth-1', mapId: 'map-1', name: '剑圣塔1级' }),
    ]);
    expect(service.listActiveHeroTowerOptions('map-1')).toEqual([
      expect.objectContaining({ id: 'hero-1', mapId: 'map-1', name: '水魔' }),
    ]);

    database.prepare("UPDATE growth_towers SET deleted_at = '2026-07-14T00:00:00.000Z' WHERE id = 'growth-1'").run();
    database.prepare("UPDATE hero_towers SET deleted_at = '2026-07-14T00:00:00.000Z' WHERE id = 'hero-1'").run();
    expect(service.listActiveGrowthTowerOptions('map-1')).toEqual([]);
    expect(service.listActiveHeroTowerOptions('map-1')).toEqual([]);
    database.close();
  });
});
