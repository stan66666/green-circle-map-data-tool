import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../../repository/map-repository.js';
import { MapDeletionService } from '../map-deletion-service.js';

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const cacheName = (left: string, right: string) => digest(JSON.stringify([left, right])) + '.json.gz';
const timestamp = '2026-10-20T00:00:00.000Z';
let root: string, database: DatabaseSync, repository: MapRepository;
const roots = () => ({ repository, mapsDirectory: path.join(root, 'maps'), comparisonCacheDirectory: path.join(root, 'cache/comparisons'), journalDirectory: path.join(root, '.map-deletions') });
beforeEach(async () => { root = await mkdtemp(path.join(tmpdir(), 'green-circle-map-delete-owned-')); database = new DatabaseSync(':memory:'); runMigrations(database); repository = new MapRepository(database); });
afterEach(async () => { database.close(); await rm(root, { recursive: true, force: true }); });

async function map(id = 'map-one', hash = digest(id)) {
  const dataDirectory = path.join(root, 'maps', id), repositoryFilePath = path.join(dataDirectory, 'source/map.w3x');
  await mkdir(path.dirname(repositoryFilePath), { recursive: true });
  await writeFile(repositoryFilePath, id); await chmod(repositoryFilePath, 0o444);
  const filePath = path.join(root, 'original-' + id + '.w3x'); await writeFile(filePath, id);
  const record = repository.createNewSeries({ mapId: id, seriesId: id + '-series', name: id, version: 'V1', filePath, repositoryFilePath, fileHash: hash, fileSize: id.length, dataDirectory, fileModifiedAt: timestamp, timestamp, notes: '' });
  await mkdir(path.join(dataDirectory, 'fact-snapshots/reconstruction/snapshots/owned'), { recursive: true });
  await writeFile(path.join(dataDirectory, 'fact-snapshots/reconstruction/snapshots/owned/manifest.json'), 'own snapshot');
  return record;
}
function addRows(id: string) {
  database.prepare(`INSERT INTO growth_towers (id,map_id,tower_name,created_at,updated_at,identity_key) VALUES (?,?,?,?,?,?)`).run('growth-' + id, id, id, timestamp, timestamp, id);
  database.prepare(`INSERT INTO hero_towers (id,map_id,hero_name,created_at,updated_at,identity_key) VALUES (?,?,?,?,?,?)`).run('hero-' + id, id, id, timestamp, timestamp, id);
  database.prepare(`INSERT INTO data_snapshots (id,map_id,snapshot_type,target_id,snapshot_data,created_at) VALUES (?,?,?,?,?,?)`).run('snapshot-' + id, id, 'growth', 'growth-' + id, '{}', timestamp);
  database.prepare(`INSERT INTO battle_records (id,map_id,map_name_snapshot,map_version_snapshot,map_file_hash_snapshot,played_at,difficulty,result,tower_data_status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run('battle-' + id, id, id, 'V1', id, timestamp, '普通', 'success', 'not_recorded', timestamp, timestamp);
  database.prepare(`INSERT INTO battle_record_growth_towers (id,battle_record_id,growth_tower_id,tower_name_snapshot,tower_identity_key_snapshot,tower_type_snapshot,tower_updated_at_snapshot,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run('battle-growth-' + id, 'battle-' + id, 'growth-' + id, id, id, '成长塔', timestamp, timestamp, timestamp);
  database.prepare(`INSERT INTO battle_record_hero_towers (id,battle_record_id,hero_tower_id,tower_name_snapshot,tower_identity_key_snapshot,tower_type_snapshot,tower_updated_at_snapshot,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run('battle-hero-' + id, 'battle-' + id, 'hero-' + id, id, id, '英雄塔', timestamp, timestamp, timestamp);
}
async function caches(pairs: [string, string][]) {
  await mkdir(roots().comparisonCacheDirectory, { recursive: true });
  for (const [a, b] of pairs) await writeFile(path.join(roots().comparisonCacheDirectory, cacheName(a, b)), `${a}:${b}`);
}
async function intake(id: string, sha: string) {
  const directory = path.join(root, 'maps/.coverage-intake', randomUUID());
  await mkdir(directory, { recursive: true }); await writeFile(path.join(directory, 'manifest.json'), JSON.stringify({ mapId: id, sourceSha256: sha }));
  await mkdir(path.join(root, 'maps/.coverage-intake/blobs'), { recursive: true });
  await writeFile(path.join(root, 'maps/.coverage-intake/blobs', sha), 'received root bytes');
  return directory;
}

it.each([false, true])('deletes active/legacy-hidden maps atomically; preserves source, other maps, shared intake and backups (archived=%s)', async archived => {
  const own = await map(), other = await map('map-two'); addRows(own.id); addRows(other.id);
  if (archived) repository.archiveMap(own.id, timestamp);
  await caches([[own.id, other.id], [other.id, own.id], [other.id, other.id]]);
  const ownedReceipt = await intake(own.id, own.fileHash), independent = await intake('pending', own.fileHash);
  await mkdir(path.join(root, 'backups/user-backup'), { recursive: true }); await writeFile(path.join(root, 'backups/user-backup/map.w3x'), 'retained backup');
  for (const [id, left, right] of [['remove-map', own.id, other.id], ['remove-tower', 'growth-' + own.id, 'hero-' + other.id], ['keep', other.id, other.id]]) {
    database.prepare('INSERT INTO comparison_results VALUES (?,?,?,?,?,?)').run(id, 'map', left, right, '{}', timestamp);
  }
  const result = await new MapDeletionService(roots()).deleteMap(own.id, true);
  expect(result).toMatchObject({ mapId: own.id, cleanupPending: false });
  expect(repository.getById(own.id, 'withArchived')).toBeNull();
  expect(repository.listMaps('withArchived').map(item => item.id)).toEqual([other.id]);
  for (const table of ['growth_towers', 'hero_towers', 'data_snapshots', 'battle_records']) {
    expect(database.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE map_id = ?`).get(own.id)?.n).toBe(0);
    expect(database.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE map_id = ?`).get(other.id)?.n).toBe(1);
  }
  expect(database.prepare('SELECT id FROM comparison_results').all()).toEqual([{ id: 'keep' }]);
  for (const table of ['battle_record_growth_towers', 'battle_record_hero_towers']) {
    expect(database.prepare(`SELECT battle_record_id AS id FROM ${table}`).all()).toEqual([{ id: 'battle-' + other.id }]);
  }
  await expect(lstat(own.dataDirectory)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(lstat(ownedReceipt)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(path.join(independent, 'manifest.json'), 'utf8')).toContain('pending');
  expect(await readFile(path.join(root, 'maps/.coverage-intake/blobs', own.fileHash), 'utf8')).toBe('received root bytes');
  expect(await readFile(own.filePath, 'utf8')).toBe(own.id);
  expect(await readFile(other.repositoryFilePath!, 'utf8')).toBe(other.id);
  expect(await readFile(path.join(root, 'backups/user-backup/map.w3x'), 'utf8')).toBe('retained backup');
  expect(await readdir(roots().comparisonCacheDirectory)).toEqual([cacheName(other.id, other.id)]);
  expect(await readdir(roots().journalDirectory)).toEqual([]);
  expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  // The same bytes can be imported again; no soft-delete hash record survives.
  repository.createNewSeries({ ...own, repositoryFilePath: own.repositoryFilePath!, mapId: 'map-reimport', seriesId: 'series-reimport', fileModifiedAt: timestamp, timestamp });
  expect(repository.findByHash(own.fileHash)?.id).toBe('map-reimport');
});

it('purges an exact uniquely-owned intake blob and refuses unconfirmed/baseline deletion', async () => {
  const own = await map(), receipt = await intake(own.id, own.fileHash), service = new MapDeletionService(roots());
  await expect(service.deleteMap(own.id, false)).rejects.toThrow('确认');
  repository.markPackagedMaps(own.id, [own.id]);
  await expect(service.deleteMap(own.id, true)).rejects.toThrow('内置');
  database.prepare("UPDATE maps SET data_role = 'user' WHERE id = ?").run(own.id);
  await service.deleteMap(own.id, true);
  await expect(lstat(receipt)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(lstat(path.join(root, 'maps/.coverage-intake/blobs', own.fileHash))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('rolls back all database rows and staged files on SQL failure', async () => {
  const own = await map(), other = await map('map-two'); addRows(own.id); await caches([[own.id, other.id]]);
  database.exec("CREATE TRIGGER reject_map_delete BEFORE DELETE ON maps BEGIN SELECT RAISE(ABORT, 'fixture SQL failure'); END;");
  await expect(new MapDeletionService(roots()).deleteMap(own.id, true)).rejects.toThrow('fixture SQL failure');
  expect(repository.getById(own.id)?.id).toBe(own.id);
  expect(database.prepare('SELECT COUNT(*) AS n FROM growth_towers WHERE map_id = ?').get(own.id)?.n).toBe(1);
  expect(await readFile(own.repositoryFilePath!, 'utf8')).toBe(own.id);
  expect(await readFile(path.join(roots().comparisonCacheDirectory, cacheName(own.id, other.id)), 'utf8')).toContain(own.id);
  expect(await readdir(roots().journalDirectory)).toEqual([]);
});

it('rolls earlier moves back if a later file cannot be staged', async () => {
  const own = await map(), other = await map('map-two'); await caches([[own.id, other.id]]);
  const failed = cacheName(own.id, other.id);
  const move: typeof rename = async (from, to) => { if (String(from).endsWith(failed)) throw new Error('fixture move failure'); return rename(from, to); };
  await expect(new MapDeletionService({ ...roots(), rename: move }).deleteMap(own.id, true)).rejects.toThrow('fixture move failure');
  expect(await readFile(own.repositoryFilePath!, 'utf8')).toBe(own.id);
  expect(repository.getById(own.id)).not.toBeNull(); expect(await readdir(roots().journalDirectory)).toEqual([]);
});

it('retains a verifiable journal after partial cleanup and completes only the remaining owned files on restart', async () => {
  const own = await map();
  const remove: typeof rm = async (file, options) => {
    if (path.basename(String(file)) === '0') {
      await unlink(path.join(String(file), 'source/map.w3x'));
      throw new Error('fixture interrupted purge');
    }
    await rm(file, options);
  };
  const result = await new MapDeletionService({ ...roots(), remove }).deleteMap(own.id, true);
  expect(result.cleanupPending).toBe(true); expect(repository.getById(own.id, 'withArchived')).toBeNull();
  expect(await readdir(roots().journalDirectory)).toHaveLength(1);
  await new MapDeletionService(roots()).recover(); expect(await readdir(roots().journalDirectory)).toEqual([]);
  expect(await readFile(own.filePath, 'utf8')).toBe(own.id);
});

it('restores a pre-commit interrupted move on startup, without recreating or changing SQL rows', async () => {
  const own = await map(); database.exec("CREATE TRIGGER reject_map_delete BEFORE DELETE ON maps BEGIN SELECT RAISE(ABORT, 'fixture SQL failure'); END;");
  const move: typeof rename = async (from, to) => { if (path.basename(String(from)) === '0') throw new Error('fixture rollback interruption'); await rename(from, to); };
  await expect(new MapDeletionService({ ...roots(), rename: move }).deleteMap(own.id, true)).rejects.toThrow('恢复资料');
  await expect(lstat(own.dataDirectory)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(repository.getById(own.id)).not.toBeNull();
  await new MapDeletionService(roots()).recover();
  expect(await readFile(own.repositoryFilePath!, 'utf8')).toBe(own.id); expect(await readdir(roots().journalDirectory)).toEqual([]);
});

it('refuses a shared map directory or a junction and never touches its target', async () => {
  const own = await map(), other = await map('map-two'), service = new MapDeletionService(roots());
  repository.updateStoragePaths(other.id, own.dataDirectory, own.repositoryFilePath);
  await expect(service.deleteMap(own.id, true)).rejects.toThrow('其他地图引用');
  repository.updateStoragePaths(other.id, other.dataDirectory, other.repositoryFilePath);
  const link = path.join(own.dataDirectory, 'foreign-junction'); await symlink(other.dataDirectory, link, 'junction');
  try { await expect(service.deleteMap(own.id, true)).rejects.toThrow('链接'); }
  finally { await unlink(link); }
  expect(await readFile(other.repositoryFilePath!, 'utf8')).toBe(other.id); expect(repository.getById(own.id)).not.toBeNull();
});

it('removes cache records whose verified pair includes a deleted peer no longer present in SQLite', async () => {
  const own = await map(); await caches([[own.id, 'previously-deleted-peer'], ['unrelated-a', 'unrelated-b']]);
  const target = path.join(roots().comparisonCacheDirectory, cacheName(own.id, 'previously-deleted-peer'));
  await writeFile(target, gzipSync(JSON.stringify({ mapIds: [own.id, 'previously-deleted-peer'] })));
  await new MapDeletionService(roots()).deleteMap(own.id, true);
  expect(await readdir(roots().comparisonCacheDirectory)).toEqual([cacheName('unrelated-a', 'unrelated-b')]);
});

it('fails with a full rollback if another map has an unexpected foreign-key reference to a target tower', async () => {
  const own = await map(), other = await map('map-two'); addRows(own.id); addRows(other.id);
  database.prepare('UPDATE battle_record_growth_towers SET growth_tower_id = ? WHERE battle_record_id = ?').run('growth-' + own.id, 'battle-' + other.id);
  await expect(new MapDeletionService(roots()).deleteMap(own.id, true)).rejects.toThrow('FOREIGN KEY');
  expect(repository.getById(own.id)).not.toBeNull(); expect(repository.getById(other.id)).not.toBeNull();
  expect(database.prepare('SELECT COUNT(*) AS n FROM battle_records').get()?.n).toBe(2);
  expect(await readFile(own.repositoryFilePath!, 'utf8')).toBe(own.id);
  expect(await readFile(other.repositoryFilePath!, 'utf8')).toBe(other.id);
});
