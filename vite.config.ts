import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  define: { __GREEN_CIRCLE_PRIVATE_BUILD__: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' },
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.join(rootDirectory, 'src'),
    },
  },
  build: {
    outDir: process.env.GREEN_CIRCLE_PRIVATE_BUILD === '1' ? 'dist/private/renderer' : 'dist/renderer',
    emptyOutDir: true,
  },
});
