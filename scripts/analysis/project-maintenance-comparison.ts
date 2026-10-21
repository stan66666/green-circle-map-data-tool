import { DatabaseSync } from 'node:sqlite';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';

const root = process.cwd();
const output = path.join(root, 'docs/audits/project-maintenance-2026-10-11');
const database = new DatabaseSync(path.join(root, 'app_data/database/green-circle.db'), { readOnly: true });
const repository = new MapRepository(database);
const maps = repository.listMaps('withArchived');
const versions = process.argv.slice(2);
if (versions.length !== 2) throw new Error('Specify two exact registered versions');
const baseline = maps.find(map => map.version === versions[0]);
const current = maps.find(map => map.version === versions[1]);
if (!baseline || !current) throw new Error('Registered version missing');
const started = Date.now();
try {
  const service = new ComparisonService({ repository });
  const report = await service.compare({ baselineMapId: baseline.id, currentMapId: current.id });
  const result = { baseline: { id: baseline.id, version: baseline.version, sha256: baseline.fileHash }, current: { id: current.id, version: current.version, sha256: current.fileHash }, elapsedMs: Date.now() - started, summary: report.summary, monsterSummary: report.monsterSummary, sourceReconciliation: report.sourceReconciliation, scope: 'Read-only real comparison; full original-map gameplay coverage remains unclaimed' };
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, `comparison-${versions.join('-')}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pair: versions, elapsedMs: result.elapsedMs, summary: report.summary, source: report.sourceReconciliation?.summary }));
} finally { database.close(); }
