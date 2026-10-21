import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip, createGunzip } from 'node:zlib';
import path from 'node:path';

async function digest(file: string, decode = false): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash('sha256'); let bytes = 0;
  const sink = new Writable({ write(chunk, _encoding, callback) { bytes += chunk.length; hash.update(chunk); callback(); } });
  if (decode) await pipeline(createReadStream(file), createGunzip(), sink);
  else await pipeline(createReadStream(file), sink);
  return { sha256: hash.digest('hex'), bytes };
}

/** Run once on an owned, completed parser stage, before publishing any live files.
 * Original source, profiles and manifests remain native. The index commits before
 * removing verified expanded coverage bytes; incomplete stages stay recoverable. */
export async function compactCoverage(artifactRoot: string, sourceSha256: string): Promise<void> {
  const root = path.join(artifactRoot, 'coverage');
  try { await stat(root); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; throw e; }
  const marker = path.join(root, '.storage-index.json');
  try { await readFile(marker); throw new Error('coverage_compaction_already_indexed'); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const files: string[] = [];
  async function collect(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('coverage_compaction_reparse');
      if (directory === root && entry.name === '.store') continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await collect(file);
      else if (entry.isFile() && file !== path.join(root, 'manifest.json')) files.push(file);
    }
  }
  await collect(root); await mkdir(path.join(root, '.store'), { recursive: true });
  const index: Record<string, { storedPath: string; sha256: string; bytes: number; compressedSha256: string; compressedBytes: number }> = {};
  for (const file of files) {
    const hash = createHash('sha256'); let bytes = 0;
    const temporary = path.join(root, '.store', randomUUID() + '.tmp');
    const tap = new Transform({ transform(chunk, _encoding, callback) { bytes += chunk.length; hash.update(chunk); callback(null, chunk); } });
    await pipeline(createReadStream(file), tap, createGzip({ level: 6 }), createWriteStream(temporary, { flags: 'wx' }));
    const sha256 = hash.digest('hex');
    const checked = await digest(temporary, true);
    if (checked.sha256 !== sha256 || checked.bytes !== bytes || bytes > 512 * 1024 * 1024) throw new Error('coverage_compaction_integrity');
    const storedPath = `.store/${sha256}.gz`, target = path.join(root, storedPath);
    try { await stat(target); const existing = await digest(target, true); if (existing.sha256 !== sha256 || existing.bytes !== bytes) throw new Error('coverage_compaction_existing_corrupt'); await rm(temporary); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; await rename(temporary, target); }
    const compressed = await digest(target);
    index[path.relative(root, file).split(path.sep).join('/')] = { storedPath, sha256, bytes, compressedSha256: compressed.sha256, compressedBytes: compressed.bytes };
  }
  const temporaryIndex = marker + '.' + randomUUID() + '.tmp';
  await writeFile(temporaryIndex, JSON.stringify({ schemaVersion: 1, sourceSha256, files: index }), { flag: 'wx' });
  await rename(temporaryIndex, marker);
  for (const file of files) {
    const entry = index[path.relative(root, file).split(path.sep).join('/')];
    if ((await digest(file)).sha256 !== entry.sha256) throw new Error('coverage_compaction_source_changed');
    await rm(file);
  }
}
