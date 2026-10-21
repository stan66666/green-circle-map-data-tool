import { lstat, readFile, rm, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const packagePath = path.join(projectRoot, 'package.json');
const packageDocument = JSON.parse(await readFile(packagePath, 'utf8'));
if (packageDocument.name !== 'green-circle-map-manager') {
  throw new Error('拒绝清理：项目身份校验失败');
}

const distRoot = path.join(projectRoot, 'dist', ...(process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' ? ['private'] : []));
const rendererRoot = path.join(distRoot, 'renderer');
if (path.dirname(rendererRoot) !== distRoot || path.basename(rendererRoot) !== 'renderer') {
  throw new Error('拒绝清理：渲染输出目录不安全');
}

try {
  const target = await lstat(rendererRoot);
  if (target.isSymbolicLink()) await unlink(rendererRoot);
  else await rm(rendererRoot, { recursive: true, force: true });
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

console.log(`[renderer-output] 已清理 ${rendererRoot}`);
