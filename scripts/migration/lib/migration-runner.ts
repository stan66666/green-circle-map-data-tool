import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { openDatabase } from '../../../src/database/connection/database.js';
import { buildTowerIdentity } from '../../../src/shared/utils/tower-identity.js';
import { calculatePreviewFingerprint } from './dry-run.js';
import type { MigrationPreview, MigrationPreviewItem } from './types.js';

interface ExecuteOptions {
  execute: boolean;
  backupDirectory: string;
}

export interface MigrationResult {
  batchId: string;
  backupPath: string;
  added: number;
  skipped: number;
}

function createConsistentBackup(databasePath: string, backupDirectory: string): string {
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDirectory, `green-circle-before-migration-${stamp}.db`);
  const source = new DatabaseSync(databasePath, { timeout: 5_000 });
  try {
    source.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
  } finally {
    source.close();
  }
  return backupPath;
}

function insertTower(database: DatabaseSync, item: MigrationPreviewItem, timestamp: string): void {
  const input = item.input;
  const identityKey = buildTowerIdentity({
    internalId: input.internalId,
    legacyId: input.legacyId,
    name: input.towerName,
    type: input.towerType,
    level: input.level,
  });
  const common = [randomUUID(), input.mapId, input.internalId, input.legacyId, identityKey, input.towerName, input.towerType, input.level, input.attack, input.attackMin, input.attackMax, input.attackSpeed, input.attackInterval, item.sourceFile, item.needsManualReview ? 1 : 0, input.range, JSON.stringify(input.skillData), input.cost, JSON.stringify(input.tags), timestamp, timestamp];
  if (item.category === 'growth') {
    database.prepare(`INSERT INTO growth_towers (id, map_id, internal_id, legacy_id, identity_key, tower_name, tower_type, level, attack, attack_min, attack_max, attack_speed, attack_interval, source_file, needs_manual_review, range, skill_data, cost, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...common);
  } else {
    database.prepare(`INSERT INTO hero_towers (id, map_id, internal_id, legacy_id, identity_key, hero_name, hero_type, level, attack, attack_min, attack_max, attack_speed, attack_interval, source_file, needs_manual_review, range, skill_data, cost, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...common);
  }
}

export function executeMigration(databasePath: string, preview: MigrationPreview, options: ExecuteOptions): MigrationResult {
  if (!options.execute) throw new Error('必须显式提供执行确认，正式迁移未开始');
  if (!preview.targetMapId) throw new Error('预览没有匹配到目标地图，禁止迁移');
  const { previewFingerprint, ...previewBody } = preview;
  if (calculatePreviewFingerprint(previewBody) !== previewFingerprint) {
    throw new Error('预览内容或指纹已变化，必须重新生成 dry-run');
  }
  const preflight = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
  try {
    const targetMap = preflight.prepare('SELECT file_hash AS fileHash FROM maps WHERE id = ?').get(preview.targetMapId) as { fileHash: string } | undefined;
    if (!targetMap || targetMap.fileHash !== preview.sourceFileHash) {
      throw new Error('目标地图记录与旧数据源哈希不一致，禁止迁移');
    }
  } finally {
    preflight.close();
  }
  const backupPath = createConsistentBackup(databasePath, options.backupDirectory);
  const database = openDatabase(databasePath);
  const batchFingerprint = createHash('sha256').update(`${preview.sourceFileHash}:${preview.previewFingerprint}`).digest('hex');
  const existingBatch = database.prepare('SELECT id FROM migration_batches WHERE batch_fingerprint = ?').get(batchFingerprint);
  if (existingBatch) {
    database.close();
    throw new Error('相同迁移批次已经执行，禁止重复迁移');
  }
  const batchId = randomUUID();
  const timestamp = new Date().toISOString();
  const addItems = preview.items.filter((item) => item.action === 'add');
  database.exec('BEGIN IMMEDIATE');
  try {
    database.prepare(`INSERT INTO migration_batches (id, batch_fingerprint, preview_fingerprint, source_version, source_file_hash, backup_path, status, summary_data, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?, NULL)`).run(batchId, batchFingerprint, preview.previewFingerprint, preview.sourceVersion, preview.sourceFileHash, backupPath, JSON.stringify(preview.summary), timestamp);
    for (const item of addItems) insertTower(database, item, timestamp);
    database.prepare(`UPDATE migration_batches SET status = 'completed', completed_at = ? WHERE id = ?`).run(new Date().toISOString(), batchId);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  } finally {
    database.close();
  }
  return { batchId, backupPath, added: addItems.length, skipped: preview.summary.willSkip };
}
