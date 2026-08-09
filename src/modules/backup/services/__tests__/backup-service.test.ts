import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { BackupService } from '../backup-service.js';

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'green-circle-full-backup-'));
  const databasePath = path.join(root, 'database', 'green-circle.db');
  const mapsDirectory = path.join(root, 'maps');
  const backupsDirectory = path.join(root, 'backups');
  mkdirSync(path.dirname(databasePath), { recursive: true });
  mkdirSync(path.join(mapsDirectory, 'map-1', 'artifacts'), { recursive: true });
  writeFileSync(path.join(mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), '{"version":"original"}', 'utf8');
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA journal_mode = WAL; CREATE TABLE inventory (id TEXT PRIMARY KEY, value TEXT NOT NULL);');
  database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-1', 'original');
  const service = new BackupService({
    database,
    databasePath,
    mapsDirectory,
    backupsDirectory,
    now: () => new Date('2026-07-19T03:00:00.000Z'),
  });
  return { root, database, databasePath, mapsDirectory, service };
}

describe('完整备份恢复服务', () => {
  it('独立保存数据库和解析资料，并可在修改后完整恢复', () => {
    const value = fixture();
    const backup = value.service.create();
    expect(value.service.verify(backup.id)).toEqual(backup);
    expect(backup.mapFileCount).toBe(1);

    value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-2', 'new');
    writeFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), '{"version":"changed"}', 'utf8');

    const staged = value.service.stageRestore(backup.id);
    expect(staged.rescueBackup.id).not.toBe(backup.id);
    value.database.close();
    const result = value.service.applyStagedRestore(staged);

    expect(result).toMatchObject({ restoredBackupId: backup.id, restartRequired: true });
    expect(existsSync(`${value.databasePath}-wal`)).toBe(false);
    const restored = new DatabaseSync(value.databasePath, { readOnly: true });
    expect(restored.prepare('SELECT * FROM inventory ORDER BY id').all()).toEqual([{ id: 'tower-1', value: 'original' }]);
    restored.close();
    expect(readFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), 'utf8')).toBe('{"version":"original"}');
    expect(value.service.list()).toHaveLength(2);
    rmSync(value.root, { recursive: true, force: true });
  });

  it('备份文件被修改后拒绝进入恢复流程', () => {
    const value = fixture();
    const backup = value.service.create();
    const backupArtifact = path.join(value.root, 'backups', backup.id, 'maps', 'map-1', 'artifacts', 'manifest.json');
    writeFileSync(backupArtifact, 'tampered', 'utf8');

    expect(() => value.service.verify(backup.id)).toThrow('备份地图资料校验失败');
    expect(() => value.service.stageRestore(backup.id)).toThrow('备份地图资料校验失败');
    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });
});
