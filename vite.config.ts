import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveReleaseMetadata(command: 'build' | 'serve') {
  const pkgPath = path.resolve(__dirname, 'package.json');
  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
    if (pkg.version && pkg.version !== '0.0.0') pkgVersion = pkg.version;
  } catch {
    // fallback to 1.0.0
  }

  let commitSha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.COMMIT_SHA ||
    '';
  if (!commitSha) {
    try {
      commitSha = execSync('git rev-parse --short=8 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      commitSha = 'local';
    }
  } else {
    commitSha = commitSha.slice(0, 8);
  }

  const publishedAt = new Date().toISOString();
  const environment =
    process.env.VERCEL_ENV ||
    (command === 'build' || process.env.NODE_ENV === 'production' ? 'production' : 'development');

  const deploymentTag = process.env.VERCEL_DEPLOYMENT_ID
    ? process.env.VERCEL_DEPLOYMENT_ID.slice(-8)
    : commitSha;
  const compactStamp = publishedAt.replace(/[-:TZ.]/g, '').slice(0, 12);
  const buildId =
    environment === 'development'
      ? `${pkgVersion}-dev`
      : `${pkgVersion}+${deploymentTag}.${compactStamp}`;

  return {
    name: 'Ludo_Consulting-Academy',
    shortName: 'Ludo Academy',
    version: pkgVersion,
    buildId,
    commitSha,
    publishedAt,
    environment,
    releaseNotes:
      'Plateforme PWA installable : mises à jour automatiques et différées, protection des visioconférences et paiements, cache public sécurisé.',
  };
}

function buildExternalApiRegex(raw: string | undefined): RegExp | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const escapedOrigin = parsed.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escapedOrigin}/api(?:/|$)`, 'i');
  } catch {
    return null;
  }
}

export default defineConfig(({ command }) => {
  const release = resolveReleaseMetadata(command);
  const externalApiRegex = buildExternalApiRegex(process.env.VITE_API_BASE_URL);

  // In dev mode, read existing public/version.json if available to stay synchronized with Express
  if (command === 'serve') {
    const pubVerPath = path.resolve(__dirname, 'public/version.json');
    try {
      if (fs.existsSync(pubVerPath)) {
        const existing = JSON.parse(fs.readFileSync(pubVerPath, 'utf-8')) as Partial<
          typeof release
        >;
        if (existing.buildId) release.buildId = existing.buildId;
        if (existing.publishedAt) release.publishedAt = existing.publishedAt;
        if (existing.version) release.version = existing.version;
      }
    } catch {
      // keep generated release metadata
    }
  }

  return {
    define: {
      __APP_VERSION__: JSON.stringify(release.version),
      __APP_BUILD_ID__: JSON.stringify(release.buildId),
      __APP_COMMIT_SHA__: JSON.stringify(release.commitSha),
      __APP_PUBLISHED_AT__: JSON.stringify(release.publishedAt),
      __APP_ENV__: JSON.stringify(release.environment),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        manifestFilename: 'manifest.webmanifest',
        // Icons, favicons, and offline.html are already matched by workbox.globPatterns below
        includeAssets: [],
        manifest: {
          id: '/',
          name: 'Ludo_Consulting-Academy',
          short_name: 'Ludo Academy',
          description:
            'Innover – Développer – Réussir. Formations IA & Vibe Coding (Ludo Academy), cours en direct (Ludo Live Class), solutions digitales (Ludo Tech) et boutique numérique (Ludo Shop).',
          lang: 'fr',
          dir: 'ltr',
          theme_color: '#0B1537',
          background_color: '#0B1537',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['education', 'productivity', 'business'],
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Formations',
              short_name: 'Academy',
              description: 'Parcourir les formations IA et Vibe Coding',
              url: '/academy',
              icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Cours en direct',
              short_name: 'Live Class',
              description: 'Accéder à vos visioconférences LUDO LIVE CLASS',
              url: '/live',
              icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Mon espace',
              short_name: 'Espace',
              description: 'Suivre vos formations, commandes et notifications',
              url: '/espace',
              icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Boutique digitale',
              short_name: 'Shop',
              description: 'Découvrir les modèles et guides numériques',
              url: '/market',
              icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          cacheId: 'ludo-academy',
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          // Precache core versioned shell assets & official icons (exclude splash screens and reference images)
          globPatterns: [
            '**/*.{js,css,html,ico,svg,woff,woff2}',
            'apple-touch-icon.png',
            'assets/ludo-emblem-*.png',
            'images/branding/*.webp',
            'images/general/fallback-media.svg',
          ],
          globIgnores: ['**/splash/**', '**/assets/aistudio/**', 'version.json'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api(?:\/|$)/,
            /^\/ws(?:\/|$)/,
            /^\/sw\.js$/,
            /^\/registerSW\.js$/,
            /^\/workbox-.*\.js$/,
            /^\/version\.json$/,
            /^\/manifest\.webmanifest$/,
            /^\/manifest\.json$/,
            /^\/offline\.html$/,
            /^\/__\/auth\//,
            /^\/__\/firebase\//,
            /^\/@vite\//,
          ],
          runtimeCaching: [
            // 1. Version endpoint & Firebase Auth reverse proxy: ALWAYS bypass cache
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                (url.pathname === '/version.json' ||
                  url.pathname === '/api/app-version' ||
                  url.pathname.startsWith('/__/auth/') ||
                  url.pathname.startsWith('/__/firebase/')),
              handler: 'NetworkOnly',
            },
            // 2. Firebase Auth & Google OAuth domains: NEVER cache
            {
              urlPattern:
                /^https:\/\/(accounts\.google\.com|apis\.google\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|.*\.firebaseapp\.com)\/.*/i,
              handler: 'NetworkOnly',
            },
            // 3. Strictly anonymous public catalog GET endpoints (safe non-sensitive offline read)
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                url.origin === self.location.origin &&
                !request.headers.has('authorization') &&
                /^\/api\/public\/(settings|home|courses|services|products)$/.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'ludo-public-catalog-v1',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 12, // 12 hours max
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // 4. ALL other API routes (private user data, optionalAuth detail routes, auth, payments, live class, SSE, admin, downloads): STRICT NetworkOnly
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                (url.pathname === '/api' || url.pathname.startsWith('/api/')),
              handler: 'NetworkOnly',
            },
            // 4b. External Cloud Run backend API routes (when VITE_API_BASE_URL is configured at build time): STRICT NetworkOnly
            ...(externalApiRegex
              ? [
                  {
                    urlPattern: externalApiRegex,
                    handler: 'NetworkOnly' as const,
                  },
                ]
              : []),
            // 5. Google Fonts stylesheets
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ludo-google-fonts-css-v1',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // 6. Google Fonts binary files
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ludo-google-fonts-files-v1',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // 7. Same-origin public static images (excluding /api/)
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                url.origin === self.location.origin &&
                !url.pathname.startsWith('/api/') &&
                /\.(?:png|jpg|jpeg|webp|avif|gif|svg|ico)$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'ludo-public-images-v1',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: 'index.html',
          suppressWarnings: true,
        },
      }),
      // Writes synchronized version.json into dist/ on every production build (including Vercel)
      {
        name: 'ludo-emit-version-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify(release, null, 2) + '\n',
              'utf-8'
            );
          }
        },
      },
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      fs: {
        deny: ['.env', '.env.*', '**/private_storage/**', '**/supabase/**', '**/drizzle/**'],
      },
    },
  };
});
