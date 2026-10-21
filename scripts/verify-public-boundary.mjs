import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const failures = [];
const files = [];
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await inspect(file);
    else if (entry.isFile() && /\.(js|cjs|html|css)$/.test(file)) {
      files.push(file);
      const text = await readFile(file, 'utf8');
      for (const marker of ['beastmasterSkillLock', 'beastmaster-skill-lock', 'beastmaster-controller', 'beastmaster-bridge', 'BMSLGuardV1', 'CURRENT_PLATFORM_TEST', 'hidden-feature-invitation', '哈哈哈,道爷我成啦', '兽王技能锁定']) {
        if (text.includes(marker)) failures.push(`${path.relative(root, file)}: ${marker}`);
      }
    }
  }
}
await inspect(path.join(root, 'dist/electron'));
await inspect(path.join(root, 'dist/renderer'));
if (failures.length) throw new Error(`Public boundary failed:\n${failures.join('\n')}`);
console.log(`Public boundary: ${files.length} runtime files checked; private implementation markers absent. Runtime IPC/UI verification is a separate gate.`);
