import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  createVersion4Database,
  insertVersion4TowerCatalog,
} from '../../../test/database-fixture.js';
import { openDatabase } from '../database.js';
import { createMigrationBackup } from '../migration-backup.js';

function fileSha256(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function createVersion4FileDatabase(root: string): string {
  const databaseDirectory = path.join(root, 'database');
  mkdirSync(databaseDirectory, { recursive: true });
  const databasePath = path.join(databaseDirectory, 'green-circle.db');
  const database = createVersion4Database(databasePath);
  database.close();
  return databasePath;
}

describe('Migration 数据库一致性备份', () => {
  it('文件数据库从版本 4 升级前先生成可读取的版本 4 备份', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'green-circle-backup-'));
    const databasePath = createVersion4FileDatabase(root);

    const upgraded = openDatabase(databasePath);
    expect(
      upgraded.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 8 });
    upgraded.close();

    const backupDirectory = path.join(root, 'backups');
    const backups = readdirSync(backupDirectory);
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatch(
      /^green-circle-before-schema-v8-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/,
    );

    const backup = new DatabaseSync(path.join(backupDirectory, backups[0]), {
      readOnly: true,
    });
    expect(
      backup.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 4 });
    expect(backup.prepare('SELECT COUNT(*) AS count FROM battle_records').get()).toEqual({
      count: 0,
    });
    expect(
      backup.prepare('SELECT COUNT(*) AS count FROM battle_record_towers').get(),
    ).toEqual({ count: 0 });
    backup.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('备份目录不可创建时拒绝升级，源数据库仍保持版本 4', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'green-circle-backup-failure-'));
    const databasePath = createVersion4FileDatabase(root);
    writeFileSync(path.join(root, 'backups'), '阻止创建同名目录', 'utf8');

    expect(() => openDatabase(databasePath)).toThrow();

    const verify = new DatabaseSync(databasePath, { readOnly: true });
    expect(
      verify.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 4 });
    expect(
      verify
        .prepare("SELECT COUNT(*) AS count FROM pragma_table_info('maps') WHERE name = 'deleted_at'")
        .get(),
    ).toEqual({ count: 0 });
    verify.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('VACUUM INTO 会包含已提交但尚未 checkpoint 的 WAL 数据', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'green-circle-wal-backup-'));
    const databasePath = createVersion4FileDatabase(path.join(root, 'source'));
    const database = new DatabaseSync(databasePath);
    database.exec('PRAGMA journal_mode = WAL;');
    database.exec('PRAGMA wal_autocheckpoint = 0;');
    const mainHashBeforeCommit = fileSha256(databasePath);

    database
      .prepare(
        'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)',
      )
      .run('wal-proof', 'committed-in-wal', '2026-07-13T00:00:00.000Z');

    const walPath = `${databasePath}-wal`;
    expect(existsSync(walPath)).toBe(true);
    expect(statSync(walPath).size).toBeGreaterThan(0);
    expect(fileSha256(databasePath)).toBe(mainHashBeforeCommit);

    const backupPath = createMigrationBackup(
      database,
      databasePath,
      5,
      new Date('2026-07-13T00:00:00.000Z'),
    );
    const isolatedDirectory = path.join(root, 'isolated');
    mkdirSync(isolatedDirectory, { recursive: true });
    const isolatedBackup = path.join(isolatedDirectory, 'green-circle.db');
    copyFileSync(backupPath, isolatedBackup);
    database.close();

    rmSync(path.join(root, 'source'), { recursive: true, force: true });
    expect(existsSync(`${isolatedBackup}-wal`)).toBe(false);
    expect(existsSync(`${isolatedBackup}-shm`)).toBe(false);

    const restored = new DatabaseSync(isolatedBackup, { readOnly: true });
    expect(
      restored
        .prepare("SELECT value FROM app_settings WHERE key = 'wal-proof'")
        .get(),
    ).toEqual({ value: 'committed-in-wal' });
    expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({
      integrity_check: 'ok',
    });
    restored.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('单独保存的版本 4 备份无需 WAL 或 SHM 即可恢复并升级到版本 5', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'green-circle-restore-upgrade-'));
    const sourcePath = createVersion4FileDatabase(path.join(root, 'source'));
    const source = new DatabaseSync(sourcePath);
    insertVersion4TowerCatalog(source);
    const backupPath = createMigrationBackup(
      source,
      sourcePath,
      5,
      new Date('2026-07-13T00:00:00.000Z'),
    );
    source.close();

    const restoredPath = path.join(
      root,
      'restored',
      'app_data',
      'database',
      'green-circle.db',
    );
    mkdirSync(path.dirname(restoredPath), { recursive: true });
    copyFileSync(backupPath, restoredPath);
    rmSync(path.join(root, 'source'), { recursive: true, force: true });

    expect(existsSync(`${restoredPath}-wal`)).toBe(false);
    expect(existsSync(`${restoredPath}-shm`)).toBe(false);

    const restored = openDatabase(restoredPath);
    expect(
      restored.prepare('SELECT MAX(version) AS version FROM schema_migrations').get(),
    ).toEqual({ version: 8 });
    expect(restored.prepare('SELECT COUNT(*) AS count FROM maps').get()).toEqual({
      count: 1,
    });
    expect(
      restored.prepare('SELECT COUNT(*) AS count FROM growth_towers').get(),
    ).toEqual({ count: 1 });
    expect(
      restored.prepare('SELECT COUNT(*) AS count FROM hero_towers').get(),
    ).toEqual({ count: 1 });
    expect(
      restored.prepare('SELECT COUNT(*) AS count FROM battle_records').get(),
    ).toEqual({ count: 0 });
    expect(
      restored
        .prepare('SELECT COUNT(*) AS count FROM battle_record_growth_towers')
        .get(),
    ).toEqual({ count: 0 });
    expect(
      restored
        .prepare('SELECT COUNT(*) AS count FROM battle_record_hero_towers')
        .get(),
    ).toEqual({ count: 0 });
    expect(
      restored
        .prepare(`
          SELECT
            (SELECT COUNT(*) FROM maps WHERE deleted_at IS NOT NULL) +
            (SELECT COUNT(*) FROM growth_towers WHERE deleted_at IS NOT NULL) +
            (SELECT COUNT(*) FROM hero_towers WHERE deleted_at IS NOT NULL) +
            (SELECT COUNT(*) FROM battle_records WHERE deleted_at IS NOT NULL)
              AS count
        `)
        .get(),
    ).toEqual({ count: 0 });
    expect(restored.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({
      integrity_check: 'ok',
    });
    restored.close();
    rmSync(root, { recursive: true, force: true });
  });
});
