import { version } from './package.json';
import { existsSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import stories from './src/data/success_stories.json';
import { getPublishableStories, validateSuccessStory } from './src/data/successStories';

function storyPrivacyGate(): Plugin {
  let publicDir: string;
  return {
    name: 'kankor-story-privacy',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    buildStart() {
      // A display filter alone cannot keep rejected records out of a static bundle.
      const issues = stories.stories.flatMap((story: unknown, index) =>
        validateSuccessStory(story).map((error) => `Story ${index + 1}: ${error}`),
      );
      if (issues.length) this.error(issues.join('\n'));

      for (const { photoAsset } of getPublishableStories()) {
        if (!photoAsset) continue;
        const path = resolve(publicDir, photoAsset);
        if (!publicDir || !existsSync(path) || !statSync(path).isFile()) {
          this.error('A published story photo is missing from the public directory.');
        }
        const location = relative(realpathSync(publicDir), realpathSync(path));
        if (isAbsolute(location) || location.startsWith('..')) {
          this.error('A published story photo resolves outside the public directory.');
        }
      }
    },
  };
}

// Capacitor copies dist after Vite writes it. Keep the catalog and base bank in slim APKs.
function slimAndroidPacks(): Plugin {
  return {
    name: 'kankor-slim-android-packs',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir) return;
      const packs = resolve(dir, 'packs');
      if (!existsSync(packs)) return;
      for (const entry of readdirSync(packs)) {
        if (entry !== 'manifest.json') rmSync(resolve(packs, entry), { recursive: true, force: true });
      }
    },
  };
}

function manualChunks(id: string) {
  if (/\/node_modules\/(?:react|react-dom|react-router|react-router-dom|scheduler|@remix-run\/router)\//.test(id)) {
    return 'vendor-react';
  }
  if (/\/node_modules\/(?:dexie|dexie-react-hooks)\//.test(id)) return 'vendor-dexie';
  if (id.endsWith('/src/data/bank/questions.json')) return 'data-bank';
  if (id.endsWith('/kankor_1405_cutoffs.json') || /\/src\/data\/(?:curriculum|field_weights)\.json$/.test(id)) {
    return 'data-reference';
  }
  if (id.includes('/src/data/locales/')) return 'locales';
}

const omitAndroidPacks = (mode: string) => mode === 'android' && process.env.KANKOR_SLIM_PACKS === '1';

export default defineConfig(async ({ command, isPreview, mode }) => ({
  base: './',
  define: {
    'import.meta.env.KANKOR_APP_VERSION': JSON.stringify(version),
    'import.meta.env.KANKOR_SLIM_PACKS': JSON.stringify(omitAndroidPacks(mode)),
    'import.meta.env.KANKOR_WEB_PWA': JSON.stringify(command === 'build' && mode !== 'android'),
  },
  plugins: [
    react(),
    storyPrivacyGate(),
    ...(omitAndroidPacks(mode) ? [slimAndroidPacks()] : []),
    ...(command === 'serve' && !isPreview && !process.env.VITEST
      ? [(await import(new URL('./scripts/factory-bridge.mjs', import.meta.url).href)).kankorDevFactoryBridge()]
      : []),
    VitePWA({
      disable: mode === 'android',
      injectRegister: null,
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'آمادگی کانکور افغانستان',
        short_name: 'کانکور',
        description: 'بانک سؤالات، شبیه‌ساز آزمون، کارنامه هوشمند و مرور فاصله‌دار — کاملاً آفلاین',
        dir: 'rtl',
        lang: 'fa-AF',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#1B4D3E',
        background_color: '#111214',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,json,jpg,jpeg,webp,avif,gif}'],
        globIgnores: ['packs/**', 'download.html'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/\/download\.html(?:\?|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rollupOptions: { output: { manualChunks } },
  },
  test: {
    environment: 'node',
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
}));
