import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentSnapshotRules } from './src/modules/comparison/services/snapshot-identity.js';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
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
    outDir: 'dist/electron',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: {
        main: path.join(rootDirectory, 'src/electron/main.ts'),
        'comparison-worker': path.join(rootDirectory, 'src/electron/comparison-worker.ts'),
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
