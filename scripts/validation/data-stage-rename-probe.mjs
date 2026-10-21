import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const base = path.join(root, 'docs/audits/data-stage-2026-10-11/package-import-resumed/appdata-1791706705518/green-circle-map-manager-user-v1/app_data/maps/7d461a71-0a0b-4c69-a3ab-bcaad9f873fd');
assert(base.startsWith(path.join(root, 'docs/audits/data-stage-2026-10-11/package-import-resumed/')));
const original = path.join(base, 'artifacts');
const backup = path.join(base, '.parse-previous-00000000-0000-4000-8000-000000000001');
const tree = async directory => {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = [];
  for (const e of entries) if (e.isFile()) {
    const full = path.join(e.parentPath, e.name);
    files.push([path.relative(directory, full), createHash('sha256').update(await readFile(full)).digest('hex')]);
  }
  return files.sort();
};
const before = await tree(original); const results = [];
for (const namespaced of [false, true]) {
  const a = namespaced ? path.toNamespacedPath(original) : original;
  const b = namespaced ? path.toNamespacedPath(backup) : backup;
  let moved = false;
  try { await rename(a, b); moved = true; results.push({ namespaced, succeeded: true }); }
  catch (e) { results.push({ namespaced, code: e.code, error: e.message }); }
  finally { if (moved) await rename(b, a); }
}
assert.deepEqual(await tree(original), before);
await writeFile('docs/audits/data-stage-2026-10-11/rename-probe.json', JSON.stringify({ originalLength: original.length, backupLength: backup.length, results, restored: true }, null, 2));
console.log(JSON.stringify(results));
