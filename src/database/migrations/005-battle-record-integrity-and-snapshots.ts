export const battleRecordIntegrityAndSnapshotsMigration = {
  version: 5,
  name: 'battle_record_integrity_and_snapshots',
  sql: `
    CREATE TEMP TABLE migration_005_empty_battle_guard (
      row_count INTEGER NOT NULL CHECK(row_count = 0)
    );

    INSERT INTO migration_005_empty_battle_guard (row_count)
    SELECT
      (SELECT COUNT(*) FROM battle_records) +
      (SELECT COUNT(*) FROM battle_record_towers);

    DROP TABLE migration_005_empty_battle_guard;

    ALTER TABLE maps ADD COLUMN deleted_at TEXT
      CHECK(deleted_at IS NULL OR length(trim(deleted_at)) > 0);
    ALTER TABLE growth_towers ADD COLUMN deleted_at TEXT
      CHECK(deleted_at IS NULL OR length(trim(deleted_at)) > 0);
    ALTER TABLE hero_towers ADD COLUMN deleted_at TEXT
      CHECK(deleted_at IS NULL OR length(trim(deleted_at)) > 0);

    DROP TABLE battle_record_towers;
    DROP TABLE battle_records;

    CREATE TABLE battle_records (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      map_name_snapshot TEXT NOT NULL CHECK(length(trim(map_name_snapshot)) > 0),
      map_version_snapshot TEXT NOT NULL CHECK(length(trim(map_version_snapshot)) > 0),
      map_file_hash_snapshot TEXT NOT NULL CHECK(length(trim(map_file_hash_snapshot)) > 0),
      played_at TEXT NOT NULL,
      player_count INTEGER
        CHECK(player_count IS NULL OR (typeof(player_count) = 'integer' AND player_count > 0)),
      difficulty TEXT NOT NULL CHECK(length(trim(difficulty)) > 0),
      duration_seconds INTEGER
        CHECK(duration_seconds IS NULL OR (typeof(duration_seconds) = 'integer' AND duration_seconds >= 0)),
      result TEXT NOT NULL CHECK(result IN ('success', 'failure', 'unfinished')),
      tower_data_status TEXT NOT NULL
        CHECK(tower_data_status IN ('not_recorded', 'recorded')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT CHECK(deleted_at IS NULL OR length(trim(deleted_at)) > 0),
      FOREIGN KEY(map_id) REFERENCES maps(id) ON DELETE RESTRICT ON UPDATE RESTRICT
    );

    CREATE INDEX idx_battle_records_active_played_at
      ON battle_records(played_at DESC)
      WHERE deleted_at IS NULL;
    CREATE INDEX idx_battle_records_active_map_played_at
      ON battle_records(map_id, played_at DESC)
      WHERE deleted_at IS NULL;
    CREATE INDEX idx_battle_records_active_result_played_at
      ON battle_records(result, played_at DESC)
      WHERE deleted_at IS NULL;
    CREATE INDEX idx_battle_records_played_at
      ON battle_records(played_at);
    CREATE INDEX idx_battle_records_deleted_at
      ON battle_records(deleted_at);

    CREATE TABLE battle_record_growth_towers (
      id TEXT PRIMARY KEY,
      battle_record_id TEXT NOT NULL,
      growth_tower_id TEXT NOT NULL,
      tower_name_snapshot TEXT NOT NULL CHECK(length(trim(tower_name_snapshot)) > 0),
      tower_internal_id_snapshot TEXT,
      tower_legacy_id_snapshot TEXT,
      tower_identity_key_snapshot TEXT NOT NULL
        CHECK(length(trim(tower_identity_key_snapshot)) > 0),
      tower_type_snapshot TEXT NOT NULL CHECK(length(trim(tower_type_snapshot)) > 0),
      tower_updated_at_snapshot TEXT NOT NULL,
      final_level INTEGER
        CHECK(final_level IS NULL OR (typeof(final_level) = 'integer' AND final_level > 0)),
      total_damage REAL
        CHECK(total_damage IS NULL OR (typeof(total_damage) IN ('integer', 'real') AND total_damage >= 0)),
      kills INTEGER
        CHECK(kills IS NULL OR (typeof(kills) = 'integer' AND kills >= 0)),
      investment REAL
        CHECK(investment IS NULL OR (typeof(investment) IN ('integer', 'real') AND investment >= 0)),
      extra_data TEXT NOT NULL DEFAULT '{}'
        CHECK(json_valid(extra_data) AND json_type(extra_data) = 'object'),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(battle_record_id, growth_tower_id),
      FOREIGN KEY(battle_record_id) REFERENCES battle_records(id)
        ON DELETE CASCADE ON UPDATE RESTRICT,
      FOREIGN KEY(growth_tower_id) REFERENCES growth_towers(id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
    );

    CREATE INDEX idx_battle_record_growth_record_id
      ON battle_record_growth_towers(battle_record_id);
    CREATE INDEX idx_battle_record_growth_tower_record
      ON battle_record_growth_towers(growth_tower_id, battle_record_id);

    CREATE TABLE battle_record_hero_towers (
      id TEXT PRIMARY KEY,
      battle_record_id TEXT NOT NULL,
      hero_tower_id TEXT NOT NULL,
      tower_name_snapshot TEXT NOT NULL CHECK(length(trim(tower_name_snapshot)) > 0),
      tower_internal_id_snapshot TEXT,
      tower_legacy_id_snapshot TEXT,
      tower_identity_key_snapshot TEXT NOT NULL
        CHECK(length(trim(tower_identity_key_snapshot)) > 0),
      tower_type_snapshot TEXT NOT NULL CHECK(length(trim(tower_type_snapshot)) > 0),
      tower_updated_at_snapshot TEXT NOT NULL,
      final_level INTEGER
        CHECK(final_level IS NULL OR (typeof(final_level) = 'integer' AND final_level > 0)),
      total_damage REAL
        CHECK(total_damage IS NULL OR (typeof(total_damage) IN ('integer', 'real') AND total_damage >= 0)),
      kills INTEGER
        CHECK(kills IS NULL OR (typeof(kills) = 'integer' AND kills >= 0)),
      investment REAL
        CHECK(investment IS NULL OR (typeof(investment) IN ('integer', 'real') AND investment >= 0)),
      extra_data TEXT NOT NULL DEFAULT '{}'
        CHECK(json_valid(extra_data) AND json_type(extra_data) = 'object'),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(battle_record_id, hero_tower_id),
      FOREIGN KEY(battle_record_id) REFERENCES battle_records(id)
        ON DELETE CASCADE ON UPDATE RESTRICT,
      FOREIGN KEY(hero_tower_id) REFERENCES hero_towers(id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
    );

    CREATE INDEX idx_battle_record_hero_record_id
      ON battle_record_hero_towers(battle_record_id);
    CREATE INDEX idx_battle_record_hero_tower_record
      ON battle_record_hero_towers(hero_tower_id, battle_record_id);
  `,
} as const;
