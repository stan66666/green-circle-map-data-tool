import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { MapRepository } from '../repository/map-repository.js';
import type { MapRecord } from '../types/map.js';

export interface MapDeletionResult {
  mapId: string;
  cleanupPending: boolean;
  message: string;
}

export class MapDeletionRecoveryError extends Error {}

interface Member { path: string; directory: boolean; sha256?: string }
interface Entry { root: 'maps' | 'cache'; relative: string; members: Member[] }
interface Journal { schemaVersion: 1; id: string; mapId: string; mapHash: string; entries: Entry[] }
interface Options {
  repository: MapRepository;
  mapsDirectory: string;
  comparisonCacheDirectory: string;
  journalDirectory: string;
  rename?: typeof rename;
  remove?: typeof rm;
  log?: (entry: Readonly<Record<string, unknown>>) => void;
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const pairKey = (left: string, right: string) => hash(JSON.stringify([left, right])) + '.json.gz';
const equalPath = (left: string, right: string) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
function within(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}
async function exists(file: string): Promise<boolean> {
  try { await lstat(file); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}
async function safeRoot(root: string, create = false): Promise<boolean> {
  if (!await exists(root)) {
    if (!create) return false;
    await mkdir(root, { recursive: true });
  }
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink() || !equalPath(await realpath(root), root)) {
    throw new Error('地图删除目录包含链接或不在应用资料根内');
  }
  return true;
}
function location(root: string, relative: string): string {
  const file = path.resolve(root, relative);
  if (!relative || path.isAbsolute(relative) || !within(root, file)) throw new Error('地图删除路径越界');
  return file;
}
async function bytesHash(file: string): Promise<string> {
  const digest = createHash('sha256');
  for await (const bytes of createReadStream(file)) digest.update(bytes);
  return digest.digest('hex');
}
/** Every member is checked, including junctions. Hard links are refused because
 * clearing a Windows read-only attribute would also affect their other names. */
async function inventory(root: string, relative = ''): Promise<Member[]> {
  const file = path.join(root, relative), info = await lstat(file);
  if (info.isSymbolicLink()) throw new Error('地图删除范围含链接，已保留原数据');
  if (info.isDirectory()) {
    const members: Member[] = [{ path: relative, directory: true }];
    for (const name of (await readdir(file)).sort()) members.push(...await inventory(root, path.join(relative, name)));
    return members;
  }
  if (!info.isFile() || info.nlink > 1) throw new Error('地图删除范围含不受支持的共享文件');
  return [{ path: relative, directory: false, sha256: await bytesHash(file) }];
}
async function verify(file: string, members: Member[], allowMissing = false): Promise<void> {
  if (!await exists(file)) {
    if (allowMissing) return;
    throw new Error('地图删除恢复文件缺失');
  }
  const actual = await inventory(file), expected = new Map(members.map(member => [member.path, member]));
  if (!allowMissing && actual.length !== members.length) throw new Error('地图删除文件清单发生变化');
  for (const member of actual) {
    const wanted = expected.get(member.path);
    if (!wanted || wanted.directory !== member.directory || wanted.sha256 !== member.sha256) {
      throw new Error('地图删除文件校验不符，已保留恢复资料');
    }
  }
}

/** A deletion is committed by the SQLite map-row transaction. Renamed owned
 * files are recoverable until that commit; afterwards only verified journal
 * members are purged. Interrupted operations are resolved before startup writes. */
export class MapDeletionService {
  constructor(private readonly options: Options) {}
  private log(entry: Readonly<Record<string, unknown>>) {
    try { this.options.log?.(entry); } catch { /* Diagnostics cannot change transaction ownership. */ }
  }
  private root(kind: Entry['root']) { return kind === 'maps' ? this.options.mapsDirectory : this.options.comparisonCacheDirectory; }
  private directory(id: string) {
    if (!uuid.test(id)) throw new Error('地图删除事务编号无效');
    return location(this.options.journalDirectory, id);
  }
  private source(entry: Entry) { return location(this.root(entry.root), entry.relative); }
  private staged(journal: Journal, index: number) { return path.join(this.directory(journal.id), String(index)); }

  private async save(journal: Journal): Promise<void> {
    const file = path.join(this.directory(journal.id), 'journal.json');
    const temporary = file + '.tmp';
    const serialized = JSON.stringify(journal);
    if (Buffer.byteLength(serialized) > 128 * 1024 * 1024 || journal.entries.length > 8192) throw new Error('地图删除清单过大，资料尚未移动');
    const handle = await open(temporary, 'wx');
    try { await handle.writeFile(serialized, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    await (this.options.rename ?? rename)(temporary, file);
  }

  private async plan(map: MapRecord): Promise<Entry[]> {
    if (!/^[A-Za-z0-9-]{3,80}$/u.test(map.id)) throw new Error('地图编号无效');
    const owned = path.join(this.options.mapsDirectory, map.id);
    if (!equalPath(map.dataDirectory, owned) || map.repositoryFilePath && !within(owned, map.repositoryFilePath)) {
      throw new Error('该地图的资料路径不属于独立地图目录，已保留原数据');
    }
    const otherMaps = this.options.repository.listMaps('withArchived').filter(item => item.id !== map.id);
    if (otherMaps.some(item => equalPath(item.dataDirectory, owned) || within(owned, item.dataDirectory)
      || within(item.dataDirectory, owned) || item.repositoryFilePath && within(owned, item.repositoryFilePath))) {
      throw new Error('该地图目录仍被其他地图引用，已保留原数据');
    }
    const entries: Entry[] = [];
    const add = async (root: Entry['root'], relative: string) => {
      const source = location(this.root(root), relative);
      if (await exists(source)) entries.push({ root, relative, members: await inventory(source) });
    };
    if (await safeRoot(this.options.mapsDirectory)) await add('maps', map.id);
    if (await safeRoot(this.options.comparisonCacheDirectory)) {
      const names = new Set([pairKey(map.id, map.id)]);
      for (const other of otherMaps) { names.add(pairKey(map.id, other.id)); names.add(pairKey(other.id, map.id)); }
      for (const name of await readdir(this.options.comparisonCacheDirectory)) {
        if (!/^[a-f0-9]{64}\.json\.gz$/u.test(name)) continue;
        let includesMap = names.has(name);
        if (!includesMap) {
          // New cache records carry the exact pair, also covering a previously
          // removed peer which can no longer be enumerated from the database.
          const file = path.join(this.options.comparisonCacheDirectory, name), info = await lstat(file);
          if (info.isFile() && !info.isSymbolicLink() && info.size <= 24 * 1024 * 1024) {
            try {
              const cached = JSON.parse(gunzipSync(await readFile(file), { maxOutputLength: 128 * 1024 * 1024 }).toString('utf8'));
              const ids = cached.mapIds;
              includesMap = Array.isArray(ids) && ids.length === 2 && ids.every(id => typeof id === 'string')
                && ids.includes(map.id) && name === pairKey(ids[0], ids[1]);
            } catch { /* An unowned/corrupt cache is not a deletion allowlist. */ }
          }
        }
        if (includesMap) await add('cache', name);
      }
    }
    // Intake is an independent evidence store. Delete exact map-owned receipts;
    // shared blobs and pending/failed independent receipts retain their ownership.
    const intake = path.join(this.options.mapsDirectory, '.coverage-intake');
    if (await safeRoot(intake)) {
      const retainedHashes = new Set<string>(), ownedHashes = new Set<string>();
      let unknownReferences = false;
      for (const name of await readdir(intake)) {
        if (name === 'blobs') continue;
        if (!uuid.test(name)) { unknownReferences = true; continue; }
        const directory = path.join(intake, name), manifest = path.join(directory, 'manifest.json');
        // Refuse links even when they appear to name another receipt.
        await safeRoot(directory);
        let receipt: { mapId?: string; sourceSha256?: string };
        try {
          const info = await lstat(manifest);
          if (!info.isFile() || info.isSymbolicLink() || info.size > 1024 * 1024) throw new Error('receipt_bounds');
          receipt = JSON.parse(await readFile(manifest, 'utf8')) as typeof receipt;
          if (!receipt || typeof receipt !== 'object') throw new Error('receipt_invalid');
        } catch { unknownReferences = true; continue; }
        if (receipt.mapId === map.id) {
          await add('maps', path.join('.coverage-intake', name));
          if (receipt.sourceSha256) ownedHashes.add(receipt.sourceSha256);
        } else if (receipt.sourceSha256) retainedHashes.add(receipt.sourceSha256);
      }
      if (!unknownReferences) for (const sha of ownedHashes) {
        if (/^[a-f0-9]{64}$/u.test(sha) && !retainedHashes.has(sha) && !otherMaps.some(item => item.fileHash === sha)) {
          const blobs = path.join(intake, 'blobs');
          if (await safeRoot(blobs)) await add('maps', path.join('.coverage-intake', 'blobs', sha));
        }
      }
    }
    return entries;
  }

  private async rollback(journal: Journal): Promise<void> {
    for (let index = journal.entries.length - 1; index >= 0; index--) {
      const entry = journal.entries[index], source = this.source(entry), staged = this.staged(journal, index);
      await safeRoot(this.root(entry.root));
      if (await exists(staged)) {
        if (await exists(source)) throw new Error('删除回滚目标已存在，恢复资料已保留');
        await verify(staged, entry.members);
        await (this.options.rename ?? rename)(staged, source);
      } else await verify(source, entry.members);
    }
    await this.removeJournal(journal);
  }
  private async removeJournal(journal: Journal): Promise<void> {
    const directory = this.directory(journal.id);
    // No unexpected content is ever swept up in a recursive transaction cleanup.
    const names = await readdir(directory);
    if (names.some(name => name !== 'journal.json' && name !== 'journal.json.tmp')) throw new Error('删除事务目录有未归属文件');
    await (this.options.remove ?? rm)(directory, { recursive: true });
  }
  private async purge(journal: Journal): Promise<void> {
    for (let index = 0; index < journal.entries.length; index++) {
      const entry = journal.entries[index], staged = this.staged(journal, index);
      if (!await exists(staged)) continue;
      // A prior interrupted rm may have removed a subset. No new/changed file is allowed.
      await verify(staged, entry.members, true);
      for (const member of entry.members.filter(item => !item.directory)) {
        const file = member.path ? location(staged, member.path) : staged;
        if (await exists(file)) await chmod(file, 0o666);
      }
      await (this.options.remove ?? rm)(staged, { recursive: true, force: false });
    }
    await this.removeJournal(journal);
  }

  async recover(): Promise<void> {
    if (!await safeRoot(this.options.journalDirectory)) return;
    for (const id of await readdir(this.options.journalDirectory)) {
      if (!uuid.test(id)) throw new Error('地图删除恢复目录含未识别资料，请保留并检查');
      const directory = this.directory(id);
      await safeRoot(directory);
      const journalFile = path.join(directory, 'journal.json');
      if (!await exists(journalFile)) {
        // Before the journal commit no owned file can have moved.
        if ((await readdir(directory)).some(name => name !== 'journal.json.tmp')) throw new Error('地图删除清单缺失，请保留恢复目录');
        await (this.options.remove ?? rm)(directory, { recursive: true });
        continue;
      }
      const info = await lstat(journalFile);
      if (info.isSymbolicLink() || !info.isFile() || info.size > 128 * 1024 * 1024) throw new Error('地图删除恢复清单无效');
      const journal = JSON.parse(await readFile(journalFile, 'utf8')) as Journal;
      if (journal.schemaVersion !== 1 || journal.id !== id || !/^[A-Za-z0-9-]{3,80}$/u.test(journal.mapId)
        || !Array.isArray(journal.entries) || journal.entries.length > 8192) throw new Error('地图删除恢复身份无效');
      for (const entry of journal.entries) {
        if (entry.root !== 'maps' && entry.root !== 'cache' || !Array.isArray(entry.members)) throw new Error('地图删除恢复范围无效');
        this.source(entry);
        if (entry.root === 'maps' && entry.relative !== journal.mapId && !/^\.coverage-intake[\\/](?:[a-f0-9-]{36}|blobs[\\/][a-f0-9]{64})$/u.test(entry.relative)) throw new Error('地图删除恢复路径无效');
        if (entry.root === 'cache' && !/^[a-f0-9]{64}\.json\.gz$/u.test(entry.relative)) throw new Error('地图删除缓存路径无效');
        for (const member of entry.members) {
          if (typeof member.path !== 'string' || typeof member.directory !== 'boolean'
            || !member.directory && !/^[a-f0-9]{64}$/u.test(member.sha256 ?? '')) throw new Error('地图删除恢复成员无效');
          if (member.path) location(this.directory(id), member.path);
        }
      }
      const map = this.options.repository.getById(journal.mapId, 'withArchived');
      if (map && (map.fileHash !== journal.mapHash || (map.dataRole ?? 'user') !== 'user')) throw new Error('地图删除恢复与现有地图冲突');
      if (map) await this.rollback(journal);
      else await this.purge(journal);
    }
  }

  async deleteMap(mapId: string, confirmed: boolean): Promise<MapDeletionResult> {
    if (!confirmed) throw new Error('删除地图及其数据需要明确确认');
    await this.recover();
    const map = this.options.repository.getById(mapId, 'withArchived');
    if (!map) throw new Error('地图不存在或已经删除');
    if ((map.dataRole ?? 'user') !== 'user') throw new Error('内置数据基座和附带历史不能删除');
    const journal: Journal = { schemaVersion: 1, id: randomUUID(), mapId, mapHash: map.fileHash, entries: await this.plan(map) };
    await safeRoot(this.options.journalDirectory, true);
    await mkdir(this.directory(journal.id));
    await this.save(journal);
    try {
      for (let index = 0; index < journal.entries.length; index++) {
        const entry = journal.entries[index];
        await safeRoot(this.root(entry.root));
        await verify(this.source(entry), entry.members);
        await (this.options.rename ?? rename)(this.source(entry), this.staged(journal, index));
      }
      this.options.repository.deleteMap(mapId, map.fileHash);
    } catch (error) {
      try { await this.rollback(journal); }
      catch (rollbackError) {
        this.log({ operation: 'maps.delete.rollback', mapId, recoveryDirectory: this.directory(journal.id), errorMessage: String(rollbackError) });
        throw new MapDeletionRecoveryError('删除未完成，原数据库仍保留；文件恢复资料已保留，请重启应用以恢复', { cause: error });
      }
      throw error;
    }
    try {
      await this.purge(journal);
      return { mapId, cleanupPending: false, message: '地图及其工具内数据已删除，电脑上的原始地图和现有备份保留。' };
    } catch (error) {
      this.log({ operation: 'maps.delete.cleanup_pending', mapId, recoveryDirectory: this.directory(journal.id), errorMessage: String(error) });
      return { mapId, cleanupPending: true, message: '地图已删除，部分暂存文件被占用；下次启动会继续清除。' };
    }
  }
}
