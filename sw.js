/* GoldwingGas — service worker (shell cache for offline / installable PWA) */
const CACHE_VERSION = 'goldwinggas-v18';
const CDN_CACHE = 'goldwinggas-cdn-v1';
const SHARE_INBOX = 'goldwinggas-share-inbox';
const KEEP_CACHES = [CACHE_VERSION, CDN_CACHE, SHARE_INBOX];
const CDN_HOSTS = [
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
  'tessdata.projectnaptha.com'
];
const SHELL_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './js/sanitize.js',
  './js/date-csv-utils.js',
  './js/i18n.js',
  './js/ocr-enhance.js',
  './js/report.js',
  './js/honest-data.js',
  './js/year-summary.js',
  './js/year-summary-card.js',
  './manifest.webmanifest',
  './assets/goldwing-art.jpg',
  './assets/goldwing-art-card.jpg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png',
  './assets/icons/favicon-16.png',
  './assets/icons/favicon.ico'
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !KEEP_CACHES.includes(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function handleShareTargetPost(request) {
  try {
    const formData = await request.formData();
    const files = [
      ...formData.getAll('gpxfiles'),
      ...formData.getAll('gpx'),
      ...formData.getAll('file')
    ].filter(Boolean);
    const inbox = await caches.open(SHARE_INBOX);
    let i = 0;
    for (const file of files) {
      if (typeof file === 'string') continue;
      const text = await file.text();
      if (!/<gpx[\s>]/i.test(text) && !/topografix\.com\/GPX/i.test(text)) continue;
      const name = encodeURIComponent(file.name || `shared-${Date.now()}.gpx`);
      await inbox.put(
        `./share-inbox/${Date.now()}-${i++}.gpx`,
        new Response(text, {
          headers: {
            'Content-Type': 'application/gpx+xml',
            'X-Filename': name
          }
        })
      );
    }
  } catch (err) {
    console.warn('Share target error', err);
  }
  return Response.redirect('./', 303);
}

function canCacheCdnResponse(res) {
  return !!(res && res.ok && res.type !== 'opaque' && res.type !== 'opaqueredirect' && res.type !== 'error');
}

function isAllowlistedCdnUrl(url) {
  return !!(url && url.protocol === 'https:' && CDN_HOSTS.includes(url.hostname));
}

async function putCdnCache(request, response) {
  try {
    const url = new URL(typeof request === 'string' ? request : request.url);
    if (!isAllowlistedCdnUrl(url)) return;
    const cache = await caches.open(CDN_CACHE);
    await cache.put(request, response);
  } catch (err) {
    console.warn('CDN cache put skipped', err);
  }
}

async function matchCdnCache(request) {
  try {
    const cache = await caches.open(CDN_CACHE);
    return await cache.match(request);
  } catch (err) {
    return undefined;
  }
}

async function handleCdnFetch(request) {
  try {
    const url = new URL(request.url);
    if (!isAllowlistedCdnUrl(url)) {
      return fetch(request);
    }
    const cached = await matchCdnCache(request);
    const networkPromise = fetch(request).then((res) => {
      if (canCacheCdnResponse(res)) {
        putCdnCache(request, res.clone());
      }
      return res;
    });

    if (cached) {
      networkPromise.catch(() => {});
      return cached;
    }

    try {
      const fresh = await networkPromise;
      if (fresh) return fresh;
    } catch (err) {
      const fallback = await matchCdnCache(request);
      if (fallback) return fallback;
    }
    return Response.error();
  } catch (err) {
    const fallback = await matchCdnCache(request);
    return fallback || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && (url.pathname.endsWith('/share-target') || url.pathname.endsWith('/share-target/'))) {
    event.respondWith(handleShareTargetPost(req));
    return;
  }

  if (req.method !== 'GET') return;

  // App shell: cache-first. CDN failures must never land in this cache.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          const copy = res.clone();
          if (res.ok) {
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match('./index.html'));
      })
    );
    return;
  }

  // Only allowlisted HTTPS CDN hosts enter the dedicated CDN cache.
  if (!isAllowlistedCdnUrl(url)) return;
  event.respondWith(handleCdnFetch(req));
});
