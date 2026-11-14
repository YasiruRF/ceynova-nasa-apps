import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  // Shared .env.example / .env live at the repository root (docs/PHASES.md T0.6).
  envDir: '..',
  build: {
    // gallery.html is the T3.1 component gallery; lab.html is the T4.1 shader lab.
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        gallery: resolve(__dirname, 'gallery.html'),
        lab: resolve(__dirname, 'lab.html'),
      },
    },
  },
  test: {
    environment: 'node',
    css: { include: [/.+/] },
    include: ['src/**/*.test.ts'],
  },
});
