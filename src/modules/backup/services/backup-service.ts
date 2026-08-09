import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { BackupRecord, BackupRestoreResult } from '../types/backup.js';

interface BackupFileEntry {
  path: string;
  sha256: string;
  size: number;
}

interface BackupManifest extends BackupRecord {
  schemaVersion: 1;
  databaseFile: 'green-circle.db';
  files: BackupFileEntry[];
}

export interface StagedRestore {
  backup: BackupRecord;
  rescueBackup: BackupRecord;
  stageDirectory: string;
}

interface BackupServiceOptions {
  database: DatabaseSync;
  databasePath: string;
  mapsDirectory: string;
  backupsDirectory: string;
  now?: () => Date;
}

function sha256(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

function timestampId(date: Date): string {
  return `full-backup-${date.toISOString().replace(/[:.]/g, '-')}`;
}

function collectFiles(root: string, relative = ''): BackupFileEntry[] {
  if (!existsSync(root)) return [];
  return readdirSync(path.join(root, relative), { withFileTypes: true })
    .flatMap((entry) => {
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) return collectFiles(root, next);
      const fullPath = path.join(root, next);
      return [{ path: next.replaceAll('\\', '/'), sha256: sha256(fullPath), size: statSync(fullPath).size }];
    })
    .sort((left, right) => left.path.localeCompare(right.path));
}

function parseManifest(filePath: string): BackupManifest {
  const value = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<BackupManifest>;
  if (
    value.schemaVersion !== 1 ||
    typeof value.id !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.databaseSha256 !== 'string' ||
    !Array.isArray(value.files)
  ) {
    throw new Error('备份清单无效');
  }
  return value as BackupManifest;
}

function publicRecord(manifest: BackupManifest): BackupRecord {
  const { id, createdAt, databaseSha256, mapFileCount, totalBytes } = manifest;
  return { id, createdAt, databaseSha256, mapFileCount, totalBytes };
}

export class BackupService {
  private readonly now: () => Date;

  constructor(private readonly options: BackupServiceOptions) {
    this.now = options.now ?? (() => new Date());
    mkdirSync(options.backupsDirectory, { recursive: true });
  }

  list(): BackupRecord[] {
    return readdirSync(this.options.backupsDirectory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('full-backup-'))
      .flatMap((entry) => {
        try {
          return [publicRecord(parseManifest(path.join(this.options.backupsDirectory, entry.name, 'manifest.json')))];
        } catch {
          return [];
        }
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  create(): BackupRecord {
    const createdAt = this.now();
    let id = timestampId(createdAt);
    let suffix = 1;
    while (existsSync(path.join(this.options.backupsDirectory, id))) {
      id = `${timestampId(createdAt)}-${suffix++}`;
    }
    const partialDirectory = path.join(this.options.backupsDirectory, `.${id}.partial`);
    const finalDirectory = path.join(this.options.backupsDirectory, id);
    rmSync(partialDirectory, { recursive: true, force: true });
    mkdirSync(partialDirectory, { recursive: true });

    try {
      const databaseFile = path.join(partialDirectory, 'green-circle.db');
      this.options.database.exec('PRAGMA wal_checkpoint(PASSIVE);');
      this.options.database.exec(`VACUUM INTO '${escapeSqlString(databaseFile)}'`);
      const mapsTarget = path.join(partialDirectory, 'maps');
      if (existsSync(this.options.mapsDirectory)) {
        cpSync(this.options.mapsDirectory, mapsTarget, { recursive: true, errorOnExist: true });
      } else {
        mkdirSync(mapsTarget, { recursive: true });
      }
      const files = collectFiles(mapsTarget);
      const databaseSize = statSync(databaseFile).size;
      const manifest: BackupManifest = {
        schemaVersion: 1,
        id,
        createdAt: createdAt.toISOString(),
        databaseFile: 'green-circle.db',
        databaseSha256: sha256(databaseFile),
        mapFileCount: files.length,
        totalBytes: databaseSize + files.reduce((total, file) => total + file.size, 0),
        files,
      };
      writeFileSync(path.join(partialDirectory, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
      renameSync(partialDirectory, finalDirectory);
      return publicRecord(manifest);
    } catch (error) {
      rmSync(partialDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  verify(id: string): BackupRecord {
    const directory = this.requireBackupDirectory(id);
    const manifest = parseManifest(path.join(directory, 'manifest.json'));
    const databaseFile = path.join(directory, manifest.databaseFile);
    if (!existsSync(databaseFile) || sha256(databaseFile) !== manifest.databaseSha256) {
      throw new Error('备份数据库校验失败');
    }
    const database = new DatabaseSync(databaseFile, { readOnly: true });
    try {
      const integrity = database.prepare('PRAGMA integrity_check').get() as { integrity_check?: string };
      if (integrity.integrity_check !== 'ok') throw new Error('备份数据库完整性检查失败');
      if (database.prepare('PRAGMA foreign_key_check').all().length > 0) {
        throw new Error('备份数据库外键检查失败');
      }
    } finally {
      database.close();
    }
    for (const file of manifest.files) {
      const filePath = path.resolve(directory, 'maps', file.path);
      const mapsRoot = path.resolve(directory, 'maps');
      if (!filePath.startsWith(`${mapsRoot}${path.sep}`) || !existsSync(filePath) || sha256(filePath) !== file.sha256) {
        throw new Error(`备份地图资料校验失败：${file.path}`);
      }
    }
    return publicRecord(manifest);
  }

  stageRestore(id: string): StagedRestore {
    const backup = this.verify(id);
    const rescueBackup = this.create();
    const source = this.requireBackupDirectory(id);
    const stageDirectory = path.join(this.options.backupsDirectory, `.restore-${Date.now()}-${process.pid}`);
    rmSync(stageDirectory, { recursive: true, force: true });
    mkdirSync(stageDirectory, { recursive: true });
    cpSync(path.join(source, 'green-circle.db'), path.join(stageDirectory, 'green-circle.db'));
    cpSync(path.join(source, 'maps'), path.join(stageDirectory, 'maps'), { recursive: true });
    return { backup, rescueBackup, stageDirectory };
  }

  applyStagedRestore(staged: StagedRestore): BackupRestoreResult {
    const databaseOld = `${this.options.databasePath}.before-restore`;
    const mapsOld = `${this.options.mapsDirectory}.before-restore`;
    const stagedDatabase = path.join(staged.stageDirectory, 'green-circle.db');
    const stagedMaps = path.join(staged.stageDirectory, 'maps');
    rmSync(databaseOld, { force: true });
    rmSync(mapsOld, { recursive: true, force: true });

    try {
      rmSync(`${this.options.databasePath}-wal`, { force: true });
      rmSync(`${this.options.databasePath}-shm`, { force: true });
      if (existsSync(this.options.databasePath)) renameSync(this.options.databasePath, databaseOld);
      if (existsSync(this.options.mapsDirectory)) renameSync(this.options.mapsDirectory, mapsOld);
      mkdirSync(path.dirname(this.options.databasePath), { recursive: true });
      renameSync(stagedDatabase, this.options.databasePath);
      renameSync(stagedMaps, this.options.mapsDirectory);
      if (sha256(this.options.databasePath) !== staged.backup.databaseSha256) {
        throw new Error('恢复后的数据库校验失败');
      }
      rmSync(databaseOld, { force: true });
      rmSync(mapsOld, { recursive: true, force: true });
      rmSync(staged.stageDirectory, { recursive: true, force: true });
      return {
        restoredBackupId: staged.backup.id,
        rescueBackupId: staged.rescueBackup.id,
        restartRequired: true,
      };
    } catch (error) {
      rmSync(this.options.databasePath, { force: true });
      rmSync(this.options.mapsDirectory, { recursive: true, force: true });
      if (existsSync(databaseOld)) renameSync(databaseOld, this.options.databasePath);
      if (existsSync(mapsOld)) renameSync(mapsOld, this.options.mapsDirectory);
      throw error;
    }
  }

  private requireBackupDirectory(id: string): string {
    if (!/^full-backup-[A-Za-z0-9-]+$/.test(id)) throw new Error('备份编号无效');
    const directory = path.resolve(this.options.backupsDirectory, id);
    const root = path.resolve(this.options.backupsDirectory);
    if (!directory.startsWith(`${root}${path.sep}`) || !existsSync(directory)) throw new Error('备份不存在');
    return directory;
  }
}
