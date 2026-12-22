// 書籍掃描器離線快取。OCR 引擎與中文模型約 18 MB，第一次開啟後背景下載，之後完全離線可用。
const CACHE_NAME = 'book-scanner-v4';
const APP_SHELL = [
  './', './index.html', './guide.html', './manifest.webmanifest', './css/scanner.css',
  './js/app.js', './js/store.js', './js/imaging.js', './js/pdf.js', './js/glyphless-font.js',
  './js/book.js', './js/zip.js', './js/render.js', './js/ocr.js',
  './js/ui.js', './js/library.js', './js/settings.js', './js/dewarp.js', './js/camera.js',
  './js/translate.js', './js/epub.js', './js/qr.js', './vendor/jsqr/jsQR.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];
const OCR_ASSETS = [
  './vendor/tesseract/tesseract.min.js', './vendor/tesseract/worker.min.js',
  './vendor/tesseract/core/tesseract-core-lstm.wasm.js',
  './vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
  './vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  './vendor/tesseract/lang/chi_tra.traineddata.gz',
  './vendor/tesseract/lang/chi_tra_vert.traineddata.gz',
  './vendor/tesseract/lang/eng.traineddata.gz',
  './vendor/tesseract/lang/chi_sim.traineddata.gz',
  './vendor/tesseract/lang/jpn.traineddata.gz',
  './vendor/tesseract/lang/jpn_vert.traineddata.gz',
  './vendor/tesseract/lang/kor.traineddata.gz',
  './vendor/tesseract/lang/deu.traineddata.gz',
  './vendor/tesseract/lang/fra.traineddata.gz',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(async (cache) => {
    await cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // OCR 大檔不阻擋安裝，失敗也沒關係（第一次使用時會再快取）
    Promise.all(OCR_ASSETS.map((u) => cache.add(u).catch(() => {})));
  }).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(async (keys) => {
    await Promise.all(keys.filter((k) => k.startsWith('book-scanner') && k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  }));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isVendor = url.pathname.includes('/vendor/');
  if (isVendor) {
    // 大檔：快取優先
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((resp) => {
      if (resp.ok) { const c = resp.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(req, c)); }
      return resp;
    })));
    return;
  }
  // 程式碼：網路優先，離線時用快取
  event.respondWith(fetch(req, { cache: 'no-cache' }).then((resp) => {
    if (resp.ok) { const c = resp.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(req, c)); }
    return resp;
  }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))));
});
