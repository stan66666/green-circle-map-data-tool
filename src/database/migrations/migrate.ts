import type { DatabaseSync } from 'node:sqlite';

import { initialSchemaMigration } from './001-initial-schema.js';
import { towerIdentityMigration } from './002-tower-identity-and-migration-batches.js';
import { towerAttackBoundsMigration } from './003-tower-attack-bounds-and-interval.js';
import { towerSourceAndReviewMigration } from './004-tower-source-and-review.js';
import { battleRecordIntegrityAndSnapshotsMigration } from './005-battle-record-integrity-and-snapshots.js';
import { mapFileModifiedTimeMigration } from './006-map-file-modified-time.js';
import { mapRepositorySourceCopyMigration } from './007-map-repository-source-copy.js';
import { mapDataRoleMigration } from './008-map-data-role.js';

const migrations = [
  initialSchemaMigration,
  towerIdentityMigration,
  towerAttackBoundsMigration,
  towerSourceAndReviewMigration,
  battleRecordIntegrityAndSnapshotsMigration,
  mapFileModifiedTimeMigration,
  mapRepositorySourceCopyMigration,
  mapDataRoleMigration,
];

export const latestMigrationVersion = migrations.at(-1)?.version ?? 0;

export function hasPendingMigrations(database: DatabaseSync): boolean {
  const migrationTable = database
    .prepare(`
      SELECT 1 AS present
      FROM sqlite_master
      WHERE type = 'table' AND name = 'schema_migrations'
    `)
    .get();

  if (!migrationTable) {
    return latestMigrationVersion > 0;
  }

  const row = database
    .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
    .get() as { version: number };
  return row.version < latestMigrationVersion;
}

export function runMigrations(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  for (const migration of migrations) {
    const existing = database
      .prepare('SELECT version FROM schema_migrations WHERE version = ?')
      .get(migration.version);

    if (existing) {
      continue;
    }

    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(migration.sql);
      database
        .prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        )
        .run(migration.version, migration.name, new Date().toISOString());
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
}
