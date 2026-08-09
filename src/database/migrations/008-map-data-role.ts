export const mapDataRoleMigration = {
  version: 8,
  name: 'map data role',
  sql: `
    ALTER TABLE maps ADD COLUMN data_role TEXT NOT NULL DEFAULT 'user'
      CHECK(data_role IN ('user', 'baseline', 'bundled_history'));

    CREATE INDEX idx_maps_data_role_modified_at
      ON maps(data_role, deleted_at, file_modified_at DESC, created_at DESC);
  `,
} as const;
