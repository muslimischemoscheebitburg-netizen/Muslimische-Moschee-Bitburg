// Lean, Cloudflare-compatible Service Worker for Bitburger Moschee PWA
// Bump CACHE_VERSION whenever you want to invalidate all cached assets.
const CACHE_VERSION = 'bitburger-moschee-v5';
const STATIC_PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(STATIC_PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Background Web Push: arrives even when the browser or PWA is completely closed
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Bitburger Moschee',
    body: 'Gebets-Erinnerung',
    tag: 'prayer-reminder',
    url: '/#erinnerungen',
    playSound: false,
    prayerKey: '',
    kind: 'exact',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      try {
        payload.body = event.data.text() || payload.body;
      } catch {
        // keep defaults
      }
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'prayer-reminder',
    renotify: true,
    silent: !payload.playSound,
    vibrate: payload.playSound ? [200, 100, 200] : undefined,
    data: {
      url: payload.url || '/#erinnerungen',
      playSound: Boolean(payload.playSound),
      prayerKey: payload.prayerKey || '',
      kind: payload.kind || 'exact',
    },
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title, options);
      // If a window is currently open and the user opted into Adhan sound, trigger audio inside the app
      if (payload.playSound) {
        const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clientList) {
          client.postMessage({
            type: 'PRAYER_PUSH_AUDIO',
            kind: payload.kind,
            prayerKey: payload.prayerKey,
          });
        }
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/#erinnerungen';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if (data.playSound) {
            client.postMessage({
              type: 'PRAYER_PUSH_AUDIO',
              kind: data.kind || 'exact',
              prayerKey: data.prayerKey || '',
            });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only handle same-origin HTTP(S) requests; always bypass /api/* and dev module paths.
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;
  if (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/node_modules/') ||
    /\.(ts|tsx|jsx|mjs)$/.test(url.pathname)
  ) {
    return;
  }

  // Navigation requests (HTML pages): network-first with cached app-shell offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || Response.error();
        })
    );
    return;
  }

  // Hashed Vite bundle assets & media: stale-while-revalidate for fast loads + fresh updates.
  if (
    url.pathname.startsWith('/assets/') ||
    /\.(png|jpe?g|webp|svg|ico|woff2?|css|js)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached || Response.error());

        return cached || networkFetch;
      })
    );
  }
});
