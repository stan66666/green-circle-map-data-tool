import type { DatabaseSync } from 'node:sqlite';

import type {
  HeroTower,
  HeroTowerDeletionScope,
  HeroTowerQuery,
  PersistedHeroTowerInput,
} from '../types/hero-tower.js';

const columns = `
  ht.id,
  ht.map_id AS mapId,
  m.name AS mapName,
  m.version AS mapVersion,
  ht.internal_id AS internalId,
  ht.legacy_id AS legacyId,
  ht.identity_key AS identityKey,
  ht.hero_name AS heroName,
  ht.hero_type AS heroType,
  ht.level,
  ht.attack,
  ht.attack_min AS attackMin,
  ht.attack_max AS attackMax,
  ht.attack_speed AS attackSpeed,
  ht.attack_interval AS attackInterval,
  ht.source_file AS sourceFile,
  ht.needs_manual_review AS needsManualReview,
  ht.range,
  ht.skill_data AS skillData,
  ht.cost,
  ht.tags,
  ht.created_at AS createdAt,
  ht.updated_at AS updatedAt,
  ht.deleted_at AS deletedAt
`;

function deletionPredicate(scope: HeroTowerDeletionScope): string {
  if (scope === 'withDeleted') return '1 = 1';
  if (scope === 'deletedOnly') return 'ht.deleted_at IS NOT NULL';
  return 'ht.deleted_at IS NULL';
}

interface HeroTowerRow extends Omit<HeroTower, 'skillData' | 'tags' | 'needsManualReview'> {
  skillData: string;
  tags: string;
  needsManualReview: number;
}

const sortColumns = {
  name: 'ht.hero_name',
  level: 'ht.level',
  attack: 'ht.attack',
  attackMin: 'ht.attack_min',
  attackMax: 'ht.attack_max',
  attackSpeed: 'ht.attack_speed',
  attackInterval: 'ht.attack_interval',
  range: 'ht.range',
  cost: 'ht.cost',
  updatedAt: 'ht.updated_at',
} as const;

function mapRow(row: HeroTowerRow): HeroTower {
  return {
    ...row,
    needsManualReview: row.needsManualReview === 1,
    skillData: JSON.parse(row.skillData) as Record<string, unknown>,
    tags: JSON.parse(row.tags) as string[],
  };
}

export class HeroTowerRepository {
  constructor(private readonly database: DatabaseSync) {}

  create(input: PersistedHeroTowerInput): HeroTower {
    this.database
      .prepare(`
        INSERT INTO hero_towers (
          id, map_id, internal_id, legacy_id, identity_key, hero_name, hero_type,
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
        input.heroName,
        input.heroType,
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

  replaceFromArtifact(id: string, input: PersistedHeroTowerInput): HeroTower {
    const result = this.database
      .prepare(`
        UPDATE hero_towers SET
          map_id = ?, internal_id = ?, legacy_id = ?, identity_key = ?,
          hero_name = ?, hero_type = ?, level = ?, attack = ?, attack_min = ?,
          attack_max = ?, attack_speed = ?, attack_interval = ?, source_file = ?,
          needs_manual_review = ?, range = ?, skill_data = ?, cost = ?, tags = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        input.mapId,
        input.internalId ?? null,
        input.legacyId ?? null,
        input.identityKey,
        input.heroName,
        input.heroType,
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
    if (result.changes !== 1) throw new Error('英雄塔解析数据更新失败');
    const tower = this.getById(id, 'withDeleted');
    if (!tower) throw new Error('英雄塔解析数据更新后无法读取');
    return tower;
  }

  updateWithSnapshot(
    id: string,
    input: PersistedHeroTowerInput,
    snapshotId: string,
  ): HeroTower {
    const existing = this.requireById(id);
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.insertSnapshot(snapshotId, 'hero_tower_update', existing, input.timestamp);
      const result = this.database
        .prepare(`
          UPDATE hero_towers SET
            map_id = ?, internal_id = ?, legacy_id = ?, identity_key = ?,
            hero_name = ?, hero_type = ?, level = ?, attack = ?, attack_min = ?,
            attack_max = ?, attack_speed = ?, attack_interval = ?, source_file = ?,
            needs_manual_review = ?, range = ?, skill_data = ?, cost = ?, tags = ?, updated_at = ?
          WHERE id = ?
        `)
        .run(
          input.mapId,
          input.internalId ?? null,
          input.legacyId ?? null,
          input.identityKey,
          input.heroName,
          input.heroType,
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
      if (result.changes !== 1) throw new Error('英雄塔更新失败');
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
      this.insertSnapshot(snapshotId, 'hero_tower_delete', existing, timestamp);
      const result = this.database.prepare('DELETE FROM hero_towers WHERE id = ?').run(id);
      if (result.changes !== 1) throw new Error('英雄塔删除失败');
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  getById(
    id: string,
    scope: HeroTowerDeletionScope = 'active',
  ): HeroTower | null {
    const row = this.database
      .prepare(`SELECT ${columns} FROM hero_towers ht JOIN maps m ON m.id = ht.map_id WHERE ht.id = ? AND ${deletionPredicate(scope)}`)
      .get(id) as HeroTowerRow | undefined;
    return row ? mapRow(row) : null;
  }

  findByIdentity(
    mapId: string,
    identityKey: string,
    scope: HeroTowerDeletionScope = 'active',
  ): HeroTower | null {
    const row = this.database
      .prepare(`SELECT ${columns} FROM hero_towers ht JOIN maps m ON m.id = ht.map_id WHERE ht.map_id = ? AND ht.identity_key = ? AND ${deletionPredicate(scope)}`)
      .get(mapId, identityKey) as HeroTowerRow | undefined;
    return row ? mapRow(row) : null;
  }

  mapExists(mapId: string): boolean {
    return Boolean(
      this.database
        .prepare('SELECT id FROM maps WHERE id = ? AND deleted_at IS NULL')
        .get(mapId),
    );
  }

  list(query: HeroTowerQuery = {}): HeroTower[] {
    const where: string[] = [deletionPredicate(query.deletionScope ?? 'active')];
    const parameters: string[] = [];
    if (query.mapId) {
      where.push('ht.map_id = ?');
      parameters.push(query.mapId);
    }
    if (query.search?.trim()) {
      where.push('(ht.hero_name LIKE ? OR ht.internal_id LIKE ? OR ht.legacy_id LIKE ?)');
      const pattern = `%${query.search.trim()}%`;
      parameters.push(pattern, pattern, pattern);
    }
    const sortBy = query.sortBy ?? 'updatedAt';
    const sortColumn = sortColumns[sortBy];
    const direction = query.sortDirection === 'asc' ? 'ASC' : 'DESC';
    const orderBy = sortBy === 'updatedAt'
      ? `m.file_modified_at IS NULL ASC, m.file_modified_at ${direction}, m.created_at ${direction}, ht.hero_name ASC`
      : `${sortColumn} ${direction}, ht.hero_name ASC`;
    const sql = `
      SELECT ${columns}
      FROM hero_towers ht
      JOIN maps m ON m.id = ht.map_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${orderBy}
    `;
    return (this.database.prepare(sql).all(...parameters) as unknown as HeroTowerRow[]).map(mapRow);
  }

  getByIds(
    ids: string[],
    scope: HeroTowerDeletionScope = 'active',
  ): Map<string, HeroTower> {
    if (ids.length === 0) return new Map();
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.database
      .prepare(`
        SELECT ${columns}
        FROM hero_towers ht
        JOIN maps m ON m.id = ht.map_id
        WHERE ht.id IN (${placeholders}) AND ${deletionPredicate(scope)}
        ORDER BY ht.id ASC
      `)
      .all(...ids) as unknown as HeroTowerRow[];
    return new Map(rows.map((row) => {
      const tower = mapRow(row);
      return [tower.id, tower];
    }));
  }

  private requireById(id: string): HeroTower {
    const tower = this.getById(id);
    if (!tower) throw new Error('未找到英雄塔');
    return tower;
  }

  private insertSnapshot(
    snapshotId: string,
    snapshotType: string,
    tower: HeroTower,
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
