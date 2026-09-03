import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const configuredRootIndex = process.argv.indexOf('--root');
const rendererRoot = configuredRootIndex >= 0
  ? path.resolve(process.argv[configuredRootIndex + 1] ?? '')
  : path.join(projectRoot, 'dist', 'renderer');
const assetsRoot = path.join(rendererRoot, 'assets');

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(path.join(directory, entry.name), relativePath));
    else if (entry.isFile()) files.push(relativePath);
  }
  return files;
}

const indexPath = path.join(rendererRoot, 'index.html');
const assetFiles = await listFiles(assetsRoot);
const reachable = new Set();
const pendingText = [{ path: indexPath, key: 'index.html' }];
const scanned = new Set();

while (pendingText.length > 0) {
  const current = pendingText.pop();
  if (!current || scanned.has(current.key)) continue;
  scanned.add(current.key);
  const text = await readFile(current.path, 'utf8');
  for (const asset of assetFiles) {
    const normalized = asset.split(path.sep).join('/');
    if (!text.includes(normalized) && !text.includes(path.posix.basename(normalized))) continue;
    if (reachable.has(asset)) continue;
    reachable.add(asset);
    if (/\.(?:css|js|html|map)$/iu.test(asset)) {
      pendingText.push({ path: path.join(assetsRoot, asset), key: asset });
    }
  }
}

const orphaned = assetFiles.filter((asset) => !reachable.has(asset));
const reachableBytes = (await Promise.all(
  [...reachable].map(async (asset) => (await stat(path.join(assetsRoot, asset))).size),
)).reduce((total, size) => total + size, 0);

if (orphaned.length > 0) {
  throw new Error(`渲染输出包含 ${orphaned.length} 个不可达文件：${orphaned.slice(0, 12).join(', ')}`);
}

console.log(JSON.stringify({
  rendererRoot,
  assetFileCount: assetFiles.length,
  reachableAssetCount: reachable.size,
  reachableBytes,
}, null, 2));
