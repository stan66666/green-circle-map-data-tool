export const towerSourceAndReviewMigration = {
  version: 4,
  name: 'tower_source_and_review',
  sql: `
    ALTER TABLE growth_towers ADD COLUMN source_file TEXT NOT NULL DEFAULT '';
    ALTER TABLE growth_towers ADD COLUMN needs_manual_review INTEGER NOT NULL DEFAULT 0 CHECK(needs_manual_review IN (0, 1));

    ALTER TABLE hero_towers ADD COLUMN source_file TEXT NOT NULL DEFAULT '';
    ALTER TABLE hero_towers ADD COLUMN needs_manual_review INTEGER NOT NULL DEFAULT 0 CHECK(needs_manual_review IN (0, 1));
  `,
} as const;
