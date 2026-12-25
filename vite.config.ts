import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  resolve: {
    alias:
      mode === 'ios'
        ? [
            {
              find: /^(?:\.|\.\.\/engine)\/firebase$/,
              replacement: fileURLToPath(new URL('./src/engine/firebaseOffline.ts', import.meta.url))
            }
          ]
        : []
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700
  },
  server: {
    port: 5173
  }
}));
