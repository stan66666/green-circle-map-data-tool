import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, unlink } from 'node:fs/promises';
import { parseArgs, validateManagedTemp, treeFiles, fileHash, databaseProof, deletionDatabaseCounts, jobCounts, inside, stepNames, main, expectedShippedFiles } from './final-closeout-business.mjs';

async function owned(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gc-final-business-offline-owned-'));
  try { await run(root); }
  finally { assert(inside(os.tmpdir(), root) && path.basename(root).startsWith('gc-final-business-offline-owned-')); await rm(root, { recursive: true, force: true }); }
}
async function managed(root, fields = {}) {
  const owner = path.join(root, '.packaging/work/managed/task-owned'), data = path.join(owner, 'data'); await mkdir(data, { recursive: true });
  await writeFile(path.join(owner, '.lifecycle.json'), JSON.stringify({ schemaVersion: 1, workspaceId: 'task-owned', kind: 'TEMP', state: 'running', payloadDirectory: 'data', ...fields }));
  return path.join(data, 'new-business-profile');
}
const args = ['package', 'evidence', 'a.w3x', 'b.w3x', '--managed-temp', 'owned', '--protected-database', 'formal.db'];
test('strict CLI accepts the four inputs and explicit isolation, and has exactly six mandatory stages', () => {
  assert.equal(parseArgs(args).positional.length, 4);
  assert.deepEqual(stepNames, ['emptyImport', 'parsedDetails', 'compareForwardReverse', 'restartReuse', 'delete', 'backupRestore']);
});
test('CLI rejects missing isolation, unknown switches, duplicate switches and missing values', () => {
  for (const bad of [args.slice(0, 4), [...args, '--unsafe', 'yes'], [...args, '--managed-temp', 'other'], [...args, '--git-commit']]) assert.throws(() => parseArgs(bad));
});
test('a fresh child of an existing real parent-owned managed TEMP is accepted', () => owned(async root => {
  const target = await managed(root); const value = await validateManagedTemp(root, target); assert.equal(value.workspaceId, 'task-owned');
}));
test('an existing populated QA profile is never admitted or emptied', () => owned(async root => {
  const target = await managed(root); await mkdir(target); await writeFile(path.join(target, 'keep.txt'), 'keep');
  await assert.rejects(validateManagedTemp(root, target), /already exists/u); assert.equal(await readFile(path.join(target, 'keep.txt'), 'utf8'), 'keep');
}));
test('ordinary AppData and escaping paths are rejected before any launch', () => owned(async root => {
  await assert.rejects(validateManagedTemp(root, path.join(root, 'AppData/user')), /managed TEMP/u);
  await assert.rejects(main(['missing-package', 'missing-evidence', 'a.w3x', 'b.w3x', '--workspace-root', root, '--managed-temp', path.join(root, 'user-profile'), '--protected-database', 'formal.db']), /managed TEMP/u);
}));
test('CACHE, completed and mismatched lifecycle owners are rejected', () => owned(async root => {
  for (const fields of [{ kind: 'CACHE' }, { state: 'succeeded' }, { workspaceId: 'someone-else' }]) {
    const caseRoot = path.join(root, String(Object.keys(fields)[0])); const target = await managed(caseRoot, fields);
    await assert.rejects(validateManagedTemp(caseRoot, target), /marker/u);
  }
}));
test('junction ancestors are refused and their targets preserved', () => owned(async root => {
  const target = await managed(root), outside = path.join(root, 'outside'); await mkdir(outside);
  const link = path.join(path.dirname(target), 'linked'); await symlink(outside, link, 'junction');
  try { await assert.rejects(validateManagedTemp(root, path.join(link, 'profile')), /links|resolved/u); }
  finally { await unlink(link); }
}));
test('tree hashing covers nested bytes and rejects a junction without following it', () => owned(async root => {
  const input = path.join(root, 'input'); await mkdir(path.join(input, 'child'), { recursive: true }); await writeFile(path.join(input, 'child/source.txt'), 'first');
  const first = await treeFiles(input); assert.deepEqual(Object.keys(first), ['child/source.txt']);
  await writeFile(path.join(input, 'child/source.txt'), 'changed'); assert.notDeepEqual(await treeFiles(input), first);
  const outside = path.join(root, 'outside'); await mkdir(outside); await writeFile(path.join(outside, 'keep'), 'keep');
  const link = path.join(input, 'linked'); await symlink(outside, link, 'junction');
  try { await assert.rejects(treeFiles(input), /linked/u); }
  finally { await unlink(link); }
  assert.equal(await readFile(path.join(outside, 'keep'), 'utf8'), 'keep');
}));
test('database proof is read only, checks contents and detects a real changed database', () => owned(async root => {
  const file = path.join(root, 'owned.db'); let db = new DatabaseSync(file); db.exec("CREATE TABLE example(id TEXT PRIMARY KEY,value TEXT);INSERT INTO example VALUES('x','first')"); db.close();
  const before = await fileHash(file), first = databaseProof(file); assert.equal(first.tables.example.rows, 1); assert.equal(await fileHash(file), before);
  db = new DatabaseSync(file); db.exec("UPDATE example SET value='changed'"); db.close(); assert.notDeepEqual(databaseProof(file), first);
}));
test('foreign-key corruption is rejected rather than called a valid backup', () => owned(async root => {
  const file = path.join(root, 'owned.db'), db = new DatabaseSync(file); db.exec('PRAGMA foreign_keys=OFF;CREATE TABLE parent(id TEXT PRIMARY KEY);CREATE TABLE child(id TEXT,parent TEXT REFERENCES parent(id));INSERT INTO child VALUES(\'x\',\'absent\')'); db.close();
  assert.throws(() => databaseProof(file));
}));
test('delete proof counts only target map rows and linked map/tower comparisons', () => owned(async root => {
  const file = path.join(root, 'owned.db'), db = new DatabaseSync(file);
  db.exec("CREATE TABLE maps(id TEXT);INSERT INTO maps VALUES('deleted'),('other');CREATE TABLE comparison_results(left_target_id TEXT,right_target_id TEXT);INSERT INTO comparison_results VALUES('deleted','other'),('own-tower','other-tower'),('other','other')");
  for (const table of ['growth_towers', 'hero_towers', 'data_snapshots', 'battle_records']) db.exec(`CREATE TABLE ${table}(map_id TEXT);INSERT INTO ${table} VALUES('deleted'),('other')`);
  db.close(); const proof = deletionDatabaseCounts(file, 'deleted', ['deleted', 'own-tower']); assert.equal(proof.recordsRemaining, 5); assert.equal(proof.comparisonsRemaining, 2);
}));
test('reuse job counts distinguish actual parser/comparison work from permitted readiness checks', () => {
  assert.deepEqual(jobCounts([{ event: 'begin', stage: 'readiness.fingerprint' }, { event: 'begin', stage: 'worker.lifecycle', operation: 'comparison.validate' }]), { parserJobs: 0, comparisonJobs: 0 });
  assert.deepEqual(jobCounts([{ event: 'begin', stage: 'parser.result_manifest' }, { event: 'begin', stage: 'worker.lifecycle', operation: 'comparison.compare' }, { event: 'end', stage: 'worker.lifecycle', operation: 'comparison.compare' }]), { parserJobs: 1, comparisonJobs: 1 });
});
test('complete build evidence includes debugger maps while the exact existing public whitelist excludes them', () => {
  const built = { 'electron/main.js': 'a', 'electron/main.js.map': 'debug-original-source', 'electron/preload.cjs': 'b', 'electron/preload.cjs.map': 'debug-preload', 'electron/chunk.js': 'c', 'renderer/index.html': 'd', 'renderer/assets/index.js': 'e', 'renderer/assets/portrait.webp': 'f' };
  const expected = { 'electron/main.js': 'a', 'electron/preload.cjs': 'b', 'electron/chunk.js': 'c', 'renderer/index.html': 'd', 'renderer/assets/index.js': 'e', 'renderer/assets/portrait.webp': 'f' };
  assert.deepEqual(expectedShippedFiles(built), expected);
  assert.equal(Object.keys(built).length, 8, 'complete original buildFiles must not be filtered/mutated');
  assert.throws(() => assert.deepEqual({ ...expected, 'electron/main.js.map': 'debug-original-source' }, expectedShippedFiles(built)));
});
test('missing or extra shipped runtime JS and missing renderer assets fail exact package binding', () => {
  const built = { 'electron/main.js': 'a', 'electron/preload.cjs': 'b', 'renderer/index.html': 'c', 'renderer/assets/portrait.webp': 'd' }, expected = expectedShippedFiles(built);
  const missingJs = { ...expected }; delete missingJs['electron/main.js'];
  const missingImage = { ...expected }; delete missingImage['renderer/assets/portrait.webp'];
  for (const wrong of [missingJs, missingImage, { ...expected, 'electron/unregistered.js': 'extra' }, { ...expected, 'electron/main.js': 'tampered' }]) assert.throws(() => assert.deepEqual(wrong, expected));
});
