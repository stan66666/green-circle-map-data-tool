import { DatabaseSync } from 'node:sqlite';

import type { MigrationPreview } from './types.js';

interface TowerRow {
  category: 'growth' | 'hero';
  internalId: string | null;
  towerName: string;
  towerType: string;
  mapId: string;
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
  attackSpeed: number | null;
  attackInterval: number | null;
  skillData: string;
  sourceFile: string;
  needsManualReview: number;
}

export interface PostMigrationStats {
  maps: number;
  growth: number;
  hero: number;
  total: number;
  batches: number;
  bladeGrowth: number;
  bladeHero: number;
  duplicateGrowthIds: number;
  duplicateHeroIds: number;
  attackIntervals: number;
  attackSpeeds: number;
  differentBounds: number;
  sameBounds: number;
  exactSkills: number;
  orphanMaps: number;
  missingRequired: number;
  sourceFilesPreserved: number;
  manualReviewPreserved: number;
}

function queryNumber(database: DatabaseSync, sql: string): number {
  return (database.prepare(sql).get() as { count: number }).count;
}

export function verifyPostMigration(databasePath: string, preview: MigrationPreview): PostMigrationStats {
  const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
  try {
    const rows = database.prepare(`
      SELECT 'growth' AS category, internal_id AS internalId, tower_name AS towerName,
        tower_type AS towerType, map_id AS mapId, attack, attack_min AS attackMin,
        attack_max AS attackMax, attack_speed AS attackSpeed, attack_interval AS attackInterval,
        skill_data AS skillData, source_file AS sourceFile,
        needs_manual_review AS needsManualReview
      FROM growth_towers
      UNION ALL
      SELECT 'hero' AS category, internal_id AS internalId, hero_name AS towerName,
        hero_type AS towerType, map_id AS mapId, attack, attack_min AS attackMin,
        attack_max AS attackMax, attack_speed AS attackSpeed, attack_interval AS attackInterval,
        skill_data AS skillData, source_file AS sourceFile,
        needs_manual_review AS needsManualReview
      FROM hero_towers
    `).all() as unknown as TowerRow[];
    const candidates = new Map(preview.items.map((item) => [`${item.category}:${item.input.internalId}`, item]));
    let exactSkills = 0;
    let sourceFilesPreserved = 0;
    let manualReviewPreserved = 0;
    for (const row of rows) {
      const item = candidates.get(`${row.category}:${row.internalId}`);
      if (!item) throw new Error(`数据库出现未在 dry-run 中的塔：${row.category}:${row.internalId}`);
      const comparable = {
        towerName: row.towerName, towerType: row.towerType, mapId: row.mapId,
        attack: row.attack, attackMin: row.attackMin, attackMax: row.attackMax,
        attackSpeed: row.attackSpeed, attackInterval: row.attackInterval,
      };
      const expected = {
        towerName: item.input.towerName, towerType: item.input.towerType, mapId: item.input.mapId,
        attack: item.input.attack, attackMin: item.input.attackMin, attackMax: item.input.attackMax,
        attackSpeed: item.input.attackSpeed, attackInterval: item.input.attackInterval,
      };
      if (JSON.stringify(comparable) !== JSON.stringify(expected)) throw new Error(`迁移后字段不一致：${row.category}:${row.internalId}`);
      const skillData = JSON.parse(row.skillData) as Record<string, unknown>;
      if (JSON.stringify(skillData.items) === JSON.stringify(item.input.skillData.items)) exactSkills += 1;
      if (row.sourceFile === item.sourceFile) sourceFilesPreserved += 1;
      if ((row.needsManualReview === 1) === item.needsManualReview) manualReviewPreserved += 1;
    }
    const stats: PostMigrationStats = {
      maps: queryNumber(database, 'SELECT COUNT(*) AS count FROM maps'),
      growth: queryNumber(database, 'SELECT COUNT(*) AS count FROM growth_towers'),
      hero: queryNumber(database, 'SELECT COUNT(*) AS count FROM hero_towers'),
      total: rows.length,
      batches: queryNumber(database, 'SELECT COUNT(*) AS count FROM migration_batches'),
      bladeGrowth: queryNumber(database, "SELECT COUNT(*) AS count FROM growth_towers WHERE internal_id = 'h02S'"),
      bladeHero: queryNumber(database, "SELECT COUNT(*) AS count FROM hero_towers WHERE internal_id = 'h02S'"),
      duplicateGrowthIds: queryNumber(database, 'SELECT COUNT(*) AS count FROM (SELECT map_id, internal_id FROM growth_towers GROUP BY map_id, internal_id HAVING COUNT(*) > 1)'),
      duplicateHeroIds: queryNumber(database, 'SELECT COUNT(*) AS count FROM (SELECT map_id, internal_id FROM hero_towers GROUP BY map_id, internal_id HAVING COUNT(*) > 1)'),
      attackIntervals: queryNumber(database, 'SELECT (SELECT COUNT(*) FROM growth_towers WHERE attack_interval IS NOT NULL) + (SELECT COUNT(*) FROM hero_towers WHERE attack_interval IS NOT NULL) AS count'),
      attackSpeeds: queryNumber(database, 'SELECT (SELECT COUNT(*) FROM growth_towers WHERE attack_speed IS NOT NULL) + (SELECT COUNT(*) FROM hero_towers WHERE attack_speed IS NOT NULL) AS count'),
      differentBounds: queryNumber(database, 'SELECT (SELECT COUNT(*) FROM growth_towers WHERE attack_min <> attack_max AND attack IS NULL) + (SELECT COUNT(*) FROM hero_towers WHERE attack_min <> attack_max AND attack IS NULL) AS count'),
      sameBounds: queryNumber(database, 'SELECT (SELECT COUNT(*) FROM growth_towers WHERE attack_min = attack_max AND attack = attack_min) + (SELECT COUNT(*) FROM hero_towers WHERE attack_min = attack_max AND attack = attack_min) AS count'),
      exactSkills,
      orphanMaps: queryNumber(database, 'SELECT (SELECT COUNT(*) FROM growth_towers gt LEFT JOIN maps m ON m.id = gt.map_id WHERE m.id IS NULL) + (SELECT COUNT(*) FROM hero_towers ht LEFT JOIN maps m ON m.id = ht.map_id WHERE m.id IS NULL) AS count'),
      missingRequired: queryNumber(database, "SELECT (SELECT COUNT(*) FROM growth_towers WHERE internal_id IS NULL OR TRIM(internal_id) = '' OR TRIM(tower_name) = '' OR map_id IS NULL) + (SELECT COUNT(*) FROM hero_towers WHERE internal_id IS NULL OR TRIM(internal_id) = '' OR TRIM(hero_name) = '' OR map_id IS NULL) AS count"),
      sourceFilesPreserved,
      manualReviewPreserved,
    };
    const expectedStats: Partial<PostMigrationStats> = {
      maps: 1, growth: 17, hero: 34, total: 51, batches: 1,
      bladeGrowth: 1, bladeHero: 0, duplicateGrowthIds: 0, duplicateHeroIds: 0,
      attackIntervals: 51, attackSpeeds: 0, differentBounds: 37, sameBounds: 14,
      exactSkills: 51, orphanMaps: 0, missingRequired: 0,
      sourceFilesPreserved: 51, manualReviewPreserved: 51,
    };
    for (const [field, expected] of Object.entries(expectedStats)) {
      if (stats[field as keyof PostMigrationStats] !== expected) throw new Error(`迁移后完整性失败：${field}=${stats[field as keyof PostMigrationStats]}，预期=${expected}`);
    }
    return stats;
  } finally {
    database.close();
  }
}
