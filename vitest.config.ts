import { configDefaults, defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: false },
  root: rootDirectory,
  resolve: {
    alias: {
      '@': path.join(rootDirectory, 'src'),
    },
  },
  test: {
    // Discover executable source tests, never archived audit preimages.
    include: ['src/**/*.{test,spec}.?(c|m)[jt]s?(x)', 'scripts/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    // These have a different compile-time API contract and explicit private runners.
    exclude: [...configDefaults.exclude, '**/.packaging/**',
      '**/beastmaster-skill-lock/**', '**/HiddenFeatureGate.test.tsx'],
    environment: 'node',
    maxWorkers: 4,
    globals: true,
    setupFiles: [path.join(rootDirectory, 'src/test/setup.ts')],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
