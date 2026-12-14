const CACHE_NAME = 'six-laws-v69';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './css/notes.css',
  './fonts/NotoSerifTC-400.woff2',
  './fonts/NotoSerifTC-600.woff2',
  './fonts/NotoSerifTC-700.woff2',
  './js/palette.js',
  './js/attach.js',
  './js/storage.js',
  './js/crossref.js',
  './js/study.js',
  './js/draw.js',
  './js/mindmap.js',
  './js/exams.js',
  './js/interp.js',
  './js/foreign.js',
  './js/book.js',
  './data/book/index.json',
  './js/app.js',
  './js/tts.js',
  './data/compare/foreign_map.json',
  './data/compare/labor_map.json',
  './data/index.json',
  './data/taxonomy.json',
  './docs/fanli.html',
  './data/search-index.json',
  './data/issues.json',
  './data/grand.json',
  './data/exams/index.json',
  './data/exams/refs.json',
  './data/exams/bylaw.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })))).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      const old = keys.filter((k) => k !== CACHE_NAME && !k.startsWith('book-scanner'));
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
      // 由舊版升級時，把已開啟的頁面重新載入，避免畫面停在舊版
      if (old.length) {
        const wins = await self.clients.matchAll({ type: 'window' });
        wins.forEach((c) => { try { c.navigate(c.url); } catch (_) {} });
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache local sync API
  if (url.pathname.startsWith('/api/')) return;

  const isAppCode = url.pathname.endsWith('/') || /\.(html|css|js)$/i.test(url.pathname);

  if (isAppCode) {
    // Network-first for HTML/CSS/JS so updates apply immediately, fallback to cache offline
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200 && url.origin === self.location.origin) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200 && url.origin === self.location.origin) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() => cached);
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_ALL_LAWS' && Array.isArray(event.data.urls)) {
    const urls = event.data.urls;
    event.waitUntil(
      caches.open(CACHE_NAME).then(async (cache) => {
        let done = 0;
        const batchSize = 8;
        for (let i = 0; i < urls.length; i += batchSize) {
          const slice = urls.slice(i, i + batchSize);
          await Promise.all(
            slice.map((u) =>
              cache.match(u).then((hit) => (hit ? null : cache.add(new Request(u, { cache: 'no-cache' })).catch(() => null)))
            )
          );
          done = Math.min(urls.length, i + batchSize);
          const clients = await self.clients.matchAll();
          clients.forEach((c) => c.postMessage({ type: 'CACHE_PROGRESS', done, total: urls.length }));
        }
      })
    );
  }
});
