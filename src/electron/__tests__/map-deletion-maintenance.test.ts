import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '@/modules/maps/repository/map-repository.js';
import { MapFileService } from '@/modules/maps/services/map-file-service.js';
import { MapService } from '@/modules/maps/services/map-service.js';
import { MapArtifactService } from '@/modules/maps/services/map-artifact-service.js';
import { MapDeletionService, MapDeletionRecoveryError } from '@/modules/maps/services/map-deletion-service.js';
import { PythonMapArtifactRunner } from '@/modules/maps/services/map-artifact-runner.js';
import { registerMapIpc } from '../ipc/maps-ipc.js';
import { registerMapArtifactsIpc } from '../ipc/map-artifacts-ipc.js';
import { ipcChannels } from '../ipc/channels.js';
import { DataMaintenance } from '../data-maintenance.js';

function deferred() { let resolve!: () => void; const promise = new Promise<void>(yes => { resolve = yes; }); return { promise, resolve }; }
let root: string, database: DatabaseSync;
beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-delete-lifecycle-owned-')); database = new DatabaseSync(':memory:'); runMigrations(database); });
afterEach(async () => { database.close(); await rm(root, { recursive: true, force: true }); });

async function harness() {
  const repository = new MapRepository(database), files = new MapFileService(path.join(root, 'maps'));
  let sequence = 0;
  const maps = new MapService({ repository, inspectFile: file => files.inspect(file), createDataDirectory: id => files.createDataDirectory(id), storeMapFile: (id, file) => files.storeMapFile(id, file), removeDataDirectory: id => files.removeDataDirectory(id), createId: () => `owned-map-${++sequence}`, now: () => new Date().toISOString() });
  const source = path.join(root, 'sample.w3x'); await writeFile(source, 'synthetic fixture');
  const pending = await maps.prepareMap(source), map = await maps.confirmMap({ pendingId: pending.pendingId, mode: 'new-map', version: 'test' });
  const pidFile = path.join(root, 'owned-child.pid'), script = path.join(root, 'owned-child.cjs');
  await writeFile(script, `require('node:fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setInterval(()=>{},1000);`);
  const runner = new PythonMapArtifactRunner({ pythonExecutable: process.execPath, scriptPath: script });
  const parser = new MapArtifactService({ repository, runner, parserVersion: 'test', profileSchemaVersion: 2, log() {} });
  const maintenance = new DataMaintenance(() => parser.waitForIdle());
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipc = { handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, fn); }, removeHandler: (channel: string) => { handlers.delete(channel); } };
  const deletion = new MapDeletionService({ repository, mapsDirectory: path.join(root, 'maps'), comparisonCacheDirectory: path.join(root, 'cache/comparisons'), journalDirectory: path.join(root, '.map-deletions') });
  const cancel = vi.fn((mapId: string) => { if (repository.getById(mapId, 'withArchived')) parser.cancel(mapId); });
  registerMapIpc({ ipc: maintenance.guardIpc(ipc), mapService: maps, dialog: { chooseMapFile: async () => null }, mapArtifactService: parser,
    deletion: { ipc, maintenance, service: deletion, cancelTarget: cancel, forgetMap: id => maps.forgetDeletedMap(id) } });
  registerMapArtifactsIpc({ ipc: maintenance.guardIpc(ipc), service: parser, log() {} });
  return { repository, files, maps, parser, maintenance, deletion, cancel, map, pidFile, invoke: (channel: string, ...args: unknown[]) => Promise.resolve(handlers.get(channel)!({}, ...args)) };
}

it('deletion closes admission, cancels only its target and waits for the real child exit before moving files', async () => {
  const h = await harness();
  await h.invoke(ipcChannels.mapArtifactsParse, h.map.id);
  let pid = 0; await vi.waitFor(async () => { pid = Number(await readFile(h.pidFile, 'utf8')); expect(pid).toBeGreaterThan(0); });
  const sql = vi.spyOn(h.repository, 'deleteMap').mockImplementation((id, sha) => {
    expect(() => process.kill(pid, 0)).toThrow();
    return MapRepository.prototype.deleteMap.call(h.repository, id, sha);
  });
  const removed = h.invoke(ipcChannels.mapsDelete, { mapId: h.map.id, confirmed: true });
  await expect(h.invoke(ipcChannels.mapArtifactsParse, h.map.id)).rejects.toThrow('请稍后重试');
  await expect(h.invoke(ipcChannels.mapsRestore, h.map.id)).rejects.toThrow('请稍后重试');
  await expect(removed).resolves.toMatchObject({ cleanupPending: false });
  expect(sql).toHaveBeenCalledOnce(); expect(h.cancel).toHaveBeenCalledWith(h.map.id);
  expect(h.repository.getById(h.map.id, 'withArchived')).toBeNull();
  await expect(h.invoke(ipcChannels.mapsList)).resolves.toEqual([]);
  expect(await readFile(h.map.filePath, 'utf8')).toBe('synthetic fixture');
  await h.parser.dispose();
});

it('rejects malformed/unconfirmed requests before cancellation or exclusive acquisition', async () => {
  const h = await harness(), acquire = vi.spyOn(h.maintenance, 'acquire');
  for (const value of [null, [], { mapId: '../escape', confirmed: true }, { mapId: h.map.id, confirmed: false }]) {
    await expect(h.invoke(ipcChannels.mapsDelete, value)).rejects.toThrow();
  }
  expect(acquire).not.toHaveBeenCalled(); expect(h.cancel).not.toHaveBeenCalled();
});

it('keeps unrelated admitted tasks running and rejects a second maintenance owner', async () => {
  const h = await harness(), entered = deferred(), finish = deferred();
  const unrelated = h.maintenance.run(async () => { entered.resolve(); await finish.promise; return 'other map completed'; });
  await entered.promise;
  const removed = h.invoke(ipcChannels.mapsDelete, { mapId: h.map.id, confirmed: true });
  await vi.waitFor(() => expect(h.cancel).toHaveBeenCalled());
  expect(h.repository.getById(h.map.id)).not.toBeNull();
  await expect(h.maintenance.acquire()).rejects.toThrow('另一项');
  finish.resolve(); expect(await unrelated).toBe('other map completed'); await removed;
  await expect(h.invoke(ipcChannels.mapsList)).resolves.toEqual([]);
});

it('an unfinished rollback blocks later writes but still allows shutdown and automatic startup recovery', async () => {
  const h = await harness();
  vi.spyOn(h.deletion, 'deleteMap').mockRejectedValueOnce(new MapDeletionRecoveryError('fixture pending rollback'));
  await expect(h.invoke(ipcChannels.mapsDelete, { mapId: h.map.id, confirmed: true })).rejects.toThrow('pending rollback');
  await expect(h.invoke(ipcChannels.mapsList)).rejects.toThrow('重启应用');
  await expect(h.maintenance.acquire()).rejects.toThrow('重启应用');
  const stop = vi.fn(async () => {}); await h.maintenance.shutdown(stop); expect(stop).toHaveBeenCalledOnce();
});

it('continues target cancellation through a commit that was already admitted before maintenance', async () => {
  const arrived = deferred(), finishCommit = deferred(), backgroundDone = deferred();
  let backgroundRunning = false, count = 0;
  const maintenance = new DataMaintenance(async () => { if (backgroundRunning) await backgroundDone.promise; });
  const admitted = maintenance.run(async () => { arrived.resolve(); await finishCommit.promise; backgroundRunning = true; });
  await arrived.promise;
  const acquired = maintenance.acquire(() => { count++; if (backgroundRunning) { backgroundRunning = false; backgroundDone.resolve(); } });
  finishCommit.resolve(); await admitted;
  const lease = await acquired; expect(count).toBeGreaterThanOrEqual(2); lease.release();
});
