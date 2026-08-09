export const initialSchemaMigration = {
  version: 1,
  name: 'initial_schema',
  sql: `
    CREATE TABLE map_series (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX idx_map_series_name ON map_series(name);

    CREATE TABLE maps (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      name TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '',
      file_path TEXT NOT NULL,
      file_hash TEXT NOT NULL UNIQUE,
      file_size INTEGER NOT NULL CHECK(file_size >= 0),
      data_directory TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY(series_id) REFERENCES map_series(id) ON DELETE RESTRICT
    );

    CREATE INDEX idx_maps_series_id ON maps(series_id);
    CREATE INDEX idx_maps_created_at ON maps(created_at DESC);

    CREATE TABLE growth_towers (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      tower_name TEXT NOT NULL,
      tower_type TEXT NOT NULL DEFAULT '',
      level INTEGER,
      attack REAL,
      attack_speed REAL,
      range REAL,
      skill_data TEXT NOT NULL DEFAULT '{}',
      cost REAL,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(map_id) REFERENCES maps(id) ON DELETE RESTRICT
    );

    CREATE INDEX idx_growth_towers_map_id ON growth_towers(map_id);

    CREATE TABLE hero_towers (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      hero_name TEXT NOT NULL,
      hero_type TEXT NOT NULL DEFAULT '',
      level INTEGER,
      attack REAL,
      attack_speed REAL,
      range REAL,
      skill_data TEXT NOT NULL DEFAULT '{}',
      cost REAL,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(map_id) REFERENCES maps(id) ON DELETE RESTRICT
    );

    CREATE INDEX idx_hero_towers_map_id ON hero_towers(map_id);

    CREATE TABLE battle_records (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      played_at TEXT NOT NULL,
      player_count INTEGER,
      difficulty TEXT NOT NULL DEFAULT '',
      duration INTEGER,
      result TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY(map_id) REFERENCES maps(id) ON DELETE RESTRICT
    );

    CREATE INDEX idx_battle_records_map_id ON battle_records(map_id);
    CREATE INDEX idx_battle_records_played_at ON battle_records(played_at DESC);

    CREATE TABLE battle_record_towers (
      id TEXT PRIMARY KEY,
      battle_record_id TEXT NOT NULL,
      tower_category TEXT NOT NULL CHECK(tower_category IN ('growth', 'hero')),
      tower_id TEXT NOT NULL,
      final_level INTEGER,
      total_damage REAL,
      kills INTEGER,
      investment REAL,
      extra_data TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY(battle_record_id) REFERENCES battle_records(id) ON DELETE CASCADE
    );

    CREATE INDEX idx_battle_record_towers_record_id
      ON battle_record_towers(battle_record_id);

    CREATE TABLE data_snapshots (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      snapshot_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      snapshot_data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(map_id) REFERENCES maps(id) ON DELETE RESTRICT
    );

    CREATE INDEX idx_data_snapshots_target
      ON data_snapshots(snapshot_type, target_id, created_at DESC);

    CREATE TABLE comparison_results (
      id TEXT PRIMARY KEY,
      comparison_type TEXT NOT NULL,
      left_target_id TEXT NOT NULL,
      right_target_id TEXT NOT NULL,
      result_data TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `,
} as const;
