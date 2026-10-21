import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';

const root = process.cwd();
const audit = path.join(root, 'docs/audits/data-stage-2026-10-11');
const full = process.argv.includes('--full');
const rangeIndex = process.argv.indexOf('--range');
const range = rangeIndex < 0 ? undefined : process.argv[rangeIndex + 1]?.split('-').map(Number);
if (range) assert(range.length === 2 && range.every(Number.isInteger) && range[0]! >= 1 && range[1]! <= 19 && range[0]! <= range[1]!);
const runName = full ? `all-pairs${range ? `-${range.join('-')}` : ''}` : 'critical-pairs';
const out = path.join(audit, `comparisons-after-${runName}`);
await mkdir(out, { recursive: true });
const formalPath = path.join(root, 'app_data/database/green-circle.db');
const hash = async (file: string) => createHash('sha256').update(await readFile(file)).digest('hex');
const formalHash = await hash(formalPath);
const copyPath = path.join(out, `isolated-${Date.now()}.db`);
const original = new DatabaseSync(formalPath, { readOnly: true });
try { original.prepare('VACUUM INTO ?').run(copyPath); } finally { original.close(); }
const copy = new DatabaseSync(copyPath);
type ParseRow = {mapId: string; version: string; mapSha256: string; target: string; exitCode: number};
const rows: ParseRow[] = [];
for (const name of full ? ['isolated-parses.json', 'refresh-isolated-parses.json', 'final879-isolated-parses.json', 'final881-isolated-parses.json', 'final882-isolated-parses.json', 'prior-isolated-parses.json', 'latest-isolated-parses.json'] : ['prior-isolated-parses.json', 'latest-isolated-parses.json']) {
  const document = JSON.parse(await readFile(path.join(audit, name), 'utf8'));
  rows.push(...document.maps);
}
const baseline = JSON.parse(await readFile(path.join(audit, 'baseline.json'), 'utf8'));
const sources = JSON.parse(await readFile(path.join(root, 'docs/audits/project-maintenance-2026-10-11/sources.json'), 'utf8'));
for (const row of rows) {
  assert.equal(row.exitCode, 0);
  assert.equal(baseline.maps.find((m: {id: string}) => m.id === row.mapId).file_hash, row.mapSha256);
  const registered = sources.maps.find((m: {mapId: string}) => m.mapId === row.mapId);
  const sourcePath = path.join(root, registered.originals.find((p: {matchesRegistration: boolean}) => p.matchesRegistration).path);
  assert.equal(await hash(sourcePath), row.mapSha256);
  copy.prepare('UPDATE maps SET data_directory = ?, file_path = ?, repository_file_path = ? WHERE id = ?')
    .run(row.target, sourcePath, sourcePath, row.mapId);
}
const repository = new MapRepository(copy);
const maps = repository.listMaps('withArchived');
const versions: string[] = full
  ? JSON.parse(await readFile(path.join(root, 'docs/audits/project-maintenance-2026-10-11/data/project_data_completeness.json'), 'utf8')).versions.map((v: {version: string}) => v.version)
  : ['V9.0.1', 'V9.0.2', 'V9.0.4'];
assert(versions.every(version => rows.some(row => row.version === version)), 'Every selected map must have a successful isolated parse');
const summary = [];
try {
  for (let i = 1; i < versions.length; i++) {
    if (range && (i < range[0]! || i > range[1]!)) continue;
    const a = maps.find(m => m.version === versions[i - 1])!;
    const b = maps.find(m => m.version === versions[i])!;
    try {
      const report = await new ComparisonService({ repository }).compare({ baselineMapId: a.id, currentMapId: b.id });
      await writeFile(path.join(out, `${a.version}-${b.version}.json`), JSON.stringify(report, null, 2));
      const row = { pair: [a.version, b.version], summary: report.summary, source: report.sourceReconciliation?.summary };
      summary.push(row); console.log(JSON.stringify(row));
    } catch (error) {
      const row = { pair: [a.version, b.version], error: String(error) };
      summary.push(row); console.log(JSON.stringify(row));
    }
    await writeFile(path.join(out, 'summary.json'), JSON.stringify({ scope: 'Actual service against isolated freshly parsed data. No production writes or gameplay certification.', database: copyPath, pairs: summary }, null, 2));
  }
} finally {
  copy.close();
  assert.equal(await hash(formalPath), formalHash, 'Formal database changed during isolation');
}
