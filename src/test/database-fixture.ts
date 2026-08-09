import { DatabaseSync } from 'node:sqlite';

import { initialSchemaMigration } from '../database/migrations/001-initial-schema.js';
import { towerIdentityMigration } from '../database/migrations/002-tower-identity-and-migration-batches.js';
import { towerAttackBoundsMigration } from '../database/migrations/003-tower-attack-bounds-and-interval.js';
import { towerSourceAndReviewMigration } from '../database/migrations/004-tower-source-and-review.js';
import { runMigrations } from '../database/migrations/migrate.js';

const version4Migrations = [
  initialSchemaMigration,
  towerIdentityMigration,
  towerAttackBoundsMigration,
  towerSourceAndReviewMigration,
];

export function createTestDatabase(): DatabaseSync {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON;');
  runMigrations(database);
  return database;
}

export function createVersion4Database(
  databasePath = ':memory:',
): DatabaseSync {
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA foreign_keys = ON;');
  database.exec(`
    CREATE TABLE schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  for (const migration of version4Migrations) {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(migration.sql);
      database
        .prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        )
        .run(migration.version, migration.name, '2026-07-13T00:00:00.000Z');
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      database.close();
      throw error;
    }
  }

  return database;
}

export function insertTestMap(
  database: DatabaseSync,
  mapId = 'map-1',
  seriesId = 'series-1',
  name = '绿色循环圈外传',
  version = '1.0',
): void {
  const timestamp = '2026-07-11T10:00:00.000Z';
  database
    .prepare(
      'INSERT OR IGNORE INTO map_series (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    )
    .run(seriesId, name, timestamp, timestamp);
  database
    .prepare(`
      INSERT INTO maps (
        id, series_id, name, version, file_path, file_hash, file_size,
        data_directory, created_at, updated_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')
    `)
    .run(
      mapId,
      seriesId,
      name,
      version,
      `C:\\maps\\${mapId}.w3x`,
      `hash-${mapId}`,
      100,
      `C:\\app_data\\maps\\${mapId}`,
      timestamp,
      timestamp,
    );
}

export function insertVersion4TowerCatalog(database: DatabaseSync): void {
  const timestamp = '2026-07-11T10:00:00.000Z';
  insertTestMap(database);

  database
    .prepare(`
      INSERT INTO growth_towers (
        id, map_id, tower_name, tower_type, level, attack, attack_speed, range,
        skill_data, cost, tags, created_at, updated_at, internal_id, legacy_id,
        identity_key, attack_min, attack_max, attack_interval, source_file,
        needs_manual_review
      ) VALUES (
        'growth-1', 'map-1', '剑圣塔1级', '成长塔', 1, NULL, NULL, 500,
        '[]', 1000, '[]', ?, ?, 'shared-internal-id', 'growth-legacy-1',
        'internal:shared-internal-id', 10, 20, 1.5, 'growth_towers.json', 0
      )
    `)
    .run(timestamp, timestamp);

  database
    .prepare(`
      INSERT INTO hero_towers (
        id, map_id, hero_name, hero_type, level, attack, attack_speed, range,
        skill_data, cost, tags, created_at, updated_at, internal_id, legacy_id,
        identity_key, attack_min, attack_max, attack_interval, source_file,
        needs_manual_review
      ) VALUES (
        'hero-1', 'map-1', '水魔', '英雄塔', 1, NULL, NULL, 500,
        '[]', 1000, '[]', ?, ?, 'shared-internal-id', 'hero-legacy-1',
        'internal:shared-internal-id', 30, 40, 1.2, 'hero_towers.json', 0
      )
    `)
    .run(timestamp, timestamp);
}
