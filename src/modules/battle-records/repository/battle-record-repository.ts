import type { DatabaseSync } from 'node:sqlite';

import type {
  BattleRecord,
  BattleRecordCreateRow,
  BattleRecordDeletionScope,
  BattleRecordFilters,
  BattleRecordListItem,
  BattleRecordSnapshot,
  BattleRecordSnapshotType,
  BattleRecordUpdateRow,
  PaginatedResult,
  RepositoryTransactionContext,
} from '../types/battle-record.js';
import {
  BattleRecordRepositoryError,
  type BattleRecordRepositoryErrorCode,
} from '../types/battle-record-error.js';

const battleRecordColumns = `
  id,
  map_id AS mapId,
  map_name_snapshot AS mapNameSnapshot,
  map_version_snapshot AS mapVersionSnapshot,
  map_file_hash_snapshot AS mapFileHashSnapshot,
  played_at AS playedAt,
  player_count AS playerCount,
  difficulty,
  duration_seconds AS durationSeconds,
  result,
  tower_data_status AS towerDataStatus,
  notes,
  created_at AS createdAt,
  updated_at AS updatedAt,
  deleted_at AS deletedAt
`;

function errorCode(error: unknown): BattleRecordRepositoryErrorCode {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('FOREIGN KEY constraint failed')) {
    return 'FOREIGN_KEY_VIOLATION';
  }
  if (message.includes('constraint failed') || message.includes('UNIQUE constraint')) {
    return 'CONSTRAINT_VIOLATION';
  }
  return 'DATABASE_OPERATION_FAILED';
}

function deletionPredicate(scope: BattleRecordDeletionScope, alias = ''): string {
  const column = `${alias}deleted_at`;
  if (scope === 'withDeleted') return '1 = 1';
  if (scope === 'deletedOnly') return `${column} IS NOT NULL`;
  return `${column} IS NULL`;
}

const sortColumns = {
  playedAt: 'br.played_at',
  createdAt: 'br.created_at',
  updatedAt: 'br.updated_at',
  difficulty: 'br.difficulty',
  result: 'br.result',
} as const;

interface ListWhere {
  clause: string;
  parameters: Array<string | number>;
}

function buildListWhere(filters: BattleRecordFilters): ListWhere {
  const where = [deletionPredicate(filters.deletionScope ?? 'active', 'br.')];
  const parameters: Array<string | number> = [];

  if (filters.mapId) {
    where.push('br.map_id = ?');
    parameters.push(filters.mapId);
  }
  if (filters.result) {
    where.push('br.result = ?');
    parameters.push(filters.result);
  }
  if (filters.towerDataStatus) {
    where.push('br.tower_data_status = ?');
    parameters.push(filters.towerDataStatus);
  }
  if (filters.dateFrom) {
    where.push('br.played_at >= ?');
    parameters.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    where.push('br.played_at <= ?');
    parameters.push(filters.dateTo);
  }
  if (filters.difficulty) {
    where.push('br.difficulty = ?');
    parameters.push(filters.difficulty);
  }
  if (filters.search?.trim()) {
    const pattern = `%${filters.search.trim()}%`;
    where.push(`
      (
        br.map_name_snapshot LIKE ? OR
        br.difficulty LIKE ? OR
        br.notes LIKE ? OR
        EXISTS (
          SELECT 1 FROM battle_record_growth_towers brgt
          WHERE brgt.battle_record_id = br.id
            AND brgt.tower_name_snapshot LIKE ?
        ) OR
        EXISTS (
          SELECT 1 FROM battle_record_hero_towers brht
          WHERE brht.battle_record_id = br.id
            AND brht.tower_name_snapshot LIKE ?
        )
      )
    `);
    parameters.push(pattern, pattern, pattern, pattern, pattern);
  }

  return { clause: where.join(' AND '), parameters };
}

export class BattleRecordRepository {
  constructor(private readonly database: DatabaseSync) {}

  create(
    input: BattleRecordCreateRow,
    context?: RepositoryTransactionContext,
  ): BattleRecord {
    const database = context?.database ?? this.database;
    try {
      database
        .prepare(`
          INSERT INTO battle_records (
            id, map_id, map_name_snapshot, map_version_snapshot,
            map_file_hash_snapshot, played_at, player_count, difficulty,
            duration_seconds, result, tower_data_status, notes,
            created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.id,
          input.mapId,
          input.mapNameSnapshot,
          input.mapVersionSnapshot,
          input.mapFileHashSnapshot,
          input.playedAt,
          input.playerCount,
          input.difficulty,
          input.durationSeconds,
          input.result,
          input.towerDataStatus,
          input.notes,
          input.createdAt,
          input.updatedAt,
          input.deletedAt,
        );
    } catch (error) {
      throw new BattleRecordRepositoryError({
        code: errorCode(error),
        operation: 'battleRecord.create',
        context: { recordId: input.id, mapId: input.mapId },
        cause: error,
      });
    }

    const created = this.getById(input.id, 'withDeleted', context);
    if (!created) {
      throw new BattleRecordRepositoryError({
        code: 'DATABASE_OPERATION_FAILED',
        operation: 'battleRecord.create.readBack',
        context: { recordId: input.id },
      });
    }
    return created;
  }

  getActiveById(
    id: string,
    context?: RepositoryTransactionContext,
  ): BattleRecord | null {
    return this.getById(id, 'active', context);
  }

  getIncludingDeletedById(
    id: string,
    context?: RepositoryTransactionContext,
  ): BattleRecord | null {
    return this.getById(id, 'withDeleted', context);
  }

  getDeletedById(
    id: string,
    context?: RepositoryTransactionContext,
  ): BattleRecord | null {
    return this.getById(id, 'deletedOnly', context);
  }

  getById(
    id: string,
    scope: BattleRecordDeletionScope = 'active',
    context?: RepositoryTransactionContext,
  ): BattleRecord | null {
    const database = context?.database ?? this.database;
    const row = database
      .prepare(`
        SELECT ${battleRecordColumns}
        FROM battle_records
        WHERE id = ? AND ${deletionPredicate(scope)}
      `)
      .get(id) as BattleRecord | undefined;
    return row ?? null;
  }

  list(filters: BattleRecordFilters = {}): PaginatedResult<BattleRecordListItem> {
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, filters.pageSize ?? 20);
    const { clause, parameters } = buildListWhere(filters);
    const sort = filters.sort ?? { field: 'playedAt', direction: 'desc' };
    const sortColumn = sortColumns[sort.field];
    const direction = sort.direction === 'asc' ? 'ASC' : 'DESC';

    const rows = this.database
      .prepare(`
        SELECT
          ${battleRecordColumns},
          COALESCE(growth.growthTowerCount, 0) AS growthTowerCount,
          COALESCE(hero.heroTowerCount, 0) AS heroTowerCount,
          growth.growthKnownDamageTotal,
          hero.heroKnownDamageTotal,
          CASE
            WHEN growth.growthKnownDamageTotal IS NULL
              AND hero.heroKnownDamageTotal IS NULL
            THEN NULL
            ELSE COALESCE(growth.growthKnownDamageTotal, 0)
              + COALESCE(hero.heroKnownDamageTotal, 0)
          END AS knownDamageTotal
        FROM battle_records br
        LEFT JOIN (
          SELECT
            battle_record_id,
            COUNT(*) AS growthTowerCount,
            SUM(total_damage) AS growthKnownDamageTotal
          FROM battle_record_growth_towers
          GROUP BY battle_record_id
        ) growth ON growth.battle_record_id = br.id
        LEFT JOIN (
          SELECT
            battle_record_id,
            COUNT(*) AS heroTowerCount,
            SUM(total_damage) AS heroKnownDamageTotal
          FROM battle_record_hero_towers
          GROUP BY battle_record_id
        ) hero ON hero.battle_record_id = br.id
        WHERE ${clause}
        ORDER BY ${sortColumn} ${direction}, br.id ASC
        LIMIT ? OFFSET ?
      `)
      .all(...parameters, pageSize, (page - 1) * pageSize) as unknown as BattleRecordListItem[];

    const countRow = this.database
      .prepare(`
        SELECT COUNT(*) AS total
        FROM battle_records br
        WHERE ${clause}
      `)
      .get(...parameters) as { total: number };

    return {
      items: rows,
      page,
      pageSize,
      total: countRow.total,
      totalPages: Math.ceil(countRow.total / pageSize),
    };
  }

  update(
    input: BattleRecordUpdateRow,
    context?: RepositoryTransactionContext,
  ): BattleRecord {
    const database = context?.database ?? this.database;
    const assignments: string[] = [];
    const values: Array<string | number | null> = [];
    const fields = [
      ['mapId', 'map_id'],
      ['mapNameSnapshot', 'map_name_snapshot'],
      ['mapVersionSnapshot', 'map_version_snapshot'],
      ['mapFileHashSnapshot', 'map_file_hash_snapshot'],
      ['playedAt', 'played_at'],
      ['playerCount', 'player_count'],
      ['difficulty', 'difficulty'],
      ['durationSeconds', 'duration_seconds'],
      ['result', 'result'],
      ['towerDataStatus', 'tower_data_status'],
      ['notes', 'notes'],
    ] as const;

    for (const [property, column] of fields) {
      if (Object.hasOwn(input, property)) {
        assignments.push(`${column} = ?`);
        values.push(input[property] ?? null);
      }
    }
    assignments.push('updated_at = ?');
    values.push(input.updatedAt, input.id, input.expectedUpdatedAt);

    try {
      const result = database
        .prepare(`
          UPDATE battle_records
          SET ${assignments.join(', ')}
          WHERE id = ? AND updated_at = ? AND deleted_at IS NULL
        `)
        .run(...values);
      if (result.changes !== 1) {
        this.throwWriteConflict(input.id, input.expectedUpdatedAt, 'battleRecord.update', context);
      }
    } catch (error) {
      if (error instanceof BattleRecordRepositoryError) throw error;
      throw new BattleRecordRepositoryError({
        code: errorCode(error),
        operation: 'battleRecord.update',
        context: { recordId: input.id },
        cause: error,
      });
    }

    const updated = this.getActiveById(input.id, context);
    if (!updated) {
      throw new BattleRecordRepositoryError({
        code: 'DATABASE_OPERATION_FAILED',
        operation: 'battleRecord.update.readBack',
        context: { recordId: input.id },
      });
    }
    return updated;
  }

  softDelete(
    id: string,
    expectedUpdatedAt: string,
    deletedAt: string,
    context?: RepositoryTransactionContext,
  ): BattleRecord {
    const database = context?.database ?? this.database;
    try {
      const result = database
        .prepare(`
          UPDATE battle_records
          SET deleted_at = ?, updated_at = ?
          WHERE id = ? AND updated_at = ? AND deleted_at IS NULL
        `)
        .run(deletedAt, deletedAt, id, expectedUpdatedAt);
      if (result.changes !== 1) {
        this.throwWriteConflict(id, expectedUpdatedAt, 'battleRecord.softDelete', context);
      }
    } catch (error) {
      if (error instanceof BattleRecordRepositoryError) throw error;
      throw new BattleRecordRepositoryError({
        code: errorCode(error),
        operation: 'battleRecord.softDelete',
        context: { recordId: id },
        cause: error,
      });
    }

    const deleted = this.getDeletedById(id, context);
    if (!deleted) {
      throw new BattleRecordRepositoryError({
        code: 'DATABASE_OPERATION_FAILED',
        operation: 'battleRecord.softDelete.readBack',
        context: { recordId: id },
      });
    }
    return deleted;
  }

  insertSnapshot(
    snapshotId: string,
    mapId: string,
    targetId: string,
    snapshotType: BattleRecordSnapshotType,
    snapshot: BattleRecordSnapshot,
    capturedAt: string,
    context?: RepositoryTransactionContext,
  ): void {
    const database = context?.database ?? this.database;
    try {
      database
        .prepare(`
          INSERT INTO data_snapshots (
            id, map_id, snapshot_type, target_id, snapshot_data, created_at
          ) VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(
          snapshotId,
          mapId,
          snapshotType,
          targetId,
          JSON.stringify(snapshot),
          capturedAt,
        );
    } catch (error) {
      throw new BattleRecordRepositoryError({
        code: errorCode(error),
        operation: 'battleRecord.insertSnapshot',
        context: { snapshotId, recordId: targetId, mapId },
        cause: error,
      });
    }
  }

  listSnapshots(
    recordId: string,
    context?: RepositoryTransactionContext,
  ): BattleRecordSnapshot[] {
    const database = context?.database ?? this.database;
    const rows = database
      .prepare(`
        SELECT snapshot_data AS snapshotData
        FROM data_snapshots
        WHERE target_id = ?
          AND snapshot_type IN (
            'battle_record_update',
            'battle_record_map_change',
            'battle_record_delete'
          )
        ORDER BY created_at ASC, id ASC
      `)
      .all(recordId) as unknown as Array<{ snapshotData: string }>;
    return rows.map((row) => JSON.parse(row.snapshotData) as BattleRecordSnapshot);
  }

  getSnapshot(
    snapshotId: string,
    context?: RepositoryTransactionContext,
  ): BattleRecordSnapshot | null {
    const database = context?.database ?? this.database;
    const row = database
      .prepare(`
        SELECT snapshot_data AS snapshotData
        FROM data_snapshots
        WHERE id = ?
          AND snapshot_type IN (
            'battle_record_update',
            'battle_record_map_change',
            'battle_record_delete'
          )
      `)
      .get(snapshotId) as { snapshotData: string } | undefined;
    return row ? (JSON.parse(row.snapshotData) as BattleRecordSnapshot) : null;
  }

  withTransaction<T>(
    operation: (context: RepositoryTransactionContext) => T,
  ): T {
    const context = { database: this.database };
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const result = operation(context);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private throwWriteConflict(
    id: string,
    expectedUpdatedAt: string,
    operation: string,
    context?: RepositoryTransactionContext,
  ): never {
    const existing = this.getIncludingDeletedById(id, context);
    let code: BattleRecordRepositoryErrorCode;
    if (!existing) code = 'RECORD_NOT_FOUND';
    else if (existing.deletedAt !== null) code = 'ALREADY_DELETED';
    else if (existing.updatedAt !== expectedUpdatedAt) code = 'CONCURRENT_UPDATE_CONFLICT';
    else code = 'DATABASE_OPERATION_FAILED';
    throw new BattleRecordRepositoryError({
      code,
      operation,
      context: { recordId: id, expectedUpdatedAt },
    });
  }
}
