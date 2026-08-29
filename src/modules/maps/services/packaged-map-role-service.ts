import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { BackupService } from '../../backup/services/backup-service.js';
import type { MapRepository } from '../repository/map-repository.js';

export interface BundledMapsManifest {
  schemaVersion: 1;
  baselineMapId: string;
  baselineHash: string;
  bundledMapIds: string[];
}

function parseManifest(value: unknown): BundledMapsManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('内置地图基座清单无效');
  }
  const manifest = value as Partial<BundledMapsManifest>;
  if (
    manifest.schemaVersion !== 1 ||
    typeof manifest.baselineMapId !== 'string' ||
    manifest.baselineMapId.length === 0 ||
    typeof manifest.baselineHash !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(manifest.baselineHash) ||
    !Array.isArray(manifest.bundledMapIds) ||
    manifest.bundledMapIds.some((id) => typeof id !== 'string' || id.length === 0)
  ) throw new Error('内置地图基座清单字段不完整');
  return manifest as BundledMapsManifest;
}

export async function readBundledMapsManifest(
  manifestPath: string,
): Promise<BundledMapsManifest> {
  return parseManifest(JSON.parse(await readFile(manifestPath, 'utf8')) as unknown);
}

export async function applyPackagedMapRoles(
  repository: MapRepository,
  manifestPath: string,
): Promise<BundledMapsManifest> {
  const manifest = await readBundledMapsManifest(manifestPath);
  repository.markPackagedMaps(manifest.baselineMapId, manifest.bundledMapIds);
  return manifest;
}

function tableColumns(database: DatabaseSync, schema: string, table: string): string[] {
  const rows = database.prepare(`PRAGMA ${schema}.table_info(${table})`).all() as unknown as Array<{
    name: string;
  }>;
  return rows.map((row) => row.name).filter((name) => /^[a-z_]+$/.test(name));
}

function copyBaselineRows(
  database: DatabaseSync,
  seedDatabasePath: string,
  baselineMapId: string,
): void {
  database.prepare('ATTACH DATABASE ? AS seed_release').run(seedDatabasePath);
  try {
    const seedMap = database.prepare(`
      SELECT series_id AS seriesId FROM seed_release.maps WHERE id = ?
    `).get(baselineMapId) as { seriesId: string } | undefined;
    if (!seedMap) throw new Error('内置数据基座不在种子数据库中');

    database.exec('BEGIN IMMEDIATE');
    try {
      for (const table of ['map_series', 'maps', 'growth_towers', 'hero_towers']) {
        const mainColumns = tableColumns(database, 'main', table);
        const seedColumns = new Set(tableColumns(database, 'seed_release', table));
        const columns = mainColumns.filter((column) => seedColumns.has(column));
        if (columns.length === 0) throw new Error(`无法复制内置基座表：${table}`);
        const columnList = columns.join(', ');
        const predicate = table === 'map_series'
          ? 'id = ?'
          : table === 'maps'
            ? 'id = ?'
            : 'map_id = ?';
        const identity = table === 'map_series' ? seedMap.seriesId : baselineMapId;
        database.prepare(`
          INSERT OR IGNORE INTO main.${table} (${columnList})
          SELECT ${columnList} FROM seed_release.${table} WHERE ${predicate}
        `).run(identity);
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  } finally {
    database.exec('DETACH DATABASE seed_release');
  }
}

function removeBundledHistoryRows(
  database: DatabaseSync,
  baselineMapId: string | null,
  bundledMapIds: string[],
  baselineDataDirectory: string | null,
): string[] {
  const historyIds = [...new Set(
    bundledMapIds.filter((mapId) => mapId && mapId !== baselineMapId),
  )];
  const placeholders = historyIds.map(() => '?').join(', ');

  database.exec('BEGIN IMMEDIATE');
  try {
    if (historyIds.length > 0) {
      database.prepare(`
        DELETE FROM battle_records WHERE map_id IN (${placeholders})
      `).run(...historyIds);
      database.prepare(`
        DELETE FROM data_snapshots WHERE map_id IN (${placeholders})
      `).run(...historyIds);
      database.prepare(`
        DELETE FROM growth_towers WHERE map_id IN (${placeholders})
      `).run(...historyIds);
      database.prepare(`
        DELETE FROM hero_towers WHERE map_id IN (${placeholders})
      `).run(...historyIds);
      database.prepare(`
        DELETE FROM maps WHERE id IN (${placeholders})
      `).run(...historyIds);
      database.exec(`
        DELETE FROM map_series
        WHERE NOT EXISTS (
          SELECT 1 FROM maps WHERE maps.series_id = map_series.id
        )
      `);
    }

    if (baselineMapId && baselineDataDirectory) {
      const baseline = database.prepare(`
        SELECT series_id AS seriesId FROM maps WHERE id = ?
      `).get(baselineMapId) as { seriesId: string } | undefined;
      if (!baseline) throw new Error('内置数据基座同步后不存在');
      database.prepare(`
        UPDATE maps
        SET name = '内置数据基座', file_path = '内置数据基座',
            repository_file_path = NULL, data_directory = ?,
            data_role = 'baseline', notes = '', deleted_at = NULL
        WHERE id = ?
      `).run(baselineDataDirectory, baselineMapId);
      database.prepare(`
        UPDATE map_series SET name = '内置地图数据' WHERE id = ?
      `).run(baseline.seriesId);
    }
    database.exec('COMMIT');
    return historyIds;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export async function synchronizePackagedBaseline(input: {
  database: DatabaseSync;
  repository: MapRepository;
  runtimeRoot: string;
  seedRoot: string;
}): Promise<BundledMapsManifest> {
  const manifestPath = path.join(input.seedRoot, 'bundled-maps.json');
  const manifest = await readBundledMapsManifest(manifestPath);
  const existingById = input.repository.getById(
    manifest.baselineMapId,
    'withArchived',
  );
  const existingByHash = input.repository.findByHash(
    manifest.baselineHash,
    'withArchived',
  );
  const equivalentActiveUserMap = existingByHash &&
    existingByHash.id !== manifest.baselineMapId &&
    existingByHash.deletedAt === null &&
    (existingByHash.dataRole ?? 'user') === 'user'
    ? existingByHash
    : null;
  const effectiveBaselineMapId = equivalentActiveUserMap
    ? null
    : existingByHash?.id ?? manifest.baselineMapId;
  const packagedHistoryIds = manifest.bundledMapIds.filter(
    (mapId) => mapId !== effectiveBaselineMapId,
  );
  if (input.repository.getByIds(packagedHistoryIds, 'withArchived').size > 0) {
    await new BackupService({
      database: input.database,
      databasePath: path.join(input.runtimeRoot, 'database', 'green-circle.db'),
      mapsDirectory: path.join(input.runtimeRoot, 'maps'),
      backupsDirectory: path.join(input.runtimeRoot, 'backups'),
    }).create();
  }
  const runtimeMapRoot = path.join(
    input.runtimeRoot,
    'maps',
    effectiveBaselineMapId ?? manifest.baselineMapId,
  );
  const seedMapRoot = path.join(input.seedRoot, 'maps', manifest.baselineMapId);
  const shouldInstallSeedBaseline = effectiveBaselineMapId === manifest.baselineMapId;
  const directoryExisted = existsSync(runtimeMapRoot);
  if (shouldInstallSeedBaseline && !directoryExisted) {
    await mkdir(path.dirname(runtimeMapRoot), { recursive: true });
    await cp(seedMapRoot, runtimeMapRoot, { recursive: true, force: true });
  }
  try {
    if (shouldInstallSeedBaseline && !existingById) {
      copyBaselineRows(
        input.database,
        path.join(input.seedRoot, 'database', 'green-circle.db'),
        manifest.baselineMapId,
      );
    }
    const removedHistoryIds = removeBundledHistoryRows(
      input.database,
      effectiveBaselineMapId,
      manifest.bundledMapIds,
      effectiveBaselineMapId ? runtimeMapRoot : null,
    );
    await Promise.all(removedHistoryIds.map((mapId) =>
      rm(path.join(input.runtimeRoot, 'maps', mapId), {
        recursive: true,
        force: true,
      }).catch(() => undefined),
    ));
    return manifest;
  } catch (error) {
    if (shouldInstallSeedBaseline && !directoryExisted) {
      await rm(runtimeMapRoot, { recursive: true, force: true }).catch(() => undefined);
    }
    throw error;
  }
}
