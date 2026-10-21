import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' },
  build: {
    target: 'node24',
    outDir: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' ? 'dist/private/electron' : 'dist/electron',
    emptyOutDir: false,
    sourcemap: true,
    minify: false,
    lib: {
      entry: path.join(rootDirectory, 'src/electron/preload.ts'),
      formats: ['cjs'],
    },
    rollupOptions: {
      external: [/^node:/, 'electron'],
      output: {
        entryFileNames: 'preload.cjs',
      },
    },
  },
});
