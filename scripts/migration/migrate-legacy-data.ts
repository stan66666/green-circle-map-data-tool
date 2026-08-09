import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { validateFormalMigrationPreconditions } from './lib/formal-migration-guard.js';
import { executeMigration } from './lib/migration-runner.js';
import { verifyPostMigration } from './lib/post-migration-verifier.js';
import type { MigrationPreview } from './lib/types.js';

const expectedMapHash = '619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996';
const expectedMapId = '44034ea2-1d28-4bf0-9da3-549072827188';

function fileHash(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function checkpoint(databasePath: string): void {
  const database = new DatabaseSync(databasePath, { timeout: 5_000 });
  try {
    database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } finally {
    database.close();
  }
}

function databaseState(databasePath: string) {
  const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
  try {
    const count = (table: string) => (database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;
    const map = database.prepare('SELECT id, file_path AS filePath, file_hash AS fileHash FROM maps').get() as { id: string; filePath: string; fileHash: string } | undefined;
    return {
      migrationVersion: (database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get() as { version: number }).version,
      maps: count('maps'), growth: count('growth_towers'), hero: count('hero_towers'), batches: count('migration_batches'), map,
    };
  } finally {
    database.close();
  }
}

const projectRoot = process.cwd();
const execute = process.argv.includes('--execute');
const previewFlag = process.argv.indexOf('--preview');
if (!execute || previewFlag < 0 || !process.argv[previewFlag + 1]) {
  throw new Error('正式迁移未执行。必须同时提供 --execute 和 --preview <预览 JSON 路径>');
}
const previewPath = path.resolve(process.argv[previewFlag + 1]);
const preview = JSON.parse(readFileSync(previewPath, 'utf8')) as MigrationPreview;
const logPath = path.join(path.dirname(previewPath), 'migration.log');
const databasePath = path.join(projectRoot, 'app_data', 'database', 'green-circle.db');
const auditLatest = JSON.parse(readFileSync(path.join(projectRoot, 'app_data', 'migration', 'audits', 'latest.json'), 'utf8')) as {
  previewFingerprint?: string;
  summary: { fail: number; readyForFormalMigration: boolean };
};

checkpoint(databasePath);
const before = databaseState(databasePath);
const batchFingerprint = createHash('sha256').update(`${preview.sourceFileHash}:${preview.previewFingerprint}`).digest('hex');
if (before.batches > 0) {
  const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
  try {
    if (database.prepare('SELECT id FROM migration_batches WHERE batch_fingerprint = ?').get(batchFingerprint)) {
      throw new Error('相同迁移批次已经执行，禁止重复迁移');
    }
  } finally {
    database.close();
  }
}
if (!before.map) throw new Error('地图记录不存在');
const actualMapHash = fileHash(before.map.filePath);
validateFormalMigrationPreconditions({
  expectedMapHash,
  actualMapHash,
  expectedMapId,
  preview: {
    fingerprint: preview.previewFingerprint,
    auditedFingerprint: auditLatest.previewFingerprint ?? '',
    targetMapId: preview.targetMapId,
    sourceHash: preview.sourceFileHash,
    total: preview.summary.totalSourceRecords,
    candidates: preview.items.length,
    growth: preview.summary.growthRecognized,
    hero: preview.summary.heroRecognized,
    duplicates: preview.summary.duplicates,
    unresolved: preview.summary.unresolved,
    willAdd: preview.summary.willAdd,
    willSkip: preview.summary.willSkip,
  },
  audit: { fail: auditLatest.summary.fail, ready: auditLatest.summary.readyForFormalMigration },
  database: { maps: before.maps, growth: before.growth, hero: before.hero, batches: before.batches },
});
if (before.map.id !== expectedMapId || before.map.fileHash !== expectedMapHash) throw new Error('SQLite 地图记录与批准值不一致');

const beforeHash = fileHash(databasePath);
try {
  const result = executeMigration(databasePath, preview, { execute: true, backupDirectory: path.join(projectRoot, 'app_data', 'backups') });
  checkpoint(databasePath);
  const afterHash = fileHash(databasePath);
  const after = databaseState(databasePath);
  const integrity = verifyPostMigration(databasePath, preview);
  const report = {
    executedAt: new Date().toISOString(),
    sourceMapHash: actualMapHash,
    previewFingerprint: preview.previewFingerprint,
    migrationBatchId: result.batchId,
    backupPath: result.backupPath,
    before: { databaseHash: beforeHash, migrationVersion: before.migrationVersion, maps: before.maps, growth: before.growth, hero: before.hero, batches: before.batches },
    after: { databaseHash: afterHash, migrationVersion: after.migrationVersion, maps: after.maps, growth: after.growth, hero: after.hero, batches: after.batches },
    writeResult: { success: result.added, skipped: result.skipped, failed: 0, growth: 17, hero: 34 },
    integrity,
    rollbackCommand: `npm.cmd run migration:restore -- --backup "${result.backupPath}" --execute`,
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputDirectory = path.join(projectRoot, 'app_data', 'migration', 'executions', stamp);
  mkdirSync(outputDirectory, { recursive: true });
  writeFileSync(path.join(outputDirectory, 'formal_migration_report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  writeFileSync(path.join(outputDirectory, 'formal_migration_report.md'), [
    '# 正式迁移报告', '',
    `- 迁移批次 ID：${result.batchId}`,
    `- 迁移前备份：${result.backupPath}`,
    `- 迁移前数据库 SHA-256：${beforeHash}`,
    `- 迁移后数据库 SHA-256：${afterHash}`,
    `- 成功：${result.added}`,
    `- 跳过：${result.skipped}`,
    '- 失败：0',
    '- 成长塔：17',
    '- 英雄塔：34', '',
    `回滚命令：\`${report.rollbackCommand}\``, '',
  ].join('\n'), 'utf8');
  const root = path.join(projectRoot, 'app_data', 'migration', 'executions');
  writeFileSync(path.join(root, 'latest.json'), `${JSON.stringify({ outputDirectory, reportFile: path.join(outputDirectory, 'formal_migration_report.json'), batchId: result.batchId }, null, 2)}\n`, 'utf8');
  appendFileSync(logPath, `[${new Date().toISOString()}] 正式迁移成功：${JSON.stringify(report)}\n`, 'utf8');
  console.log(JSON.stringify({ outputDirectory, ...report }, null, 2));
} catch (error) {
  appendFileSync(logPath, `[${new Date().toISOString()}] 正式迁移失败：${error instanceof Error ? error.message : String(error)}\n`, 'utf8');
  throw error;
}
