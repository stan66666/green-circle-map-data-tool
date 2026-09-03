import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import parserConfig from '../../../../../config/map-parser.json' with { type: 'json' };

import { MapRepository } from '../../../maps/repository/map-repository.js';
import { ComparisonService } from '../comparison-service.js';

describe('真实地图总对比入口回归', () => {
  it('正式库地图列表保留全部可选版本且不执行全量对比读取', async () => {
    const database = new DatabaseSync(
      path.join(process.cwd(), 'app_data', 'database', 'green-circle.db'),
      { readOnly: true },
    );
    try {
      const repository = new MapRepository(database);
      const service = new ComparisonService({
        repository,
        expectedParserVersion: parserConfig.parserVersion,
        expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      });
      const validate = vi.spyOn(service, 'assertMapReadyForComparison');
      const expected = repository.listMaps('withArchived')
        .filter((map) => map.dataRole !== 'bundled_history');
      const options = await service.listComparableMaps();
      expect(expected.length).toBeGreaterThanOrEqual(2);
      expect(new Set(options.map((map) => map.mapId))).toEqual(new Set(expected.map((map) => map.id)));
      expect(options.every((map) => map.status === 'ready' || map.status === 'needs_review')).toBe(true);
      expect(validate).not.toHaveBeenCalled();
    } finally {
      database.close();
    }
  });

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

  it('V8.7.9 到 V8.8.1 的公共事实补漏结果完整且区分推断数据', async () => {
    const database = new DatabaseSync(
      path.join(process.cwd(), 'app_data', 'database', 'green-circle.db'),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: '5af54bd3-b387-4ed6-982d-5cc1d3e5d355',
        currentMapId: '7961faf2-4336-4922-8a3f-540e8a8e1e68',
      });

      expect(report.commonFactComparison).toMatchObject({
        availability: 'complete',
        coverageComplete: true,
        summary: {
          uncertain: 7,
          rawChanges: 513,
          semanticChanges: 218,
          structureChanges: 14,
          changedArtifacts: 6,
          unresolvedArtifacts: 0,
        },
      });
      expect(report.commonFactDomainCoverage).toMatchObject({
        availability: 'complete',
        coverageComplete: true,
        summary: {
          translated: 91,
          alreadyDisplayed: 88,
          supplemental: 3,
          uncertain: 1,
          unassigned: 0,
        },
      });

      const supplements = report.commonFactDomainCoverage?.groups.flatMap(
        (group) => group.changes,
      ) ?? [];
      expect(supplements.map((change) => [
        change.ownerName,
        change.subjectName,
        change.field,
        change.certainty,
      ])).toEqual([
        ['天神塔', '雷霆一击', '费用', 'uncertain'],
        ['船长', '第9波', '触发概率', 'confirmed'],
        ['剑士', '第9波', '触发概率', 'confirmed'],
      ]);
      expect(supplements[0]).toMatchObject({
        oldValue: '未找到',
        newValue: '0点魔法（用户确认）',
        certainty: 'uncertain',
      });
      const wolfLinkId = 'relation:f13722a6224feb2c7e1668ee';
      expect(report.commonFactComparison?.changes.some((change) => change.subjectId === wolfLinkId)).toBe(false);
      expect(report.commonFactComparison?.structureChanges.some((change) => change.recordId === wolfLinkId)).toBe(false);
    } finally {
      database.close();
    }
  }, 60_000);
});
