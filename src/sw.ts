import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { registerShareTargetFetch } from './pwa/shareTarget';

interface CookbookWorker {
    __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
    skipWaiting(): void;
    addEventListener(type: 'fetch', listener: (event: Event) => void): void;
}

const worker = self as unknown as CookbookWorker;

worker.skipWaiting();
clientsClaim();

// The cast erases in the bundle, leaving the `self.__WB_MANIFEST` token
// vite-plugin-pwa replaces with the precache list.
precacheAndRoute((self as unknown as CookbookWorker).__WB_MANIFEST);
cleanupOutdatedCaches();

registerShareTargetFetch({
    addEventListener(_type, listener) {
        worker.addEventListener('fetch', (event) => listener(event as never));
    },
});

const navigationHandler = createHandlerBoundToURL(`${import.meta.env.BASE_URL}index.html`);
registerRoute(
    new NavigationRoute(navigationHandler, {
        denylist: [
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
    }),
);

function cacheFirst(cacheName: string, maxEntries: number, maxAgeSeconds: number) {
    return new CacheFirst({
        cacheName,
        plugins: [
            new ExpirationPlugin({ maxEntries, maxAgeSeconds }),
            new CacheableResponsePlugin({ statuses: [0, 200] }),
        ],
    });
}

registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, cacheFirst('google-fonts-cache', 10, 60 * 60 * 24 * 365));
registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, cacheFirst('gstatic-fonts-cache', 10, 60 * 60 * 24 * 365));
registerRoute(/\/recipe-images\/.*/i, cacheFirst('recipe-images-cache', 250, 60 * 60 * 24 * 30));
registerRoute(/^https:\/\/image\.pollinations\.ai\/.*/i, cacheFirst('pollinations-images-cache', 100, 60 * 60 * 24 * 30));
registerRoute(/^https:\/\/api\.dicebear\.com\/.*/i, cacheFirst('avatar-images-cache', 50, 60 * 60 * 24 * 90));
