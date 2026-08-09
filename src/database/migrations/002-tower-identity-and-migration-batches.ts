export const towerIdentityMigration = {
  version: 2,
  name: 'tower_identity_and_migration_batches',
  sql: `
    ALTER TABLE growth_towers ADD COLUMN internal_id TEXT;
    ALTER TABLE growth_towers ADD COLUMN legacy_id TEXT;
    ALTER TABLE growth_towers ADD COLUMN identity_key TEXT;

    UPDATE growth_towers
    SET identity_key = 'record:' || id
    WHERE identity_key IS NULL OR identity_key = '';

    CREATE UNIQUE INDEX uq_growth_towers_map_identity
      ON growth_towers(map_id, identity_key);

    ALTER TABLE hero_towers ADD COLUMN internal_id TEXT;
    ALTER TABLE hero_towers ADD COLUMN legacy_id TEXT;
    ALTER TABLE hero_towers ADD COLUMN identity_key TEXT;

    UPDATE hero_towers
    SET identity_key = 'record:' || id
    WHERE identity_key IS NULL OR identity_key = '';

    CREATE UNIQUE INDEX uq_hero_towers_map_identity
      ON hero_towers(map_id, identity_key);

    CREATE TABLE migration_batches (
      id TEXT PRIMARY KEY,
      batch_fingerprint TEXT NOT NULL UNIQUE,
      preview_fingerprint TEXT NOT NULL,
      source_version TEXT NOT NULL,
      source_file_hash TEXT NOT NULL,
      backup_path TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')),
      summary_data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE INDEX idx_migration_batches_created_at
      ON migration_batches(created_at DESC);
  `,
} as const;
