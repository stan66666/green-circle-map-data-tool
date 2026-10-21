import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

interface ScreenshotMapRow {
  id: string;
  seriesId: string;
}

export interface ScreenshotRuntimeReport {
  mapIds: string[];
}

const requiredArtifacts = [
  path.join('player_profiles', 'player_profiles.json'),
  path.join('tower_database', 'index.json'),
  path.join('monsters', 'monster_repository.json'),
  path.join('pets', 'pet_repository.json'),
];

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

function isCompleteMap(sourceMapsRoot: string, mapId: string): boolean {
  const artifactsRoot = path.join(sourceMapsRoot, mapId, 'artifacts');
  return existsSync(path.join(artifactsRoot, 'manifest.json'))
    && requiredArtifacts.every((relativePath) => existsSync(path.join(artifactsRoot, relativePath)));
}

function normalized(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function prepareScreenshotRuntime(
  sourceRuntimeRoot: string,
  targetRuntimeRoot: string,
  maximumMaps = 2,
): ScreenshotRuntimeReport {
  if (maximumMaps < 1) throw new Error('截图数据至少需要保留一张地图');
  if (normalized(sourceRuntimeRoot) === normalized(targetRuntimeRoot)) {
    throw new Error('截图数据目录不能与正式运行目录相同');
  }

  const sourceDatabasePath = path.join(sourceRuntimeRoot, 'database', 'green-circle.db');
  const sourceMapsRoot = path.join(sourceRuntimeRoot, 'maps');
  if (!existsSync(sourceDatabasePath) || !existsSync(sourceMapsRoot)) {
    throw new Error('截图数据源不完整');
  }

  const targetDatabaseRoot = path.join(targetRuntimeRoot, 'database');
  const targetDatabasePath = path.join(targetDatabaseRoot, 'green-circle.db');
  const targetMapsRoot = path.join(targetRuntimeRoot, 'maps');
  mkdirSync(targetDatabaseRoot, { recursive: true });
  mkdirSync(targetMapsRoot, { recursive: true });
  if (existsSync(targetDatabasePath)) throw new Error('截图临时数据库已存在');

  const sourceDatabase = new DatabaseSync(sourceDatabasePath, { readOnly: true });
  let maps: ScreenshotMapRow[];
  try {
    maps = (sourceDatabase.prepare(`
      SELECT id, series_id AS seriesId
      FROM maps
      ORDER BY file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC
    `).all() as unknown as ScreenshotMapRow[])
      .filter((map) => isCompleteMap(sourceMapsRoot, map.id))
      .slice(0, maximumMaps);
    if (maps.length === 0) throw new Error('没有找到可用于截图的完整地图数据');
    sourceDatabase.exec(`VACUUM INTO '${escapeSqlString(targetDatabasePath)}'`);
  } finally {
    sourceDatabase.close();
  }

  for (const map of maps) {
    const sourceArtifacts = path.join(sourceMapsRoot, map.id, 'artifacts');
    const targetArtifacts = path.join(targetMapsRoot, map.id, 'artifacts');
    mkdirSync(path.dirname(targetArtifacts), { recursive: true });
    cpSync(sourceArtifacts, targetArtifacts, { recursive: true, errorOnExist: true });
    const sourceFacts=path.join(sourceMapsRoot,map.id,'fact-snapshots');
    if(existsSync(sourceFacts))cpSync(sourceFacts,path.join(targetMapsRoot,map.id,'fact-snapshots'),{recursive:true,errorOnExist:true});
  }

  const targetDatabase = new DatabaseSync(targetDatabasePath, { timeout: 5_000 });
  try {
    targetDatabase.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;');
    const placeholders = maps.map(() => '?').join(', ');
    const mapIds = maps.map((map) => map.id);
    targetDatabase.prepare('DELETE FROM battle_records').run();
    targetDatabase.prepare('DELETE FROM data_snapshots').run();
    targetDatabase.prepare(`DELETE FROM growth_towers WHERE map_id NOT IN (${placeholders})`).run(...mapIds);
    targetDatabase.prepare(`DELETE FROM hero_towers WHERE map_id NOT IN (${placeholders})`).run(...mapIds);
    targetDatabase.prepare(`DELETE FROM maps WHERE id NOT IN (${placeholders})`).run(...mapIds);
    targetDatabase.prepare('DELETE FROM map_series WHERE id NOT IN (SELECT DISTINCT series_id FROM maps)').run();
    targetDatabase.prepare('DELETE FROM comparison_results').run();
    targetDatabase.prepare('DELETE FROM migration_batches').run();
    targetDatabase.prepare('DELETE FROM app_settings').run();
    const updateMap = targetDatabase.prepare(`
      UPDATE maps
      SET file_path = '截图数据快照', repository_file_path = NULL,
          data_directory = ?, data_role = 'user', deleted_at = NULL,
          notes = ''
      WHERE id = ?
    `);
    for (const map of maps) {
      updateMap.run(path.join(targetMapsRoot, map.id), map.id);
    }
    targetDatabase.exec('COMMIT;');
    if (targetDatabase.prepare('PRAGMA foreign_key_check').all().length > 0) {
      throw new Error('截图临时数据库外键检查失败');
    }
  } catch (error) {
    try {
      targetDatabase.exec('ROLLBACK;');
    } catch {
      // The transaction may already be committed.
    }
    throw error;
  } finally {
    targetDatabase.close();
  }

  return { mapIds: maps.map((map) => map.id) };
}
