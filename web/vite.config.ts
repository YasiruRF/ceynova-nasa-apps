import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/**
 * Serves the app's data files from ../data at VITE_DATA_BASE_URL (default /data; docs/API_KEYS.md):
 * <dataBase>/ephemeris/<year>.bin, <dataBase>/horizon/<file>.json and <dataBase>/sites.json.
 * In dev a middleware serves them; on build they are copied into dist. Git keeps one copy (T2.5, T3.9).
 * If VITE_DATA_BASE_URL is a full URL (data hosted elsewhere), nothing is served or copied.
 */
function dataFiles(dataBase: string): Plugin {
  const root = resolve(__dirname, '../data');
  const rules: { dir: string; pattern: RegExp; type: string }[] = [
    { dir: 'ephemeris', pattern: /^\d{4}\.bin$/, type: 'application/octet-stream' },
    { dir: 'horizon', pattern: /^[a-z0-9_]+\.json$/, type: 'application/json' },
    { dir: '', pattern: /^sites\.json$/, type: 'application/json' },
  ];
  const local = dataBase.startsWith('/');
  const prefix = dataBase.replace(/\/$/, '');
  const match = (rel: string) => {
    const slash = rel.lastIndexOf('/');
    const dir = slash < 0 ? '' : rel.slice(0, slash);
    const name = rel.slice(slash + 1);
    return rules.find((r) => r.dir === dir && r.pattern.test(name));
  };
  const listAll = () =>
    rules.flatMap((r) => {
      const d = resolve(root, r.dir);
      if (!existsSync(d)) return [];
      return readdirSync(d).filter((f) => r.pattern.test(f)).map((f) => (r.dir ? `${r.dir}/${f}` : f));
    });
  return {
    name: 'ceynova-data-files',
    configureServer(server) {
      if (!local) return;
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith(`${prefix}/`)) return next();
        const rel = url.slice(prefix.length + 1);
        const rule = match(rel);
        if (!rule) return next();
        const file = resolve(root, rel);
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', rule.type);
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      if (!local) return;
      for (const rel of listAll()) {
        this.emitFile({ type: 'asset', fileName: `${prefix.slice(1)}/${rel}`, source: readFileSync(resolve(root, rel)) });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), dataFiles(loadEnv(mode, resolve(__dirname, '..'), 'VITE_').VITE_DATA_BASE_URL || '/data')],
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
}));
