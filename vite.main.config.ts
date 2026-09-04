import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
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
