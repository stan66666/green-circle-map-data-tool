import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';

const [baselineMapId, currentMapId, outputPath] = process.argv.slice(2);
if (!baselineMapId || !currentMapId) {
  throw new Error('用法：verify-classified-comparison <旧地图ID> <新地图ID>');
}

const database = new DatabaseSync(
  path.join(process.cwd(), 'app_data', 'database', 'green-circle.db'),
  { readOnly: true },
);

try {
  const service = new ComparisonService({
    repository: new MapRepository(database),
  });
  const report = await service.compare({ baselineMapId, currentMapId });
  writeFileSync(outputPath || 'docs/audits/comparison-coverage-2026-09-10/report.json', JSON.stringify(report, null, 2));
  const categoryIds = ['original', 'alternative', 'aura', 'divine', 'support'] as const;
  const byCategory = Object.fromEntries(
    categoryIds.map((categoryId) => [
      categoryId,
      report.classifiedTowers
        .filter((tower) => tower.categoryId === categoryId)
        .reduce<Record<string, number>>((summary, tower) => {
          summary[tower.status] = (summary[tower.status] ?? 0) + 1;
          return summary;
        }, {}),
    ]),
  );
  console.log(
    JSON.stringify(
      {
        baselineLabel: report.baselineLabel,
        currentLabel: report.currentLabel,
        classifiedSummary: report.classifiedTowerSummary,
        byCategory,
        changedTowers: report.classifiedTowers
          .filter((tower) => tower.status !== 'unchanged')
          .map((tower) => ({
            category: tower.categoryLabel,
            towerName: tower.towerName,
            status: tower.status,
            changeCount: tower.changes.length,
          })),
      },
      null,
      2,
    ),
  );
} finally {
  database.close();
}

