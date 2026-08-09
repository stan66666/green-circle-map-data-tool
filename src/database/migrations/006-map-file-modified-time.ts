export const mapFileModifiedTimeMigration = {
  version: 6,
  name: 'map file modified time',
  sql: `
    ALTER TABLE maps ADD COLUMN file_modified_at TEXT
      CHECK(file_modified_at IS NULL OR trim(file_modified_at) <> '');

    CREATE INDEX idx_maps_file_modified_at
      ON maps(file_modified_at DESC, created_at DESC);
  `,
} as const;
