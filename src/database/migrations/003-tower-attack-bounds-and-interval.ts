export const towerAttackBoundsMigration = {
  version: 3,
  name: 'tower_attack_bounds_and_interval',
  sql: `
    ALTER TABLE growth_towers ADD COLUMN attack_min REAL;
    ALTER TABLE growth_towers ADD COLUMN attack_max REAL;
    ALTER TABLE growth_towers ADD COLUMN attack_interval REAL;

    ALTER TABLE hero_towers ADD COLUMN attack_min REAL;
    ALTER TABLE hero_towers ADD COLUMN attack_max REAL;
    ALTER TABLE hero_towers ADD COLUMN attack_interval REAL;
  `,
} as const;
