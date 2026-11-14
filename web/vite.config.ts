import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Shared .env.example / .env live at the repository root (docs/PHASES.md T0.6).
  envDir: '..',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
