import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';

interface SeedMapRow {
  id: string;
  seriesId: string;
  name: string;
  version: string;
  fileHash: string;
  filePath: string;
  repositoryFilePath: string | null;
  fileModifiedAt: string | null;
  createdAt: string;
}

interface SeedManifest {
  mapId: string;
  mapSha256: string;
  parserVersion: string;
  profileSchemaVersion: number;
  status: 'ready' | 'needs_review';
}

export interface FriendReleaseSeedInput {
  seedRoot: string;
  parserVersion: string;
  profileSchemaVersion: number;
  builtAt: string;
}

export interface FriendReleaseSeedReport {
  baselineMapId: string;
  baselineVersion: string;
  baselineHash: string;
  bundledMapIds: string[];
  removedMapCount: number;
  retainedMapCount: 1;
  verificationMapSourcePath: string | null;
}

function redactLocalPath(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactLocalPath);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, redactLocalPath(entry)]),
    );
  }
  if (
    typeof value === 'string' &&
    (/^[a-z]:[\\/]/i.test(value) || /^\\\\/.test(value) || /^file:\/\//i.test(value))
  ) {
    const fileName = path.win32.basename(value.replace(/^file:\/\//i, ''));
    return `[分享包已移除本机路径]/${fileName || '本机文件'}`;
  }
  return value;
}

async function sanitizeJsonArtifacts(root: string): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      await sanitizeJsonArtifacts(entryPath);
      continue;
    }
    if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.json') continue;
    const source = await readFile(entryPath, 'utf8');
    const value = JSON.parse(source) as unknown;
    const sanitized = JSON.stringify(redactLocalPath(value), null, 2);
    if (sanitized !== JSON.stringify(value, null, 2)) {
      await writeFile(entryPath, `${sanitized}\n`, 'utf8');
    }
  }
}

async function readManifest(mapRoot: string): Promise<SeedManifest | null> {
  try {
    const value = JSON.parse(
      await readFile(path.join(mapRoot, 'artifacts', 'manifest.json'), 'utf8'),
    ) as Partial<SeedManifest>;
    if (
      typeof value.mapId !== 'string' ||
      typeof value.mapSha256 !== 'string' ||
      typeof value.parserVersion !== 'string' ||
      typeof value.profileSchemaVersion !== 'number' ||
      (value.status !== 'ready' && value.status !== 'needs_review')
    ) return null;
    return value as SeedManifest;
  } catch {
    return null;
  }
}

async function isCompleteCandidate(
  map: SeedMapRow,
  mapsRoot: string,
  parserVersion: string,
  profileSchemaVersion: number,
): Promise<boolean> {
  const mapRoot = path.join(mapsRoot, map.id);
  const manifest = await readManifest(mapRoot);
  if (
    !manifest ||
    manifest.mapId !== map.id ||
    manifest.mapSha256 !== map.fileHash ||
    manifest.parserVersion !== parserVersion ||
    manifest.profileSchemaVersion !== profileSchemaVersion
  ) return false;
  return [
    path.join(mapRoot, 'artifacts', 'player_profiles', 'player_profiles.json'),
    path.join(mapRoot, 'artifacts', 'tower_database', 'index.json'),
    path.join(mapRoot, 'artifacts', 'monsters', 'monster_repository.json'),
    path.join(mapRoot, 'artifacts', 'pets', 'pet_repository.json'),
  ].every(existsSync);
}

function sortNewestFirst(maps: SeedMapRow[]): SeedMapRow[] {
  return [...maps].sort((left, right) =>
    (right.fileModifiedAt ?? right.createdAt).localeCompare(
      left.fileModifiedAt ?? left.createdAt,
    ));
}

function pruneDatabase(database: DatabaseSync, baseline: SeedMapRow): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    database.prepare('DELETE FROM battle_records').run();
    database.prepare('DELETE FROM data_snapshots').run();
    database.prepare('DELETE FROM growth_towers WHERE map_id <> ?').run(baseline.id);
    database.prepare('DELETE FROM hero_towers WHERE map_id <> ?').run(baseline.id);
    database.prepare('DELETE FROM maps WHERE id <> ?').run(baseline.id);
    database.prepare('DELETE FROM map_series WHERE id <> ?').run(baseline.seriesId);
    database.prepare('DELETE FROM comparison_results').run();
    database.prepare('DELETE FROM migration_batches').run();
    database.prepare('DELETE FROM app_settings').run();
    database.prepare(`
      UPDATE maps
      SET name = '内置数据基座', file_path = '内置数据基座',
          repository_file_path = NULL, data_directory = 'maps/' || id,
          data_role = 'baseline',
          notes = '', deleted_at = NULL
      WHERE id = ?
    `).run(baseline.id);
    database.prepare(`
      UPDATE map_series SET name = '内置地图数据' WHERE id = ?
    `).run(baseline.seriesId);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export async function prepareFriendReleaseSeed(
  input: FriendReleaseSeedInput,
): Promise<FriendReleaseSeedReport> {
  const seedRoot = path.resolve(input.seedRoot);
  const databasePath = path.join(seedRoot, 'database', 'green-circle.db');
  const mapsRoot = path.join(seedRoot, 'maps');
  if (!existsSync(databasePath) || !existsSync(mapsRoot)) {
    throw new Error('朋友版种子数据库或地图数据目录不存在');
  }

  const database = new DatabaseSync(databasePath, { timeout: 5_000 });
  let maps: SeedMapRow[];
  try {
    database.exec('PRAGMA foreign_keys = ON;');
    runMigrations(database);
    maps = database.prepare(`
      SELECT id, series_id AS seriesId, name, version,
        file_hash AS fileHash, file_path AS filePath,
        repository_file_path AS repositoryFilePath,
        file_modified_at AS fileModifiedAt, created_at AS createdAt
      FROM maps
      ORDER BY file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC
    `).all() as unknown as SeedMapRow[];
    const candidates: SeedMapRow[] = [];
    for (const map of sortNewestFirst(maps)) {
      if (await isCompleteCandidate(
        map,
        mapsRoot,
        input.parserVersion,
        input.profileSchemaVersion,
      )) candidates.push(map);
    }
    const baseline = candidates[0];
    if (!baseline) throw new Error('没有找到可作为朋友版基座的完整地图数据');
    const verification = candidates.find((map) =>
      map.id !== baseline.id &&
      map.repositoryFilePath !== null &&
      existsSync(map.repositoryFilePath));

    pruneDatabase(database, baseline);
    if (database.prepare('PRAGMA foreign_key_check').all().length > 0) {
      throw new Error('朋友版基座数据库外键检查失败');
    }
    const integrity = database.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    if (integrity.integrity_check !== 'ok') {
      throw new Error('朋友版基座数据库完整性检查失败');
    }
    database.exec('VACUUM;');
    database.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    database.close();

    for (const entry of await readdir(mapsRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== baseline.id) {
        await rm(path.join(mapsRoot, entry.name), { recursive: true, force: true });
      }
    }
    await rm(path.join(mapsRoot, baseline.id, 'source'), {
      recursive: true,
      force: true,
    });
    await sanitizeJsonArtifacts(path.join(mapsRoot, baseline.id, 'artifacts'));
    await mkdir(mapsRoot, { recursive: true });
    await writeFile(
      path.join(seedRoot, 'bundled-maps.json'),
      JSON.stringify({
        schemaVersion: 1,
        baselineMapId: baseline.id,
        baselineVersion: baseline.version,
        baselineHash: baseline.fileHash,
        bundledMapIds: maps.map((map) => map.id),
        builtAt: input.builtAt,
      }, null, 2),
      'utf8',
    );

    return {
      baselineMapId: baseline.id,
      baselineVersion: baseline.version,
      baselineHash: baseline.fileHash,
      bundledMapIds: maps.map((map) => map.id),
      removedMapCount: maps.length - 1,
      retainedMapCount: 1,
      verificationMapSourcePath: verification?.repositoryFilePath ?? null,
    };
  } catch (error) {
    try {
      database.close();
    } catch {
      // The database may already be closed after the final checkpoint.
    }
    throw error;
  }
}
