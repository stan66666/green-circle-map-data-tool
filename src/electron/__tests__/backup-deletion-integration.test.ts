import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../database/connection/database.js';
import { MapRepository } from '../../modules/maps/repository/map-repository.js';
import { MapFileService } from '../../modules/maps/services/map-file-service.js';
import { MapService } from '../../modules/maps/services/map-service.js';
import { MapDeletionService } from '../../modules/maps/services/map-deletion-service.js';
import { BackupService } from '../../modules/backup/services/backup-service.js';
import { DataMaintenance } from '../data-maintenance.js';
import { registerBackupIpc } from '../ipc/backup-ipc.js';
import { ipcChannels } from '../ipc/channels.js';

const digest = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
let root: string, database: DatabaseSync, closed: boolean;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-delete-restore-owned-'));
  database = openDatabase(path.join(root, 'database/green-circle.db'));
  closed = false;
});

afterEach(async () => {
  if (!closed) database.close();
  await rm(root, { recursive: true, force: true });
});

async function harness() {
  const databasePath = path.join(root, 'database/green-circle.db');
  const mapsDirectory = path.join(root, 'maps'), journalDirectory = path.join(root, '.map-deletions');
  const repository = new MapRepository(database), files = new MapFileService(mapsDirectory);
  let sequence = 0;
  const maps = new MapService({ repository, inspectFile: file => files.inspect(file),
    createDataDirectory: id => files.createDataDirectory(id),
    storeMapFile: (id, file) => files.storeMapFile(id, file),
    removeDataDirectory: id => files.removeDataDirectory(id),
    createId: () => `owned-map-${++sequence}`, now: () => new Date().toISOString() });
  const add = async (name: string) => {
    const original = path.join(root, `${name}.w3x`);
    await writeFile(original, `${name} synthetic source`);
    const pending = await maps.prepareMap(original);
    return maps.confirmMap({ pendingId: pending.pendingId, mode: 'new-map', version: name });
  };
  const own = await add('delete-target'), other = await add('keep-other');
  await writeFile(path.join(own.dataDirectory, 'catalog.json'), 'accepted target artifact');
  const options = { repository, mapsDirectory, journalDirectory, comparisonCacheDirectory: path.join(root, 'cache/comparisons') };
  let locked = true;
  const deletion = new MapDeletionService({ ...options, remove: async (target, settings) => {
    if (locked && String(target).startsWith(journalDirectory + path.sep) && path.basename(String(target)) === '0') {
      throw Object.assign(new Error('owned pending deletion still busy'), { code: 'EBUSY' });
    }
    return rm(target, settings);
  } });
  const service = new BackupService({ database, databasePath, mapsDirectory, backupsDirectory: path.join(root, 'backups') });
  const backup = await service.create();
  const lease = await new DataMaintenance(async () => {}).acquire();
  try { expect(await deletion.deleteMap(own.id, true)).toMatchObject({ cleanupPending: true }); }
  finally { lease.release(); }
  expect(repository.getById(own.id, 'withArchived')).toBeNull();
  expect(await readdir(journalDirectory)).toHaveLength(1);
  const maintenance = new DataMaintenance(async () => {});
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipc = { handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, listener),
    removeHandler: (channel: string) => { handlers.delete(channel); } };
  const settle = vi.fn(async () => {
    await expect(maintenance.run(() => 'new operation')).rejects.toThrow('请稍后重试');
    await deletion.recover();
  });
  const close = vi.fn(() => { database.close(); closed = true; }), restart = vi.fn();
  const stage = vi.spyOn(service, 'stageRestore'), apply = vi.spyOn(service, 'applyStagedRestore');
  registerBackupIpc({ ipc, service, maintenance, settleMapDeletions: settle, closeDatabase: close, restartApplication: restart, log() {} });
  return { own, other, databasePath, repository, mapsDirectory, journalDirectory, service, backup, stage, apply,
    maintenance, close, restart, settle, unlock: () => { locked = false; },
    restore: () => Promise.resolve(handlers.get(ipcChannels.backupRestore)!({}, backup.id)) };
}

it('settles a committed deletion before restoring an old backup and permits clean startup recovery', async () => {
  const h = await harness(); h.unlock();
  const result = await h.restore();
  expect(result).toMatchObject({ ok: true });
  expect(h.stage).toHaveBeenCalledOnce(); expect(h.apply).toHaveBeenCalledOnce();
  expect(h.close).toHaveBeenCalledOnce(); expect(h.restart).toHaveBeenCalledOnce();
  database = openDatabase(h.databasePath); closed = false;
  const repository = new MapRepository(database);
  const startupDeletion = new MapDeletionService({ repository, mapsDirectory: h.mapsDirectory,
    comparisonCacheDirectory: path.join(root, 'cache/comparisons'), journalDirectory: h.journalDirectory });
  await expect(startupDeletion.recover()).resolves.toBeUndefined();
  expect(h.settle).toHaveBeenCalledOnce();
  expect(await readdir(h.journalDirectory)).toEqual([]);
  expect(repository.listMaps('withArchived').map(map => map.id).sort()).toEqual([h.own.id, h.other.id].sort());
  expect(await readFile(path.join(h.own.dataDirectory, 'catalog.json'), 'utf8')).toBe('accepted target artifact');
  expect(await readFile(h.other.repositoryFilePath!, 'utf8')).toBe('keep-other synthetic source');
  expect(await readFile(h.own.filePath, 'utf8')).toBe('delete-target synthetic source');
});

it('refuses restore before staging or retiring the database while committed deletion files remain busy', async () => {
  const h = await harness();
  database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const databaseBefore = digest(await readFile(h.databasePath));
  const otherBefore = digest(await readFile(h.other.repositoryFilePath!));
  const [journalId] = await readdir(h.journalDirectory);
  const journalBefore = await readFile(path.join(h.journalDirectory, journalId, 'journal.json'));
  const result = await h.restore();
  expect(result).toMatchObject({ ok: false });
  expect(h.settle).toHaveBeenCalledOnce();
  expect(h.stage).not.toHaveBeenCalled(); expect(h.apply).not.toHaveBeenCalled();
  expect(h.close).not.toHaveBeenCalled(); expect(h.restart).not.toHaveBeenCalled();
  expect(digest(await readFile(h.databasePath))).toBe(databaseBefore);
  expect(digest(await readFile(h.other.repositoryFilePath!))).toBe(otherBefore);
  expect(await readFile(path.join(h.journalDirectory, journalId, 'journal.json'))).toEqual(journalBefore);
  expect(h.repository.listMaps('withArchived').map(map => map.id)).toEqual([h.other.id]);
  await expect(h.maintenance.run(() => h.repository.listMaps())).resolves.toHaveLength(1);
  // A later retry can complete after the unrelated file holder lets go.
  h.unlock();
  expect(await h.restore()).toMatchObject({ ok: true });
  expect(h.restart).toHaveBeenCalledOnce();
});
