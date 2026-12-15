// КіноБаза — service worker
// Сторінки: спочатку мережа, кеш лише як запасний варіант офлайн (сайт завжди актуальний).
// Іконки/маніфест: з кешу. Сторонні домени (TMDB, плеєри, Firebase, реклама) не чіпаємо.
const CACHE = 'kinobaza-v3';
const PRECACHE = ['/', '/index.html', '/manifest.json', '/icons/icon-192x192.png', '/icons/icon-512x512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Навігація (HTML): мережа → кеш → головна з кешу
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // У кеш кладемо лише саму головну (сторінки /movie/... — це SEO-заглушки)
          if (res && res.ok && (url.pathname === '/' || url.pathname === '/index.html')) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put('/index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/index.html').then(r => r || caches.match('/')))
    );
    return;
  }

  // Сама головна, яку підвантажують сторінки /movie/...: мережа → кеш
  if (url.pathname === '/index.html') {
    event.respondWith(fetch(req).catch(() => caches.match('/index.html')));
    return;
  }

  // JS/CSS з хешем у назві ніколи не змінюються — віддаємо з кешу
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  // Іконки та маніфест: кеш → мережа
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json') {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }))
    );
  }
  // Усе інше (json, sitemap тощо) — напряму в мережу, без кешу
});
