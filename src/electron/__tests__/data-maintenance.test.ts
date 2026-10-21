import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DataMaintenance } from '../data-maintenance.js';
import { registerBackupIpc } from '../ipc/backup-ipc.js';
import { registerMapIpc } from '../ipc/maps-ipc.js';
import { registerMapArtifactsIpc } from '../ipc/map-artifacts-ipc.js';
import { ipcChannels } from '../ipc/channels.js';
import { MapArtifactService } from '../../modules/maps/services/map-artifact-service.js';
import { MapService } from '../../modules/maps/services/map-service.js';
import { MapFileService } from '../../modules/maps/services/map-file-service.js';
import { MapRepository } from '../../modules/maps/repository/map-repository.js';
import { openDatabase } from '../../database/connection/database.js';
import { BackupService } from '../../modules/backup/services/backup-service.js';
import { currentSnapshotRules } from '../../modules/comparison/services/snapshot-identity.js';
import type { MapArtifactManifest } from '../../modules/comparison/types/map-artifact.js';
import type { MapArtifactRunner } from '../../modules/maps/types/map-artifact.js';
import { PythonMapArtifactRunner } from '../../modules/maps/services/map-artifact-runner.js';

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe('shared data maintenance boundary with isolated database and maps', () => {
  let root: string;
  let database: DatabaseSync;
  let closed: boolean;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-maintenance-'));
    database = openDatabase(path.join(root, 'database/green-circle.db'));
    closed = false;
  });
  afterEach(async () => {
    if (!closed) database.close();
    await rm(root, { recursive: true, force: true });
  });

  async function harness(runner?: MapArtifactRunner) {
    const mapsDirectory = path.join(root, 'maps');
    const repository = new MapRepository(database);
    const files = new MapFileService(mapsDirectory);
    const stored = deferred(), finishStore = deferred();
    let pauseStore = false, sequence = 0;
    const maps = new MapService({ repository, inspectFile: p => files.inspect(p),
      createDataDirectory: id => files.createDataDirectory(id),
      storeMapFile: async (id, file) => {
        if (pauseStore) { stored.resolve(); await finishStore.promise; }
        return files.storeMapFile(id, file);
      },
      removeDataDirectory: id => files.removeDataDirectory(id),
      createId: () => `map-test-${++sequence}`, now: () => new Date().toISOString() });
    const source = path.join(root, 'sample.w3x');
    await writeFile(source, 'isolated synthetic source');
    const pending = await maps.prepareMap(source);
    const map = await maps.confirmMap({ pendingId: pending.pendingId, mode: 'new-map', version: 'original' });
    const parsing = deferred(), exitParser = deferred(), catalog = deferred(), exitCatalog = deferred();
    let pauseCatalog = false, cancelled = false;
    const manifest: MapArtifactManifest = {
      schemaVersion: 1, profileSchemaVersion: 2, parserVersion: 'synthetic', mapId: map.id,
      mapSha256: map.fileHash, sourceFile: source, parsedAt: new Date().toISOString(), status: 'ready',
      counts: { heroTowers: 0, growthTowers: 0, skills: 0 },
      completeness: { towerInventory: true, skillText: true, skillValues: true },
      snapshotIdentity: { ...currentSnapshotRules(), parserVersion: 'synthetic', parserConfigVersion: '2', sourceSha256: map.fileHash },
    };
    const parser = new MapArtifactService({ repository, parserVersion: 'synthetic', profileSchemaVersion: 2, log() {},
      runner: runner ?? { run: async () => {
        parsing.resolve(); await exitParser.promise;
        if (cancelled) throw Object.assign(new Error('cancelled after exit'), { code: 'MAP_PARSE_CANCELLED' });
        return manifest;
      }, cancel: () => { cancelled = true; return true; } },
      onArtifactReady: async () => {
        if (pauseCatalog) { catalog.resolve(); await exitCatalog.promise; }
        repository.updateVersion(map.id, 'parsed');
        await writeFile(path.join(map.dataDirectory, 'catalog.json'), 'parsed');
      },
    });
    const maintenance = new DataMaintenance(() => parser.waitForIdle());
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (c: string, fn: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(c, fn); }, removeHandler: (c: string) => { handlers.delete(c); } };
    const dataIpc = maintenance.guardIpc(ipc);
    registerMapIpc({ ipc: dataIpc, mapService: maps, mapArtifactService: parser, dialog: { chooseMapFile: async () => source } });
    registerMapArtifactsIpc({ ipc: dataIpc, service: parser, log() {} });
    const service = new BackupService({ database, databasePath: path.join(root, 'database/green-circle.db'), mapsDirectory, backupsDirectory: path.join(root, 'backups') });
    const stage = vi.spyOn(service, 'stageRestore'), create = vi.spyOn(service, 'create'), apply = vi.spyOn(service, 'applyStagedRestore');
    const close = vi.fn(() => { database.close(); closed = true; }), restart = vi.fn();
    const log = vi.fn();
    registerBackupIpc({ ipc, service, maintenance, settleMapDeletions: async () => {}, closeDatabase: close, restartApplication: restart, log });
    const invoke = (c: string, ...args: unknown[]) => Promise.resolve(handlers.get(c)!({}, ...args));
    const original = await service.create(); create.mockClear();
    return { map, maps, parser, maintenance, service, original, stage, create, apply, close, restart, invoke, log,
      parsing, exitParser, catalog, exitCatalog, stored, finishStore,
      pauseCatalog: () => { pauseCatalog = true; }, pauseStore: () => { pauseStore = true; } };
  }

  it.each(['parsing', 'catalog', 'cancelling'] as const)('waits through %s and actual exit before rescue, close and apply', async phase => {
    const h = await harness();
    if (phase === 'catalog') h.pauseCatalog();
    await h.invoke(ipcChannels.mapArtifactsParse, h.map.id);
    await h.parsing.promise;
    if (phase === 'catalog') { h.exitParser.resolve(); await h.catalog.promise; }
    if (phase === 'cancelling') await h.invoke(ipcChannels.mapArtifactsCancel, h.map.id);
    const restore = h.invoke(ipcChannels.backupRestore, h.original.id);
    await expect(h.invoke(ipcChannels.mapArtifactsParse, h.map.id)).rejects.toThrow('请稍后重试');
    await expect(h.invoke(ipcChannels.mapsArchive, { mapId: h.map.id, confirmed: true })).rejects.toThrow('请稍后重试');
    await Promise.resolve();
    expect(h.stage).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.close).not.toHaveBeenCalled();
    h.exitParser.resolve(); h.exitCatalog.resolve();
    await expect(restore).resolves.toMatchObject({ ok: true });
    expect(h.apply).toHaveBeenCalledOnce(); expect(h.restart).toHaveBeenCalledOnce();
    const rescue = h.stage.mock.results[0];
    const staged = await rescue.value;
    const rescueDb = new DatabaseSync(path.join(root, 'backups', staged.rescueBackup.id, 'green-circle.db'), { readOnly: true });
    try { expect(rescueDb.prepare('SELECT version FROM maps WHERE id = ?').get(h.map.id)?.version).toBe(phase === 'cancelling' ? 'original' : 'parsed'); }
    finally { rescueDb.close(); }
    if (phase !== 'cancelling') expect(await readFile(path.join(root, 'backups', staged.rescueBackup.id, 'maps', h.map.id, 'catalog.json'), 'utf8')).toBe('parsed');
    await expect(h.invoke(ipcChannels.mapsList)).rejects.toThrow('请稍后重试');
  });

  it('drains a real map commit, including its automatically started parser, before restoring', async () => {
    const h = await harness(); h.pauseStore();
    const source = path.join(root, 'second.w3x'); await writeFile(source, 'second synthetic source');
    const pending = await h.maps.prepareMap(source);
    const commit = h.invoke(ipcChannels.mapsConfirm, { pendingId: pending.pendingId, mode: 'new-map', version: 'second' });
    await h.stored.promise;
    const restore = h.invoke(ipcChannels.backupRestore, h.original.id);
    await expect(h.invoke(ipcChannels.mapsConfirm, { pendingId: pending.pendingId, mode: 'new-map', version: 'third' })).rejects.toThrow('请稍后重试');
    expect(h.stage).not.toHaveBeenCalled(); h.finishStore.resolve(); await commit; await h.parsing.promise;
    expect(h.close).not.toHaveBeenCalled(); h.exitParser.resolve();
    await expect(restore).resolves.toMatchObject({ ok: true });
    const staged = await h.stage.mock.results[0].value;
    const rescueDb = new DatabaseSync(path.join(root, 'backups', staged.rescueBackup.id, 'green-circle.db'), { readOnly: true });
    try { expect(rescueDb.prepare('SELECT COUNT(*) AS n FROM maps').get()?.n).toBe(2); }
    finally { rescueDb.close(); }
  });

  it('a real cancelled child has exited before the restore rescue copy starts', async () => {
    const script = path.join(root, 'owned-child.cjs'), pidFile = path.join(root, 'owned-child.pid');
    await writeFile(script, `require('node:fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setInterval(()=>{},1000);`);
    const runner = new PythonMapArtifactRunner({ pythonExecutable: process.execPath, scriptPath: script });
    const h = await harness(runner);
    await h.invoke(ipcChannels.mapArtifactsParse, h.map.id);
    let pid = 0;
    await vi.waitFor(async () => { pid = Number(await readFile(pidFile, 'utf8')); expect(pid).toBeGreaterThan(0); });
    await h.invoke(ipcChannels.mapArtifactsCancel, h.map.id);
    h.create.mockImplementation(async () => {
      expect(() => process.kill(pid, 0)).toThrow();
      return BackupService.prototype.create.call(h.service);
    });
    const restored = await h.invoke(ipcChannels.backupRestore, h.original.id);
    expect(h.log.mock.calls).toEqual([]);
    expect(restored).toMatchObject({ ok: true });
    expect(h.create).toHaveBeenCalledOnce();
  });

  it('ordinary backups share one boundary for SQL and files and release it afterwards', async () => {
    const h = await harness(); h.pauseCatalog();
    await h.invoke(ipcChannels.mapArtifactsParse, h.map.id); await h.parsing.promise; h.exitParser.resolve(); await h.catalog.promise;
    const backup = h.invoke(ipcChannels.backupCreate);
    await expect(h.invoke(ipcChannels.mapArtifactsParse, h.map.id)).rejects.toThrow('请稍后重试');
    expect(h.create).not.toHaveBeenCalled(); h.exitCatalog.resolve();
    const result = await backup as { ok: true; data: { id: string } };
    const copy = path.join(root, 'backups', result.data.id), db = new DatabaseSync(path.join(copy, 'green-circle.db'), { readOnly: true });
    try { expect(db.prepare('SELECT version FROM maps WHERE id = ?').get(h.map.id)?.version).toBe('parsed'); }
    finally { db.close(); }
    expect(await readFile(path.join(copy, 'maps', h.map.id, 'catalog.json'), 'utf8')).toBe('parsed');
    await expect(h.invoke(ipcChannels.mapsList)).resolves.toHaveLength(1);
  });

  it.each(['stage', 'create'] as const)('releases maintenance after %s failure and permits new work', async phase => {
    const h = await harness();
    if (phase === 'stage') h.stage.mockRejectedValueOnce(new Error('stage failure'));
    else h.create.mockRejectedValueOnce(new Error('copy failure'));
    expect(await h.invoke(phase === 'stage' ? ipcChannels.backupRestore : ipcChannels.backupCreate, h.original.id)).toMatchObject({ ok: false });
    expect(h.close).not.toHaveBeenCalled(); expect(h.restart).not.toHaveBeenCalled();
    await expect(h.invoke(ipcChannels.mapsList)).resolves.toHaveLength(1);
    const next = await h.maintenance.acquire(); next.release();
  });

  it.each(['close', 'apply'] as const)('keeps admission closed and requests restart on %s failure', async phase => {
    const h = await harness();
    if (phase === 'close') h.close.mockImplementationOnce(() => { throw new Error('partial close'); });
    else h.apply.mockRejectedValueOnce(new Error('install failed'));
    expect(await h.invoke(ipcChannels.backupRestore, h.original.id)).toMatchObject({ ok: false });
    expect(h.restart).toHaveBeenCalledOnce();
    await expect(h.invoke(ipcChannels.mapsList)).rejects.toThrow('请稍后重试');
  });

  it('a diagnostic failure cannot strand a pre-close maintenance owner', async () => {
    const h = await harness();
    h.stage.mockRejectedValueOnce(new Error('stage failure'));
    h.log.mockImplementationOnce(() => { throw new Error('log failure'); });
    await expect(h.invoke(ipcChannels.backupRestore, h.original.id)).rejects.toThrow('log failure');
    await expect(h.invoke(ipcChannels.mapsList)).resolves.toHaveLength(1);
  });

  it('rejects a second maintenance owner without unlocking the first', async () => {
    const h = await harness(), paused = deferred();
    h.stage.mockImplementationOnce(async () => { await paused.promise; throw new Error('stage failed'); });
    const first = h.invoke(ipcChannels.backupRestore, h.original.id);
    await vi.waitFor(() => expect(h.stage).toHaveBeenCalledOnce());
    for (const channel of [ipcChannels.backupRestore, ipcChannels.backupCreate, ipcChannels.backupDelete]) {
      expect(await h.invoke(channel, channel === ipcChannels.backupDelete ? { backupId: h.original.id, confirmed: true } : h.original.id)).toMatchObject({ ok: false });
      await expect(h.invoke(ipcChannels.mapsList)).rejects.toThrow('请稍后重试');
    }
    paused.resolve(); await first;
    await expect(h.invoke(ipcChannels.mapsList)).resolves.toHaveLength(1);
  });
});

describe('maintenance ownership lifetime', () => {
  it('failed quiescence releases only its own token; a stale release cannot unlock a later owner', async () => {
    const wait = vi.fn(async () => {}), maintenance = new DataMaintenance(wait);
    wait.mockRejectedValueOnce(new Error('drain failed'));
    await expect(maintenance.acquire()).rejects.toThrow('drain failed');
    const first = await maintenance.acquire(); first.release();
    const next = await maintenance.acquire(); first.release();
    await expect(maintenance.run(() => 'blocked')).rejects.toThrow('请稍后重试');
    next.release(); expect(await maintenance.run(() => 'open')).toBe('open');
  });

  it('quitting cannot retire services while a backup owns the data boundary', async () => {
    const maintenance = new DataMaintenance(async () => {}), lease = await maintenance.acquire(), stop = vi.fn(async () => {});
    const shutdown = maintenance.shutdown(stop); await Promise.resolve(); expect(stop).not.toHaveBeenCalled();
    lease.release(); await shutdown; expect(stop).toHaveBeenCalledOnce();
    await expect(maintenance.run(() => 'closed')).rejects.toThrow('请稍后重试');
    await expect(maintenance.acquire()).rejects.toThrow('退出');
  });
});
