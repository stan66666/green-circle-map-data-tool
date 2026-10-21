import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, readFile as nativeRead } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readFile, realpath, stat, lstat } from '../coverage-storage.js';

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
let directory: string, root: string, file: string, stored: string, index: any;
const original = Buffer.from(JSON.stringify({ unknown: 'UNKNOWN', review: 'NEEDS_REVIEW', evidence: ['原始证据'] }));
async function save() { await writeFile(path.join(root, '.storage-index.json'), JSON.stringify(index)); }
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'coverage-storage-'));
  root = path.join(directory, 'artifacts/coverage');
  await mkdir(path.join(root, '.store'), { recursive: true });
  await mkdir(path.join(root, 'facts'), { recursive: true });
  await writeFile(path.join(directory, 'artifacts/manifest.json'), JSON.stringify({ mapSha256: 'a'.repeat(64) }));
  file = path.join(root, 'facts/observations.json');
  const compressed = gzipSync(original);
  stored = path.join(root, `.store/${hash(original)}.gz`);
  await writeFile(stored, compressed);
  index = { schemaVersion: 1, sourceSha256: 'a'.repeat(64), files: { 'facts/observations.json': {
    storedPath: `.store/${hash(original)}.gz`, sha256: hash(original), bytes: original.length,
    compressedSha256: hash(compressed), compressedBytes: compressed.length,
  } } };
  await save();
});
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });
it('decodes exact evidence bytes, preserves unknowns and exposes a bounded virtual file', async () => {
  expect(await readFile(file)).toEqual(original);
  expect(JSON.parse(await readFile(file, 'utf8')).unknown).toBe('UNKNOWN');
  expect(await realpath(file)).toBe(file);
  expect((await stat(file)).size).toBe(original.length);
  expect((await lstat(file)).isSymbolicLink()).toBe(false);
});
it('reads newly published native files while keeping older compressed references readable', async () => {
  await writeFile(path.join(root, 'manifest.json'), 'current native pointer');
  expect(await readFile(path.join(root, 'manifest.json'), 'utf8')).toBe('current native pointer');
  expect(await readFile(file)).toEqual(original);
});
it('rejects missing compressed evidence rather than synthesizing empty values', async () => {
  await rm(stored); await expect(readFile(file)).rejects.toThrow();
});
it('rejects corrupted compressed bytes', async () => {
  const bytes = await nativeRead(stored); bytes[bytes.length - 1] ^= 1; await writeFile(stored, bytes);
  await expect(readFile(file)).rejects.toThrow('coverage_storage_compressed_hash');
});
it('rejects decoded hashes even when the compressed checksum was replaced', async () => {
  const bytes = gzipSync(Buffer.from('x'.repeat(original.length)));
  await writeFile(stored, bytes); Object.assign(index.files['facts/observations.json'], { compressedSha256: hash(bytes), compressedBytes: bytes.length }); await save();
  await expect(readFile(file)).rejects.toThrow('coverage_storage_decoded_integrity');
});
it('bounds decompression by the declared decoded length', async () => {
  index.files['facts/observations.json'].bytes = 4; await save(); await expect(readFile(file)).rejects.toThrow();
});
it('rejects an index belonging to another original map', async () => {
  index.sourceSha256 = 'b'.repeat(64); await save(); await expect(readFile(file)).rejects.toThrow('coverage_storage_source_mismatch');
});
it.each(['../outside.gz', '.store/../../outside.gz', 'C:/outside.gz'])('rejects unsafe storage target %s', async value => {
  index.files['facts/observations.json'].storedPath = value; await save(); await expect(realpath(file)).rejects.toThrow('coverage_storage_entry_invalid');
});
it('does not hide a missing unindexed reference', async () => {
  await expect(readFile(path.join(root, 'facts/missing.json'))).rejects.toMatchObject({ code: 'ENOENT' });
});

async function largeFixture(){
  const bytes=Buffer.alloc(33*1024*1024,0x61),compressed=gzipSync(bytes);
  stored=path.join(root,`.store/${hash(bytes)}.gz`);
  await writeFile(stored,compressed);
  index.files['facts/observations.json']={storedPath:`.store/${hash(bytes)}.gz`,sha256:hash(bytes),bytes:bytes.length,compressedSha256:hash(compressed),compressedBytes:compressed.length};
  await save();return {bytes,compressed};
}
it('decodes the complete large member and rechecks changed compressed bytes after a successful read',async()=>{
  const {bytes,compressed}=await largeFixture();
  const decoded=await readFile(file);expect(decoded.length).toBe(bytes.length);expect(hash(decoded)).toBe(hash(bytes));
  compressed[compressed.length-1]^=1;await writeFile(stored,compressed);
  await expect(readFile(file)).rejects.toThrow('coverage_storage_compressed_hash');
});
it.each([-1,1])('rejects large decoded size mismatch %s without returning partial bytes',async offset=>{
  const {bytes}=await largeFixture();index.files['facts/observations.json'].bytes=bytes.length+offset;await save();
  await expect(readFile(file)).rejects.toThrow();
});
it('checks large gzip CRC even if the compressed hash is updated',async()=>{
  const {compressed}=await largeFixture();compressed[compressed.length-8]^=1;
  await writeFile(stored,compressed);index.files['facts/observations.json'].compressedSha256=hash(compressed);await save();
  await expect(readFile(file)).rejects.toThrow();
});
