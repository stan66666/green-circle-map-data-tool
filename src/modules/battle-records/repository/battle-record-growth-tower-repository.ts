import type { DatabaseSync } from 'node:sqlite';

import type {
  BattleRecordDeletionScope,
  BattleRecordGrowthTower,
  BattleRecordGrowthTowerCreateRow,
  RepositoryTransactionContext,
} from '../types/battle-record.js';
import {
  BattleRecordRepositoryError,
  type BattleRecordRepositoryErrorCode,
} from '../types/battle-record-error.js';

const columns = `
  id,
  battle_record_id AS battleRecordId,
  growth_tower_id AS growthTowerId,
  tower_name_snapshot AS towerNameSnapshot,
  tower_internal_id_snapshot AS towerInternalIdSnapshot,
  tower_legacy_id_snapshot AS towerLegacyIdSnapshot,
  tower_identity_key_snapshot AS towerIdentityKeySnapshot,
  tower_type_snapshot AS towerTypeSnapshot,
  tower_updated_at_snapshot AS towerUpdatedAtSnapshot,
  final_level AS finalLevel,
  total_damage AS totalDamage,
  kills,
  investment,
  extra_data AS extraData,
  created_at AS createdAt,
  updated_at AS updatedAt
`;

interface GrowthTowerRow extends Omit<BattleRecordGrowthTower, 'extraData'> {
  extraData: string;
}

function mapRow(row: GrowthTowerRow): BattleRecordGrowthTower {
  return { ...row, extraData: JSON.parse(row.extraData) as Record<string, unknown> };
}

function mapError(error: unknown): BattleRecordRepositoryErrorCode {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes('UNIQUE constraint failed') &&
    message.includes('battle_record_growth_towers.battle_record_id') &&
    message.includes('battle_record_growth_towers.growth_tower_id')
  ) {
    return 'DUPLICATE_GROWTH_TOWER_DETAIL';
  }
  if (message.includes('FOREIGN KEY constraint failed')) return 'FOREIGN_KEY_VIOLATION';
  if (message.includes('constraint failed')) return 'CONSTRAINT_VIOLATION';
  return 'DATABASE_OPERATION_FAILED';
}

function referencePredicate(scope: BattleRecordDeletionScope): string {
  if (scope === 'withDeleted') return '1 = 1';
  if (scope === 'deletedOnly') return 'br.deleted_at IS NOT NULL';
  return 'br.deleted_at IS NULL';
}

export class BattleRecordGrowthTowerRepository {
  constructor(private readonly database: DatabaseSync) {}

  create(
    input: BattleRecordGrowthTowerCreateRow,
    context?: RepositoryTransactionContext,
  ): BattleRecordGrowthTower {
    const database = context?.database ?? this.database;
    try {
      database
        .prepare(`
          INSERT INTO battle_record_growth_towers (
            id, battle_record_id, growth_tower_id, tower_name_snapshot,
            tower_internal_id_snapshot, tower_legacy_id_snapshot,
            tower_identity_key_snapshot, tower_type_snapshot,
            tower_updated_at_snapshot, final_level, total_damage, kills,
            investment, extra_data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.id,
          input.battleRecordId,
          input.growthTowerId,
          input.towerNameSnapshot,
          input.towerInternalIdSnapshot,
          input.towerLegacyIdSnapshot,
          input.towerIdentityKeySnapshot,
          input.towerTypeSnapshot,
          input.towerUpdatedAtSnapshot,
          input.finalLevel,
          input.totalDamage,
          input.kills,
          input.investment,
          JSON.stringify(input.extraData),
          input.createdAt,
          input.updatedAt,
        );
    } catch (error) {
      if (error instanceof BattleRecordRepositoryError) throw error;
      throw new BattleRecordRepositoryError({
        code: mapError(error),
        operation: 'battleRecordGrowthTower.create',
        context: {
          detailId: input.id,
          recordId: input.battleRecordId,
          growthTowerId: input.growthTowerId,
        },
        cause: error,
      });
    }

    const created = this.findByRecordAndTower(
      input.battleRecordId,
      input.growthTowerId,
      context,
    );
    if (!created) {
      throw new BattleRecordRepositoryError({
        code: 'DATABASE_OPERATION_FAILED',
        operation: 'battleRecordGrowthTower.create.readBack',
        context: { detailId: input.id },
      });
    }
    return created;
  }

  createMany(
    items: BattleRecordGrowthTowerCreateRow[],
    context?: RepositoryTransactionContext,
  ): BattleRecordGrowthTower[] {
    if (items.length === 0) return [];
    return this.runWrite(
      (transaction) => items.map((item) => this.create(item, transaction)),
      context,
    );
  }

  listByBattleRecordId(
    recordId: string,
    context?: RepositoryTransactionContext,
  ): BattleRecordGrowthTower[] {
    return this.listByRecordIds([recordId], context).get(recordId) ?? [];
  }

  listByRecordIds(
    recordIds: string[],
    context?: RepositoryTransactionContext,
  ): Map<string, BattleRecordGrowthTower[]> {
    const result = new Map<string, BattleRecordGrowthTower[]>();
    for (const recordId of recordIds) result.set(recordId, []);
    if (recordIds.length === 0) return result;

    const database = context?.database ?? this.database;
    const placeholders = recordIds.map(() => '?').join(', ');
    const rows = database
      .prepare(`
        SELECT ${columns}
        FROM battle_record_growth_towers
        WHERE battle_record_id IN (${placeholders})
        ORDER BY battle_record_id ASC, created_at ASC, id ASC
      `)
      .all(...recordIds) as unknown as GrowthTowerRow[];
    for (const row of rows) {
      result.get(row.battleRecordId)?.push(mapRow(row));
    }
    return result;
  }

  findByRecordAndTower(
    recordId: string,
    growthTowerId: string,
    context?: RepositoryTransactionContext,
  ): BattleRecordGrowthTower | null {
    const database = context?.database ?? this.database;
    const row = database
      .prepare(`
        SELECT ${columns}
        FROM battle_record_growth_towers
        WHERE battle_record_id = ? AND growth_tower_id = ?
      `)
      .get(recordId, growthTowerId) as GrowthTowerRow | undefined;
    return row ? mapRow(row) : null;
  }

  deleteByBattleRecordId(
    recordId: string,
    context?: RepositoryTransactionContext,
  ): number {
    const database = context?.database ?? this.database;
    const result = database
      .prepare('DELETE FROM battle_record_growth_towers WHERE battle_record_id = ?')
      .run(recordId);
    return Number(result.changes);
  }

  deleteForRecord(
    recordId: string,
    context?: RepositoryTransactionContext,
  ): number {
    return this.deleteByBattleRecordId(recordId, context);
  }

  replaceForRecord(
    recordId: string,
    items: BattleRecordGrowthTowerCreateRow[],
    context?: RepositoryTransactionContext,
  ): BattleRecordGrowthTower[] {
    return this.runWrite((transaction) => {
      this.deleteByBattleRecordId(recordId, transaction);
      return items.map((item) => this.create(item, transaction));
    }, context);
  }

  hasTowerReference(
    growthTowerId: string,
    scope: BattleRecordDeletionScope = 'active',
    context?: RepositoryTransactionContext,
  ): boolean {
    const database = context?.database ?? this.database;
    return Boolean(
      database
        .prepare(`
          SELECT 1
          FROM battle_record_growth_towers detail
          JOIN battle_records br ON br.id = detail.battle_record_id
          WHERE detail.growth_tower_id = ?
            AND ${referencePredicate(scope)}
          LIMIT 1
        `)
        .get(growthTowerId),
    );
  }

  private runWrite<T>(
    operation: (context: RepositoryTransactionContext) => T,
    context?: RepositoryTransactionContext,
  ): T {
    if (context) return operation(context);

    const transaction = { database: this.database };
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const result = operation(transaction);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }
}
