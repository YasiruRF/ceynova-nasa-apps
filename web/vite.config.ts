import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/**
 * Serves the yearly ephemeris files from ../data/ephemeris at <base>ephemeris/<year>.bin
 * (CONTRACTS section 2) in dev, and copies them into the build. Keeps one copy in git (T2.5).
 */
function ephemerisFiles(): Plugin {
  const dir = resolve(__dirname, '../data/ephemeris');
  // The site catalogue (CONTRACTS section 3) is served the same way, at <base>sites.json (T4.3).
  const sitesFile = resolve(__dirname, '../data/sites.json');
  const horizonDir = resolve(__dirname, '../data/horizon');
  const files = () => (existsSync(dir) ? readdirSync(dir).filter((f) => /^\d{4}\.bin$/.test(f)) : []);
  const horizonFiles = () => (existsSync(horizonDir) ? readdirSync(horizonDir).filter((f) => /\.json$/.test(f)) : []);
  let base = '/';
  return {
    name: 'ceynova-ephemeris-files',
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0] ?? '';
        if (urlPath === `${base}sites.json` && existsSync(sitesFile)) {
          res.setHeader('Content-Type', 'application/json');
          res.end(readFileSync(sitesFile));
          return;
        }
        const hm = urlPath.match(/^(.*)horizon\/([a-z0-9_]+\.json)$/);
        if (hm && hm[1] === base) {
          const hFile = resolve(horizonDir, hm[2]);
          if (!existsSync(hFile)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          res.setHeader('Content-Type', 'application/json');
          res.end(readFileSync(hFile));
          return;
        }
        const m = urlPath.match(/^(.*)ephemeris\/(\d{4})\.bin$/);
        if (!m || m[1] !== base) return next();
        const file = resolve(dir, `${m[2]}.bin`);
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      if (existsSync(sitesFile)) {
        this.emitFile({ type: 'asset', fileName: 'sites.json', source: readFileSync(sitesFile) });
      }
      for (const f of horizonFiles()) {
        this.emitFile({ type: 'asset', fileName: `horizon/${f}`, source: readFileSync(resolve(horizonDir, f)) });
      }
      for (const f of files()) {
        this.emitFile({ type: 'asset', fileName: `ephemeris/${f}`, source: readFileSync(resolve(dir, f)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), ephemerisFiles()],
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
