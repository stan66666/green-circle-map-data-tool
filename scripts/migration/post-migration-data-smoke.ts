import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { GrowthTowerRepository } from '../../src/modules/growth-towers/repository/growth-tower-repository.js';
import { GrowthTowerService } from '../../src/modules/growth-towers/services/growth-tower-service.js';
import { HeroTowerRepository } from '../../src/modules/hero-towers/repository/hero-tower-repository.js';
import { HeroTowerService } from '../../src/modules/hero-towers/services/hero-tower-service.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';

const projectRoot = process.cwd();
const database = new DatabaseSync(path.join(projectRoot, 'app_data', 'database', 'green-circle.db'), { readOnly: true, timeout: 5_000 });
try {
  const mapRepository = new MapRepository(database);
  const growthService = new GrowthTowerService({ repository: new GrowthTowerRepository(database), createId: () => 'read-only', now: () => new Date().toISOString() });
  const heroService = new HeroTowerService({ repository: new HeroTowerRepository(database), createId: () => 'read-only', now: () => new Date().toISOString() });
  const maps = mapRepository.listMaps();
  const map = maps[0];
  if (!map) throw new Error('未找到正式地图记录');
  const growth = growthService.list({ mapId: map.id });
  const hero = heroService.list({ mapId: map.id });
  const growthSearch = growthService.list({ mapId: map.id, search: '剑圣' });
  const heroSearch = heroService.list({ mapId: map.id, search: '地狱火' });
  const growthSorted = growthService.list({ mapId: map.id, sortBy: 'attackInterval', sortDirection: 'desc' });
  const heroSorted = heroService.list({ mapId: map.id, sortBy: 'name', sortDirection: 'asc' });
  const growthDetail = growth[0] ? growthService.get(growth[0].id) : null;
  const heroDetail = hero[0] ? heroService.get(hero[0].id) : null;
  const dashboard = mapRepository.getDashboardSummary();
  const report = {
    dashboard: { maps: dashboard.mapCount, growth: dashboard.growthTowerCount, hero: dashboard.heroTowerCount },
    map: { count: maps.length, id: map.id, name: map.name, version: map.version, hash: map.fileHash, path: map.filePath },
    growth: { count: growth.length, searchCount: growthSearch.length, searchIds: growthSearch.map((item) => item.internalId), sortedCount: growthSorted.length, detailOpened: Boolean(growthDetail), detailAttackMin: growthDetail?.attackMin, detailAttackMax: growthDetail?.attackMax, detailAttackInterval: growthDetail?.attackInterval, detailAttackSpeed: growthDetail?.attackSpeed },
    hero: { count: hero.length, searchCount: heroSearch.length, sortedCount: heroSorted.length, detailOpened: Boolean(heroDetail), bladeMasterDuplicates: hero.filter((item) => item.internalId === 'h02S').length, detailAttackMin: heroDetail?.attackMin, detailAttackMax: heroDetail?.attackMax, detailAttackInterval: heroDetail?.attackInterval, detailAttackSpeed: heroDetail?.attackSpeed },
  };
  if (report.dashboard.maps !== 1 || report.dashboard.growth !== 17 || report.dashboard.hero !== 34 || report.growth.count !== 17 || report.hero.count !== 34 || report.growth.searchIds[0] !== 'h02S' || report.hero.bladeMasterDuplicates !== 0 || !report.growth.detailOpened || !report.hero.detailOpened) {
    throw new Error(`迁移后数据烟雾验收失败：${JSON.stringify(report)}`);
  }
  const execution = JSON.parse(readFileSync(path.join(projectRoot, 'app_data', 'migration', 'executions', 'latest.json'), 'utf8')) as { outputDirectory: string };
  mkdirSync(execution.outputDirectory, { recursive: true });
  writeFileSync(path.join(execution.outputDirectory, 'desktop_data_smoke.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
} finally {
  database.close();
}
