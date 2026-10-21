// Independent private UI build; never overwrites the ordinary desktop output.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env, GREEN_CIRCLE_PRIVATE_BUILD: '1' };
for (const args of [['scripts/prepare-renderer-output.mjs'], ['node_modules/vite/bin/vite.js', 'build'], ['scripts/verify-renderer-output.mjs', '--root', 'dist/private/renderer'], ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.main.config.ts'], ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.preload.config.ts']]) {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
const metadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
await mkdir(path.join(root, 'dist/private'), { recursive: true });
await writeFile(path.join(root, 'dist/private/package.json'), JSON.stringify({ name: metadata.name, version: metadata.version, private: true, type: 'module', main: 'electron/main.js' }, null, 2));
