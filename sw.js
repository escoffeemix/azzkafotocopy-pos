const CACHE_NAME = 'azzka-fotocopy-v3.0.5';
const SHELL_ASSETS = [
  './',
  './index.php',
  './manifest.json',
  './assets/css/ios-pos.css?v=3.0.5',
  './assets/js/icons.js?v=3.0.5',
  './assets/js/app.js?v=3.0.5',
  './assets/js/voice-parser.js?v=3.0.5',
  './assets/js/views-extra.js?v=3.0.5',
  './assets/img/logo-azzka.png?v=3.0.5',
  './assets/img/icon-192.png',
  './assets/img/icon-512.png',
  './assets/img/apple-touch-icon.png'
];

function isHtmlAssetResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        SHELL_ASSETS.map(async (asset) => {
          const res = await fetch(asset, { cache: 'no-cache', credentials: 'same-origin' });
          if (!res || !res.ok) return;
          const isPage = asset === './' || asset === './index.php';
          if (!isPage && isHtmlAssetResponse(res)) return;
          await cache.put(asset, res);
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Always load the latest app shell. URL hashes are not sent to the server.
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(req).then((cached) => cached || caches.match('./index.php'))
      )
    );
    return;
  }

  if (url.pathname.includes('/api/')) {
    // Network first for API calls
    event.respondWith(
      fetch(req).catch(() => new Response(JSON.stringify({ ok: false, offline: true, error: 'Tidak dapat terhubung ke server' }), {
        headers: { 'Content-Type': 'application/json' }
      }))
    );
    return;
  }

  // Stale-while-revalidate for static assets; never cache challenge HTML as JS/CSS/image
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req).then((networkRes) => {
        if (networkRes && networkRes.status === 200 && !isHtmlAssetResponse(networkRes)) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
