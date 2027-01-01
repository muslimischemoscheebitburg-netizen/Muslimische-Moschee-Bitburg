import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const configDir = path.dirname(fileURLToPath(import.meta.url));

function injectSwPrecachePlugin() {
  return {
    name: 'inject-sw-precache',
    apply: 'build' as const,
    closeBundle(error?: Error): void {
      if (error) return;
      const distDir = path.resolve(configDir, 'dist');
      const swPath = path.resolve(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const coreUrls = [
        '/',
        '/index.html',
        '/manifest.json',
        '/icon.svg',
        '/pwa-192x192.png',
        '/pwa-512x512.png',
        '/apple-touch-icon.png',
      ];

      // Include only the core app-shell bundles (NOT lazy pdf.js worker) for fast install + offline cold start
      const assetsDir = path.resolve(distDir, 'assets');
      const assetFiles: string[] = [];
      if (fs.existsSync(assetsDir)) {
        for (const entry of fs.readdirSync(assetsDir)) {
          if (/^index-.*\.(js|css)$/.test(entry)) {
            const url = `/assets/${entry}`;
            coreUrls.push(url);
            assetFiles.push(entry);
          }
        }
      }

      // Include both official timetables so they open even in airplane mode
      for (const pdf of [
        '/pdfs/Gebetszeiten_2027_Bitburg.pdf',
        '/pdfs/Ramadan_2027_Bitburg.pdf',
      ]) {
        if (fs.existsSync(path.resolve(distDir, pdf.slice(1)))) {
          coreUrls.push(pdf);
        }
      }

      const hash = crypto
        .createHash('sha256')
        .update([...coreUrls, ...assetFiles].sort().join('|'))
        .update(fs.readFileSync(path.resolve(distDir, 'index.html')))
        .digest('hex')
        .slice(0, 10);

      const version = `bitburger-moschee-${hash}`;
      const rawSw = fs.readFileSync(swPath, 'utf8');
      const nextSw = rawSw
        .replace('__BM_CACHE_VERSION__', version)
        .replace('__BM_CORE_PRECACHE__', JSON.stringify(coreUrls, null, 2));
      fs.writeFileSync(swPath, nextSw, 'utf8');
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(configDir, 'dist');
          const srcAssets = path.resolve(configDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      injectSwPrecachePlugin(),
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(configDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
