import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const out = path.join(root, 'docs/screenshots/theme-final-art-finish');
const sha = async file => createHash('sha256').update(await readFile(file)).digest('hex');
async function files(folder) {
  const result = [];
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, item.name);
    if (item.isDirectory()) result.push(...await files(file));
    else result.push(file);
  }
  return result;
}
await mkdir(out, { recursive: true });
const protectedFiles = (await Promise.all(['src', 'tools', 'config'].map(folder => files(path.join(root, folder))))).flat()
  .filter(file => {
    const relative = path.relative(root, file).replaceAll('\\', '/');
    return /^(tools|config|src\/electron)\//.test(relative)
      || /\/(services|repository|repositories|types|store)\//.test(relative)
      || /(?:tower-models|tower-portraits)\.(ts|tsx)$/.test(relative)
      || relative.startsWith('src/assets/') && !relative.startsWith('src/assets/theme/');
  }).filter(file => !file.includes('__pycache__'));
const stable = JSON.parse(await readFile('.packaging/audits/stable-final-20261003/protected-before-private.json', 'utf8'));
const values = {};
for (const file of [...new Set([...protectedFiles, ...Object.keys(stable)])].sort()) values[path.relative(root, file).replaceAll('\\', '/')] = await sha(file);
if (process.argv.includes('--before')) {
  await writeFile(path.join(out, 'frozen-before.json'), JSON.stringify({ createdAt: new Date().toISOString(), values }, null, 2));
  console.log(JSON.stringify({ frozenFiles: Object.keys(values).length, status: 'baseline saved' }));
} else {
  const before = JSON.parse(await readFile(path.join(out, 'frozen-before.json'), 'utf8'));
  const changed = Object.keys(before.values).filter(file => values[file] !== before.values[file]);
  const missingFromBaseline = Object.keys(values).filter(file => !(file in before.values));
  const result = { checkedAt: new Date().toISOString(), protectedFiles: Object.keys(values).length, changed, missingFromBaseline, unchanged: !changed.length && !missingFromBaseline.length };
  await writeFile(path.join(out, 'frozen-after.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  assert(result.unchanged, 'frozen content changed');
}
