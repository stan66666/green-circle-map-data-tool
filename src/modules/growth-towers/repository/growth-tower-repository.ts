import type { DatabaseSync } from 'node:sqlite';

import type {
  GrowthTower,
  GrowthTowerDeletionScope,
  GrowthTowerQuery,
  PersistedGrowthTowerInput,
} from '../types/growth-tower.js';

const columns = `
  gt.id,
  gt.map_id AS mapId,
  m.name AS mapName,
  m.version AS mapVersion,
  gt.internal_id AS internalId,
  gt.legacy_id AS legacyId,
  gt.identity_key AS identityKey,
  gt.tower_name AS towerName,
  gt.tower_type AS towerType,
  gt.level,
  gt.attack,
  gt.attack_min AS attackMin,
  gt.attack_max AS attackMax,
  gt.attack_speed AS attackSpeed,
  gt.attack_interval AS attackInterval,
  gt.source_file AS sourceFile,
  gt.needs_manual_review AS needsManualReview,
  gt.range,
  gt.skill_data AS skillData,
  gt.cost,
  gt.tags,
  gt.created_at AS createdAt,
  gt.updated_at AS updatedAt,
  gt.deleted_at AS deletedAt
`;

function deletionPredicate(scope: GrowthTowerDeletionScope): string {
  if (scope === 'withDeleted') return '1 = 1';
  if (scope === 'deletedOnly') return 'gt.deleted_at IS NOT NULL';
  return 'gt.deleted_at IS NULL';
}

interface GrowthTowerRow extends Omit<GrowthTower, 'skillData' | 'tags' | 'needsManualReview'> {
  skillData: string;
  tags: string;
  needsManualReview: number;
}

const sortColumns = {
  name: 'gt.tower_name',
  level: 'gt.level',
  attack: 'gt.attack',
  attackMin: 'gt.attack_min',
  attackMax: 'gt.attack_max',
  attackSpeed: 'gt.attack_speed',
  attackInterval: 'gt.attack_interval',
  range: 'gt.range',
  cost: 'gt.cost',
  updatedAt: 'gt.updated_at',
} as const;

function mapRow(row: GrowthTowerRow): GrowthTower {
  return {
    ...row,
    needsManualReview: row.needsManualReview === 1,
    skillData: JSON.parse(row.skillData) as Record<string, unknown>,
    tags: JSON.parse(row.tags) as string[],
  };
}

export class GrowthTowerRepository {
  constructor(private readonly database: DatabaseSync) {}

  create(input: PersistedGrowthTowerInput): GrowthTower {
    this.database
      .prepare(`
        INSERT INTO growth_towers (
          id, map_id, internal_id, legacy_id, identity_key, tower_name, tower_type,
          level, attack, attack_min, attack_max, attack_speed, attack_interval,
          source_file, needs_manual_review, range, skill_data, cost, tags, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.id,
        input.mapId,
        input.internalId ?? null,
        input.legacyId ?? null,
        input.identityKey,
        input.towerName,
        input.towerType,
        input.level,
        input.attack,
        input.attackMin,
        input.attackMax,
        input.attackSpeed,
        input.attackInterval,
        input.sourceFile,
        input.needsManualReview ? 1 : 0,
        input.range,
        JSON.stringify(input.skillData),
        input.cost,
        JSON.stringify(input.tags),
        input.timestamp,
        input.timestamp,
      );
    return this.requireById(input.id);
  }

  replaceFromArtifact(id: string, input: PersistedGrowthTowerInput): GrowthTower {
    const result = this.database
      .prepare(`
        UPDATE growth_towers SET
          map_id = ?, internal_id = ?, legacy_id = ?, identity_key = ?,
          tower_name = ?, tower_type = ?, level = ?, attack = ?, attack_min = ?,
          attack_max = ?, attack_speed = ?, attack_interval = ?, source_file = ?,
          needs_manual_review = ?, range = ?, skill_data = ?, cost = ?, tags = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        input.mapId,
        input.internalId ?? null,
        input.legacyId ?? null,
        input.identityKey,
        input.towerName,
        input.towerType,
        input.level,
        input.attack,
        input.attackMin,
        input.attackMax,
        input.attackSpeed,
        input.attackInterval,
        input.sourceFile,
        input.needsManualReview ? 1 : 0,
        input.range,
        JSON.stringify(input.skillData),
        input.cost,
        JSON.stringify(input.tags),
        input.timestamp,
        id,
      );
    if (result.changes !== 1) throw new Error('成长塔解析数据更新失败');
    const tower = this.getById(id, 'withDeleted');
    if (!tower) throw new Error('成长塔解析数据更新后无法读取');
    return tower;
  }

  updateWithSnapshot(
    id: string,
    input: PersistedGrowthTowerInput,
    snapshotId: string,
  ): GrowthTower {
    const existing = this.requireById(id);
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.insertSnapshot(snapshotId, 'growth_tower_update', existing, input.timestamp);
      const result = this.database
        .prepare(`
          UPDATE growth_towers SET
            map_id = ?, internal_id = ?, legacy_id = ?, identity_key = ?,
            tower_name = ?, tower_type = ?, level = ?, attack = ?, attack_min = ?,
            attack_max = ?, attack_speed = ?, attack_interval = ?, source_file = ?,
            needs_manual_review = ?, range = ?, skill_data = ?, cost = ?, tags = ?, updated_at = ?
          WHERE id = ?
        `)
        .run(
          input.mapId,
          input.internalId ?? null,
          input.legacyId ?? null,
          input.identityKey,
          input.towerName,
          input.towerType,
          input.level,
          input.attack,
          input.attackMin,
          input.attackMax,
          input.attackSpeed,
          input.attackInterval,
          input.sourceFile,
          input.needsManualReview ? 1 : 0,
          input.range,
          JSON.stringify(input.skillData),
          input.cost,
          JSON.stringify(input.tags),
          input.timestamp,
          id,
        );
      if (result.changes !== 1) {
        throw new Error('成长塔更新失败');
      }
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
    return this.requireById(id);
  }

  deleteWithSnapshot(id: string, snapshotId: string, timestamp: string): void {
    const existing = this.requireById(id);
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.insertSnapshot(snapshotId, 'growth_tower_delete', existing, timestamp);
      const result = this.database.prepare('DELETE FROM growth_towers WHERE id = ?').run(id);
      if (result.changes !== 1) {
        throw new Error('成长塔删除失败');
      }
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  getById(
    id: string,
    scope: GrowthTowerDeletionScope = 'active',
  ): GrowthTower | null {
    const row = this.database
      .prepare(`SELECT ${columns} FROM growth_towers gt JOIN maps m ON m.id = gt.map_id WHERE gt.id = ? AND ${deletionPredicate(scope)}`)
      .get(id) as GrowthTowerRow | undefined;
    return row ? mapRow(row) : null;
  }

  findByIdentity(
    mapId: string,
    identityKey: string,
    scope: GrowthTowerDeletionScope = 'active',
  ): GrowthTower | null {
    const row = this.database
      .prepare(`SELECT ${columns} FROM growth_towers gt JOIN maps m ON m.id = gt.map_id WHERE gt.map_id = ? AND gt.identity_key = ? AND ${deletionPredicate(scope)}`)
      .get(mapId, identityKey) as GrowthTowerRow | undefined;
    return row ? mapRow(row) : null;
  }

  mapExists(mapId: string): boolean {
    return Boolean(
      this.database
        .prepare('SELECT id FROM maps WHERE id = ? AND deleted_at IS NULL')
        .get(mapId),
    );
  }

  list(query: GrowthTowerQuery = {}): GrowthTower[] {
    const where: string[] = [
      deletionPredicate(query.deletionScope ?? 'active'),
      `NOT EXISTS (
        SELECT 1 FROM json_each(gt.tags) classification
        WHERE classification.value = '分类塔'
      )`,
    ];
    const parameters: string[] = [];
    if (query.mapId) {
      where.push('gt.map_id = ?');
      parameters.push(query.mapId);
    }
    if (query.search?.trim()) {
      where.push('(gt.tower_name LIKE ? OR gt.internal_id LIKE ? OR gt.legacy_id LIKE ?)');
      const pattern = `%${query.search.trim()}%`;
      parameters.push(pattern, pattern, pattern);
    }
    const sortBy = query.sortBy ?? 'updatedAt';
    const sortColumn = sortColumns[sortBy];
    const direction = query.sortDirection === 'asc' ? 'ASC' : 'DESC';
    const orderBy = sortBy === 'updatedAt'
      ? `m.file_modified_at IS NULL ASC, m.file_modified_at ${direction}, m.created_at ${direction}, gt.tower_name ASC`
      : `${sortColumn} ${direction}, gt.tower_name ASC`;
    const sql = `
      SELECT ${columns}
      FROM growth_towers gt
      JOIN maps m ON m.id = gt.map_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${orderBy}
    `;
    return (this.database.prepare(sql).all(...parameters) as unknown as GrowthTowerRow[]).map(mapRow);
  }

  getByIds(
    ids: string[],
    scope: GrowthTowerDeletionScope = 'active',
  ): Map<string, GrowthTower> {
    if (ids.length === 0) return new Map();
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.database
      .prepare(`
        SELECT ${columns}
        FROM growth_towers gt
        JOIN maps m ON m.id = gt.map_id
        WHERE gt.id IN (${placeholders}) AND ${deletionPredicate(scope)}
        ORDER BY gt.id ASC
      `)
      .all(...ids) as unknown as GrowthTowerRow[];
    return new Map(rows.map((row) => {
      const tower = mapRow(row);
      return [tower.id, tower];
    }));
  }

  private requireById(id: string): GrowthTower {
    const tower = this.getById(id);
    if (!tower) {
      throw new Error('未找到成长塔');
    }
    return tower;
  }

  private insertSnapshot(
    snapshotId: string,
    snapshotType: string,
    tower: GrowthTower,
    timestamp: string,
  ): void {
    this.database
      .prepare(`
        INSERT INTO data_snapshots (
          id, map_id, snapshot_type, target_id, snapshot_data, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(snapshotId, tower.mapId, snapshotType, tower.id, JSON.stringify(tower), timestamp);
  }
}
