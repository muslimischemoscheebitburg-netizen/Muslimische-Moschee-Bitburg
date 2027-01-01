// Bitburger Moschee — Cloudflare Pages Service Worker (Offline Cold-Start + Smart Updates)
// During `npm run build`, vite.config.ts replaces CACHE_VERSION and CORE_PRECACHE with exact build hashes.
const CACHE_VERSION = '__BM_CACHE_VERSION__';
const RUNTIME_CACHE = `bm-runtime-${CACHE_VERSION}`;

const CORE_PRECACHE = __BM_CORE_PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          CORE_PRECACHE.map((url) =>
            fetch(url, { cache: 'reload' }).then((res) => {
              if (res && res.ok) return cache.put(url, res);
              return undefined;
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Allow the app to trigger immediate activation or clear cached content after Admin updates
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'PURGE_CONTENT_CACHE') {
    event.waitUntil(
      caches.delete(RUNTIME_CACHE).then(() =>
        caches.open(CACHE_VERSION).then((cache) =>
          Promise.allSettled([cache.delete('/'), cache.delete('/index.html')])
        )
      )
    );
  }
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
  // Only handle same-origin HTTP(S) requests; always bypass /api/*, /sw.js, and dev paths.
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;
  if (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/node_modules/') ||
    /\.(ts|tsx|jsx)$/.test(url.pathname)
  ) {
    return;
  }

  // 1. Navigation requests (HTML app shell): Network-First with guaranteed offline fallback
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
          const cached =
            (await caches.match('/index.html')) || (await caches.match('/'));
          return cached || Response.error();
        })
    );
    return;
  }

  // 2. PDFs & Manifest: Network-First so updates appear immediately online, yet stay offline-readable & downloadable
  if (url.pathname === '/manifest.json' || /\.pdf$/i.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(url.pathname, { ignoreSearch: true });
          return cached || Response.error();
        })
    );
    return;
  }

  // 3. Content-hashed Vite JS/CSS bundles: Cache-First (instant offline cold start!)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // 4. Static media (icons, images, fonts, Adhan & voice MP3): Stale-While-Revalidate
  if (/\.(png|jpe?g|webp|svg|ico|woff2?|css|js|mp3)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached || Response.error());

        return cached || networkFetch;
      })
    );
  }
});
