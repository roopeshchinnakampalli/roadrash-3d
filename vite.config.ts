import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    // Fonts travel inside the stylesheet, so the game also starts with no connection.
    assetsInlineLimit: 80000,
    chunkSizeWarningLimit: 1200
  },
  server: { port: 5173 }
});
