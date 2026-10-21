import { createHash } from 'node:crypto';
import { readFile as nativeRead, realpath as nativeRealpath, stat as nativeStat, lstat as nativeLstat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import {performanceSpan} from './performance-trace.js';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const digest = /^[a-f0-9]{64}$/;
const limit = 512 * 1024 * 1024;
interface Entry { storedPath: string; sha256: string; bytes: number; compressedSha256: string; compressedBytes: number }
interface Index { schemaVersion: number; sourceSha256: string; files: Record<string, Entry> }
const cache = new Map<string, { stamp: string; index: Index }>();
const folded = (value: string) => process.platform === 'win32' ? value.toLowerCase() : value;
const readMetrics = { nativeReads: 0, nativeBytes: 0, virtualReads: 0, compressedBytes: 0, decodedBytes: 0, decompressions: 0, payloadHashes: 0 };
export const coverageReadMetrics = () => ({ ...readMetrics });

/** Only the coverage subtree is virtual. Source archives and public profiles stay native. */
async function locate(file: string): Promise<{ root: string; entry: Entry; stored: string; sourceSha: string } | null> {
  const absolute = path.resolve(file);
  const parts = absolute.split(path.sep);
  const at = parts.findIndex((part, i) => part === 'coverage' && parts[i - 1] === 'artifacts');
  if (at < 0) return null;
  const root = parts.slice(0, at + 1).join(path.sep);
  const relative = parts.slice(at + 1).join('/');
  const indexPath = path.join(root, '.storage-index.json');
  let metadata: Stats;
  try { metadata = await nativeStat(indexPath); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  if (metadata.size > 16 * 1024 * 1024) throw new Error('coverage_storage_index_bounds');
  // This caches JSON decoding only. Comparison reuse separately fingerprints all
  // physical bytes, and every compressed/decoded payload is hashed on every read.
  const stamp = `${metadata.ino}:${metadata.size}:${metadata.mtimeMs}:${metadata.ctimeMs}`;
  let index = cache.get(root)?.stamp === stamp ? cache.get(root)!.index : undefined;
  if (!index) {
    const bytes = await nativeRead(indexPath);
    index = JSON.parse(bytes.toString('utf8')) as Index;
    if (index.schemaVersion !== 1 || !digest.test(index.sourceSha256) || !index.files || typeof index.files !== 'object' || Array.isArray(index.files))
      throw new Error('coverage_storage_index_invalid');
    for (const [name, row] of Object.entries(index.files)) {
      if (!name || name.includes('\\') || name.includes(':') || name.startsWith('/') || name.split('/').some(v => v === '..' || v === '.' || !v)
          || !row || !/^\.store\/[a-f0-9]{64}\.gz$/.test(row.storedPath) || !digest.test(row.sha256)
          || row.storedPath !== `.store/${row.sha256}.gz` || !digest.test(row.compressedSha256)
          || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || row.bytes > limit
          || !Number.isSafeInteger(row.compressedBytes) || row.compressedBytes < 0 || row.compressedBytes > limit)
        throw new Error('coverage_storage_entry_invalid');
    }
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(root, { stamp, index });
  }
  const manifest = JSON.parse(await nativeRead(path.join(root, '..', 'manifest.json'), 'utf8'));
  if (manifest.mapSha256 !== index.sourceSha256) throw new Error('coverage_storage_source_mismatch');
  const entry = index.files[relative];
  if (!entry) return null;
  const stored = path.join(root, entry.storedPath);
  // Both the virtual parent and the actual compressed blob must stay in the plain subtree.
  for (const target of [root, path.dirname(absolute), stored]) {
    if (folded(await nativeRealpath(target)) !== folded(path.resolve(target))) throw new Error('coverage_storage_path_escape');
  }
  return { root, entry, stored, sourceSha:index.sourceSha256 };
}

export function readFile(file: string): Promise<Buffer>;
export function readFile(file: string, encoding: 'utf8'): Promise<string>;
export async function readFile(file: string, encoding?: 'utf8'): Promise<Buffer | string> {
  try {
    const bytes = await nativeRead(file);
    if (process.env.GC_COMPARISON_PROFILE_FILE) { readMetrics.nativeReads++; readMetrics.nativeBytes += bytes.length; }
    return encoding ? bytes.toString(encoding) : bytes;
  }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const located = await locate(file);
  if (!located) return encoding ? nativeRead(file, encoding) : nativeRead(file);
  const { entry, stored } = located;
  const span=(stage:string)=>located.sourceSha===process.env.GC_MECHANIC_PROFILE_SOURCE_SHA&&entry.bytes>32*1024*1024
    ?performanceSpan('mechanic.storage.'+stage,{sourceSha:located.sourceSha,bytes:entry.bytes,compressedBytes:entry.compressedBytes}):()=>undefined;
  if ((await nativeStat(stored)).size !== entry.compressedBytes) throw new Error('coverage_storage_compressed_size');
  const endRead=span('physical_read');const compressed = await nativeRead(stored);endRead();
  if (process.env.GC_COMPARISON_PROFILE_FILE) { readMetrics.virtualReads++; readMetrics.compressedBytes += compressed.length; readMetrics.decompressions++; readMetrics.payloadHashes += 2; }
  const endCompressedHash=span('compressed_hash');if (hash(compressed) !== entry.compressedSha256) throw new Error('coverage_storage_compressed_hash');endCompressedHash();
  const endInflate=span('inflate');const decoded = gunzipSync(compressed, { maxOutputLength: Math.max(1, entry.bytes) });endInflate();
  const endDecodedHash=span('decoded_hash');if (decoded.length !== entry.bytes || hash(decoded) !== entry.sha256) throw new Error('coverage_storage_decoded_integrity');endDecodedHash();
  if (process.env.GC_COMPARISON_PROFILE_FILE) readMetrics.decodedBytes += decoded.length;
  return encoding ? decoded.toString(encoding) : decoded;
}

export async function realpath(file: string): Promise<string> {
  try { return await nativeRealpath(file); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  if (!await locate(file)) return nativeRealpath(file);
  return path.resolve(file);
}

async function virtualStat(file: string, native: typeof nativeStat): Promise<Stats> {
  try { return await native(file); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const located = await locate(file);
  if (!located) return native(file);
  const stats = await nativeStat(located.stored);
  return Object.assign(stats, { size: located.entry.bytes });
}
export const stat = (file: string) => virtualStat(file, nativeStat);
export const lstat = (file: string) => virtualStat(file, nativeLstat);
