import { configDefaults, defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root,
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: true },
  resolve: { alias: { '@': path.join(root, 'src') } },
  test: {
    include: [
      'src/modules/beastmaster-skill-lock/components/__tests__/*.test.tsx',
      'src/modules/beastmaster-skill-lock/services/__tests__/beastmaster-lock-service.test.ts',
      'src/modules/beastmaster-skill-lock/services/__tests__/native-self-test.test.ts',
      'src/modules/settings/components/__tests__/HiddenFeatureGate.test.tsx',
    ],
    exclude: [...configDefaults.exclude, '**/.packaging/**'],
    environment: 'node', maxWorkers: 4, globals: true,
    setupFiles: [path.join(root, 'src/test/setup.ts')],
  },
});
