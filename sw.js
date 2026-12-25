
const CACHE_NAME = 'sps-cache-v1.0.0';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/theme.css',
  './css/components.css',
  './css/responsive.css',
  './css/print.css',
  './js/config.js',
  './js/supabase-client.js',
  './js/utils.js',
  './js/auth.js',
  './js/notifications.js',
  './js/dashboard.js',
  './js/santri.js',
  './js/tagihan.js',
  './js/transaksi.js',
  './js/kas-setoran.js',
  './js/laporan.js',
  './js/printer.js',
  './js/qr.js',
  './js/audit.js',
  './js/setup-wizard.js',
  './js/app.js',
  './assets/icons/logo-pesantren.svg',
  './assets/icons/icon-192.svg',
  './assets/icons/icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Jangan cache request API Supabase
  if (url.hostname.includes('supabase.co') || event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && url.origin === self.location.origin) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
