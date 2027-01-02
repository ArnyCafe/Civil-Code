const CACHE_NAME = 'six-laws-shell-R20-AG10-20270102';
// Law data lives in a version-independent cache so app updates do not
// wipe a completed "cache all laws" download (~50 MB).
const DATA_CACHE = 'six-laws-data';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './css/notes.css',
  './fonts/NotoSerifTC-400.woff2',
  './fonts/NotoSerifTC-600.woff2',
  './fonts/NotoSerifTC-700.woff2',
  './fonts/brand-shufa.woff2',
  './fonts/brand-fangsong.woff2',
  './js/palette.js',
  './js/core-laws.js',
  './js/labor-laws.js',
  './js/edition-switch.js',
  './js/news.js',
  './js/expand.js',
  './data/news.json',
  './data/featured.json',
  './labor/index.html',
  './labor/manifest.json',
  './labor/icon.svg',
  './js/labor-faq.js',
  './js/labor-exams.js',
  './data/labor-faq.json',
  './data/labor-problems-supplement.js',
  './data/labor-problems-supplement.json',
  './ml/index.html',
  './ml/manifest.json',
  './ml/icon.svg',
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
  './js/panel-hl.js',
  './js/uflb.js',
  './data/uflb.json',
  './data/book/index.json',
  './data/book/case-gists.json',
  './data/book/case-gists.js',
  './js/app.js',
  './js/tts.js',
  './js/my-notes.js',
  './js/dashboard.js',
  './css/dashboard.css',
  './data/dashboard-index.js',
  './data/dashboard-index.json',
  './data/compare/foreign_map.json',
  './data/compare/foreign_add.json',
  './data/compare/foreign_add.js',
  './data/compare/labor_map.json',
  './data/index.json',
  './data/taxonomy.json',
  './docs/fanli.html',
  './data/search-index.json',
  './data/issues.json',
  './data/grand.json',
  './data/shizi.json', './data/shizi-issues.json', './data/xianfa-issues.json', './data/ruling-counts.json',
  './data/exams/index.json',
  './data/exams/refs.json',
  './data/exams/bylaw.json',
  './data/exam-search.json',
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
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k !== CACHE_NAME && k !== DATA_CACHE);
    // Migrate previously cached law data out of old mixed caches before
    // deleting them, so upgrading never loses the offline download.
    if (old.length) {
      const dataCache = await caches.open(DATA_CACHE);
      for (const k of old) {
        const oldCache = await caches.open(k);
        for (const req of await oldCache.keys()) {
          if (new URL(req.url).pathname.includes('/data/') && !(await dataCache.match(req))) {
            const resp = await oldCache.match(req);
            if (resp) await dataCache.put(req, resp);
          }
        }
      }
      await Promise.all(old.map((k) => caches.delete(k)));
    }
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => c.postMessage({ type: 'SW_ACTIVATED', version: CACHE_NAME }));
    // No forced reload: the page shows an update banner and lets the
    // user reload when ready (HTML/CSS/JS are network-first anyway).
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache local sync API
  if (url.pathname.startsWith('/api/')) return;

  // 新訊資料：永遠連網取最新（no-cache），以正規網址（去 query）存/讀快取，
  // cache-bust 重試的 ?t= 不會污染快取；離線才用最後成功的一份。
  if (/\/(data\/(news|featured)\.json)$/.test(url.pathname)) {
    const canonical = url.origin + url.pathname;
    event.respondWith(
      fetch(canonical, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(DATA_CACHE).then((cache) => cache.put(canonical, clone));
        }
        return resp;
      }).catch(() => caches.match(canonical, { ignoreSearch: true }).then((r) => r || Response.error()))
    );
    return;
  }

  const isAppCode = url.pathname.endsWith('/') || /\.(html|css|js|json)$/i.test(url.pathname);

  if (isAppCode) {
    // Network-first for HTML/CSS/JS so updates apply immediately, fallback to cache offline
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200 && url.origin === self.location.origin) {
          const clone = resp.clone();
          const target = url.pathname.includes('/data/') ? DATA_CACHE : CACHE_NAME;
          caches.open(target).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() => caches.match(req).then((r) => r || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200 && url.origin === self.location.origin) {
          const clone = resp.clone();
          const target = url.pathname.includes('/data/') ? DATA_CACHE : CACHE_NAME;
          caches.open(target).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() => cached || Response.error());
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_SW_VERSION') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ type: 'SW_VERSION', version: CACHE_NAME });
    else if (event.source) event.source.postMessage({ type: 'SW_VERSION', version: CACHE_NAME });
    return;
  }
  if (event.data && event.data.type === 'CACHE_ALL_LAWS' && Array.isArray(event.data.urls)) {
    const urls = event.data.urls;
    event.waitUntil(
      caches.open(DATA_CACHE).then(async (cache) => {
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
