import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { MapRepository } from '../../../maps/repository/map-repository.js';
import { ComparisonService } from '../comparison-service.js';

describe('真实地图总对比入口回归', () => {
  it('可以对比正式库中最近两张已解析地图', async () => {
    const database = new DatabaseSync(
      path.join(process.cwd(), 'app_data', 'database', 'green-circle.db'),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const maps = repository.listMaps('withArchived');
      expect(maps.length).toBeGreaterThanOrEqual(2);

      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: maps[1].id,
        currentMapId: maps[0].id,
      });

      expect(report.summary.total).toBeGreaterThan(0);
      expect(report.monsterSummary.comparable).toBeGreaterThan(0);
    } finally {
      database.close();
    }
  }, 15_000);

  it('正式入口会显示 V8.5.8 到 V8.6.5 的三种新增怪物', async () => {
    const database = new DatabaseSync(
      path.join(process.cwd(), 'app_data', 'database', 'green-circle.db'),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: '5c1106ee-7347-4d6e-9039-4995922bea10',
        currentMapId: 'd29d68a2-4248-4041-8c66-6a906e6b343f',
      });

      expect(report.monsterSummary).toMatchObject({
        baselineTotal: 204,
        currentTotal: 207,
        added: 3,
        removed: 0,
      });
      expect(new Set(
        report.monsters
          .filter((monster) => monster.status === 'added')
          .map((monster) => monster.monsterName),
      )).toEqual(new Set(['金色的骑士', '强盗领主', '地狱火']));
    } finally {
      database.close();
    }
  }, 15_000);
});
