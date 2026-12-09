/* ==========================================================================
   SixLawsAttach - 手繪圖、心智圖、圖片等大型附件存放於 IndexedDB
   （主筆記資料只保存附件索引，避免 localStorage 容量爆掉）
   ========================================================================== */
(function (global) {
  const DB_NAME = 'SixLawsAttachDB';
  const STORE = 'att';
  let dbPromise = null;
  const memCache = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((e) => { dbPromise = null; throw e; });
    return dbPromise;
  }

  async function tx(mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const st = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(st)).then((r) => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
    });
  }

  // Fallback (e.g. private mode without IDB): in-memory + localStorage best effort
  function lsKey(id) { return 'sixlaws_att_' + id; }

  async function put(id, data) {
    const rec = { ...data, updatedAt: data.updatedAt || Date.now() };
    memCache.set(id, rec);
    try {
      await tx('readwrite', (st) => { st.put(rec, id); });
    } catch (_) {
      try { localStorage.setItem(lsKey(id), JSON.stringify(rec)); } catch (__) {}
    }
    return rec;
  }

  async function get(id) {
    if (memCache.has(id)) return memCache.get(id);
    let rec = null;
    try {
      rec = await tx('readonly', (st) => new Promise((res) => {
        const r = st.get(id);
        r.onsuccess = () => res(r.result || null);
        r.onerror = () => res(null);
      }));
    } catch (_) {
      try { rec = JSON.parse(localStorage.getItem(lsKey(id)) || 'null'); } catch (__) {}
    }
    if (rec) memCache.set(id, rec);
    return rec;
  }

  async function del(id) {
    memCache.delete(id);
    try { await tx('readwrite', (st) => { st.delete(id); }); } catch (_) {}
    try { localStorage.removeItem(lsKey(id)); } catch (_) {}
  }

  async function getMany(ids) {
    const out = {};
    for (const id of ids) {
      const r = await get(id);
      if (r) out[id] = r;
    }
    return out;
  }

  async function mergeMany(map) {
    if (!map || typeof map !== 'object') return 0;
    let n = 0;
    for (const [id, rec] of Object.entries(map)) {
      if (!rec || typeof rec !== 'object') continue;
      const ex = await get(id);
      if (!ex || (rec.updatedAt || 0) > (ex.updatedAt || 0)) {
        await put(id, rec);
        n++;
      }
    }
    return n;
  }

  global.SixLawsAttach = { put, get, del, getMany, mergeMany };
})(window);
