export const mapRepositorySourceCopyMigration = {
  version: 7,
  name: 'map repository source copy',
  sql: `
    ALTER TABLE maps ADD COLUMN repository_file_path TEXT
      CHECK(repository_file_path IS NULL OR trim(repository_file_path) <> '');
  `,
} as const;
