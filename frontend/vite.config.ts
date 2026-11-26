import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite + Vitest configuration for the React TypeScript frontend.
 * - Uses @vitejs/plugin-react for fast JSX refresh.
 * - Uses @tailwindcss/vite (Tailwind v4) so CSS @theme tokens compile natively.
 * - Maps '@' -> './src' so imports stay clean regardless of folder depth.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(currentDir, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
