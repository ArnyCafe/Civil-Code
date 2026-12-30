/* 勞動小六法 Service Worker
 * 範圍只有 ml/（程式共用 ../m/m.js、../m/m.css），不影響主程式的 sw.js。
 * 離線資料存在 IndexedDB（不用 Cache Storage，以免主程式改版時清除快取而被一併刪掉）。
 *  - m/ 內的程式：先連網，失敗才用離線副本
 *  - ../data/、../icons/：先用離線副本；超過 12 小時以條件請求（ETag）檢查是否更新，資料流量極小
 */
const VER = 'lm1-20261230';
const DB = 'sixlaws-ml';
const ST = 'files';
const SHELL = ['./', './index.html', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', '../m/m.css', '../m/m.js', '../js/palette.js', '../js/core-laws.js', '../js/labor-laws.js', '../js/edition-switch.js', '../js/uflb.js', '../js/ir-search.js', '../js/foreign.js', '../fonts/brand-shufa.woff2', '../fonts/brand-fangsong.woff2'];
const STALE_MS = 12 * 3600 * 1000;

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(ST, mode);
    const out = fn(tx.objectStore(ST));
    tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    tx.onerror = () => rej(tx.error);
  });
}
const get = (k) => idb('readonly', (s) => s.get(k));
const put = (k, v) => idb('readwrite', (s) => s.put(v, k));

async function store(url, resp) {
  if (!resp || resp.status !== 200) return;
  const blob = await resp.clone().blob();
  await put(url, {
    blob, type: resp.headers.get('content-type') || blob.type || '',
    etag: resp.headers.get('etag') || '', lm: resp.headers.get('last-modified') || '', t: Date.now()
  });
}
function toResp(rec) {
  return new Response(rec.blob, { status: 200, headers: { 'content-type': rec.type, 'x-sw': 'idb' } });
}
function keyOf(req) { const u = new URL(req.url); return u.origin + u.pathname; }

async function revalidate(key, rec) {
  const h = {};
  if (rec.etag) h['If-None-Match'] = rec.etag;
  else if (rec.lm) h['If-Modified-Since'] = rec.lm;
  try {
    const r = await fetch(key, { headers: h, cache: 'no-store' });
    if (r.status === 304) { rec.t = Date.now(); await put(key, rec); }
    else if (r.status === 200) await store(key, r);
  } catch (_) {}
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    for (const u of SHELL) {
      try { const url = new URL(u, self.registration.scope).href; const r = await fetch(url, { cache: 'reload' }); await store(keyOf(new Request(url)), r); } catch (_) {}
    }
  })());
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const scope = new URL(self.registration.scope).pathname;
  const key = keyOf(req);

  if (url.pathname.startsWith(scope)) {
    // 程式：先連網
    e.respondWith((async () => {
      try {
        const r = await fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' });
        if (r.ok) e.waitUntil(store(key, r.clone()));
        return r;
      } catch (_) {
        const rec = await get(key) || (url.pathname === scope ? await get(new URL('./index.html', self.registration.scope).href) : null);
        return rec ? toResp(rec) : Response.error();
      }
    })());
    return;
  }
  if (/\/(js|fonts)\//.test(url.pathname)) {
    // 主程式共用的程式與字型（../js/uflb.js、../js/ir-search.js、../fonts/）：先連網，離線用副本
    e.respondWith((async () => {
      try { const r = await fetch(req, { cache: 'no-cache' }); if (r.ok) e.waitUntil(store(key, r.clone())); return r; }
      catch (_) { const rec = await get(key); return rec ? toResp(rec) : Response.error(); }
    })());
    return;
  }
  if (/\/(data|icons)\//.test(url.pathname)) {
    e.respondWith((async () => {
      const rec = await get(key).catch(() => null);
      if (rec) {
        if (Date.now() - (rec.t || 0) > STALE_MS) e.waitUntil(revalidate(key, rec));
        return toResp(rec);
      }
      const r = await fetch(req);
      if (r.ok) e.waitUntil(store(key, r.clone()));
      return r;
    })());
  }
});

self.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type === 'ver' && e.ports[0]) e.ports[0].postMessage(VER);
});
