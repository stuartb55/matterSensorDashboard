// App-shell cache. Readings are always fetched from the network — a dashboard
// that shows cached temperatures without saying so would be worse than one that
// shows an error.

const CACHE = 'climate-shell-v2';
// How long a navigation waits for the network before the cached shell is used.
const SHELL_WAIT_MS = 1500;
const SHELL = ['/', '/index.html', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never serve stale sensor data: the app handles the failure itself.
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') return;

  // Navigations: network first so a new build is picked up, with the last
  // shell as fallback. A phone waking its VPN can take many seconds to answer,
  // so the fallback also covers a network that is merely slow.
  if (request.mode === 'navigate') {
    const fresh = fetch(request).then(async (res) => {
      if (res.ok) {
        const copy = res.clone();
        await caches.open(CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => {});
      }
      return res;
    });
    event.waitUntil(fresh.catch(() => {}));
    const slow = new Promise((resolve) => setTimeout(resolve, SHELL_WAIT_MS));
    event.respondWith(
      Promise.race([fresh, slow])
        .catch(() => undefined)
        .then((res) => res || caches.match('/index.html'))
        .then((res) => res || fresh),
    );
    return;
  }

  // Static assets are content-hashed by Vite, so cache-first is safe.
  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        }),
    ),
  );
});
