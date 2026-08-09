import { DatabaseSync } from 'node:sqlite';

import {
  createVersion4Database,
  insertVersion4TowerCatalog,
} from '../../test/database-fixture.js';
import { runMigrations } from '../migrations/migrate.js';

interface BattleInput {
  mapId?: string;
  playerCount?: number | null;
  difficulty?: string | null;
  durationSeconds?: number | null;
  result?: string;
  towerDataStatus?: string;
}

const timestamp = '2026-07-13T01:00:00.000Z';

function tableNames(database: DatabaseSync): string[] {
  return (
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
  ).map((row) => row.name);
}

function columnNames(database: DatabaseSync, table: string): string[] {
  return (
    database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  ).map((column) => column.name);
}

function indexNames(database: DatabaseSync): string[] {
  return (
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name")
      .all() as Array<{ name: string }>
  ).map((index) => index.name);
}

function foreignKeys(
  database: DatabaseSync,
  table: string,
): Array<{
  table: string;
  from: string;
  to: string;
  on_update: string;
  on_delete: string;
}> {
  return database.prepare(`PRAGMA foreign_key_list(${table})`).all() as Array<{
    table: string;
    from: string;
    to: string;
    on_update: string;
    on_delete: string;
  }>;
}

function createMigratedDatabase(): DatabaseSync {
  const database = createVersion4Database();
  insertVersion4TowerCatalog(database);
  runMigrations(database);
  return database;
}

function insertBattle(
  database: DatabaseSync,
  id: string,
  input: BattleInput = {},
): void {
  database
    .prepare(`
      INSERT INTO battle_records (
        id, map_id, map_name_snapshot, map_version_snapshot,
        map_file_hash_snapshot, played_at, player_count, difficulty,
        duration_seconds, result, tower_data_status, notes,
        created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, NULL)
    `)
    .run(
      id,
      input.mapId ?? 'map-1',
      '绿色循环圈外传',
      '1.0',
      'hash-map-1',
      timestamp,
      input.playerCount === undefined ? null : input.playerCount,
      input.difficulty === undefined ? 'unknown' : input.difficulty,
      input.durationSeconds === undefined ? null : input.durationSeconds,
      input.result ?? 'success',
      input.towerDataStatus ?? 'not_recorded',
      timestamp,
      timestamp,
    );
}

function insertGrowthDetail(
  database: DatabaseSync,
  id: string,
  battleRecordId: string,
  growthTowerId = 'growth-1',
  values: Array<number | null> = [null, null, null, null],
): void {
  database
    .prepare(`
      INSERT INTO battle_record_growth_towers (
        id, battle_record_id, growth_tower_id, tower_name_snapshot,
        tower_internal_id_snapshot, tower_legacy_id_snapshot,
        tower_identity_key_snapshot, tower_type_snapshot,
        tower_updated_at_snapshot, final_level, total_damage, kills,
        investment, extra_data, created_at, updated_at
      ) VALUES (?, ?, ?, '剑圣塔1级', 'shared-internal-id', 'growth-legacy-1',
        'internal:shared-internal-id', '成长塔', ?, ?, ?, ?, ?, '{}', ?, ?)
    `)
    .run(id, battleRecordId, growthTowerId, timestamp, ...values, timestamp, timestamp);
}

function insertHeroDetail(
  database: DatabaseSync,
  id: string,
  battleRecordId: string,
  heroTowerId = 'hero-1',
  values: Array<number | null> = [null, null, null, null],
): void {
  database
    .prepare(`
      INSERT INTO battle_record_hero_towers (
        id, battle_record_id, hero_tower_id, tower_name_snapshot,
        tower_internal_id_snapshot, tower_legacy_id_snapshot,
        tower_identity_key_snapshot, tower_type_snapshot,
        tower_updated_at_snapshot, final_level, total_damage, kills,
        investment, extra_data, created_at, updated_at
      ) VALUES (?, ?, ?, '水魔', 'shared-internal-id', 'hero-legacy-1',
        'internal:shared-internal-id', '英雄塔', ?, ?, ?, ?, ?, '{}', ?, ?)
    `)
    .run(id, battleRecordId, heroTowerId, timestamp, ...values, timestamp, timestamp);
}

describe('Migration 5：对局记录完整性与快照结构', () => {
  it('从版本 4 升级，安全替换空旧表并保留现有地图和塔数据', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);

    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_records').get(),
    ).toEqual({ count: 0 });
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_towers').get(),
    ).toEqual({ count: 0 });

    runMigrations(database);

    expect(tableNames(database)).toEqual(
      expect.arrayContaining([
        'battle_records',
        'battle_record_growth_towers',
        'battle_record_hero_towers',
      ]),
    );
    expect(tableNames(database)).not.toContain('battle_record_towers');
    expect(columnNames(database, 'battle_records')).toEqual([
      'id',
      'map_id',
      'map_name_snapshot',
      'map_version_snapshot',
      'map_file_hash_snapshot',
      'played_at',
      'player_count',
      'difficulty',
      'duration_seconds',
      'result',
      'tower_data_status',
      'notes',
      'created_at',
      'updated_at',
      'deleted_at',
    ]);
    expect(columnNames(database, 'battle_record_growth_towers')).toContain(
      'growth_tower_id',
    );
    expect(columnNames(database, 'battle_record_growth_towers')).not.toContain(
      'hero_tower_id',
    );
    expect(columnNames(database, 'battle_record_hero_towers')).toContain(
      'hero_tower_id',
    );
    expect(columnNames(database, 'battle_record_hero_towers')).not.toContain(
      'growth_tower_id',
    );

    for (const table of ['maps', 'growth_towers', 'hero_towers']) {
      expect(columnNames(database, table)).toContain('deleted_at');
      expect(
        database
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE deleted_at IS NOT NULL`)
          .get(),
      ).toEqual({ count: 0 });
    }

    expect(indexNames(database)).toEqual(
      expect.arrayContaining([
        'idx_battle_records_active_played_at',
        'idx_battle_records_active_map_played_at',
        'idx_battle_records_active_result_played_at',
        'idx_battle_records_played_at',
        'idx_battle_records_deleted_at',
        'idx_battle_record_growth_record_id',
        'idx_battle_record_growth_tower_record',
        'idx_battle_record_hero_record_id',
        'idx_battle_record_hero_tower_record',
        'uq_growth_towers_map_identity',
        'uq_hero_towers_map_identity',
      ]),
    );

    expect(foreignKeys(database, 'battle_records')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'maps',
          from: 'map_id',
          to: 'id',
          on_delete: 'RESTRICT',
          on_update: 'RESTRICT',
        }),
      ]),
    );
    expect(foreignKeys(database, 'battle_record_growth_towers')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'battle_records',
          from: 'battle_record_id',
          on_delete: 'CASCADE',
          on_update: 'RESTRICT',
        }),
        expect.objectContaining({
          table: 'growth_towers',
          from: 'growth_tower_id',
          on_delete: 'RESTRICT',
          on_update: 'RESTRICT',
        }),
      ]),
    );
    expect(foreignKeys(database, 'battle_record_hero_towers')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'battle_records',
          from: 'battle_record_id',
          on_delete: 'CASCADE',
          on_update: 'RESTRICT',
        }),
        expect.objectContaining({
          table: 'hero_towers',
          from: 'hero_tower_id',
          on_delete: 'RESTRICT',
          on_update: 'RESTRICT',
        }),
      ]),
    );

    expect(database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual(
      { version: 8 },
    );
    expect(database.prepare('SELECT COUNT(*) AS count FROM maps').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM hero_towers').get()).toEqual({ count: 1 });
    database.close();
  });

  it('旧 battle_record_towers 非空时拒绝升级并完整回滚', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);
    database
      .prepare(`
        INSERT INTO battle_records (
          id, map_id, played_at, player_count, difficulty, duration, result, notes, created_at
        ) VALUES ('old-battle', 'map-1', ?, 1, 'unknown', NULL, 'success', '', ?)
      `)
      .run(timestamp, timestamp);
    database
      .prepare(`
        INSERT INTO battle_record_towers (
          id, battle_record_id, tower_category, tower_id,
          final_level, total_damage, kills, investment, extra_data
        ) VALUES ('old-detail', 'old-battle', 'growth', 'growth-1', NULL, NULL, NULL, NULL, '{}')
      `)
      .run();

    expect(() => runMigrations(database)).toThrow();
    expect(database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual(
      { version: 4 },
    );
    expect(tableNames(database)).toContain('battle_record_towers');
    expect(tableNames(database)).not.toContain('battle_record_growth_towers');
    expect(columnNames(database, 'maps')).not.toContain('deleted_at');
    expect(database.prepare('SELECT COUNT(*) AS count FROM battle_records').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM battle_record_towers').get()).toEqual({ count: 1 });
    database.close();
  });

  it('Migration 中途失败时回滚已经执行的结构操作', () => {
    const database = createVersion4Database();
    database.exec('CREATE TABLE battle_record_growth_towers (id TEXT PRIMARY KEY);');

    expect(() => runMigrations(database)).toThrow();

    expect(database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual(
      { version: 4 },
    );
    expect(tableNames(database)).toContain('battle_record_towers');
    expect(columnNames(database, 'maps')).not.toContain('deleted_at');
    expect(columnNames(database, 'battle_records')).toContain('duration');
    expect(columnNames(database, 'battle_records')).not.toContain('duration_seconds');
    database.close();
  });

  it('严格执行结果、塔状态、难度、玩家人数和时长约束', () => {
    const database = createMigratedDatabase();

    insertBattle(database, 'success', { result: 'success' });
    insertBattle(database, 'failure', { result: 'failure' });
    insertBattle(database, 'unfinished', { result: 'unfinished' });
    insertBattle(database, 'recorded', { towerDataStatus: 'recorded' });
    insertBattle(database, 'nullable', {
      playerCount: null,
      durationSeconds: null,
      difficulty: 'unknown',
    });
    insertBattle(database, 'boundaries', { playerCount: 1, durationSeconds: 0 });

    expect(() => insertBattle(database, 'bad-result', { result: 'draw' })).toThrow();
    expect(() =>
      insertBattle(database, 'bad-status', { towerDataStatus: 'partial' }),
    ).toThrow();
    expect(() => insertBattle(database, 'null-difficulty', { difficulty: null })).toThrow();
    expect(() => insertBattle(database, 'empty-difficulty', { difficulty: '' })).toThrow();
    expect(() => insertBattle(database, 'space-difficulty', { difficulty: '   ' })).toThrow();
    expect(() => insertBattle(database, 'zero-player', { playerCount: 0 })).toThrow();
    expect(() => insertBattle(database, 'negative-player', { playerCount: -1 })).toThrow();
    expect(() => insertBattle(database, 'fraction-player', { playerCount: 1.5 })).toThrow();
    expect(() => insertBattle(database, 'negative-duration', { durationSeconds: -1 })).toThrow();
    expect(() => insertBattle(database, 'fraction-duration', { durationSeconds: 1.5 })).toThrow();

    database.close();
  });

  it('两类塔使用独立真实外键、独立唯一约束并保留 NULL 数值', () => {
    const database = createMigratedDatabase();
    insertBattle(database, 'battle-1', { towerDataStatus: 'recorded' });

    insertGrowthDetail(database, 'growth-detail-1', 'battle-1');
    insertHeroDetail(database, 'hero-detail-1', 'battle-1');

    expect(
      database
        .prepare(`
          SELECT final_level, total_damage, kills, investment
          FROM battle_record_growth_towers WHERE id = 'growth-detail-1'
        `)
        .get(),
    ).toEqual({ final_level: null, total_damage: null, kills: null, investment: null });

    expect(() => insertGrowthDetail(database, 'growth-duplicate', 'battle-1')).toThrow();
    expect(() => insertHeroDetail(database, 'hero-duplicate', 'battle-1')).toThrow();
    expect(() =>
      insertGrowthDetail(database, 'growth-wrong-category', 'battle-1', 'hero-1'),
    ).toThrow();
    expect(() =>
      insertHeroDetail(database, 'hero-wrong-category', 'battle-1', 'growth-1'),
    ).toThrow();
    expect(() =>
      insertGrowthDetail(database, 'growth-missing', 'battle-1', 'missing-growth'),
    ).toThrow();
    expect(() => insertHeroDetail(database, 'hero-missing', 'battle-1', 'missing-hero')).toThrow();
    expect(() => insertGrowthDetail(database, 'bad-level', 'battle-1', 'growth-1', [0, null, null, null])).toThrow();
    expect(() => insertGrowthDetail(database, 'bad-damage', 'battle-1', 'growth-1', [1, -1, null, null])).toThrow();
    expect(() => insertHeroDetail(database, 'bad-kills', 'battle-1', 'hero-1', [1, 0, 1.5, 0])).toThrow();
    expect(() => insertHeroDetail(database, 'bad-investment', 'battle-1', 'hero-1', [1, 0, 0, -1])).toThrow();

    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });

  it('不存在的地图被拒绝，已有关联关系不能误删，并且没有孤立明细', () => {
    const database = createMigratedDatabase();

    expect(() => insertBattle(database, 'missing-map', { mapId: 'missing-map' })).toThrow();

    insertBattle(database, 'battle-1', { towerDataStatus: 'recorded' });
    insertGrowthDetail(database, 'growth-detail-1', 'battle-1');
    insertHeroDetail(database, 'hero-detail-1', 'battle-1');

    expect(() => database.prepare("DELETE FROM maps WHERE id = 'map-1'").run()).toThrow();
    expect(() =>
      database.prepare("DELETE FROM growth_towers WHERE id = 'growth-1'").run(),
    ).toThrow();
    expect(() => database.prepare("DELETE FROM hero_towers WHERE id = 'hero-1'").run()).toThrow();
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

    database.prepare("DELETE FROM battle_records WHERE id = 'battle-1'").run();
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers').get(),
    ).toEqual({ count: 0 });
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers').get(),
    ).toEqual({ count: 0 });
    database.close();
  });

  it('重复执行 Migration 5 不重复登记也不损坏结构', () => {
    const database = createMigratedDatabase();

    runMigrations(database);

    expect(database.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get()).toEqual({
      count: 8,
    });
    expect(tableNames(database)).toEqual(
      expect.arrayContaining([
        'battle_records',
        'battle_record_growth_towers',
        'battle_record_hero_towers',
      ]),
    );
    database.close();
  });
});

describe('Migration 6：地图文件修改时间', () => {
  it('增加可追溯修改时间和倒序索引，并保留现有业务数据', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);

    runMigrations(database);

    expect(columnNames(database, 'maps')).toContain('file_modified_at');
    expect(indexNames(database)).toContain('idx_maps_file_modified_at');
    expect(
      database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 8 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM maps').get()).toEqual({
      count: 1,
    });
    expect(
      database.prepare('SELECT file_modified_at FROM maps WHERE id = ?').get('map-1'),
    ).toEqual({ file_modified_at: null });
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({
      count: 1,
    });
    expect(database.prepare('SELECT COUNT(*) AS count FROM hero_towers').get()).toEqual({
      count: 1,
    });
    database.close();
  });
});

describe('Migration 7：地图仓库副本路径', () => {
  it('增加仓库副本路径且不改动现有地图和塔业务数据', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);

    runMigrations(database);

    expect(columnNames(database, 'maps')).toContain('repository_file_path');
    expect(
      database.prepare('SELECT repository_file_path FROM maps WHERE id = ?').get('map-1'),
    ).toEqual({ repository_file_path: null });
    expect(
      database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 8 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM maps').get()).toEqual({
      count: 1,
    });
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({
      count: 1,
    });
    expect(database.prepare('SELECT COUNT(*) AS count FROM hero_towers').get()).toEqual({
      count: 1,
    });
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(database.prepare('PRAGMA integrity_check').get()).toEqual({
      integrity_check: 'ok',
    });
    database.close();
  });

  it('拒绝空白仓库副本路径并允许旧记录保持为空', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);
    runMigrations(database);

    expect(() =>
      database.prepare('UPDATE maps SET repository_file_path = ? WHERE id = ?').run('   ', 'map-1'),
    ).toThrow();
    expect(() =>
      database.prepare('UPDATE maps SET repository_file_path = NULL WHERE id = ?').run('map-1'),
    ).not.toThrow();
    database.close();
  });
});
