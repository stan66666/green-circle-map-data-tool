import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type {
  BackupInventory,
  BackupIssue,
  BackupRecord,
  BackupRestoreResult,
} from '../types/backup.js';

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
  restoreRename?: typeof rename;
  restoreRemove?: typeof rm;
}

async function sha256(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', resolve);
  });
  return hash.digest('hex');
}

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

function timestampId(date: Date): string {
  return `full-backup-${date.toISOString().replace(/[:.]/g, '-')}`;
}

async function collectFiles(root: string, relative = ''): Promise<BackupFileEntry[]> {
  if (!existsSync(root)) return [];
  const files: BackupFileEntry[] = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const next = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error('备份源目录包含不受支持的链接');
    if (entry.isDirectory()) {
      files.push(...await collectFiles(root, next));
      continue;
    }
    const fullPath = path.join(root, next);
    const fileStat = await stat(fullPath);
    files.push({
      path: next.replaceAll('\\', '/'),
      sha256: await sha256(fullPath),
      size: fileStat.size,
    });
  }
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

async function parseManifest(filePath: string): Promise<BackupManifest> {
  const value = JSON.parse(await readFile(filePath, 'utf8')) as Partial<BackupManifest>;
  if (
    value.schemaVersion !== 1 ||
    typeof value.id !== 'string' ||
    value.id !== path.basename(path.dirname(filePath)) ||
    typeof value.createdAt !== 'string' ||
    typeof value.databaseSha256 !== 'string' ||
    typeof value.mapFileCount !== 'number' ||
    typeof value.totalBytes !== 'number' ||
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

async function makeTreeWritable(root: string): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error('备份目录包含不受支持的链接');
    if (entry.isDirectory()) await makeTreeWritable(entryPath);
    await chmod(entryPath, entry.isDirectory() ? 0o777 : 0o666);
  }
  await chmod(root, 0o777);
}

async function directoryBytes(root: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) total += await directoryBytes(entryPath);
    else total += (await stat(entryPath)).size;
  }
  return total;
}

function issueKind(name: string): BackupIssue['kind'] | null {
  if (/^\.full-backup-[A-Za-z0-9-]+\.partial$/.test(name)) return 'incomplete';
  if (/^\.full-backup-[A-Za-z0-9-]+\.deleting-[A-Za-z0-9-]+$/.test(name)) return 'deleting';
  if (/^full-backup-[A-Za-z0-9-]+$/.test(name)) return 'invalid';
  return null;
}

function issueMessage(kind: BackupIssue['kind']): string {
  if (kind === 'incomplete') return '备份创建未完成，残留资料尚未自动删除';
  if (kind === 'deleting') return '备份删除未完成，残留目录仍被保留';
  return '备份清单损坏或格式不受支持';
}

export class BackupService {
  private readonly now: () => Date;

  constructor(private readonly options: BackupServiceOptions) {
    this.now = options.now ?? (() => new Date());
    mkdirSync(options.backupsDirectory, { recursive: true });
  }

  async list(): Promise<BackupInventory> {
    const backups: BackupRecord[] = [];
    const issues: BackupIssue[] = [];
    for (const entry of await readdir(this.options.backupsDirectory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const directory = path.join(this.options.backupsDirectory, entry.name);
      if (entry.name.startsWith('full-backup-')) {
        try {
          backups.push(publicRecord(await parseManifest(path.join(directory, 'manifest.json'))));
          continue;
        } catch {
          // Expose malformed backups below instead of silently dropping them.
        }
      }
      const kind = issueKind(entry.name);
      if (!kind) continue;
      try {
        const directoryStat = await stat(directory);
        issues.push({
          id: entry.name,
          kind,
          modifiedAt: directoryStat.mtime.toISOString(),
          totalBytes: await directoryBytes(directory),
          message: issueMessage(kind),
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        try {
          await lstat(directory);
        } catch (rootError) {
          // A publish/delete can retire a directory after readdir captured it.
          if ((rootError as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw rootError;
        }
        // Missing members in a still-present issue directory remain errors.
        throw error;
      }
    }
    backups.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    issues.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
    return { backups, issues };
  }

  async create(): Promise<BackupRecord> {
    const createdAt = this.now();
    let id = timestampId(createdAt);
    let suffix = 1;
    while (existsSync(path.join(this.options.backupsDirectory, id))) {
      id = `${timestampId(createdAt)}-${suffix++}`;
    }
    const partialDirectory = path.join(this.options.backupsDirectory, `.${id}.partial`);
    const finalDirectory = path.join(this.options.backupsDirectory, id);
    await rm(partialDirectory, { recursive: true, force: true });
    await mkdir(partialDirectory, { recursive: true });

    try {
      const databaseFile = path.join(partialDirectory, 'green-circle.db');
      this.options.database.exec('PRAGMA wal_checkpoint(PASSIVE);');
      // SQLite opens the target itself; Windows needs its extended path form.
      this.options.database.exec(`VACUUM INTO '${escapeSqlString(path.toNamespacedPath(databaseFile))}'`);
      const mapsTarget = path.join(partialDirectory, 'maps');
      if (existsSync(this.options.mapsDirectory)) {
        await cp(this.options.mapsDirectory, mapsTarget, { recursive: true, errorOnExist: true });
      } else {
        await mkdir(mapsTarget, { recursive: true });
      }
      const files = await collectFiles(mapsTarget);
      const databaseSize = (await stat(databaseFile)).size;
      const manifest: BackupManifest = {
        schemaVersion: 1,
        id,
        createdAt: createdAt.toISOString(),
        databaseFile: 'green-circle.db',
        databaseSha256: await sha256(databaseFile),
        mapFileCount: files.length,
        totalBytes: databaseSize + files.reduce((total, file) => total + file.size, 0),
        files,
      };
      await writeFile(path.join(partialDirectory, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
      await rename(partialDirectory, finalDirectory);
      return publicRecord(manifest);
    } catch (error) {
      await rm(partialDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  async delete(id: string): Promise<string> {
    const directory = this.requireBackupDirectory(id);
    if ((await lstat(directory)).isSymbolicLink()) throw new Error('备份目录无效');
    const deletingDirectory = path.join(
      this.options.backupsDirectory,
      `.${id}.deleting-${process.pid}-${Date.now()}`,
    );
    await rename(directory, deletingDirectory);
    await makeTreeWritable(deletingDirectory);
    await rm(deletingDirectory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 120,
    });
    return id;
  }

  async verify(id: string): Promise<BackupRecord> {
    const directory = this.requireBackupDirectory(id);
    const manifest = await parseManifest(path.join(directory, 'manifest.json'));
    const databaseFile = path.join(directory, manifest.databaseFile);
    if (!existsSync(databaseFile) || await sha256(databaseFile) !== manifest.databaseSha256) {
      throw new Error('备份数据库校验失败');
    }
    const database = new DatabaseSync(path.toNamespacedPath(databaseFile), { readOnly: true });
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
      if (!filePath.startsWith(`${mapsRoot}${path.sep}`) || !existsSync(filePath) || await sha256(filePath) !== file.sha256) {
        throw new Error(`备份地图资料校验失败：${file.path}`);
      }
    }
    return publicRecord(manifest);
  }

  async stageRestore(id: string): Promise<StagedRestore> {
    const backup = await this.verify(id);
    const rescueBackup = await this.create();
    const source = this.requireBackupDirectory(id);
    const stageDirectory = path.join(this.options.backupsDirectory, `.restore-${Date.now()}-${process.pid}`);
    await rm(stageDirectory, { recursive: true, force: true });
    await mkdir(stageDirectory, { recursive: true });
    await cp(path.join(source, 'green-circle.db'), path.join(stageDirectory, 'green-circle.db'));
    await cp(path.join(source, 'maps'), path.join(stageDirectory, 'maps'), { recursive: true });
    return { backup, rescueBackup, stageDirectory };
  }

  async applyStagedRestore(staged: StagedRestore): Promise<BackupRestoreResult> {
    const databaseOld = `${this.options.databasePath}.before-restore`;
    const mapsOld = `${this.options.mapsDirectory}.before-restore`;
    const stagedDatabase = path.join(staged.stageDirectory, 'green-circle.db');
    const stagedMaps = path.join(staged.stageDirectory, 'maps');
    if (existsSync(databaseOld) || existsSync(mapsOld)) {
      throw new Error('存在此前恢复保留资料，请先核对后再恢复；未改动当前数据');
    }
    if (await sha256(stagedDatabase) !== staged.backup.databaseSha256) throw new Error('暂存恢复数据库校验失败');
    const move = async (from: string, to: string) => {
      for (let attempt = 0; ; attempt++) {
        try { await (this.options.restoreRename ?? rename)(path.toNamespacedPath(from), path.toNamespacedPath(to)); return; }
        catch (error) {
          if (attempt >= 7 || !['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
          await new Promise(resolve => setTimeout(resolve, 75 * (attempt + 1)));
        }
      }
    };
    const remove = this.options.restoreRemove ?? rm;
    let databaseMoved = false, mapsMoved = false, databaseInstalled = false, mapsInstalled = false;
    try {
      rmSync(`${this.options.databasePath}-wal`, { force: true });
      rmSync(`${this.options.databasePath}-shm`, { force: true });
      if (existsSync(this.options.databasePath)) { await move(this.options.databasePath, databaseOld); databaseMoved = true; }
      if (existsSync(this.options.mapsDirectory)) { await move(this.options.mapsDirectory, mapsOld); mapsMoved = true; }
      mkdirSync(path.dirname(this.options.databasePath), { recursive: true });
      await move(stagedDatabase, this.options.databasePath); databaseInstalled = true;
      await move(stagedMaps, this.options.mapsDirectory); mapsInstalled = true;
      if (await sha256(this.options.databasePath) !== staged.backup.databaseSha256) {
        throw new Error('恢复后的数据库校验失败');
      }
    } catch (error) {
      // A failed rename never authorizes deleting its still-live source tree.
      // Restore the database independently even if map rollback is blocked.
      const rollbackErrors: unknown[] = [];
      try {
        if (databaseInstalled) await remove(this.options.databasePath, { force: true });
        if (databaseMoved) await move(databaseOld, this.options.databasePath);
      } catch (rollbackError) { rollbackErrors.push(rollbackError); }
      try {
        if (mapsInstalled) await remove(this.options.mapsDirectory, { recursive: true, force: true, maxRetries: 7, retryDelay: 75 });
        if (mapsMoved) await move(mapsOld, this.options.mapsDirectory);
      } catch (rollbackError) { rollbackErrors.push(rollbackError); }
      if (rollbackErrors.length) throw new AggregateError([error, ...rollbackErrors], '恢复回退受阻，旧资料与救援备份保留，需人工核对');
      throw error;
    }
    // Cleanup is outside the transaction: inability to remove retained files
    // must never undo an already verified restore or delete its live data.
    const cleanupErrors: string[] = [];
    for (const target of [databaseOld, mapsOld, staged.stageDirectory]) {
      try { await remove(target, { recursive: true, force: true, maxRetries: 7, retryDelay: 75 }); }
      catch (error) { cleanupErrors.push(`${target}: ${String(error)}`); }
    }
    if (cleanupErrors.length) {
      await writeFile(path.join(this.options.backupsDirectory, `restore-cleanup-${Date.now()}.json`), JSON.stringify({ restoredBackupId: staged.backup.id, rescueBackupId: staged.rescueBackup.id, cleanupErrors }, null, 2)).catch(() => {});
    }
    return { restoredBackupId: staged.backup.id, rescueBackupId: staged.rescueBackup.id, restartRequired: true };
  }

  private requireBackupDirectory(id: string): string {
    if (!/^full-backup-[A-Za-z0-9-]+$/.test(id)) throw new Error('备份编号无效');
    const directory = path.resolve(this.options.backupsDirectory, id);
    const root = path.resolve(this.options.backupsDirectory);
    if (!directory.startsWith(`${root}${path.sep}`) || !existsSync(directory)) throw new Error('备份不存在');
    return directory;
  }
}
