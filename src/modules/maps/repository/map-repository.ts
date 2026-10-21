import type { DatabaseSync } from 'node:sqlite';

import type {
  CreateMapInput,
  DashboardSummary,
  MapDeletionScope,
  MapDataRole,
  MapRecord,
  MapSeriesRecord,
} from '../types/map.js';

const mapColumns = `
  id,
  series_id AS seriesId,
  name,
  version,
  file_path AS filePath,
  repository_file_path AS repositoryFilePath,
  file_hash AS fileHash,
  file_size AS fileSize,
  file_modified_at AS fileModifiedAt,
  data_directory AS dataDirectory,
  created_at AS createdAt,
  updated_at AS updatedAt,
  notes,
  deleted_at AS deletedAt,
  data_role AS dataRole
`;

function mapScopePredicate(scope: MapDeletionScope): string {
  if (scope === 'withArchived') return '1 = 1';
  if (scope === 'archivedOnly') return 'deleted_at IS NOT NULL';
  return 'deleted_at IS NULL';
}

function mapRolePredicate(roles: MapDataRole[]): string {
  return `data_role IN (${roles.map(() => '?').join(', ')})`;
}

export class MapRepository {
  constructor(private readonly database: DatabaseSync) {}

  createNewSeries(input: CreateMapInput): MapRecord {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.database
        .prepare(
          'INSERT INTO map_series (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        )
        .run(input.seriesId, input.name, input.timestamp, input.timestamp);
      this.insertMap(input);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }

    return this.requireMap(input.mapId);
  }

  createVersion(input: CreateMapInput): MapRecord {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.insertMap(input);
      this.database
        .prepare('UPDATE map_series SET updated_at = ? WHERE id = ?')
        .run(input.timestamp, input.seriesId);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }

    return this.requireMap(input.mapId);
  }

  findByHash(
    fileHash: string,
    scope: MapDeletionScope = 'active',
  ): MapRecord | null {
    return (
      (this.database
        .prepare(`SELECT ${mapColumns} FROM maps WHERE file_hash = ? AND ${mapScopePredicate(scope)}`)
        .get(fileHash) as MapRecord | undefined) ?? null
    );
  }

  findSeriesByName(name: string): MapSeriesRecord | null {
    return (
      (this.database
        .prepare(
          `SELECT id, name, created_at AS createdAt, updated_at AS updatedAt
           FROM map_series WHERE name = ? COLLATE NOCASE
           ORDER BY created_at ASC LIMIT 1`,
        )
        .get(name) as MapSeriesRecord | undefined) ?? null
    );
  }

  listMaps(scope: MapDeletionScope = 'active'): MapRecord[] {
    return this.database
      .prepare(`
        SELECT ${mapColumns}
        FROM maps
        WHERE ${mapScopePredicate(scope)}
        ORDER BY file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC, name ASC
      `)
      .all() as unknown as MapRecord[];
  }

  listUserMaps(scope: MapDeletionScope = 'active'): MapRecord[] {
    return this.listMapsByRoles(['user'], scope);
  }

  listInternalMaps(scope: MapDeletionScope = 'active'): MapRecord[] {
    return this.listMapsByRoles(['baseline', 'bundled_history'], scope);
  }

  listDataMaps(scope: MapDeletionScope = 'active'): MapRecord[] {
    const userMaps = this.listUserMaps(scope);
    return userMaps.length > 0
      ? userMaps
      : this.listMapsByRoles(['baseline'], scope);
  }

  markPackagedMaps(baselineMapId: string, bundledMapIds: string[]): void {
    const knownIds = [...new Set(bundledMapIds.filter(Boolean))];
    if (!knownIds.includes(baselineMapId)) knownIds.push(baselineMapId);
    this.database.exec('BEGIN IMMEDIATE');
    try {
      if (knownIds.length > 0) {
        const placeholders = knownIds.map(() => '?').join(', ');
        this.database.prepare(`
          UPDATE maps SET data_role = 'bundled_history'
          WHERE id IN (${placeholders})
        `).run(...knownIds);
      }
      this.database.prepare(`
        UPDATE maps SET data_role = 'baseline', deleted_at = NULL
        WHERE id = ?
      `).run(baselineMapId);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  getById(
    id: string,
    scope: MapDeletionScope = 'active',
  ): MapRecord | null {
    return this.getByIds([id], scope).get(id) ?? null;
  }

  getByIds(
    ids: string[],
    scope: MapDeletionScope = 'active',
  ): Map<string, MapRecord> {
    if (ids.length === 0) return new Map();
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.database
      .prepare(`
        SELECT ${mapColumns}
        FROM maps
        WHERE id IN (${placeholders}) AND ${mapScopePredicate(scope)}
        ORDER BY id ASC
      `)
      .all(...ids) as unknown as MapRecord[];
    return new Map(rows.map((map) => [map.id, map]));
  }

  getDashboardSummary(): DashboardSummary {
    const counts = this.database
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM maps
           WHERE deleted_at IS NULL AND data_role = 'user') AS mapCount,
          (SELECT COUNT(*) FROM growth_towers
           WHERE deleted_at IS NULL AND map_id = (
             SELECT id FROM maps
             WHERE deleted_at IS NULL AND data_role IN ('user', 'baseline')
             ORDER BY CASE data_role WHEN 'user' THEN 0 ELSE 1 END,
               file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC LIMIT 1
           ) AND NOT EXISTS (
             SELECT 1 FROM json_each(growth_towers.tags) classification
             WHERE classification.value = '分类塔'
           )) AS growthTowerCount,
          (SELECT COUNT(*) FROM hero_towers
           WHERE deleted_at IS NULL AND map_id = (
             SELECT id FROM maps
             WHERE deleted_at IS NULL AND data_role IN ('user', 'baseline')
             ORDER BY CASE data_role WHEN 'user' THEN 0 ELSE 1 END,
               file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC LIMIT 1
          )) AS heroTowerCount
      `)
      .get() as Omit<DashboardSummary, 'recentMaps'>;

    const recentMaps = this.database
      .prepare(`
        SELECT ${mapColumns}
        FROM maps
        WHERE deleted_at IS NULL AND data_role = 'user'
        ORDER BY file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC
        LIMIT 5
      `)
      .all() as unknown as MapRecord[];

    return { ...counts, recentMaps };
  }

  updateFileModifiedAt(mapId: string, fileModifiedAt: string): void {
    const result = this.database
      .prepare('UPDATE maps SET file_modified_at = ? WHERE id = ?')
      .run(fileModifiedAt, mapId);
    if (result.changes !== 1) {
      throw new Error('地图修改时间写入失败：地图记录不存在');
    }
  }

  updateVersion(mapId: string, version: string): void {
    const result = this.database
      .prepare('UPDATE maps SET version = ? WHERE id = ?')
      .run(version, mapId);
    if (result.changes !== 1) {
      throw new Error('地图版本号写入失败：地图记录不存在');
    }
  }

  updateRepositoryFilePath(mapId: string, repositoryFilePath: string): void {
    const result = this.database
      .prepare('UPDATE maps SET repository_file_path = ? WHERE id = ?')
      .run(repositoryFilePath, mapId);
    if (result.changes !== 1) {
      throw new Error('地图仓库副本路径写入失败：地图记录不存在');
    }
  }

  updateStoragePaths(
    mapId: string,
    dataDirectory: string,
    repositoryFilePath: string | null,
  ): void {
    const result = this.database
      .prepare(
        'UPDATE maps SET data_directory = ?, repository_file_path = ? WHERE id = ?',
      )
      .run(dataDirectory, repositoryFilePath, mapId);
    if (result.changes !== 1) {
      throw new Error('地图仓库存储路径写入失败：地图记录不存在');
    }
  }

  archiveMap(mapId: string, timestamp: string): MapRecord {
    const result = this.database
      .prepare(`
        UPDATE maps
        SET deleted_at = ?, updated_at = ?
        WHERE id = ? AND deleted_at IS NULL
      `)
      .run(timestamp, timestamp, mapId);
    if (result.changes !== 1) {
      throw new Error('地图不存在或已经从地图库移除');
    }
    return this.getById(mapId, 'withArchived')!;
  }

  restoreMap(mapId: string, timestamp: string): MapRecord {
    const result = this.database
      .prepare(`
        UPDATE maps
        SET deleted_at = NULL, updated_at = ?
        WHERE id = ? AND deleted_at IS NOT NULL
      `)
      .run(timestamp, mapId);
    if (result.changes !== 1) {
      throw new Error('已移除地图不存在或已经恢复');
    }
    return this.getById(mapId)!;
  }

  /** The caller owns the data-maintenance lease and has staged the owned files.
   * One transaction retains all rows on failure, including unexpected FK users. */
  deleteMap(mapId: string, expectedHash: string): void {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const map = this.getById(mapId, 'withArchived');
      if (!map || map.fileHash !== expectedHash || (map.dataRole ?? 'user') !== 'user') {
        throw new Error('地图记录已变化，或属于受保护的内置数据');
      }
      this.database.prepare(`DELETE FROM comparison_results WHERE left_target_id = ? OR right_target_id = ?
        OR left_target_id IN (SELECT id FROM growth_towers WHERE map_id = ? UNION SELECT id FROM hero_towers WHERE map_id = ?)
        OR right_target_id IN (SELECT id FROM growth_towers WHERE map_id = ? UNION SELECT id FROM hero_towers WHERE map_id = ?)`)
        .run(mapId, mapId, mapId, mapId, mapId, mapId);
      // Battle records owned by other maps are never removed to satisfy a FK.
      this.database.prepare('DELETE FROM battle_records WHERE map_id = ?').run(mapId);
      this.database.prepare('DELETE FROM data_snapshots WHERE map_id = ?').run(mapId);
      this.database.prepare('DELETE FROM growth_towers WHERE map_id = ?').run(mapId);
      this.database.prepare('DELETE FROM hero_towers WHERE map_id = ?').run(mapId);
      this.database.prepare('DELETE FROM maps WHERE id = ?').run(mapId);
      this.database.prepare('DELETE FROM map_series WHERE id = ? AND NOT EXISTS (SELECT 1 FROM maps WHERE series_id = ?)')
        .run(map.seriesId, map.seriesId);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private insertMap(input: CreateMapInput): void {
    this.database
      .prepare(`
        INSERT INTO maps (
          id, series_id, name, version, file_path, repository_file_path,
          file_hash, file_size,
          file_modified_at, data_directory, created_at, updated_at, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.mapId,
        input.seriesId,
        input.name,
        input.version,
        input.filePath,
        input.repositoryFilePath,
        input.fileHash,
        input.fileSize,
        input.fileModifiedAt,
        input.dataDirectory,
        input.timestamp,
        input.timestamp,
        input.notes,
      );
  }

  private listMapsByRoles(
    roles: MapDataRole[],
    scope: MapDeletionScope,
  ): MapRecord[] {
    return this.database
      .prepare(`
        SELECT ${mapColumns}
        FROM maps
        WHERE ${mapScopePredicate(scope)} AND ${mapRolePredicate(roles)}
        ORDER BY file_modified_at IS NULL ASC, file_modified_at DESC, created_at DESC, name ASC
      `)
      .all(...roles) as unknown as MapRecord[];
  }

  private requireMap(mapId: string): MapRecord {
    const map = this.database
      .prepare(`SELECT ${mapColumns} FROM maps WHERE id = ? AND deleted_at IS NULL`)
      .get(mapId) as MapRecord | undefined;
    if (!map) {
      throw new Error('地图记录写入后未找到');
    }
    return map;
  }
}
