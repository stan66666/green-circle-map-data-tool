import { configDefaults, defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: rootDirectory,
  resolve: {
    alias: {
      '@': path.join(rootDirectory, 'src'),
    },
  },
  test: {
    exclude: [...configDefaults.exclude, '**/.packaging/**'],
    environment: 'node',
    maxWorkers: 4,
    globals: true,
    setupFiles: [path.join(rootDirectory, 'src/test/setup.ts')],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
