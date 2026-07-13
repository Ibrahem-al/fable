/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import { fileURLToPath, URL } from 'node:url';

// Fable — web-first build. `npm run dev` serves the full app with the in-memory
// demo vault; the desktop shell (src-tauri/) is an additive layer packaged in W7.
export default defineConfig({
  // Relative asset URLs so the same build runs at a site root, under the
  // marketing site's /demo/ subdirectory, AND at the tauri.localhost root in the
  // desktop shell. (W7-sanctioned base change.)
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  // Tauri (W7) expects a fixed dev URL; keep the default port stable.
  clearScreen: false,
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
