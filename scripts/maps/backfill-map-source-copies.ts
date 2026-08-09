import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { openDatabase } from '../../src/database/connection/database.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { MapFileService } from '../../src/modules/maps/services/map-file-service.js';
import { MapSourceBackfillService } from '../../src/modules/maps/services/map-source-backfill-service.js';

function sha256(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

function parseSourceOverrides(args: string[]): Map<string, string> {
  const overrides = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const value = argument === '--source' ? args[++index] : argument.startsWith('--source=') ? argument.slice(9) : null;
    if (!value) continue;
    const separator = value.indexOf('=');
    if (separator <= 0 || separator === value.length - 1) {
      throw new Error('来源参数格式必须为：--source 地图ID=地图完整路径');
    }
    overrides.set(value.slice(0, separator), path.resolve(value.slice(separator + 1)));
  }
  return overrides;
}

function createBackfillBackup(database: DatabaseSync, databasePath: string): string {
  const backupDirectory = path.resolve(path.dirname(databasePath), '..', 'backups');
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(
    backupDirectory,
    `green-circle-before-map-source-backfill-${stamp}.db`,
  );
  database.exec(`VACUUM INTO '${escapeSqlString(backupPath)}'`);
  return backupPath;
}

async function main(): Promise<void> {
  const projectRoot = process.cwd();
  const runtimeRoot = path.join(projectRoot, 'app_data');
  const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
  const sourceOverrides = parseSourceOverrides(process.argv.slice(2));
  const databaseHashBefore = sha256(databasePath);

  const preflight = new DatabaseSync(databasePath, { readOnly: true });
  const versionBefore = (
    preflight
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
      .get() as { version: number }
  ).version;
  const registeredIds = new Set(
    (preflight.prepare('SELECT id FROM maps').all() as Array<{ id: string }>).map(
      (row) => row.id,
    ),
  );
  preflight.close();
  for (const mapId of sourceOverrides.keys()) {
    if (!registeredIds.has(mapId)) {
      throw new Error(`来源参数包含未登记地图：${mapId}`);
    }
  }

  const backupsBefore = new Set(
    readdirSync(path.join(runtimeRoot, 'backups'), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name),
  );
  const database = openDatabase(databasePath);
  let result: Awaited<ReturnType<MapSourceBackfillService['run']>>;
  let backupPath = '';
  try {
    const repository = new MapRepository(database);
    const fileService = new MapFileService(path.join(runtimeRoot, 'maps'));
    backupPath = createBackfillBackup(database, databasePath);
    database.exec('BEGIN IMMEDIATE');
    try {
      result = await new MapSourceBackfillService({
        repository,
        inspectFile: (filePath) => fileService.inspect(filePath),
        storeMapFile: (mapId, file) => fileService.storeMapFile(mapId, file),
      }).run(sourceOverrides);
      if (result.failed > 0) {
        throw new Error('至少一张地图未通过仓库副本校验');
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  } finally {
    database.close();
  }

  const verify = new DatabaseSync(databasePath, { readOnly: true });
  const versionAfter = (
    verify
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
      .get() as { version: number }
  ).version;
  const storedMapCount = (
    verify
      .prepare('SELECT COUNT(*) AS count FROM maps WHERE repository_file_path IS NOT NULL')
      .get() as { count: number }
  ).count;
  const integrity = (
    verify.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
  ).integrity_check;
  const foreignKeyErrors = verify.prepare('PRAGMA foreign_key_check').all().length;
  verify.close();

  const backupsAfter = readdirSync(path.join(runtimeRoot, 'backups'), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile() && !backupsBefore.has(entry.name))
    .map((entry) => path.join(runtimeRoot, 'backups', entry.name));
  const report = {
    completedAt: new Date().toISOString(),
    databasePath,
    databaseHashBefore,
    databaseHashAfter: sha256(databasePath),
    versionBefore,
    versionAfter,
    migrationBackups: backupsAfter,
    backfillBackup: backupPath,
    storedMapCount,
    integrity,
    foreignKeyErrors,
    ...result,
  };
  const reportDirectory = path.join(runtimeRoot, 'map-source-backfill');
  mkdirSync(reportDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportPath = path.join(reportDirectory, `map-source-backfill-${stamp}.json`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  writeFileSync(
    path.join(reportDirectory, 'latest.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );
  console.log(JSON.stringify({ reportPath, ...report }, null, 2));
}

await main();
