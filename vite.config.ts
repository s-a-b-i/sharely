import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Three builds share one config:
//   default            extension pages (popup, app, offscreen) -> dist/
//   --mode background  the MV3 service worker as one IIFE file -> dist/background.js
//   --mode web         the same app as a static website (phones, any browser) -> dist-web/
const root = import.meta.dirname;
const version = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version as string;

/** SITE_URL wins; on Vercel it is the project's own address, so that the extension built there points to it. */
const site = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');

export default defineConfig(({ mode }) => {
  const devOrigins = process.env.EXTENSION_DEV === '1';
  const define = { __WEB__: JSON.stringify(mode === 'web'), __VERSION__: JSON.stringify(version), __SITE__: JSON.stringify(site.replace(/\/+$/, '')), __DEV_ORIGINS__: JSON.stringify(devOrigins) };
  /** The website (and, for development, localhost) may open a port to the extension: src/core/twin.ts. */
  const connectable = {
    name: 'externally-connectable',
    writeBundle() {
      const file = resolve(root, 'dist/manifest.json');
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      const origin = new URL(site || 'https://dropkiwi.vercel.app').origin;
      manifest.externally_connectable = { matches: [`${origin}/*`, ...(devOrigins ? ['http://localhost/*', 'http://127.0.0.1/*'] : [])] };
      writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
    },
  };

  if (mode === 'background') {
    return {
      define,
      publicDir: false,
      build: {
        outDir: resolve(root, 'dist'),
        emptyOutDir: false,
        target: 'chrome116',
        minify: true,
        lib: { entry: resolve(root, 'src/extension/background.ts'), formats: ['iife'], name: 'DropKiwiBg', fileName: () => 'background.js' },
      },
    };
  }

  if (mode === 'web') {
    return {
      define,
      root: resolve(root, 'src/web'),
      // Absolute asset paths: the same index.html serves "/" and "/app".
      base: '/',
      publicDir: resolve(root, 'src/web/public'),
      plugins: [react()],
      // Nearby devices also work while developing: the live site answers for them.
      server: { port: 5199, proxy: { '/api': { target: 'https://dropkiwi.vercel.app', changeOrigin: true } } },
      build: {
        outDir: resolve(root, 'dist-web'),
        emptyOutDir: true,
        target: 'es2022',
      },
    };
  }

  return {
    define,
    root: resolve(root, 'src/pages'),
    base: './',
    publicDir: resolve(root, 'public'),
    plugins: [react(), connectable],
    build: {
      outDir: resolve(root, 'dist'),
      emptyOutDir: true,
      target: 'chrome116',
      rollupOptions: {
        input: <Record<string, string>>{
          popup: resolve(root, 'src/pages/popup.html'),
          app: resolve(root, 'src/pages/app.html'),
          offscreen: resolve(root, 'src/pages/offscreen.html'),
        },
      },
    },
  };
});
