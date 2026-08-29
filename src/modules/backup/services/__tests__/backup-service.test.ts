import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  it('独立保存数据库和解析资料，并可在修改后完整恢复', async () => {
    const value = fixture();
    const backup = await value.service.create();
    expect(await value.service.verify(backup.id)).toEqual(backup);
    expect(backup.mapFileCount).toBe(1);

    value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-2', 'new');
    writeFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), '{"version":"changed"}', 'utf8');

    const staged = await value.service.stageRestore(backup.id);
    expect(staged.rescueBackup.id).not.toBe(backup.id);
    value.database.close();
    const result = await value.service.applyStagedRestore(staged);

    expect(result).toMatchObject({ restoredBackupId: backup.id, restartRequired: true });
    expect(existsSync(`${value.databasePath}-wal`)).toBe(false);
    const restored = new DatabaseSync(value.databasePath, { readOnly: true });
    expect(restored.prepare('SELECT * FROM inventory ORDER BY id').all()).toEqual([{ id: 'tower-1', value: 'original' }]);
    restored.close();
    expect(readFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), 'utf8')).toBe('{"version":"original"}');
    expect((await value.service.list()).backups).toHaveLength(2);
    rmSync(value.root, { recursive: true, force: true });
  });

  it('备份文件被修改后拒绝进入恢复流程', async () => {
    const value = fixture();
    const backup = await value.service.create();
    const backupArtifact = path.join(value.root, 'backups', backup.id, 'maps', 'map-1', 'artifacts', 'manifest.json');
    writeFileSync(backupArtifact, 'tampered', 'utf8');

    await expect(value.service.verify(backup.id)).rejects.toThrow('备份地图资料校验失败');
    await expect(value.service.stageRestore(backup.id)).rejects.toThrow('备份地图资料校验失败');
    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });

  it('只删除经过编号校验且真实存在的备份目录', async () => {
    const value = fixture();
    const backup = await value.service.create();
    const backupDirectory = path.join(value.root, 'backups', backup.id);
    const readOnlyArtifact = path.join(backupDirectory, 'maps', 'map-1', 'artifacts', 'manifest.json');
    chmodSync(readOnlyArtifact, 0o444);

    expect(await value.service.delete(backup.id)).toBe(backup.id);
    expect(existsSync(backupDirectory)).toBe(false);
    expect((await value.service.list()).backups).toEqual([]);
    await expect(value.service.delete('../database')).rejects.toThrow('备份编号无效');
    expect(existsSync(value.databasePath)).toBe(true);

    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });

  it('把未完成和损坏备份列为需要检查，不再静默隐藏', async () => {
    const value = fixture();
    const partial = path.join(value.root, 'backups', '.full-backup-2026-07-18T03-00-00-000Z.partial');
    const invalid = path.join(value.root, 'backups', 'full-backup-2026-07-17T03-00-00-000Z');
    mkdirSync(partial, { recursive: true });
    mkdirSync(invalid, { recursive: true });
    writeFileSync(path.join(partial, 'green-circle.db'), 'partial', 'utf8');
    writeFileSync(path.join(invalid, 'manifest.json'), '{}', 'utf8');

    const inventory = await value.service.list();
    expect(inventory.backups).toEqual([]);
    expect(inventory.issues.map((issue) => issue.kind).sort()).toEqual(['incomplete', 'invalid']);
    expect(inventory.issues.every((issue) => issue.totalBytes > 0)).toBe(true);

    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });
});
