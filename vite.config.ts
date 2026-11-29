import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer';
import { sentryVitePlugin } from '@sentry/vite-plugin';

/**
 * Build-time injector for the FCM service worker.
 *
 * Vite copies `public/firebase-messaging-sw.js` (the template) into the build
 * output during `writeBundle` (post-order, after vite-plugin-pwa). This plugin
 * then rewrites the copied file with the substituted config from
 * `VITE_FIREBASE_*` env vars (see scripts/sync-firebase-sw-config.mjs).
 *
 * Only runs for `vite build` — dev/preview keeps the placeholder so the SW
 * still loads without crashing when FCM isn't configured.
 *
 * The plugin is always lenient: missing env vars only produce a build-log
 * warning, never an error. The SW's runtime guard then disables FCM. Strict
 * enforcement is opt-in by running scripts/sync-firebase-sw-config.mjs as a
 * CI gate (it exits 1 when `NODE_ENV === 'production'` and env vars are
 * missing).
 */
/**
 * Writes static /recipe/:id and /recipes HTML plus home-page JSON-LD into dist
 * so crawlers see schema.org data without running the SPA.
 */
function prerenderPublicRecipes(): Plugin {
  let outDir = 'dist';
  return {
    name: 'schafer:prerender-public-recipes',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    writeBundle: {
      order: 'post',
      async handler() {
        const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
        const { join, resolve } = await import('node:path');
        const docs = await import('./src/utils/recipeDocument.ts');
        const catalog = (await import('./api/recipes.public.generated.ts')).default as Array<{
          id: string;
          title: string;
          contributor: string;
          category: string;
          ingredients: string[];
          instructions: string[];
          image?: string;
          notes?: string;
          prepTime?: string;
          cookTime?: string;
          servings?: string | number;
          tags?: string[];
        }>;
        const root = resolve(outDir);
        const indexPath = join(root, 'index.html');
        try {
          const html = readFileSync(indexPath, 'utf8');
          const next = docs.injectWebsiteJsonLd(html);
          if (next !== html) writeFileSync(indexPath, next);
        } catch (err) {
          console.warn(
            '[schafer:prerender-public-recipes] skipped home JSON-LD:',
            err instanceof Error ? err.message : err,
          );
        }
        const recipesDir = join(root, 'recipes');
        mkdirSync(recipesDir, { recursive: true });
        writeFileSync(join(recipesDir, 'index.html'), docs.renderRecipeIndex(catalog));
        for (const recipe of catalog) {
          const dir = join(root, 'recipe', recipe.id);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'index.html'), docs.renderRecipePage(recipe));
        }
      },
    },
  };
}

function injectFirebaseMessagingSwConfig(env: Record<string, string>): Plugin {
  let outDir = 'dist';
  return {
    name: 'schafer:inject-firebase-messaging-sw-config',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    // Run after Vite copies public/ and vite-plugin-pwa finishes so our
    // substitution is not overwritten (closeBundle runs in reverse plugin order).
    writeBundle: {
      order: 'post',
      async handler() {
        const mod = await import('./scripts/sync-firebase-sw-config.mjs');
        // Merge Vite-loaded env (loadEnv) with process.env so CI-injected values
        // win when both are set, but `.env*` files still work locally.
        const merged: Record<string, string | undefined> = { ...env, ...process.env };
        try {
          await mod.syncFirebaseSwConfig({
            outDir: path.resolve(outDir),
            env: merged,
            isProduction: false,
          });
        } catch (err) {
          // The helper is invoked with isProduction:false above, so it never
          // throws on missing env vars. This catch handles unexpected I/O
          // failures (e.g. permission denied writing into dist/).
          // eslint-disable-next-line no-console
          console.warn(
            '[schafer:inject-firebase-messaging-sw-config] ' +
              (err instanceof Error ? err.message : String(err)),
          );
        }
      },
    },
  };
}

/**
 * Writes dist/sitemap.xml and refreshes dist/robots.txt from the recipe seed.
 * The sitemap is a real file in the build output, so Vercel's SPA rewrite
 * (which already excludes sitemap.xml) serves it as XML.
 */
function generateSitemap(env: Record<string, string>): Plugin {
  let outDir = 'dist';
  return {
    name: 'schafer:sitemap',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    writeBundle: {
      order: 'post',
      async handler() {
        const mod = await import('./scripts/generate-sitemap.mjs');
        await mod.writeSitemapFiles({
          outDir: path.resolve(outDir),
          recipesPath: path.resolve('src/data/recipes.json'),
          env: { ...env, ...process.env },
        });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const base = process.env.BASE_PATH || '/';

  const release =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    '';
  const sentryEnv =
    process.env.VERCEL_ENV || (mode === 'production' ? 'production' : mode);

  const sentryAuthOk =
    !!(process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT);

  return {
    base,
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [
      tailwindcss(),
      react(),
      ViteImageOptimizer({
        test: /\.(jpe?g|png|gif|tiff|webp|svg|avif)$/i,
        exclude: undefined,
        include: undefined,
        includePublic: true,
        logStats: true,
        ansiColors: true,
        svg: {
          multipass: true,
          plugins: [
            {
              name: 'preset-default',
              params: {
                overrides: {
                  cleanupNumericValues: false,
                },
                cleanupIds: {
                  minify: false,
                  remove: false,
                },
              },
            },
            {
              name: 'removeViewBox',
              active: false,
            },
            'sortAttrs',
            {
              name: 'addAttributesToSVGElement',
              params: {
                attributes: [{ xmlns: 'http://www.w3.org/2000/svg' }],
              },
            },
          ],
        },
        png: {
          quality: 80,
        },
        jpeg: {
          quality: 75,
        },
        jpg: {
          quality: 75,
        },
        webp: {
          lossless: false,
        },
        avif: {
          lossless: false,
        },
      }),
      VitePWA({
        registerType: 'autoUpdate',
        // Defer the generated registerSW script so it does not block first paint.
        injectRegister: 'script-defer',
        // Recipe images are explicitly NOT precached — they are served via the
        // recipe-images-cache runtime cache below. Precaching ~26 MB of food
        // photos at install time was bloating PWA install on cellular and
        // invalidating user caches on every recipe-data change.
        includeAssets: ['favicon.ico'],
        manifest: {
          name: 'Schafer Family Cookbook',
          short_name: 'Schafer Cookbook',
          description: 'A digital archive of heirloom recipes, family photos, and culinary history.',
          theme_color: '#2D4635',
          background_color: '#FDFBF7',
          display: 'standalone',
          start_url: '/',
          icons: [
            {
              src: '/icons/icon-192.svg',
              sizes: '192x192',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
            {
              src: '/icons/icon-512.svg',
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          // App shell only. Recipe-image formats (webp/jpg/jpeg) intentionally
          // omitted — they're served via the runtime cache rule below.
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          globIgnores: [
            'firebase-messaging-sw.js',
            'firebase-messaging-sw.js.map',
            'recipe-images/**',
            // Prerendered agent pages stay on the network so crawlers receive
            // the static HTML (and its JSON-LD), not the SPA shell.
            'recipe/**',
            'recipes/**',
          ],
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/recipe\//,
            /^\/recipes\/?$/,
            /^\/llms\.txt$/,
            /^\/llms-full\.txt$/,
            /^\/openapi\.json$/,
            /^\/\.well-known\//,
            /^\/share\//,
            /^\/robots\.txt$/,
            /^\/sitemap\.xml$/,
          ],
          // The FCM service worker is owned by Firebase and registered
          // separately. Excluding it from precache also prevents a hash
          // mismatch when our post writeBundle hook rewrites it after the PWA
          // plugin has already produced its precache manifest.
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/recipe-images\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'recipe-images-cache',
                expiration: { maxEntries: 250, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/image\.pollinations\.ai\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'pollinations-images-cache',
                expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/api\.dicebear\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'avatar-images-cache',
                expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 90 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
      ...(sentryAuthOk
        ? [
            sentryVitePlugin({
              org: process.env.SENTRY_ORG!,
              project: process.env.SENTRY_PROJECT!,
              authToken: process.env.SENTRY_AUTH_TOKEN!,
              telemetry: false,
            }),
          ]
        : []),
      injectFirebaseMessagingSwConfig(env),
      generateSitemap(env),
      prerenderPublicRecipes(),
    ],
    build: {
      target: 'es2022',
      modulePreload: {
        resolveDependencies(_filename, deps) {
          // Firebase, the cloud archive, and prefs sync load on demand after
          // sign-in. Keep them out of <link rel="modulepreload"> even if a
          // shared chunk edge would otherwise advertise them.
          return deps.filter(
            (dep) => !/(?:vendor-firebase|\/db-|\/userPrefsSync-)/.test(dep),
          );
        },
      },
      // Vite 8 minifies with Oxc (Rolldown). `esbuild` is no longer bundled.
      minify: 'oxc',
      sourcemap: sentryAuthOk ? 'hidden' : false,
      rolldownOptions: {
        output: {
          // Object-form `manualChunks` is removed in Rolldown; keep the same
          // vendor splits so cache invalidation and per-file budgets still hold.
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /[\\/]node_modules[\\/](?:react-dom|react)[\\/]/ },
              { name: 'vendor-firebase-auth', test: /[\\/]node_modules[\\/](?:@firebase[\\/]auth|firebase[\\/]auth)(?:[\\/]|$)/ },
              { name: 'vendor-firebase-firestore', test: /[\\/]node_modules[\\/](?:@firebase[\\/]firestore|firebase[\\/]firestore)(?:[\\/]|$)/ },
              { name: 'vendor-firebase-storage', test: /[\\/]node_modules[\\/](?:@firebase[\\/]storage|firebase[\\/]storage)(?:[\\/]|$)/ },
              { name: 'vendor-firebase', test: /[\\/]node_modules[\\/](?:@firebase|firebase)[\\/]/ },
            ],
          },
        },
      },
      chunkSizeWarningLimit: 500,
    },
    // Public VITE_* values are injected by Vite from `.env*` files and from
    // process.env (Vercel project env). Do not `define` secrets here — a
    // define replacement is compiled into the client bundle.
    define: {
      'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(release || env.VITE_SENTRY_RELEASE || ''),
      'import.meta.env.VITE_SENTRY_ENVIRONMENT': JSON.stringify(env.VITE_SENTRY_ENVIRONMENT || sentryEnv || ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
