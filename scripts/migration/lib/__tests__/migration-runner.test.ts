import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { openDatabase } from '../../../../src/database/connection/database.js';
import { calculatePreviewFingerprint } from '../dry-run.js';
import { executeMigration } from '../migration-runner.js';
import type { MigrationPreview } from '../types.js';

function createDatabase(directory: string): string {
  const databasePath = path.join(directory, 'green-circle.db');
  const database = openDatabase(databasePath);
  database.prepare('INSERT INTO map_series VALUES (?, ?, ?, ?)').run('series-1', '地图', 'now', 'now');
  database.prepare(`
    INSERT INTO maps (
      id, series_id, name, version, file_path, file_hash, file_size,
      data_directory, created_at, updated_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'map-1', 'series-1', '地图', 'v1', 'map.w3x', 'hash-1', 1, 'data', 'now', 'now', '',
  );
  database.close();
  return databasePath;
}

function preview(): MigrationPreview {
  const base = {
    mapId: 'map-1', internalId: 'same-id', legacyId: null, towerName: '重复塔', towerType: 'growth_tower',
    level: 1, attack: 10, attackMin: 10, attackMax: 10, attackSpeed: null,
    attackInterval: 1.2, range: 500, skillData: {}, cost: 100, tags: [],
  };
  const body: Omit<MigrationPreview, 'previewFingerprint'> = {
    sourceVersion: 'v1', sourceFileHash: 'hash-1', targetMapId: 'map-1',
    createdAt: '2026-07-11T00:00:00.000Z', fieldMapping: [], duplicates: [], unresolved: [], missingFields: [],
    items: [
      { action: 'add', reason: '', category: 'growth', sourceFile: 'g.json', sourceIndex: 0, needsManualReview: true, sourceValues: {}, fieldIssues: [], input: base },
      { action: 'add', reason: '', category: 'growth', sourceFile: 'g.json', sourceIndex: 1, needsManualReview: true, sourceValues: {}, fieldIssues: [], input: { ...base, towerName: '第二条重复塔' } },
    ],
    summary: { totalSourceRecords: 2, growthRecognized: 2, heroRecognized: 0, duplicates: 0, missingFieldRecords: 0, unresolved: 0, willAdd: 2, willSkip: 0 },
  };
  return { previewFingerprint: calculatePreviewFingerprint(body), ...body };
}

describe('正式迁移安全控制', () => {
  it('没有显式执行开关时拒绝写入', () => {
    expect(() => executeMigration('not-used.db', preview(), { execute: false, backupDirectory: 'backup' }))
      .toThrow('必须显式提供执行确认');
  });

  it('迁移中任一记录失败时完整回滚，并保留迁移前备份', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'green-circle-migration-'));
    const databasePath = createDatabase(directory);
    const backupDirectory = path.join(directory, 'backups');

    expect(() => executeMigration(databasePath, preview(), { execute: true, backupDirectory })).toThrow();

    const database = openDatabase(databasePath);
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 0 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM migration_batches').get()).toEqual({ count: 0 });
    database.close();
    expect(existsSync(backupDirectory)).toBe(true);
    expect(readdirSync(backupDirectory).filter((name) => name.endsWith('.db'))).toHaveLength(1);
    rmSync(directory, { recursive: true, force: true });
  });

  it('同一预览批次成功执行后禁止再次迁移', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'green-circle-idempotency-'));
    const databasePath = createDatabase(directory);
    const backupDirectory = path.join(directory, 'backups');
    const single = preview();
    single.items = [single.items[0]!];
    single.summary = { ...single.summary, totalSourceRecords: 1, growthRecognized: 1, willAdd: 1 };
    const { previewFingerprint: _oldFingerprint, ...singleBody } = single;
    single.previewFingerprint = calculatePreviewFingerprint(singleBody);

    const result = executeMigration(databasePath, single, { execute: true, backupDirectory });
    expect(result.added).toBe(1);
    expect(() => executeMigration(databasePath, single, { execute: true, backupDirectory })).toThrow('相同迁移批次已经执行');

    const database = openDatabase(databasePath);
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT source_file AS sourceFile, needs_manual_review AS needsManualReview FROM growth_towers').get()).toEqual({
      sourceFile: 'g.json',
      needsManualReview: 1,
    });
    expect(database.prepare('SELECT COUNT(*) AS count FROM migration_batches').get()).toEqual({ count: 1 });
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('预览内容被改动后拒绝执行', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'green-circle-tampered-preview-'));
    const databasePath = createDatabase(directory);
    const tampered = preview();
    tampered.items[0]!.input.attack = 999999;

    expect(() => executeMigration(databasePath, tampered, { execute: true, backupDirectory: path.join(directory, 'backups') }))
      .toThrow('预览内容或指纹已变化');

    const database = openDatabase(databasePath);
    expect(database.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 0 });
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });
});
