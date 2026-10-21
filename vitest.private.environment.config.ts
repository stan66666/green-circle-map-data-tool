import { configDefaults, defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
// Opt-in only: exact local map/runtime inputs, including the preserved ON/OFF lifecycle.
export default defineConfig({
  root,
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: true },
  resolve: { alias: { '@': path.join(root, 'src') } },
  test: {
    include: [
      'src/modules/beastmaster-skill-lock/services/__tests__/*.environment.test.ts',
      'src/modules/beastmaster-skill-lock/services/__tests__/jass-flow.test.ts',
      'src/modules/beastmaster-skill-lock/services/__tests__/local-profile.test.ts',
      'src/modules/beastmaster-skill-lock/services/__tests__/platform-profile.test.ts',
    ],
    exclude: [...configDefaults.exclude, '**/.packaging/**'],
    environment: 'node', maxWorkers: 1, globals: true,
    setupFiles: [path.join(root, 'src/test/setup.ts')],
  },
});
