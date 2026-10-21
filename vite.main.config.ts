import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentSnapshotRules } from './src/modules/comparison/services/snapshot-identity.js';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // Resolve aliases and relative imports to the same module instance. Local
  // source attestations must remain shared within one comparison operation.
  resolve: { alias: { '@': path.join(rootDirectory, 'src') } },
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' },
  plugins: [{
    name: 'freeze-current-snapshot-rules',
    enforce: 'pre',
    transform(_code, id) {
      if (id.replaceAll('\\', '/').endsWith('/config/snapshot-rule-identity.json')) {
        // Both Electron entries and the standalone parser pin the current source.
        // Never ship the historical checked-in identity as the current build.
        return { code: JSON.stringify(currentSnapshotRules(rootDirectory)), map: null };
      }
    },
  }],
  build: {
    target: 'node24',
    outDir: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' ? 'dist/private/electron' : 'dist/electron',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: {
        main: path.join(rootDirectory, 'src/electron/main.ts'),
        'runtime-contract-worker':path.join(rootDirectory,'src/electron/runtime-contract-worker.ts'),
        'comparison-worker': path.join(rootDirectory, 'src/electron/comparison-worker.ts'),
        'content-fingerprint-worker':path.join(rootDirectory,'src/electron/content-fingerprint-worker.ts'),
        'tower-profile-worker':path.join(rootDirectory,'src/electron/tower-profile-worker.ts'),
        'artifact-maintenance-worker':path.join(rootDirectory,'src/electron/artifact-maintenance-worker.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: {
      external: [/^node:/, 'electron'],
      output: {
        entryFileNames: '[name].js',
      },
    },
  },
});
