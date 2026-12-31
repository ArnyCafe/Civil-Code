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
    font: 'sans',        // 'sans' | 'serif' | 'heavy'（粗黑）
    kwCats: ['logic', 'time'], // 條文關鍵字加粗類別
    kwWeight: 'bold',    // 加粗程度：'bold'（粗）| 'heavier'（較粗）
    fontSize: 17,
    showTitles: true,
    showParaNums: true,
    hideDeleted: true,
    lastLawId: 'civil',
    lastArtId: null,
    colorLabels: {},     // 自訂十色螢光筆代表意義 { colorId: '標籤' }
    showStickies: true,  // 顯示便利貼
    showTerms: true,     // 條文中標示名詞解釋
    showStudyChips: true // 顯示判解／問題意識／名詞按鈕列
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
      stickies: {},       // { "lawId:artId": [ { id, text, color, x, y, w, collapsed, updatedAt } ] }
      attachments: {},    // { "lawId:artId": [ { id, type: 'drawing'|'mindmap'|'image', title, updatedAt } ] }
      userIssues: {},     // { "lawId:artId": [ { id, text, answer, updatedAt } ] } 自訂問題意識
      rulingMarks: {},    // { "判解字號": { star, note, updatedAt } }
      userTerms: {},      // { "名詞": { def, updatedAt } } 自訂名詞解釋
      examMarks: {},      // { "113-1-0201#5": { pick, star, note, answer, updatedAt } } 律師考題作答紀錄、標記與筆記
      mastered: {},       // { "lawId:artId": { updatedAt } } 背誦模式「✓ 已熟記」
      userCases: {},      // { "lawId:artId": [ { id,title,summary,url,date,source,updatedAt } ] } 我的收藏判決
      pendingCases: [],   // 站方待收清單 [ { id,title,url,date,arts,updatedAt } ]
      noteKeywords: {},   // { "lawId:artId": { words:[], updatedAt } } 筆記關鍵字（可手動增刪）
      tombstones: {},     // { itemId: deletedAt } 讓刪除也能跨裝置同步
      settings: { ...DEFAULT_SETTINGS }
    };
  }

  function isObj(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }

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
      stickies: isObj(raw.stickies) ? raw.stickies : {},
      attachments: isObj(raw.attachments) ? raw.attachments : {},
      userIssues: isObj(raw.userIssues) ? raw.userIssues : {},
      rulingMarks: isObj(raw.rulingMarks) ? raw.rulingMarks : {},
      userTerms: isObj(raw.userTerms) ? raw.userTerms : {},
      examMarks: isObj(raw.examMarks) ? raw.examMarks : {},
      mastered: isObj(raw.mastered) ? raw.mastered : {},
      userCases: isObj(raw.userCases) ? raw.userCases : {},
      pendingCases: Array.isArray(raw.pendingCases) ? raw.pendingCases : [],
      noteKeywords: isObj(raw.noteKeywords) ? raw.noteKeywords : {},
      tombstones: isObj(raw.tombstones) ? raw.tombstones : {},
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
  let idbOk = false;

  // localStorage 只存設定與最後位置（小資料）；主資料以 IndexedDB 為主存。
  // 舊版 localStorage 存整包 userData：遷移時取 IDB/LS 較新者寫入 IDB，
  // 確認寫入成功後才把 LS 縮小，遷移不遺失；IDB 不可用時保留整包 LS 退路。
  function smallLS() {
    return { _small: 1, version: 1, updatedAt: state.updatedAt, settings: state.settings };
  }
  async function init() {
    if (navigator.storage && navigator.storage.persist) {
      try { navigator.storage.persist(); } catch (_) {}
    }
    const [fromIdb, fromLs] = await Promise.all([idbGet(DATA_KEY), Promise.resolve(lsGet())]);
    const lsFull = fromLs && !fromLs._small ? fromLs : null;
    if (fromIdb && lsFull) {
      state = normalizeData((fromIdb.updatedAt || 0) >= (lsFull.updatedAt || 0) ? fromIdb : lsFull);
    } else if (fromIdb) {
      state = normalizeData(fromIdb);
      if (fromLs && fromLs._small && (fromLs.updatedAt || 0) > (state.updatedAt || 0) && fromLs.settings) {
        state.settings = { ...DEFAULT_SETTINGS, ...fromLs.settings };
      }
    } else if (lsFull) {
      state = normalizeData(lsFull);
    } else {
      state = createEmptyData();
      if (fromLs && fromLs.settings) state.settings = { ...DEFAULT_SETTINGS, ...fromLs.settings };
    }
    idbOk = await idbSet(DATA_KEY, state);
    if (idbOk) lsSet(smallLS());
    return state;
  }

  function persistNow() {
    state.updatedAt = Date.now();
    const snap = state;
    return idbSet(DATA_KEY, snap).then((ok) => {
      idbOk = ok;
      if (ok) lsSet(smallLS());
      else lsSet(snap); // IDB 不可用時整包退回 LS，避免遺失
      return ok;
    });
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
    state.tombstones[hlId] = Date.now();
    persistNow();
  }

  // ---- Notes ----
  function getNote(artKey) {
    return state.notes[artKey] || null;
  }

  function setNote(artKey, content, color) {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      if (state.notes[artKey]) state.tombstones['nt:' + artKey] = Date.now();
      delete state.notes[artKey];
    } else {
      const prev = state.notes[artKey];
      const prevColor = (prev && prev.color) || 'indigo';
      const history = (prev && Array.isArray(prev.history)) ? prev.history.slice() : [];
      if (prev && prev.content && prev.content !== trimmed) {
        history.push({ content: prev.content, updatedAt: prev.updatedAt || Date.now() });
      }
      state.notes[artKey] = {
        content: trimmed,
        color: color || prevColor,
        updatedAt: Date.now(),
        history: history.slice(-20)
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
      state.tombstones['bm:' + artKey] = Date.now();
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
    state.tombstones[linkId] = Date.now();
    persistNow();
  }

  // ---- Generic per-article lists (stickies / attachments / userIssues) ----
  function listFor(bucket, artKey) {
    return state[bucket][artKey] || [];
  }
  function addTo(bucket, artKey, item) {
    if (!state[bucket][artKey]) state[bucket][artKey] = [];
    const rec = { id: uid(), ...item, updatedAt: Date.now() };
    state[bucket][artKey].push(rec);
    persistNow();
    return rec;
  }
  function updateIn(bucket, artKey, id, patch, silent) {
    const arr = state[bucket][artKey];
    if (!arr) return null;
    const it = arr.find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch, { updatedAt: Date.now() });
    if (silent) scheduleSave(); else persistNow();
    return it;
  }
  function removeFrom(bucket, artKey, id) {
    const arr = state[bucket][artKey];
    if (!arr) return;
    state[bucket][artKey] = arr.filter((x) => x.id !== id);
    if (!state[bucket][artKey].length) delete state[bucket][artKey];
    state.tombstones[id] = Date.now();
    persistNow();
  }

  // ---- Ruling marks (★重要 + 判解筆記) ----
  function getRulingMark(no) { return state.rulingMarks[no] || null; }
  function setRulingMark(no, patch) {
    const cur = state.rulingMarks[no] || {};
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    if (!next.star && !(next.note || '').trim() && !(next.answer || '').trim()) {
      delete state.rulingMarks[no];
      state.tombstones['rm:' + no] = Date.now();
    } else {
      state.rulingMarks[no] = next;
    }
    persistNow();
  }

  // ---- 律師考題：作答、★ 標記、筆記 ----
  function getExamMark(qid) { return state.examMarks[qid] || null; }
  function setExamMark(qid, patch) {
    const cur = state.examMarks[qid] || {};
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    for (const k of Object.keys(next)) if (next[k] === null || next[k] === '' || next[k] === false) delete next[k];
    if (!next.pick && !next.star && !(next.note || '').trim() && !(next.answer || '').trim()) {
      delete state.examMarks[qid];
      state.tombstones['ex:' + qid] = Date.now();
    } else {
      state.examMarks[qid] = next;
    }
    persistNow();
  }
  function clearExamPicks(prefix) {
    const now = Date.now();
    for (const [qid, v] of Object.entries(state.examMarks)) {
      if (!qid.startsWith(prefix + '#') || !v.pick) continue;
      const next = { ...v, updatedAt: now };
      delete next.pick;
      if (!next.star && !(next.note || '').trim()) {
        delete state.examMarks[qid];
        state.tombstones['ex:' + qid] = now;
      } else state.examMarks[qid] = next;
    }
    persistNow();
  }

  // ---- User glossary terms ----
  function setUserTerm(term, def) {
    const t = (term || '').trim();
    if (!t) return;
    if (!(def || '').trim()) {
      delete state.userTerms[t];
      state.tombstones['ut:' + t] = Date.now();
    } else {
      state.userTerms[t] = { def: def.trim(), updatedAt: Date.now() };
    }
    persistNow();
  }

  // ---- Custom Titles ----
  function getCustomTitle(artKey) {
    return state.customTitles[artKey] ? state.customTitles[artKey].title : null;
  }

  function setCustomTitle(artKey, title) {
    const t = (title || '').trim();
    if (!t) {
      if (state.customTitles[artKey]) state.tombstones['ct:' + artKey] = Date.now();
      delete state.customTitles[artKey];
    } else {
      state.customTitles[artKey] = { title: t, updatedAt: Date.now() };
    }
    persistNow();
  }

  // ---- 背誦模式：已熟記 ----
  function isMastered(artKey) { return Boolean(state.mastered[artKey]); }
  function toggleMastered(artKey) {
    if (state.mastered[artKey]) {
      delete state.mastered[artKey];
      state.tombstones['ms:' + artKey] = Date.now();
      persistNow();
      return false;
    }
    state.mastered[artKey] = { updatedAt: Date.now() };
    persistNow();
    return true;
  }
  function masteredCount(lawId) {
    const prefix = lawId + ':';
    return Object.keys(state.mastered).filter((k) => k.startsWith(prefix)).length;
  }

  // ---- Settings ----
  // 儀表板設定（sixlaws_dash_v1）：每日推送、格式、一試二試日期、本週分子自填
  const DASH_KEY = 'sixlaws_dash_v1';
  function getDashCfg() {
    try { return JSON.parse(localStorage.getItem(DASH_KEY) || 'null') || {}; } catch (_) { return {}; }
  }
  function setDashCfg(cfg) {
    try { localStorage.setItem(DASH_KEY, JSON.stringify(cfg || {})); } catch (_) {}
  }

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
    for (const b of ['stickies', 'attachments', 'userIssues']) {
      for (const k of Object.keys(state[b])) if (k.startsWith(prefix)) keys.add(k);
    }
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

  // 附加資料畫線／筆記（panel-hl）與右欄舊畫線（drawer_hl）存獨立 localStorage key，
  // L17 起一併進備份（panelData）與同步；合併以 id 聯集（刪除不跨裝置傳播，同函釋釘選等本機資料）。
  const PANEL_KEYS = { panelHl: 'sixlaws_panelHl', panelNotes: 'sixlaws_panelNotes', drawerHl: 'sixlaws_drawer_hl' };
  function panelDataSnapshot() {
    const out = {};
    for (const [name, key] of Object.entries(PANEL_KEYS)) {
      try { out[name] = JSON.parse(localStorage.getItem(key) || (name === 'drawerHl' ? '[]' : '{}')); }
      catch (_) { out[name] = name === 'drawerHl' ? [] : {}; }
    }
    return out;
  }
  function mergePanelData(incoming, replace) {
    if (!incoming || typeof incoming !== 'object') return; // 舊備份無此欄：保留本機
    const cur = panelDataSnapshot();
    for (const name of ['panelHl', 'panelNotes']) {
      if (!isObj(incoming[name])) continue;
      const merged = replace ? {} : { ...cur[name] };
      for (const [k, list] of Object.entries(incoming[name])) {
        if (!Array.isArray(list)) continue;
        const byId = new Map((merged[k] || []).map((x) => [x.id, x]));
        for (const x of list) if (x && x.id) byId.set(x.id, x);
        merged[k] = [...byId.values()];
      }
      try { localStorage.setItem(PANEL_KEYS[name], JSON.stringify(merged)); } catch (_) {}
    }
    if (Array.isArray(incoming.drawerHl)) {
      const byId = new Map((replace ? [] : cur.drawerHl).map((x) => [x.id, x]));
      for (const x of incoming.drawerHl) if (x && x.id) byId.set(x.id, x);
      try { localStorage.setItem(PANEL_KEYS.drawerHl, JSON.stringify([...byId.values()])); } catch (_) {}
    }
    if (global.SixLawsPanelHL) global.SixLawsPanelHL.decorate(document);
  }

  function mergeIncoming(rawIncoming, mode = 'merge') {
    const inc = normalizeData(rawIncoming);
    if (mode === 'replace') {
      state = inc;
      mergePanelData(rawIncoming && rawIncoming.panelData, true);
      persistNow();
      return state;
    }
    mergePanelData(rawIncoming && rawIncoming.panelData, false);

    // Merge tombstones first so deletions propagate across devices
    for (const [id, ts] of Object.entries(inc.tombstones)) {
      if (!state.tombstones[id] || ts > state.tombstones[id]) state.tombstones[id] = ts;
    }
    const tomb = state.tombstones;
    const alive = (it) => !(tomb[it.id] && tomb[it.id] >= (it.updatedAt || 0));

    // Merge per-article lists (stickies / attachments / userIssues)
    for (const bucket of ['stickies', 'attachments', 'userIssues']) {
      const keys = new Set([...Object.keys(state[bucket]), ...Object.keys(inc[bucket])]);
      for (const k of keys) {
        const byId = new Map((state[bucket][k] || []).map((x) => [x.id, x]));
        for (const x of (inc[bucket][k] || [])) {
          const ex = byId.get(x.id);
          if (!ex || (x.updatedAt || 0) > (ex.updatedAt || 0)) byId.set(x.id, x);
        }
        const list = Array.from(byId.values()).filter(alive);
        if (list.length) state[bucket][k] = list; else delete state[bucket][k];
      }
    }
    for (const [no, v] of Object.entries(inc.rulingMarks)) {
      const ex = state.rulingMarks[no];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.rulingMarks[no] = v;
    }
    for (const no of Object.keys(state.rulingMarks)) {
      const t = tomb['rm:' + no];
      if (t && t >= (state.rulingMarks[no].updatedAt || 0)) delete state.rulingMarks[no];
    }
    for (const [qid, v] of Object.entries(inc.examMarks)) {
      const ex = state.examMarks[qid];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.examMarks[qid] = v;
    }
    for (const qid of Object.keys(state.examMarks)) {
      const t = tomb['ex:' + qid];
      if (t && t >= (state.examMarks[qid].updatedAt || 0)) delete state.examMarks[qid];
    }
    for (const [term, v] of Object.entries(inc.userTerms)) {
      const ex = state.userTerms[term];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.userTerms[term] = v;
    }
    for (const term of Object.keys(state.userTerms)) {
      const t = tomb['ut:' + term];
      if (t && t >= (state.userTerms[term].updatedAt || 0)) delete state.userTerms[term];
    }

    for (const k of new Set([...Object.keys(state.userCases), ...Object.keys(inc.userCases)])) {
      const byId = new Map((state.userCases[k] || []).map((x) => [x.id, x]));
      for (const x of (inc.userCases[k] || [])) {
        const ex = byId.get(x.id);
        if (!ex || (x.updatedAt || 0) > (ex.updatedAt || 0)) byId.set(x.id, x);
      }
      const list = Array.from(byId.values()).filter(alive);
      if (list.length) state.userCases[k] = list; else delete state.userCases[k];
    }
    {
      const byId = new Map(state.pendingCases.map((x) => [x.id, x]));
      for (const x of inc.pendingCases) {
        const ex = byId.get(x.id);
        if (!ex || (x.updatedAt || 0) > (ex.updatedAt || 0)) byId.set(x.id, x);
      }
      state.pendingCases = Array.from(byId.values()).filter(alive);
    }
    for (const [k, v] of Object.entries(inc.noteKeywords)) {
      const ex = state.noteKeywords[k];
      if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state.noteKeywords[k] = v;
    }
    // Merge highlights
    // 以兩邊條號聯集合併，本機獨有的條號也要套用對方傳來的刪除墓碑
    for (const k of new Set([...Object.keys(state.highlights), ...Object.keys(inc.highlights)])) {
      const list = Array.isArray(inc.highlights[k]) ? inc.highlights[k] : [];
      const cur = Array.isArray(state.highlights[k]) ? state.highlights[k] : [];
      const byId = new Map(cur.map((h) => [h.id, h]));
      for (const h of list) {
        const ex = byId.get(h.id);
        if (!ex || (h.updatedAt || 0) > (ex.updatedAt || 0)) {
          byId.set(h.id, h);
        }
      }
      state.highlights[k] = Array.from(byId.values()).filter(alive).sort((a, b) => a.start - b.start);
      if (!state.highlights[k].length) delete state.highlights[k];
    }

    // Merge keyed maps（較新者勝；刪除以「前綴:條號」墓碑同步）
    const mergeMap = (bucket, prefix) => {
      for (const [k, v] of Object.entries(inc[bucket])) {
        const ex = state[bucket][k];
        if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) state[bucket][k] = v;
      }
      for (const k of Object.keys(state[bucket])) {
        const t = tomb[prefix + k];
        if (t && t >= (state[bucket][k].updatedAt || 0)) delete state[bucket][k];
      }
    };
    mergeMap('notes', 'nt:');
    mergeMap('bookmarks', 'bm:');
    mergeMap('customTitles', 'ct:');
    mergeMap('mastered', 'ms:');

    // Merge custom links
    const linkById = new Map(state.customLinks.map((l) => [l.id, l]));
    for (const l of inc.customLinks) {
      const ex = linkById.get(l.id);
      if (!ex || (l.updatedAt || 0) > (ex.updatedAt || 0)) linkById.set(l.id, l);
    }
    state.customLinks = Array.from(linkById.values()).filter(alive);

    persistNow();
    return state;
  }

  function downloadFile(filename, content, mime = 'application/json') {
    // Android APK：交由原生「另存新檔」對話框
    if (global.AndroidBridge && typeof content === 'string') {
      global.AndroidBridge.saveFile(filename, mime, content);
      return;
    }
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

  function allAttachmentIds() {
    const ids = [];
    for (const list of Object.values(state.attachments)) for (const a of list) ids.push(a.id);
    return ids;
  }

  async function getFullSnapshot(opts = {}) {
    const snap = getSnapshot();
    snap.panelData = panelDataSnapshot(); // 附加資料畫線／筆記＋右欄舊畫線（L17）
    if (global.SixLawsAttach) {
      snap.attachmentsData = await global.SixLawsAttach.getMany(allAttachmentIds());
      if (opts.includeAudio === false) {
        for (const [id, rec] of Object.entries(snap.attachmentsData)) {
          if (rec && rec.type === 'audio') delete snap.attachmentsData[id];
        }
        snap.audioOmitted = true;
      }
    }
    return snap;
  }
  function audioCount() {
    let n = 0;
    for (const list of Object.values(state.attachments)) for (const a of list) if (a.type === 'audio') n++;
    return n;
  }

  async function importAttachments(raw) {
    if (raw && raw.attachmentsData && global.SixLawsAttach) {
      await global.SixLawsAttach.mergeMany(raw.attachmentsData);
    }
  }

  async function exportJSON(opts = {}) {
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const snap = await getFullSnapshot(opts);
    downloadFile(`六法釋義全書_筆記備份_${stamp}.json`, JSON.stringify(snap), 'application/json;charset=utf-8');
    try { localStorage.setItem('sixlaws.lastBackupAt', new Date().toISOString()); } catch (_) {}
  }

  function exportMarkdown(lawMap, titleLookup, onlyLawId = null) {
    const P = global.SixLawsPalette;
    const colorName = new Proxy({}, { get: (_, c) => (P ? `${P.label(c)}(${P.get(c).name})` : c) });
    const allKeys = new Set([
      ...Object.keys(state.highlights),
      ...Object.keys(state.notes),
      ...Object.keys(state.bookmarks),
      ...Object.keys(state.stickies),
      ...Object.keys(state.userIssues),
      ...Object.keys(state.attachments)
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
    const lines = [`# 六法釋義全書學習筆記${scopeLabel}`, `匯出時間：${new Date().toLocaleString('zh-TW')}`, ''];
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
        const sts = listFor('stickies', key);
        if (sts.length) {
          lines.push('**便利貼：**');
          for (const st of sts) lines.push(`- 📌 ${String(st.text || '').replace(/\n/g, ' ')}`);
        }
        const uis = listFor('userIssues', key);
        if (uis.length) {
          lines.push('**問題意識（自訂）：**');
          for (const q of uis) lines.push(`- ❓ ${q.text}${q.answer ? `\n  - 解答：${q.answer}` : ''}`);
        }
        const ats = listFor('attachments', key);
        if (ats.length) {
          lines.push('**附件：** ' + ats.map((a) => `${{ drawing: '🎨手繪圖', mindmap: '🌳心智圖', image: '🖼圖片' }[a.type] || a.type}「${a.title || ''}」`).join('、'));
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

    // 附加資料（函釋／判決／修法理由／比較法／問答等）畫線與筆記（L17）
    const pd = panelDataSnapshot();
    const panelLines = [];
    for (const [k, list] of Object.entries(pd.panelNotes)) {
      if (onlyLawId && !k.startsWith(onlyLawId + ':')) continue;
      for (const n of list || []) panelLines.push(`- [${k}] ${n.quote ? `「${n.quote}」 ` : ''}${n.text || ''}`);
    }
    for (const [k, list] of Object.entries(pd.panelHl)) {
      if (onlyLawId && !k.startsWith(onlyLawId + ':')) continue;
      for (const h of list || []) panelLines.push(`- [${k}] 畫線「${h.text || ''}」`);
    }
    if (panelLines.length) lines.push('## 附加資料畫線與筆記', '', ...panelLines, '');

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fname = onlyLawId && lawMap.get(onlyLawId)
      ? `六法筆記_${lawMap.get(onlyLawId).name}_${stamp}.md`
      : `六法釋義全書_學習筆記_${stamp}.md`;
    downloadFile(fname, lines.join('\n'), 'text/markdown;charset=utf-8');
  }

  async function exportPrintableHTML(lawMap, titleLookup, onlyLawId = null, renderAttachment = null) {
    const P = global.SixLawsPalette;
    const colorMap = new Proxy({}, { get: (_, c) => { const x = P.get(c); return { bg: x.bg, bd: x.bd, name: P.label(c) }; } });
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const allKeys = new Set([
      ...Object.keys(state.highlights),
      ...Object.keys(state.notes),
      ...Object.keys(state.bookmarks),
      ...Object.keys(state.stickies),
      ...Object.keys(state.userIssues),
      ...Object.keys(state.attachments)
    ]);
    for (const l of state.customLinks) { allKeys.add(l.from); allKeys.add(l.to); }
    const attHTML = {};
    if (renderAttachment && global.SixLawsAttach) {
      for (const [k, list] of Object.entries(state.attachments)) {
        if (onlyLawId && !k.startsWith(onlyLawId + ':')) continue;
        for (const a of list) {
          try {
            const rec = await global.SixLawsAttach.get(a.id);
            if (rec) attHTML[a.id] = await renderAttachment(a, rec);
          } catch (_) {}
        }
      }
    }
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
            ${listFor('stickies', key).map((st) => { const c = P.get(st.color); return `<div class="sticky" style="background:${c.hex};border-color:${c.bd}">📌 ${esc(st.text).replace(/\n/g, '<br>')}</div>`; }).join('')}
            ${listFor('userIssues', key).length ? `<div class="issues"><strong>❓ 問題意識：</strong><ul>${listFor('userIssues', key).map((q) => `<li>${esc(q.text)}${q.answer ? `<div class="ans">${esc(q.answer)}</div>` : ''}</li>`).join('')}</ul></div>` : ''}
            ${listFor('attachments', key).map((a) => attHTML[a.id] ? `<figure class="att">${attHTML[a.id]}<figcaption>${esc(a.title || '')}</figcaption></figure>` : '').join('')}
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

    const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>六法釋義全書複習講義｜${esc(scopeLabel)}</title>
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
  .sticky{display:inline-block;margin:8px 8px 0 0;padding:8px 10px;border-left:4px solid;border-radius:3px;font-size:13.5px;max-width:320px;box-shadow:0 2px 4px rgba(0,0,0,.12);}
  .issues{margin-top:8px;font-size:14px;} .issues ul{margin:4px 0 0 18px;padding:0;} .ans{color:#555;font-size:13px;}
  .att{margin:10px 0 0;} .att img,.att svg{max-width:100%;border:1px solid #ddd4c3;border-radius:6px;background:#fff;} figcaption{font-size:12px;color:#777;}
  @media print{body{background:#fff;padding:0;} .no-print{display:none;}}
</style></head><body>
  <div class="no-print" style="margin-bottom:14px;text-align:right;"><button onclick="window.print()" style="padding:7px 14px;border-radius:6px;background:#1e3a5f;color:#fff;border:none;cursor:pointer;font-size:14px;">🖨 列印 / 儲存為 PDF</button></div>
  <h1>六法釋義全書複習講義（${esc(scopeLabel)}）</h1>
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
    // L5：公開託管（GitHub Pages）沒有本機同步伺服器，不探測 /api/info（免主控台 404）
    if (/\.github\.io$/.test(location.hostname)) return null;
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
        await importAttachments(remote.data);
      }
    }
    // 2. Push merged snapshot back to Mac
    const r2 = await fetch('./api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(await getFullSnapshot())
    });
    if (!r2.ok) throw new Error('寫入伺服器失敗');
    return state;
  }

  // ---- 我的收藏判決 / 站方待收 / 關鍵字 ----
  function addUserCase(artKey, item) {
    if (!state.userCases[artKey]) state.userCases[artKey] = [];
    const dup = state.userCases[artKey].find((x) => x.url && x.url === item.url && x.title === item.title);
    if (dup) return dup;
    const rec = { id: uid(), ...item, updatedAt: Date.now() };
    state.userCases[artKey].push(rec); persistNow(); return rec;
  }
  function removeUserCase(artKey, id) {
    state.userCases[artKey] = (state.userCases[artKey] || []).filter((x) => x.id !== id);
    if (!state.userCases[artKey].length) delete state.userCases[artKey];
    state.tombstones[id] = Date.now(); persistNow();
  }
  function addPendingCase(item) {
    const dup = state.pendingCases.find((x) => x.url && x.url === item.url && x.title === item.title);
    if (dup) return dup;
    const rec = { id: uid(), ...item, updatedAt: Date.now() };
    state.pendingCases.push(rec); persistNow(); return rec;
  }
  function removePendingCase(id) {
    state.pendingCases = state.pendingCases.filter((x) => x.id !== id);
    state.tombstones[id] = Date.now(); persistNow();
  }
  function setNoteKeywords(artKey, words) {
    const w = [...new Set((words || []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 12);
    if (!w.length) delete state.noteKeywords[artKey];
    else state.noteKeywords[artKey] = { words: w, updatedAt: Date.now() };
    persistNow(); return w;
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
    downloadFile,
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
    getDashCfg,
    setDashCfg,
    getLawStudyCount,
    getSnapshot,
    getFullSnapshot,
    importAttachments,
    mergeIncoming,
    isMastered,
    toggleMastered,
    masteredCount,
    listFor,
    addTo,
    updateIn,
    removeFrom,
    getRulingMark,
    setRulingMark,
    getExamMark,
    setExamMark,
    clearExamPicks,
    setUserTerm,
    uid,
    exportJSON,
    exportMarkdown,
    exportPrintableHTML,
    checkLocalServer,
    syncWithLocalServer,
    addUserCase, removeUserCase, addPendingCase, removePendingCase, setNoteKeywords, audioCount,
    persistNow,
    get idbOk() { return idbOk; }
  };
})(window);
