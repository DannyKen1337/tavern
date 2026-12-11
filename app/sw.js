import { CacheFirst, CacheableResponsePlugin, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate } from 'serwist';
import { isBuildAsset, isPublicAsset, isPublicData, isSavedPage } from '../lib/offlineRules.js';

const DAY = 24 * 60 * 60;
const PAGE_CACHE = 'tavern-oldalak';
const onlyOk = new CacheableResponsePlugin({ statuses: [200] });
const limit = (maxEntries, days) => new ExpirationPlugin({ maxEntries, maxAgeSeconds: days * DAY, purgeOnQuotaError: true });

const pages = new NetworkFirst({
  cacheName: PAGE_CACHE,
  networkTimeoutSeconds: 3,
  matchOptions: { ignoreVary: true },
  plugins: [
    // átirányított választ a böngésző nem fogad el oldalként
    { cacheWillUpdate: async ({ response }) => (response.status === 200 && !response.redirected ? response : null) },
    limit(40, 30),
  ],
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    { matcher: ({ request, url, sameOrigin }) => sameOrigin && request.mode === 'navigate' && isSavedPage(url), handler: pages },
    { matcher: ({ request }) => request.mode === 'navigate', handler: new NetworkOnly() },
    {
      // időkorlát nélkül: mentett adat csak akkor látszhat, ha tényleg nincs kapcsolat
      matcher: ({ url, sameOrigin }) => sameOrigin && isPublicData(url),
      handler: new NetworkFirst({
        cacheName: 'tavern-naptar-adat',
        plugins: [{ cacheKeyWillBeUsed: async ({ request }) => new URL('/api/public-data', request.url).href }, onlyOk, limit(1, 7)],
      }),
    },
    { matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'), handler: new NetworkOnly() },
    { matcher: ({ url, sameOrigin }) => sameOrigin && isBuildAsset(url), handler: new CacheFirst({ cacheName: 'tavern-build', plugins: [onlyOk, limit(300, 365)] }) },
    { matcher: ({ request, url, sameOrigin }) => sameOrigin && isPublicAsset(url, request.destination), handler: new StaleWhileRevalidate({ cacheName: 'tavern-kepek', plugins: [onlyOk, limit(150, 60)] }) },
  ],
  fallbacks: { entries: [{ url: '/offline', matcher: ({ request }) => request.mode === 'navigate' }] },
});
serwist.addEventListeners();

// Az oldalon belüli váltás nem tölt le teljes oldalt, ezért az először látott oldalakat a lap külön kéri elmenteni
async function savePage(event) {
  const url = new URL(event.data.path, self.location.origin);
  if (url.origin !== self.location.origin || !isSavedPage(url)) return;
  const cache = await caches.open(PAGE_CACHE);
  if (await cache.match(url.href, { ignoreVary: true })) return;
  await pages.handle({ event, request: new Request(url.href) }).catch(() => {});
}
// Értesítés a látogatóknak (lib/broadcast.js, lib/eventReminder.js); koppintásra és a gombjaira is a már nyitott alkalmazás odanavigál, különben új ablak nyílik
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* üres értesítés */ }
  // actions: Androidon gombok az értesítés alatt (pl. az emlékeztetőn „Nem tudok jönni”, lib/eventReminder.js); iPhone-on nincsenek
  event.waitUntil(self.registration.showNotification(data.title || 'Tavern', { body: data.body || '', icon: '/tavern-icon-192.png', badge: '/tavern-icon-192.png', tag: data.tag, data: { url: data.url || '/' }, ...(Array.isArray(data.actions) && { actions: data.actions }) }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(w => !new URL(w.url).pathname.startsWith('/admin'));
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SAVE_PAGE') event.waitUntil(savePage(event));
});
