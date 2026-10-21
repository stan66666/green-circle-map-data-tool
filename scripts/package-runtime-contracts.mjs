import { readFile, mkdir, copyFile, lstat, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(root, 'config/runtime-contracts');
const target = path.resolve(process.argv[2] ?? '');
const packaging = await realpath(path.join(root, '.packaging'));
if (!target.startsWith(packaging + path.sep) || !target.endsWith(`${path.sep}resources${path.sep}runtime-contracts`)) throw new Error('Runtime contract target must be a packaging resources directory');
await mkdir(path.dirname(target), { recursive: true });
const parent = await realpath(path.dirname(target));
if (!parent.startsWith(packaging + path.sep)) throw new Error('Target parent escapes packaging');
const registryBytes = await readFile(path.join(source, 'registry.json'));
const registry = JSON.parse(registryBytes);
if (registry.schemaVersion !== 1 || !Array.isArray(registry.entries)) throw new Error('Invalid runtime registry');
const members = [];
for (const entry of registry.entries) {
  if (!/^[a-f0-9]{64}$/.test(entry.originalMapSha256)) throw new Error('Invalid original identity');
  for (const [name, expected, suffix] of [[entry.archive, entry.archiveSha256, 'recipe.json.gz'], [entry.approval?.file, entry.approval?.sha256, 'approval.json']]) {
    if (name !== `${entry.originalMapSha256}.${suffix}` || !/^[a-f0-9]{64}$/.test(expected)) throw new Error('Invalid runtime dependency name or hash');
    const file = path.join(source, name);
    if (!(await lstat(file)).isFile()) throw new Error('Runtime dependency must be a regular file');
    const bytes = await readFile(file);
    if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error(`Runtime dependency changed: ${name}`);
    members.push(name);
  }
}
await mkdir(target); // Fail closed instead of merging with a previous package.
await copyFile(path.join(source, 'registry.json'), path.join(target, 'registry.json'));
for (const name of new Set(members)) await copyFile(path.join(source, name), path.join(target, name));
console.log(`Pinned runtime dependencies copied: registry plus ${new Set(members).size} approved files`);
