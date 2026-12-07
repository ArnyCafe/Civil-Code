/* ==========================================================================
   SixLawsStorage - IndexedDB + localStorage persistence, Backup & Sync
   ========================================================================== */

(function (global) {
  const DB_NAME = 'SixLawsStudyDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv';
  const DATA_KEY = 'userData';
  const LS_KEY = 'sixlaws_userdata_v1';

  const DEFAULT_SETTINGS = {
    theme: 'paper',      // 'paper' | 'light' | 'dark'
    font: 'sans',        // 'sans' | 'serif'
    fontSize: 17,
    showTitles: true,
    showParaNums: true,
    hideDeleted: true,
    lastLawId: 'civil',
    lastArtId: null
  };

  function createEmptyData() {
    return {
      version: 1,
      updatedAt: Date.now(),
      highlights: {},     // { "lawId:artId": [ { id, start, end, text, color, note, updatedAt } ] }
      notes: {},          // { "lawId:artId": { content, updatedAt } }
      bookmarks: {},      // { "lawId:artId": { updatedAt } }
      customLinks: [],    // [ { id, from, to, label, updatedAt } ]
      customTitles: {},   // { "lawId:artId": { title, updatedAt } }
      settings: { ...DEFAULT_SETTINGS }
    };
  }

  function normalizeData(raw) {
    const base = createEmptyData();
    if (!raw || typeof raw !== 'object') return base;
    return {
      version: 1,
      updatedAt: Number(raw.updatedAt) || Date.now(),
      highlights: (raw.highlights && typeof raw.highlights === 'object') ? raw.highlights : {},
      notes: (raw.notes && typeof raw.notes === 'object') ? raw.notes : {},
      bookmarks: (raw.bookmarks && typeof raw.bookmarks === 'object') ? raw.bookmarks : {},
      customLinks: Array.isArray(raw.customLinks) ? raw.customLinks : [],
      customTitles: (raw.customTitles && typeof raw.customTitles === 'object') ? raw.customTitles : {},
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) }
    };
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('IndexedDB unavailable'));
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    });
  }

  async function idbGet(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function idbSet(key, val) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function lsGet() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function lsSet(val) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  let state = createEmptyData();
  let saveTimer = null;
  let localSyncAvailable = false;

  async function init() {
    const [fromIdb, fromLs] = await Promise.all([idbGet(DATA_KEY), Promise.resolve(lsGet())]);
    if (fromIdb && fromLs) {
      state = normalizeData((fromIdb.updatedAt || 0) >= (fromLs.updatedAt || 0) ? fromIdb : fromLs);
    } else if (fromIdb) {
      state = normalizeData(fromIdb);
    } else if (fromLs) {
      state = normalizeData(fromLs);
    } else {
      state = createEmptyData();
    }
    return state;
  }

  function persistNow() {
    state.updatedAt = Date.now();
    lsSet(state);
    idbSet(DATA_KEY, state);
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 180);
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ---- Highlights ----
  function getHighlights(artKey) {
    return state.highlights[artKey] || [];
  }

  function addHighlight(artKey, { start, end, text, color, note = '' }) {
    if (!state.highlights[artKey]) state.highlights[artKey] = [];
    const item = { id: uid(), start, end, text, color, note, updatedAt: Date.now() };
    state.highlights[artKey].push(item);
    state.highlights[artKey].sort((a, b) => a.start - b.start);
    persistNow();
    return item;
  }

  function updateHighlight(artKey, hlId, patch) {
    const arr = state.highlights[artKey];
    if (!arr) return null;
    const item = arr.find((h) => h.id === hlId);
    if (!item) return null;
    Object.assign(item, patch, { updatedAt: Date.now() });
    persistNow();
    return item;
  }

  function deleteHighlight(artKey, hlId) {
    const arr = state.highlights[artKey];
    if (!arr) return;
    state.highlights[artKey] = arr.filter((h) => h.id !== hlId);
    if (state.highlights[artKey].length === 0) delete state.highlights[artKey];
    persistNow();
  }

  // ---- Notes ----
  function getNote(artKey) {
    return state.notes[artKey] || null;
  }

  function setNote(artKey, content, color) {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      delete state.notes[artKey];
    } else {
      const prevColor = (state.notes[artKey] && state.notes[artKey].color) || 'indigo';
      state.notes[artKey] = {
        content: trimmed,
        color: color || prevColor,
        updatedAt: Date.now()
      };
    }
    persistNow();
  }

  // ---- Bookmarks ----
  function isBookmarked(artKey) {
    return Boolean(state.bookmarks[artKey]);
  }

  function toggleBookmark(artKey) {
    if (state.bookmarks[artKey]) {
      delete state.bookmarks[artKey];
      persistNow();
      return false;
    } else {
      state.bookmarks[artKey] = { updatedAt: Date.now() };
      persistNow();
      return true;
    }
  }

  // ---- Custom Bidirectional Links ----
  function getCustomLinksFor(artKey) {
    return state.customLinks
      .filter((l) => l.from === artKey || l.to === artKey)
      .map((l) => ({
        ...l,
        peer: l.from === artKey ? l.to : l.from,
        direction: l.from === artKey ? 'out' : 'in'
      }));
  }

  function addCustomLink(from, to, label = '') {
    if (!from || !to || from === to) return null;
    const dup = state.customLinks.find(
      (l) => ((l.from === from && l.to === to) || (l.from === to && l.to === from)) && l.label === label
    );
    if (dup) return dup;
    const link = { id: uid(), from, to, label: label.trim(), updatedAt: Date.now() };
    state.customLinks.push(link);
    persistNow();
    return link;
  }

  function deleteCustomLink(linkId) {
    state.customLinks = state.customLinks.filter((l) => l.id !== linkId);
    persistNow();
  }

  // ---- Custom Titles ----
  function getCustomTitle(artKey) {
    return state.customTitles[artKey] ? state.customTitles[artKey].title : null;
  }

  function setCustomTitle(artKey, title) {
    const t = (title || '').trim();
    if (!t) {
      delete state.customTitles[artKey];
    } else {
      state.customTitles[artKey] = { title: t, updatedAt: Date.now() };
    }
    persistNow();
  }

  // ---- Settings ----
  function getSettings() {
    return state.settings;
  }

  function updateSettings(patch) {
    Object.assign(state.settings, patch);
    scheduleSave();
  }

  // ---- Stats per Law ----
  function getLawStudyCount(lawId) {
    const prefix = lawId + ':';
    const keys = new Set();
    for (const k of Object.keys(state.highlights)) if (k.startsWith(prefix)) keys.add(k);
    for (const k of Object.keys(state.notes)) if (k.startsWith(prefix)) keys.add(k);
    for (const k of Object.keys(state.bookmarks)) if (k.startsWith(prefix)) keys.add(k);
    for (const l of state.customLinks) {
      if (l.from.startsWith(prefix)) keys.add(l.from);
      if (l.to.startsWith(prefix)) keys.add(l.to);
    }
    return keys.size;
  }

  // ---- Export / Import / Smart Merge ----
  function getSnapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  function mergeIncoming(rawIncoming, mode = 'merge') {
    const inc = normalizeData(rawIncoming);
    if (mode === 'replace') {
      state = inc;
      persistNow();
      return state;
    }

    // Merge highlights
    for (const [k, list] of Object.entries(inc.highlights)) {
      if (!Array.isArray(list)) continue;
      const cur = state.highlights[k] || [];
      const byId = new Map(cur.map((h) => [h.id, h]));
      for (const h of list) {
        const ex = byId.get(h.id);
        if (!ex || (h.updatedAt || 0) > (ex.updatedAt || 0)) {
          byId.set(h.id, h);
        }
      }
      state.highlights[k] = Array.from(byId.values()).sort((a, b) => a.start - b.start);
    }

    // Merge notes
    for (const [k, v] of Object.entries(inc.notes)) {
      const ex = state.notes[k];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.notes[k] = v;
    }

    // Merge bookmarks
    for (const [k, v] of Object.entries(inc.bookmarks)) {
      const ex = state.bookmarks[k];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.bookmarks[k] = v;
    }

    // Merge custom titles
    for (const [k, v] of Object.entries(inc.customTitles)) {
      const ex = state.customTitles[k];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.customTitles[k] = v;
    }

    // Merge custom links
    const linkById = new Map(state.customLinks.map((l) => [l.id, l]));
    for (const l of inc.customLinks) {
      const ex = linkById.get(l.id);
      if (!ex || (l.updatedAt || 0) > (ex.updatedAt || 0)) linkById.set(l.id, l);
    }
    state.customLinks = Array.from(linkById.values());

    persistNow();
    return state;
  }

  function downloadFile(filename, content, mime = 'application/json') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  function exportJSON() {
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    downloadFile(`六法全書_筆記備份_${stamp}.json`, JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
  }

  function exportMarkdown(lawMap, titleLookup, onlyLawId = null) {
    const colorName = { yellow: '重點(黃)', pink: '爭點(粉)', green: '要件(綠)', blue: '實務(藍)', orange: '例外(橘)' };
    const allKeys = new Set([
      ...Object.keys(state.highlights),
      ...Object.keys(state.notes),
      ...Object.keys(state.bookmarks)
    ]);
    for (const l of state.customLinks) {
      allKeys.add(l.from);
      allKeys.add(l.to);
    }
    const byLaw = new Map();
    for (const key of allKeys) {
      const [lid, aid] = key.split(':');
      if (onlyLawId && lid !== onlyLawId) continue;
      if (!byLaw.has(lid)) byLaw.set(lid, []);
      byLaw.get(lid).push(aid);
    }

    const scopeLabel = onlyLawId && lawMap.get(onlyLawId) ? `（${lawMap.get(onlyLawId).name}）` : '（全部法典）';
    const lines = [`# 六法全書學習筆記${scopeLabel}`, `匯出時間：${new Date().toLocaleString('zh-TW')}`, ''];
    if (byLaw.size === 0) {
      lines.push('> 尚無符合範圍的畫線、書籤、註解或自訂連結紀錄。');
    }
    for (const [lid, artIds] of byLaw.entries()) {
      const lawName = (lawMap.get(lid) && lawMap.get(lid).name) || lid;
      lines.push(`## ${lawName}`, '');
      artIds.sort((a, b) => parseFloat(a.replace('-', '.')) - parseFloat(b.replace('-', '.')));
      for (const aid of artIds) {
        const key = `${lid}:${aid}`;
        const customTi = getCustomTitle(key);
        const ti = customTi || titleLookup(lid, aid) || '';
        const star = isBookmarked(key) ? ' ★' : '';
        lines.push(`### 第 ${aid} 條${ti ? `【${ti}】` : ''}${star}`);
        const hls = getHighlights(key);
        if (hls.length) {
          lines.push('**畫線重點：**');
          for (const h of hls) {
            lines.push(`- [${colorName[h.color] || h.color}] 「${h.text}」${h.note ? ` — ${h.note}` : ''}`);
          }
        }
        const n = getNote(key);
        if (n && n.content) {
          lines.push('**條文註解：**');
          lines.push(n.content);
        }
        const cl = getCustomLinksFor(key);
        if (cl.length) {
          lines.push('**自訂連結：** ' + cl.map((x) => {
            const [pl, pa] = x.peer.split(':');
            const pn = (lawMap.get(pl) && lawMap.get(pl).name) || pl;
            return `${x.label ? `[${x.label}] ` : ''}${pn} 第 ${pa} 條`;
          }).join('、'));
        }
        lines.push('');
      }
    }

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fname = onlyLawId && lawMap.get(onlyLawId)
      ? `六法筆記_${lawMap.get(onlyLawId).name}_${stamp}.md`
      : `六法全書_學習筆記_${stamp}.md`;
    downloadFile(fname, lines.join('\n'), 'text/markdown;charset=utf-8');
  }

  function exportPrintableHTML(lawMap, titleLookup, onlyLawId = null) {
    const colorMap = {
      yellow: { bg: '#fff3a8', bd: '#d6a400', name: '重點' },
      pink:   { bg: '#ffd1df', bd: '#d14d72', name: '爭點' },
      green:  { bg: '#ccf2d4', bd: '#2e8b57', name: '要件' },
      blue:   { bg: '#cce6ff', bd: '#2374ab', name: '實務' },
      orange: { bg: '#ffdec0', bd: '#d46b1a', name: '例外' }
    };
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const allKeys = new Set([
      ...Object.keys(state.highlights),
      ...Object.keys(state.notes),
      ...Object.keys(state.bookmarks)
    ]);
    for (const l of state.customLinks) { allKeys.add(l.from); allKeys.add(l.to); }
    const byLaw = new Map();
    for (const key of allKeys) {
      const [lid, aid] = key.split(':');
      if (onlyLawId && lid !== onlyLawId) continue;
      if (!byLaw.has(lid)) byLaw.set(lid, []);
      byLaw.get(lid).push(aid);
    }

    const scopeLabel = onlyLawId && lawMap.get(onlyLawId) ? lawMap.get(onlyLawId).name : '全部法典';
    const blocks = [];
    for (const [lid, artIds] of byLaw.entries()) {
      const lawName = (lawMap.get(lid) && lawMap.get(lid).name) || lid;
      artIds.sort((a, b) => parseFloat(a.replace('-', '.')) - parseFloat(b.replace('-', '.')));
      const cards = artIds.map((aid) => {
        const key = `${lid}:${aid}`;
        const ti = getCustomTitle(key) || titleLookup(lid, aid) || '';
        const star = isBookmarked(key) ? ' ★' : '';
        const hls = getHighlights(key);
        const note = getNote(key);
        const cl = getCustomLinksFor(key);
        return `
          <div class="card">
            <div class="card-h"><span class="no">第 ${esc(aid)} 條</span>${ti ? `<span class="ti">【${esc(ti)}】</span>` : ''}${star}</div>
            ${hls.length ? `<div class="hls">${hls.map((h) => {
              const cm = colorMap[h.color] || colorMap.yellow;
              return `<div class="hl-row"><span class="hl-chip" style="background:${cm.bg};border-bottom:2px solid ${cm.bd};">[${cm.name}] ${esc(h.text)}</span>${h.note ? `<div class="hl-memo">💬 ${esc(h.note)}</div>` : ''}</div>`;
            }).join('')}</div>` : ''}
            ${note && note.content ? `<div class="note"><strong>📝 筆記：</strong><br>${esc(note.content).replace(/\n/g, '<br>')}</div>` : ''}
            ${cl.length ? `<div class="links">🔗 ${cl.map((x) => {
              const [pl, pa] = x.peer.split(':');
              const pn = (lawMap.get(pl) && lawMap.get(pl).name) || pl;
              return `${x.label ? `[${esc(x.label)}] ` : ''}${esc(pn)} 第 ${esc(pa)} 條`;
            }).join('　｜　')}</div>` : ''}
          </div>
        `;
      }).join('');
      blocks.push(`<section><h2>${esc(lawName)}</h2>${cards}</section>`);
    }

    const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>六法全書複習講義｜${esc(scopeLabel)}</title>
<style>
  body{font-family:"PingFang TC","Noto Sans TC",sans-serif;max-width:860px;margin:0 auto;padding:28px 22px;background:#faf7f0;color:#222;line-height:1.75;}
  h1{color:#1e3a5f;border-bottom:2px solid #1e3a5f;padding-bottom:8px;margin-bottom:4px;}
  .meta{color:#666;font-size:13px;margin-bottom:24px;}
  h2{color:#1e3a5f;margin-top:28px;border-left:4px solid #9a6e22;padding-left:10px;}
  .card{background:#fff;border:1px solid #ddd4c3;border-radius:8px;padding:12px 15px;margin-bottom:12px;break-inside:avoid;}
  .card-h{font-weight:700;margin-bottom:6px;}
  .no{color:#1e3a5f;margin-right:6px;}
  .ti{color:#9a6e22;}
  .hl-row{margin:5px 0;font-size:14.5px;}
  .hl-chip{padding:1px 5px;border-radius:4px;}
  .hl-memo{font-size:13px;color:#555;margin:2px 0 0 10px;}
  .note{margin-top:8px;padding:8px 10px;background:#f4f0e6;border-left:3px solid #1e3a5f;font-size:14px;}
  .links{margin-top:7px;font-size:12.5px;color:#1c5a8a;}
  @media print{body{background:#fff;padding:0;} .no-print{display:none;}}
</style></head><body>
  <div class="no-print" style="margin-bottom:14px;text-align:right;"><button onclick="window.print()" style="padding:7px 14px;border-radius:6px;background:#1e3a5f;color:#fff;border:none;cursor:pointer;font-size:14px;">🖨 列印 / 儲存為 PDF</button></div>
  <h1>六法全書複習講義（${esc(scopeLabel)}）</h1>
  <div class="meta">匯出時間：${esc(new Date().toLocaleString('zh-TW'))}</div>
  ${blocks.length ? blocks.join('') : '<p>目前尚無畫線、書籤或筆記資料。</p>'}
</body></html>`;

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    downloadFile(`六法複習講義_${scopeLabel}_${stamp}.html`, html, 'text/html;charset=utf-8');
  }

  // ---- Local Mac Wi-Fi Sync API ----
  async function checkLocalServer() {
    if (location.protocol === 'file:') return null;
    try {
      const resp = await fetch('./api/info', { cache: 'no-store' });
      if (!resp.ok) return null;
      const info = await resp.json();
      localSyncAvailable = true;
      return info;
    } catch (_) {
      localSyncAvailable = false;
      return null;
    }
  }

  async function syncWithLocalServer() {
    if (!localSyncAvailable) throw new Error('未偵測到 Mac 本機同步伺服器');
    // 1. Pull server snapshot & smart merge locally
    const r1 = await fetch('./api/sync', { cache: 'no-store' });
    if (r1.ok) {
      const remote = await r1.json();
      if (remote && remote.data) {
        mergeIncoming(remote.data, 'merge');
      }
    }
    // 2. Push merged snapshot back to Mac
    const r2 = await fetch('./api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state)
    });
    if (!r2.ok) throw new Error('寫入伺服器失敗');
    return state;
  }

  global.SixLawsStorage = {
    init,
    get state() { return state; },
    get localSyncAvailable() { return localSyncAvailable; },
    getHighlights,
    addHighlight,
    updateHighlight,
    deleteHighlight,
    getNote,
    setNote,
    isBookmarked,
    toggleBookmark,
    getCustomLinksFor,
    addCustomLink,
    deleteCustomLink,
    getCustomTitle,
    setCustomTitle,
    getSettings,
    updateSettings,
    getLawStudyCount,
    getSnapshot,
    mergeIncoming,
    exportJSON,
    exportMarkdown,
    exportPrintableHTML,
    checkLocalServer,
    syncWithLocalServer
  };
})(window);
