import { mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';

const [databasePath, baselineMapId, currentMapId, outputPath, parserVersion = '47'] = process.argv.slice(2);

if (!databasePath || !baselineMapId || !currentMapId || !outputPath) {
  throw new Error(
    '用法：audit-comparison-report <数据库> <旧地图ID> <新地图ID> <输出JSON> [解析器版本]',
  );
}

const database = new DatabaseSync(path.resolve(databasePath), {
  readOnly: true,
  timeout: 5_000,
});

try {
  const report = await new ComparisonService({
    repository: new MapRepository(database),
    expectedParserVersion: parserVersion,
    expectedProfileSchemaVersion: 4,
  }).compare({ baselineMapId, currentMapId });

  const absoluteOutputPath = path.resolve(outputPath);
  mkdirSync(path.dirname(absoluteOutputPath), { recursive: true });
  writeFileSync(absoluteOutputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const common = report.commonFactDomainCoverage;
  console.log(JSON.stringify({
    outputPath: absoluteOutputPath,
    playerTowers: report.summary,
    classifiedTowers: report.classifiedTowerSummary,
    monsters: report.monsterSummary,
    commonFacts: report.commonFactComparison?.summary ?? null,
    domainCoverage: common?.summary ?? null,
    changedPlayerTowers: report.towers.filter((tower) => tower.status !== 'unchanged').length,
    playerChanges: report.towers.reduce((sum, tower) => sum + tower.changes.length, 0),
    changedClassifiedTowers: report.classifiedTowers
      .filter((tower) => tower.status !== 'unchanged').length,
    classifiedChanges: report.classifiedTowers
      .reduce((sum, tower) => sum + tower.changes.length, 0),
  }, null, 2));
} finally {
  database.close();
}
