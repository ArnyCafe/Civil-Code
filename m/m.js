/* ==========================================================================
   考用（筆記）小六法（/m/）與勞動小六法（/ml/）：同一支程式、兩種目的（v228/m38 定版）
   - 小法典不是大法典縮小版：介面結構小，承載大／勞動六法的筆記、重點、畫線；
     核心是「個性化的法律＋考試用」。上方功能不精簡，精簡的是內容。
   - 小六法：先精簡再自己加。預設只放條文＋筆記重點畫線＋憲釋（釋字＋憲判），
     不預放比較法、立法理由、一般判決／函釋／裁決／大法庭；設定中可逐項加回。
     法典範圍：國考曾引用法規＋核心六法，設定可切換全部法規。
   - 勞動小六法：先全給再刪減。預先全放勞動法條（js/labor-laws.js 選擇）＋
     函釋、裁決、判解；使用者可隱藏整部法律（可還原）。
   - 兩模式共用同一份 U（localStorage「sixlaws_mobile_v1」，同源互通），
     並與大六法 U（IndexedDB SixLawsStudyDB／sixlaws_userdata_v1）的
     筆記、畫線、書籤雙向合併（較新者勝）。
   ========================================================================== */
(function () {
  'use strict';
  const BUILD = 'MV1';
  const LM_BUILD = 'lm1'; // 勞動小六法版號（2026-12-30 台北時間）
  const MODE = (window.__EDITION__ === 'labor-small' || /\/ml(\/|$)/.test(location.pathname)) ? 'labor' : 'small';
  const IS_LABOR = MODE === 'labor';
  const ED_NAME = IS_LABOR ? '勞動小六法' : '考用（筆記）小六法';
  const D = '../data/';
  const CORE = (window.SixLawsShared || {}).EINK_CORE || []; // 與大六法共用 js/core-laws.js，不另複製清單
  const LS = 'sixlaws_mobile_v1';
  const TYPE = { CJ: '憲判', C: '釋字', G: '大法庭', J: '判例' };
  const ORDER = { CJ: 0, G: 1, C: 2, J: 3 };

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const view = $('#view');

  // ---------------- 使用者資料 ----------------
  const U = Object.assign({ marks: {}, notes: {}, noteAt: {}, hist: [], ans: {}, wrong: {}, set: {}, highlights: {}, flags: {}, hidden: {}, customArts: {}, customNew: {}, photos: {}, lastRead: null, backup: {}, practice: {}, starOv: {}, pdfs: {}, audios: {}, hiddenLaws: {}, addedLaws: {}, inbox: [] }, (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (_) { return {}; } })());
  if (!U.highlights || typeof U.highlights !== 'object') U.highlights = {};
  for (const k of ['noteAt', 'flags', 'hidden', 'customArts', 'customNew', 'photos', 'backup', 'practice', 'starOv', 'pdfs', 'audios', 'hiddenLaws', 'addedLaws']) if (!U[k] || typeof U[k] !== 'object') U[k] = {};
  if (!Array.isArray(U.inbox)) U.inbox = [];
  U.set.syncSel = Object.assign({ notes: true, highlights: true, marks: true }, U.set.syncSel || {});
  U.set = Object.assign({ fs: 17, theme: 'light', ti: true, hideAb: true, all: false, lawSort: 'cat', photoOrig: false, font: 'sans', emph: false, showForeign: false, showReason: false, showJudgments: false }, U.set);
  // 螢光筆五色（v253 與大六法統一同一套意義，儲存色值不動）：橘＝例外、綠＝要件、粉＝爭點、黃＝重點、橘黃＝分類。
  // 原第六自訂色已移除選項；舊第六色畫線資料不刪、仍顯示（HL_EXTRA 只供舊色標籤與底色查表）。
  // 畫線資料與桌機版同格式：highlights{ "lawId:artId": [{id,start,end,text,color,note,updatedAt}] }，
  // start/end 為條文原文（a.c）字元位置，color 為桌機色票 id，日後可與桌機互通合併。
  U.set.hlCustom = Object.assign({ color: 'purple', label: '自訂' }, U.set.hlCustom || {});
  U.practice.cfg = Object.assign({ law: '', year: '', type: 'all', n: 10, timer: 'off' }, U.practice.cfg || {});
  // 色票共用大六法 js/palette.js（SixLawsPalette.COLORS）；小六法只在呈現層
  // 選五色，意義與大六法 palette 相同（橘例外／綠要件／粉爭點／黃重點／橘黃分類）。
  const PAL = (window.SixLawsPalette && window.SixLawsPalette.COLORS) || [];
  const palOf = (id) => PAL.find((c) => c.id === id) || { id, name: id, bg: '' };
  const HL_FIXED = [
    { ...palOf('orange'), name: '橘', label: '例外' },
    { ...palOf('green'), name: '綠', label: '要件' },
    { ...palOf('pink'), name: '粉', label: '爭點' },
    { ...palOf('yellow'), name: '黃', label: '重點' },
    { ...palOf('grassorange'), name: '橘黃', label: '分類' }
  ];
  const HL_EXTRA = ['red', 'purple', 'blue', 'cyan', 'lime', 'gray'].map((id) => ({ ...palOf(id) }));
  function hlColors() { return HL_FIXED.slice(); } // 五色定版：不再提供第六自訂色
  function hlLabel(colorId) {
    const c = HL_FIXED.find((x) => x.id === colorId);
    if (c) return c.label;
    // 舊第六色（或桌機其他色）畫線：標籤保留原自訂意義，資料與顯示不遺失
    if (U.set.hlCustom && U.set.hlCustom.color === colorId && U.set.hlCustom.label) return U.set.hlCustom.label;
    const e = HL_EXTRA.find((x) => x.id === colorId) || palOf(colorId);
    return e ? (e.name + '（舊色）') : colorId;
  }
  // 內容邊界：勞動小六法全放；小六法預設精簡，設定逐項加回
  const showForeign = () => !IS_LABOR && !!U.set.showForeign; // lm1：勞動小六法不放比較法晶片
  const showReason = () => IS_LABOR || !!U.set.showReason;
  const showJudgments = () => !IS_LABOR && !!U.set.showJudgments; // lm1：判解/大法庭/裁決不進條文晶片（🏛查詢全收）
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 200); }
  function saveNow() { clearTimeout(saveT); try { localStorage.setItem(LS, JSON.stringify(U)); } catch (_) { toast('儲存空間不足'); } if (typeof updateBackupBadge === 'function') updateBackupBadge(); scheduleDesktopSync(); }
  function applySet() {
    const h = document.documentElement;
    h.dataset.theme = U.set.theme;
    h.style.setProperty('--fs', U.set.fs + 'px');
    h.classList.toggle('no-ti', !U.set.ti);
    h.dataset.font = U.set.font || 'sans';
    h.classList.toggle('emph-on', !!U.set.emph);
    h.dataset.edition = MODE;
    const tc = IS_LABOR ? { light: '#14532d', dark: '#0c3524', sepia: '#14532d' }[U.set.theme]
      : { light: '#8f2a20', dark: '#3a1a14', sepia: '#6a4a24' }[U.set.theme];
    $('meta[name="theme-color"]').setAttribute('content', tc);
  }
  applySet();
  if (IS_LABOR) { document.title = '勞動小六法'; const t0 = $('#ttl'); if (t0) t0.textContent = '勞動小六法'; }

  // ---------------- 與大六法共用 U：筆記／畫線／書籤雙向合併 ----------------
  // 大六法主存 IndexedDB SixLawsStudyDB/kv/userData，localStorage sixlaws_userdata_v1
  // 只存設定小資料（v218）。同源可直接讀寫；合併規則與備份匯入相同（依 id／updatedAt 較新者勝）。
  // 刪除不靠 tombstone 跨版傳播：單邊刪除可能被另一邊舊資料合併回來（已知限制，見交接手冊）。
  let desktopSyncT = 0, desktopSyncing = false;
  function scheduleDesktopSync() { clearTimeout(desktopSyncT); desktopSyncT = setTimeout(() => syncDesktopU(), 2500); }
  function desktopIDB(mode, fn) {
    return new Promise((res) => {
      try {
        const r = indexedDB.open('SixLawsStudyDB', 1);
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
        r.onsuccess = () => {
          try {
            const tx = r.result.transaction('kv', mode);
            const q = fn(tx.objectStore('kv'));
            tx.oncomplete = () => res(q && 'result' in q ? q.result : true);
            tx.onerror = () => res(null);
          } catch (_) { res(null); }
        };
        r.onerror = () => res(null);
      } catch (_) { res(null); }
    });
  }
  async function syncDesktopU() {
    if (desktopSyncing) return; desktopSyncing = true;
    try {
      let desk = await desktopIDB('readonly', (st) => st.get('userData'));
      if (!desk || typeof desk !== 'object') {
        try { desk = JSON.parse(localStorage.getItem('sixlaws_userdata_v1')) || null; } catch (_) { desk = null; }
      }
      if (!desk || typeof desk !== 'object' || (!desk.highlights && !desk.notes)) return; // 大六法尚無資料，不建立
      desk.highlights = desk.highlights || {}; desk.notes = desk.notes || {}; desk.bookmarks = desk.bookmarks || {};
      let changed = false, deskChanged = false;
      const mergeHl = (dst, src) => {
        for (const [k, list] of Object.entries(src || {})) {
          const byId = new Map((dst[k] || []).map((x) => [x.id, x]));
          for (const h of list || []) { const ex = byId.get(h.id); if (!ex || (h.updatedAt || 0) > (ex.updatedAt || 0)) byId.set(h.id, h); }
          const merged = [...byId.values()].sort((x, y) => (x.start || 0) - (y.start || 0));
          if (JSON.stringify(merged) !== JSON.stringify(dst[k] || [])) { dst[k] = merged; if (!merged.length) delete dst[k]; }
        }
      };
      const beforeU = JSON.stringify([U.highlights, U.notes, U.marks]);
      const beforeD = JSON.stringify([desk.highlights, desk.notes, desk.bookmarks]);
      if (U.set.syncSel.highlights) { mergeHl(U.highlights, desk.highlights); mergeHl(desk.highlights, U.highlights); }
      for (const [k, v] of Object.entries(U.set.syncSel.notes ? desk.notes : {})) {
        const content = typeof v === 'string' ? v : v && v.content; if (!content) continue;
        const t = (v && v.updatedAt) || 0;
        if (!U.notes[k] || t > (U.noteAt[k] || 0)) { U.notes[k] = content; U.noteAt[k] = t || Date.now(); }
      }
      for (const [k, v] of Object.entries(U.set.syncSel.notes ? U.notes : {})) {
        const ex = desk.notes[k], t = U.noteAt[k] || 0;
        if (!ex || t > ((ex && ex.updatedAt) || 0)) desk.notes[k] = { ...(typeof ex === 'object' ? ex : {}), content: v, updatedAt: t || Date.now() };
      }
      for (const k of Object.keys(U.set.syncSel.marks ? desk.bookmarks : {})) if (!U.marks[k]) U.marks[k] = { t: (desk.bookmarks[k] || {}).updatedAt || Date.now() };
      for (const [k, v] of Object.entries(U.set.syncSel.marks ? U.marks : {})) if (!desk.bookmarks[k]) desk.bookmarks[k] = { updatedAt: v.t || Date.now() };
      changed = JSON.stringify([U.highlights, U.notes, U.marks]) !== beforeU;
      deskChanged = JSON.stringify([desk.highlights, desk.notes, desk.bookmarks]) !== beforeD;
      if (changed) { try { localStorage.setItem(LS, JSON.stringify(U)); } catch (_) {} if (curHash && curHash.startsWith('law/')) { view.dataset.law = ''; route(); } }
      if (deskChanged) { desk.updatedAt = Date.now(); await desktopIDB('readwrite', (st) => st.put(desk, 'userData')); }
    } catch (_) { /* 同步失敗不擋閱讀；備份匯出仍可手動同步 */ }
    desktopSyncing = false;
  }

  // ---------------- 資料載入 ----------------
  const cache = new Map();
  function getJSON(path) {
    if (cache.has(path)) return cache.get(path);
    const p = fetch(D + path).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
    return p;
  }
  const S = { catalog: [], lawMap: new Map(), set: [], cnt: new Map(), refs: {}, issues: null, grandBy: null, tax: null, updateDate: '' };

  async function boot() {
    view.innerHTML = '<div class="loading">載入中…</div>';
    try {
      const [idx, refs, tax] = await Promise.all([getJSON('index.json'), getJSON('exams/refs.json').catch(() => ({})), getJSON('taxonomy.json').catch(() => null)]);
      S.catalog = idx.laws || [];
      S.updateDate = idx.updateDate || '';
      S.catalog.forEach((l) => S.lawMap.set(l.id, l));
      S.refs = refs || {};
      S.tax = tax;
      Object.entries(S.refs).forEach(([k, v]) => { const id = k.split(':')[0]; S.cnt.set(id, (S.cnt.get(id) || 0) + (Array.isArray(v) ? v.length : 1)); });
      CORE.forEach((id) => { if (!S.cnt.has(id)) S.cnt.set(id, 0); });
      computeSet();
    } catch (e) {
      view.innerHTML = `<div class="empty">無法載入法規資料（${esc(e.message)}）。<br>請確認網路連線，或先在設定中下載離線資料。</div>`;
      return;
    }
    // 背景載入問題意識與大法庭（小檔）
    getJSON('issues.json').then((d) => { S.issues = d || {}; }).catch(() => { S.issues = {}; });
    getJSON('stars.json').then((d) => { S.stars = d || {}; if (curHash === 'more') showMore(); if (curHash.startsWith('law/') && view.dataset.law) { view.dataset.law = ''; route(); } }).catch(() => { S.stars = {}; });
    if (window.SixLawsUflb) SixLawsUflb.load().then(() => { S.uflbReady = true; if (curHash.startsWith('law/') && view.dataset.law) { view.dataset.law = ''; route(); } }).catch(() => {});
    getJSON('grand.json').then((g) => {
      const by = {};
      (g || []).forEach((r) => (r.arts || []).forEach((k) => { (by[k] = by[k] || []).push(r); }));
      S.grandBy = by;
    }).catch(() => { S.grandBy = {}; });
    if (window.SixLawsForeign) ['civil', 'labor_std', 'labor_union', 'coll_agree', 'labor_disp', 'labor_inc', 'gender_work'].forEach((lid) => SixLawsForeign.loadMap(lid).then(() => {
      S.fxReady = true;
      if (curHash.startsWith('law/') && view.dataset.law) { view.dataset.law = ''; route(); }
    }).catch(() => {}));
    fetch('../index.html', { cache: 'no-cache' }).then((r) => r.text()).then((h) => {
      const m = h.match(/app-build" content="([^"]+)"/);
      if (m) { S.desktopBuild = m[1]; if (curHash === 'more') showMore(); }
    }).catch(() => {});
    route();
    syncDesktopU(); // 承載大／勞動六法筆記、畫線、書籤（雙向合併）
    setTimeout(maybeBackupBanner, 600);
  }
  function laborIds() { const L = window.SixLawsLabor; return S.catalog.filter((l) => L && L.isLaborLaw(l)).map((l) => l.id); }
  function computeSet() {
    if (IS_LABOR) {
      // lm1（2026-12-30 定案）：勞動四法＋民法僱傭節錄起步，使用者自行加入其他勞動法規
      S.allLabor = laborIds();
      const base = ['labor_std', 'labor_union', 'coll_agree', 'labor_disp', 'civil'];
      const added = Object.keys(U.addedLaws || {}).filter((id) => S.lawMap.has(id) && !base.includes(id));
      S.set = [...base, ...added].filter((id) => S.lawMap.has(id) && !U.hiddenLaws[id]);
    } else {
      S.set = U.set.all ? S.catalog.map((l) => l.id) : Array.from(S.cnt.keys()).filter((id) => S.lawMap.has(id));
    }
    S.inSet = new Set(S.set);
    buildShorts();
  }
  function loadLaw(id) { return getJSON(`laws/${id}.json`); }

  // ---------------- 條號解析（跳條） ----------------
  let shorts = [];
  function buildShorts() {
    shorts = [];
    S.set.forEach((id) => {
      const l = S.lawMap.get(id);
      new Set([l.name, ...(l.shorts || [])]).forEach((s) => s && shorts.push([s, id]));
    });
    shorts.sort((a, b) => b[0].length - a[0].length);
  }
  const CN = { 〇: 0, 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  function cnNum(s) {
    if (/^\d+$/.test(s)) return +s;
    let n = 0, cur = 0;
    for (const ch of s) {
      if (ch in CN) cur = CN[ch];
      else if (ch === '十') { n += (cur || 1) * 10; cur = 0; }
      else if (ch === '百') { n += (cur || 1) * 100; cur = 0; }
      else if (ch === '千') { n += (cur || 1) * 1000; cur = 0; }
      else return NaN;
    }
    return n + cur;
  }
  /** "民184-1"、"刑法第271條"、"民訴277"、"184之1"（目前法規） → {lid, art} */
  function parseRef(q, curLaw) {
    let s = String(q || '').replace(/\s+/g, '').replace(/[（）()]/g, '');
    if (!s) return null;
    let lid = null;
    for (const [nm, id] of shorts) { if (s.startsWith(nm)) { lid = id; s = s.slice(nm.length); break; } }
    if (!lid) lid = curLaw;
    if (!lid) return null;
    const m = s.match(/^第?([0-9〇零一二兩三四五六七八九十百千]+)條?(?:[之\-－]([0-9〇零一二兩三四五六七八九十]+))?條?$/);
    if (!m) return s === '' ? { lid, art: null } : null;
    const a = cnNum(m[1]), b = m[2] ? cnNum(m[2]) : 0;
    if (!a) return null;
    return { lid, art: b ? `${a}-${b}` : String(a) };
  }
  function lawName(id) { const l = S.lawMap.get(id); return l ? l.name : id; }
  function shortName(id) { const l = S.lawMap.get(id); return l ? ((l.shorts || [])[0] || l.name) : id; }
  function artLabel(id, art) { return `${shortName(id)} §${String(art).replace('-', '之')}`; }

  // ---------------- 路由 ----------------
  const scrollMem = new Map();
  let curHash = '';
  let depth = 0, ignorePop = false;
  function go(h, replace) {
    if (sheetOpen) { hideSheet(); replace = true; depth++; } // 從面板導覽：取代面板那一筆歷史，避免競態
    if (('#' + h) === location.hash && !replace) { route(); return; }
    if (replace) history.replaceState(null, '', '#' + h); else { history.pushState(null, '', '#' + h); depth++; }
    route();
  }
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }
    if (sheetOpen) { hideSheet(); return; }
    depth = Math.max(0, depth - 1);
    route();
  });
  function route() {
    if (!S.catalog.length) return;
    if (curHash) scrollMem.set(curHash, window.scrollY);
    let h = decodeURIComponent(location.hash.slice(1));
    if (!h) { h = defaultHash(); history.replaceState(null, '', '#' + h); }
    curHash = h;
    const [tab, a, b, c] = h.split('/');
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === (tab === 'law' ? 'laws' : tab === 'paper' || tab === 'exam' || tab === 'practice' ? 'search' : tab === 'marks' ? 'review' : tab === 'more' ? 'home' : tab)));
    $('#btnBack').hidden = tab !== 'paper';
    if (sheetOpen) hideSheet();
    hideHlBar();
    if (tab !== 'law') view.dataset.law = '';
    if (tab !== 'practice' && typeof prTimer !== 'undefined' && prTimer) { clearInterval(prTimer); prTimer = null; }
    if (tab !== 'paper') { if (paperH) { view.removeEventListener('click', paperH); paperH = null; } if (swipeOff) swipeOff(); }
    if (tab === 'law') return showLaw(a, b, c);
    if (tab === 'search') return showSearch(a || '');
    if (tab === 'inbox') return showInbox();
    if (tab === 'exam') return IS_LABOR ? showHome() : showExamList(a || 'all');
    if (tab === 'practice') return IS_LABOR ? showHome() : (a === 'run' ? showPracticeRun() : showPractice());
    if (tab === 'paper') return showPaper(a, +b || 1);
    if (tab === 'marks') return showMarks(a || 'mark', b || '');
    if (tab === 'more') return showMore();
    if (tab === 'ir') return IS_LABOR ? showIr() : showSearch('');
    if (tab === 'home') return showHome();
    if (tab === 'review') return showMarks('hl', '');
    if (tab === 'laws') { const dh = defaultHash(); history.replaceState(null, '', '#' + dh); curHash = dh; const p = dh.split('/'); showLaw(p[1], p[2]); setTimeout(openLawPicker, 350); return; }
    return showLaw('civil', '1');
  }
  function defaultHash() {
    const last = (U.lastRead && U.lastRead.k) || U.hist[0] || '';
    const [lid, art] = last.split(':');
    if (lid && S.lawMap.has(lid) && (!IS_LABOR || S.inSet.has(lid))) return `law/${lid}${art ? '/' + art : ''}`;
    return IS_LABOR ? 'law/labor_std/1' : 'law/civil/1';
  }
  function setTitle(t) { $('#ttl').textContent = t; document.title = (t === '考用小六法' || t === '考用・全部法規' || t === '勞動小六法') ? ED_NAME : t + '｜' + ED_NAME; }
  function restoreScroll() { const y = scrollMem.get(curHash); window.scrollTo(0, y || 0); }

  // ---------------- 法典清單 ----------------
  function lawRow(id) {
    const l = S.lawMap.get(id);
    const n = S.cnt.get(id) || 0;
    return `<button class="row" data-go="law/${id}"><div class="main"><div class="nm">${esc(l.name)}${n >= 30 ? '<span class="pill hot">常考</span>' : ''}</div><div class="sub">${esc((l.shorts || []).slice(0, 2).join('・'))}${l.modifiedDate ? '　' + fmtDate(l.modifiedDate) : ''}</div></div><span class="cnt">${n ? '📝' + n : ''}</span><span class="chev">›</span></button>`;
  }
  function fmtDate(d) { d = String(d); return d.length === 8 ? `${+d.slice(0, 4) - 1911}.${d.slice(4, 6)}.${d.slice(6)}` : d; }

  // ---------------- 續讀首頁／備份狀態（v141） ----------------
  function fmtTime(ts) {
    if (!ts) return '尚無';
    const d = new Date(ts), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  // 備份狀態：以本機實際匯出時間為準；未備份筆數＝上次匯出/匯入（取較新者為同步點）
  // 之後新增或修改的筆記＋畫線。匯入舊備份不倒退匯出時間。
  function backupState() {
    const ex = (U.backup && U.backup.exportedAt) || 0;
    const im = (U.backup && U.backup.importedAt) || 0;
    const base = Math.max(ex, im);
    let n = 0;
    const after = (t) => { if ((t || 0) > base) n++; };
    Object.keys(U.notes).forEach((k) => after(U.noteAt[k]));
    Object.values(U.highlights).forEach((v) => v.forEach((h) => after(h.updatedAt)));
    Object.values(U.flags).forEach((v) => after(v.updatedAt));
    Object.values(U.hidden).forEach((v) => after(v.t));
    Object.values(U.marks).forEach((v) => after(v.t));
    Object.values(U.customArts).forEach((v) => after(v.updatedAt));
    Object.values(U.customNew).forEach((v) => v.forEach((x) => after(x.updatedAt)));
    Object.values(U.photos).forEach((v) => v.forEach((x) => after(x.updatedAt)));
    Object.values(U.starOv || {}).forEach((v) => after(v.updatedAt));
    Object.values(U.pdfs || {}).forEach((v) => v.forEach((x) => after(x.updatedAt)));
    if ((U.practice && U.practice.updatedAt || 0) > base) n++;
    return { exportedAt: ex, importedAt: im, unbacked: n };
  }
  // 未備份提醒（m25）：開啟時若有未備份變更顯示橫幅（可「今日不再提醒」），
  // 續讀分頁加紅點；不假裝即時雲端同步，備份仍靠分享/匯出檔案。
  function updateBackupBadge() {
    const b = document.querySelector('.tabs [data-tab="home"]');
    if (!b) return;
    let dot = b.querySelector('.tab-dot');
    const n = backupState().unbacked;
    if (n > 0 && !dot) { dot = document.createElement('i'); dot.className = 'tab-dot'; b.appendChild(dot); }
    if (dot) { dot.hidden = n === 0; dot.title = `未備份 ${n} 筆`; }
  }
  function maybeBackupBanner() {
    const st = backupState();
    updateBackupBadge();
    if (!st.unbacked) return;
    const today = new Date().toDateString();
    if (U.backup.snoozeDate === today) return;
    if (document.querySelector('.backup-banner')) return;
    const el = document.createElement('div');
    el.className = 'backup-banner';
    el.innerHTML = `<span>⚠️ 有 ${st.unbacked} 筆變更尚未備份（上次備份 ${fmtTime(st.exportedAt)}）。本機資料不會自動雲端同步。</span>
      <button id="bbShare">一鍵備份</button><button id="bbSnooze">今日不再提醒</button>`;
    view.prepend(el);
    el.querySelector('#bbShare').onclick = () => shareBackup().then(() => el.remove()).catch((e) => toast('備份失敗：' + e.message));
    el.querySelector('#bbSnooze').onclick = () => { U.backup.snoozeDate = today; saveNow(); el.remove(); };
  }
  function backupStatusText() {
    const s = backupState();
    return `上次備份（匯出）：${fmtTime(s.exportedAt)}${s.importedAt ? `・上次匯入：${fmtTime(s.importedAt)}` : ''}・未備份 ${s.unbacked} 筆（筆記・畫線・標記・自訂・照片等）`;
  }
  function recentItems(limit) {
    const items = [];
    Object.entries(U.highlights).forEach(([k, v]) => v.forEach((h) => items.push({ k, t: h.updatedAt || 0, kind: 'hl', h })));
    Object.entries(U.notes).forEach(([k, v]) => items.push({ k, t: U.noteAt[k] || 0, kind: 'note', text: v }));
    return items.sort((a, b) => b.t - a.t).slice(0, limit);
  }
  function homeHTML() {
    const last = (U.lastRead && U.lastRead.k) || U.hist[0] || '';
    const [llid, lart] = last.split(':');
    const impN = Object.values(U.flags).filter((f) => f.imp).length;
    const weakN = Object.values(U.flags).filter((f) => f.weak).length;
    const hlN = Object.values(U.highlights).reduce((n, v) => n + v.length, 0);
    const bs = backupState();
    let html = '<div class="sec-h">續讀與複習</div><div class="list">';
    html += (llid && S.lawMap.has(llid))
      ? `<button class="row" data-go="law/${llid}/${lart}"><div class="main"><div class="nm">▶ 續讀 ${esc(artLabel(llid, lart))}</div><div class="sub">${esc(lawName(llid))}${U.lastRead && U.lastRead.t ? '・' + fmtTime(U.lastRead.t) : ''}</div></div><span class="chev">›</span></button>`
      : '<div class="row"><div class="main"><div class="nm">▶ 續讀</div><div class="sub">尚無閱讀紀錄，點下方法規開始</div></div></div>';
    html += '</div>' + (IS_LABOR ? '' : '<div class="hint">一一一一：平日筆記做在法典；最後一個月讀懂法典並檢查筆記無疑問，最後一天第三次，最後一小時看條文結構第四次。疑問與我的標題在複習頁逐條清掉，重點回歸大六法。</div>') + '<div class="home-grid">'
      + `<button class="home-card" data-go="marks/imp"><span class="home-num">${impN}</span><span>★ 重要</span></button>`
      + `<button class="home-card" data-go="marks/weak"><span class="home-num">${weakN}</span><span>不熟</span></button>`
      + `<button class="home-card" data-go="marks/hl"><span class="home-num">${hlN}</span><span>🖍 五色複習</span></button>`
      + `<button class="home-card" data-go="more"><span class="home-num">${bs.unbacked}</span><span>未備份筆數</span></button>`
      + '</div>';
    html += `<div class="hint" style="padding-top:2px">${esc(backupStatusText())}</div>`;
    const rec = recentItems(3);
    if (rec.length) {
      html += '<div class="sec-h">最近畫線／筆記</div><div class="list">' + rec.map((it) => {
        const [lid, art] = it.k.split(':');
        if (!S.lawMap.has(lid)) return '';
        if (it.kind === 'hl') {
          const meta = hlColors().find((c) => c.id === it.h.color) || {};
          return `<button class="row" data-go="law/${lid}/${art}/hl:${esc(it.h.id)}"><div class="main"><div class="nm">${esc(artLabel(lid, art))} <span class="hl-chip" style="background:${meta.bg || ''}">${esc(hlLabel(it.h.color))}</span></div><div class="sub">${esc(it.h.text)}</div></div><span class="chev">›</span></button>`;
        }
        return `<button class="row" data-go="law/${lid}/${art}"><div class="main"><div class="nm">${esc(artLabel(lid, art))} <span class="hl-chip">✎ 筆記</span></div><div class="sub">${esc(it.text)}</div></div><span class="chev">›</span></button>`;
      }).join('') + '</div>';
    }
    return html;
  }
  function showHome() {
    setTitle('考用小六法');
    view.innerHTML = homeHTML() + '<div class="sec-h">更多</div><div class="list">'
      + '<button class="row" id="homeRecite"><div class="main"><div class="nm">🧠 背誦模式</div><div class="sub">隱藏定義／要件／效果／日期數字，點開對照</div></div><span class="chev">›</span></button>'
      + (IS_LABOR ? `<button class="row" data-go="inbox"><div class="main"><div class="nm">📥 待歸位${U.inbox.length ? '（' + U.inbox.length + '）' : ''}</div><div class="sub">先記下拍照／想法，之後再掛法條</div></div><span class="chev">›</span></button>` : '')
      + '<button class="row" data-go="marks/hidden"><div class="main"><div class="nm">隱藏條文清單</div></div><span class="chev">›</span></button>'
      + '<a class="row" href="../guide/" style="text-decoration:none;color:inherit"><div class="main"><div class="nm">❓ 功能說明</div><div class="sub">小六法與勞動小六法・筆記・考題・背誦</div></div><span class="chev">›</span></a>'
      + '<button class="row" data-go="more"><div class="main"><div class="nm">⚙︎ 設定與備份</div></div><span class="chev">›</span></button></div>';
    const hr = $('#homeRecite');
    if (hr) hr.onclick = () => { const cfg = reciteCfg(); cfg.on = true; saveNow(); go(defaultHash()); };
    restoreScroll();
  }
  function lawListHTML() {
    const sort = U.set.lawSort;
    let html = '';
    html += `<div class="seg"><button data-sort="cat" class="${sort === 'cat' ? 'on' : ''}">依分類</button>${IS_LABOR ? '' : `<button data-sort="hot" class="${sort === 'hot' ? 'on' : ''}">依考題數</button>`}<button data-sort="core" class="${sort === 'core' ? 'on' : ''}">核心六法</button></div>`;
    const recent = U.hist.slice(0, 3);
    if (recent.length && sort === 'cat') {
      html += `<div class="sec-h">最近閱讀</div><div class="list">${recent.map((k) => { const [lid, art] = k.split(':'); return S.lawMap.has(lid) && (!IS_LABOR || S.inSet.has(lid)) ? `<button class="row" data-go="law/${lid}/${art}"><div class="main"><div class="nm">${esc(artLabel(lid, art))}</div></div><span class="chev">›</span></button>` : ''; }).join('')}</div>`;
    }
    if (sort === 'hot') {
      const ids = S.set.slice().sort((a, b) => (S.cnt.get(b) || 0) - (S.cnt.get(a) || 0));
      html += `<div class="sec-h">依國家考試引用次數排序</div><div class="list">${ids.map(lawRow).join('')}</div>`;
    } else if (sort === 'core') {
      html += `<div class="sec-h">核心六法</div><div class="list">${CORE.filter((id) => S.inSet.has(id)).map(lawRow).join('')}</div>`;
    } else {
      const used = new Set();
      const flat = (node, out) => { (node.c || []).forEach((x) => (typeof x === 'string' ? out.push(x) : flat(x, out))); return out; };
      (S.tax && S.tax.tree || []).forEach((top) => {
        const ids = flat(top, []).filter((id) => S.inSet.has(id) && !used.has(id));
        ids.forEach((id) => used.add(id));
        if (ids.length) html += `<div class="sec-h">${esc(top.n.replace(/\u3000/g, ' '))}（${ids.length}）</div><div class="list">${ids.map(lawRow).join('')}</div>`;
      });
      const rest = S.set.filter((id) => !used.has(id));
      if (rest.length) html += `<div class="sec-h">其他（${rest.length}）</div><div class="list">${rest.map(lawRow).join('')}</div>`;
    }
    if (IS_LABOR) {
      const hiddenIds = (S.allLabor || []).filter((id) => U.hiddenLaws[id]);
      html += `<div class="hint">勞動小六法 lm1：勞動四法＋民法僱傭節錄 §482–489 起步，共 ${S.set.length} 部${hiddenIds.length ? `，已隱藏 ${hiddenIds.length} 部` : ''}・資料更新 ${esc(S.updateDate)}<br>需要其他勞動法規，在下方加入；筆記拍照同步回勞動六法與大六法。</div>`;
      const notAdded = (S.allLabor || []).filter((id) => !S.inSet.has(id) && !U.hiddenLaws[id]);
      if (notAdded.length) html += `<div class="sec-h">加入其他勞動法規（${notAdded.length}）</div><div class="list">${notAdded.slice(0, 60).map((id) => `<div class="row"><div class="main"><div class="nm">${esc(lawName(id))}</div></div><button class="pill" style="font-size:14px;padding:6px 14px" data-add-law="${esc(id)}">加入</button></div>`).join('')}</div>`;
      if (hiddenIds.length) html += `<div class="sec-h">已隱藏的法規（可還原）</div><div class="list">${hiddenIds.map((id) => `<div class="row"><div class="main"><div class="nm">${esc(lawName(id))}</div></div><button class="pill" style="font-size:14px;padding:6px 14px" data-unhide-law="${esc(id)}">還原顯示</button></div>`).join('')}</div>`;
    } else {
      html += `<div class="hint">共 ${S.set.length} 部${U.set.all ? '' : '（國家考試曾引用之法規＋核心六法）'}・資料更新 ${esc(S.updateDate)}<br>小六法先精簡再自己加：預設只放條文、筆記重點畫線與憲釋；比較法、立法理由、一般判決可在設定加回。</div>`;
    }
    return html;
  }
  function showInbox() {
    setTitle('待歸位');
    const items = (U.inbox || []).slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    view.innerHTML = '<div class="sec-h">📥 待歸位（先記下，後掛法條）</div>'
      + '<div class="pad"><textarea class="note" id="inboxText" placeholder="想到什麼先寫下…"></textarea>'
      + '<button class="btn" id="inboxAdd" style="width:100%;margin-top:8px">先記下</button>'
      + '<label class="btn sec" style="display:block;text-align:center;margin-top:8px">📷 拍照先記下<input type="file" accept="image/*" capture="environment" id="inboxPhoto" hidden></label></div>'
      + (items.length ? '<div class="list">' + items.map((x)=>`<div class="row"><div class="main"><div class="nm">${esc(x.text||'📷 照片')}</div><div class="sub">${fmtTime(x.updatedAt)}</div></div><button class="pill" data-inbox-go="${esc(x.id)}">歸位</button><button class="pill" data-inbox-del="${esc(x.id)}">刪除</button></div>`).join('') + '</div>' : '<div class="empty">尚無待歸位。讀書段落、板書、想法先記下，不必先想放哪條。</div>');
    const add=(text,photoId)=>{ U.inbox.push({id:'ib'+Date.now()+Math.random().toString(36).slice(2,7),text:text||'',photoId:photoId||'',updatedAt:Date.now()}); saveNow(); showInbox(); toast('已先記下，待歸位'); };
    $('#inboxAdd').onclick=()=>{ const t=$('#inboxText').value.trim(); if(t) add(t); };
    $('#inboxPhoto').onchange=async(e)=>{ const f=e.target.files[0]; if(!f) return; const id='ph'+Date.now(); const url=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(f);}); await photoPut(id,url); add('📷 '+(f.name||'照片'),id); };
    view.querySelectorAll('[data-inbox-del]').forEach(b=>b.onclick=()=>{ U.inbox=U.inbox.filter(x=>x.id!==b.dataset.inboxDel); saveNow(); showInbox(); });
    view.querySelectorAll('[data-inbox-go]').forEach(b=>b.onclick=()=>{
      const x=U.inbox.find(y=>y.id===b.dataset.inboxGo); if(!x) return;
      const ref=prompt('歸位到哪條？例：勞基法59、工會法35'); if(!ref) return;
      const r=parseRef(ref,'labor_std'); if(!r||!r.art){ toast('看不懂條號，請寫如 勞基法59'); return; }
      const k=artKey(r.lid,r.art);
      if(x.text && !x.photoId){ U.notes[k]=((U.notes[k]||'')+(U.notes[k]?'\n':'')+x.text); U.noteAt[k]=Date.now(); }
      if(x.photoId){ (U.photos[k]=U.photos[k]||[]).push({id:x.photoId,updatedAt:Date.now()}); }
      U.inbox=U.inbox.filter(y=>y.id!==x.id); saveNow(); toast('已歸位到 '+artLabel(r.lid,r.art)); go('law/'+r.lid+'/'+r.art);
    });
    restoreScroll();
  }
  function showLaws() { openLawPicker(); }

  // ---------------- 法規條文 ----------------
  let curLaw = null; // {id, data}
  function artKey(lid, art) { return `${lid}:${art}`; }
  function artSortKey(id) { const m = String(id).match(/^(\d+)(?:-(\d+))?/); return m ? (+m[1]) + ((+m[2] || 0) / 100) : 1e9; }
  // 本條畫線（驗證位置：原文已改版時以 text 唯一出現處重新定位，找不到或多處出現就不畫，避免畫錯位置）
  function hlRanges(lid, a) {
    const c = a.c || '';
    const list = (lid && U.highlights[artKey(lid, a.id)]) || [];
    const out = [];
    for (const h of list) {
      let s = h.start, e = h.end;
      if (c.slice(s, e) !== h.text) {
        const i = h.text ? c.indexOf(h.text) : -1;
        if (i < 0 || c.indexOf(h.text, i + 1) >= 0) continue;
        s = i; e = i + h.text.length;
      }
      if (e > s) out.push({ ...h, _s: s, _e: e });
    }
    return out;
  }
  function renderContent(a, lid) {
    const c = a.c || '';
    const refs = (a.r || []).filter((r) => r[1] > r[0]);
    const hls = hlRanges(lid, a);
    let cursor = 0;
    return c.split('\n').map((pText) => {
      const pStart = cursor, pEnd = pStart + pText.length;
      cursor = pEnd + 1; // '\n'
      const pts = new Set([pStart, pEnd]);
      const pRefs = refs.filter((r) => r[1] > pStart && r[0] < pEnd)
        .map((r) => [Math.max(pStart, r[0]), Math.min(pEnd, r[1]), r[2], r[3]]);
      pRefs.forEach((r) => { pts.add(r[0]); pts.add(r[1]); });
      const pHls = hls.filter((h) => h._e > pStart && h._s < pEnd)
        .map((h) => ({ ...h, _s: Math.max(pStart, h._s), _e: Math.min(pEnd, h._e) }));
      pHls.forEach((h) => { pts.add(h._s); pts.add(h._e); });
      const sorted = [...pts].sort((x, y) => x - y);
      let seg = '';
      for (let i = 0; i < sorted.length - 1; i++) {
        const s = sorted[i], e = sorted[i + 1];
        if (s >= e) continue;
        let chunk = esc(c.slice(s, e));
        const ref = pRefs.find((r) => r[0] <= s && r[1] >= e);
        if (ref) chunk = `<a class="xr" data-xr="${esc(ref[2])}:${esc(ref[3])}">${chunk}</a>`;
        let hl = null;
        for (const h of pHls) if (h._s <= s && h._e >= e && (!hl || (h.updatedAt || 0) >= (hl.updatedAt || 0))) hl = h;
        if (hl) chunk = `<mark class="hl hl-${esc(hl.color)}" data-hl-id="${esc(hl.id)}" title="${esc(hlLabel(hl.color))}">${chunk}</mark>`;
        seg += chunk;
      }
      return `<p>${seg}</p>`;
    }).join('');
  }
  // ---------------- 背誦模式（m30） ----------------
  // 隱藏法條重要文字：定義/要件/法律效果/日期數字四類可各自開關；
  // 顯示模式：全部顯示（可強調日期/法律效果）／只顯示重要（其餘淡化）／隱藏（遮罩點開對照，
  // 可打字作答）。與考題練習共用不熟清單（條文下「不熟」標記）與錯題本入口。
  const RECITE_CATS = [
    ['def', '定義', null],
    ['req', '要件', /(故意或(?:重大)?過失|故意|過失|善意|惡意|明知|應知|書面|登記|交付|通知|催告|同意|授權|代理|占有|所有權|請求權|抗辯權|形成權|消滅時效|除斥期間|善良管理人之注意|與處理自己事務為同一之注意|公序良俗|誠實及信用方法|權利濫用|正當防衛|緊急避難)/g],
    ['eff', '法律效果', /(負(?:連帶)?(?:損害)?賠償責任|不得對抗善意第三人|無過失(?:責任)?|推定(?:為)?|視為|準用之?|不在此限|無效|得撤銷之?|不生效力|效力未定|連帶負責|連帶給付|當然消滅|終止勞動契約|不經預告終止契約|得請求|應負|不得|禁止|處[^，。]{0,12}罰鍰|有期徒刑|拘役)/g],
    ['num', '日期數字', /([一二三四五六七八九十百千萬\d]+(?:年|個月|月|日|小時|週|星期|歲|倍|元|人|次)|(?:百分之|萬分之)[一二三四五六七八九十百\d]+|[二三四五六七八九十]分之[一二三四五六七八九]|第[一二三四五六七八九十百\d]+[條項款目])/g]
  ];
  const reciteRevealed = new Set();
  function reciteCfg() {
    U.set.recite = Object.assign(
      { on: false, mode: 'mask', cats: { def: true, req: true, eff: true, num: true }, emphDate: true, emphEff: true, typing: false },
      U.set.recite || {});
    U.set.recite.cats = Object.assign({ def: true, req: true, eff: true, num: true }, U.set.recite.cats || {});
    return U.set.recite;
  }
  function reciteRanges(c) {
    const cfg = reciteCfg();
    const out = [];
    for (const [cat, , re] of RECITE_CATS) {
      if (!cfg.cats[cat]) continue;
      if (cat === 'def') {
        const dre = /(?:所稱|本法所稱|本條所稱)([^，。、]{2,14}?)(?:，?指|，?謂)|稱([^，。、]{2,14}?)者/g;
        let m;
        while ((m = dre.exec(c)) !== null) {
          const word = m[1] || m[2];
          const s = m.index + m[0].indexOf(word);
          out.push({ s, e: s + word.length, cat });
        }
        continue;
      }
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(c)) !== null) out.push({ s: m.index, e: m.index + m[0].length, cat });
    }
    out.sort((a, b) => a.s - b.s || b.e - a.e);
    const merged = [];
    for (const r of out) {
      if (merged.length && r.s < merged[merged.length - 1].e) continue;
      merged.push(r);
    }
    return merged;
  }
  function renderRecite(a, lid) {
    const cfg = reciteCfg();
    const c = a.c || '';
    const ranges = reciteRanges(c);
    let cursor = 0, seq = 0;
    return c.split('\n').map((pText) => {
      const pStart = cursor, pEnd = pStart + pText.length;
      cursor = pEnd + 1;
      let pos = pStart, seg = '';
      const plain = (s, e) => {
        if (e <= s) return '';
        const t = esc(c.slice(s, e));
        return cfg.mode === 'key' ? `<span class="rc-dim">${t}</span>` : t;
      };
      for (const r of ranges) {
        if (r.e <= pStart || r.s >= pEnd) continue;
        const s = Math.max(pStart, r.s), e = Math.min(pEnd, r.e);
        seg += plain(pos, s);
        const ans = c.slice(s, e);
        const bid = `${lid}:${a.id}:${seq++}`;
        if (cfg.mode === 'mask' && !reciteRevealed.has(bid)) {
          if (cfg.typing)
            seg += `<span class="rc-type"><input type="text" class="rc-input" data-rc-bid="${esc(bid)}" data-rc-ans="${esc(ans)}" placeholder="${ans.length}字" autocomplete="off" aria-label="背誦填空（${r.cat}）"><button data-rc-reveal="${esc(bid)}" aria-label="看答案">👁</button></span>`;
          else
            seg += `<button class="rc-blank rc-${r.cat}" data-rc-reveal="${esc(bid)}" title="點開對照">${'＿'.repeat(Math.min(8, Math.max(2, ans.length)))}</button>`;
        } else {
          const emph = (r.cat === 'num' && cfg.emphDate) || (r.cat === 'eff' && cfg.emphEff) || cfg.mode === 'key';
          seg += cfg.mode === 'mask'
            ? `<button class="rc-blank rc-${r.cat} revealed" data-rc-reveal="${esc(bid)}" title="點按重新遮罩">${esc(ans)}</button>`
            : `<mark class="rc-key rc-${r.cat}${emph ? ' rc-emph' : ''}">${esc(ans)}</mark>`;
        }
        pos = e;
      }
      seg += plain(pos, pEnd);
      return `<p>${seg}</p>`;
    }).join('');
  }
  function reciteBarHTML() {
    const cfg = reciteCfg();
    if (!cfg.on) return '';
    const chip = (on, attr, label) => `<button data-rc="${attr}" class="${on ? 'on' : ''}">${label}</button>`;
    return `<div class="recite-bar" id="reciteBar">
      <div class="rc-row"><b>🧠 背誦</b>
        ${[['all', '全部顯示'], ['key', '只顯示重要'], ['mask', '隱藏']].map(([v, t]) => chip(cfg.mode === v, 'mode:' + v, t)).join('')}
        <button data-rc="off">關閉</button></div>
      <div class="rc-row"><span>隱藏類別</span>${RECITE_CATS.map(([k, t]) => chip(cfg.cats[k], 'cat:' + k, t)).join('')}</div>
      <div class="rc-row"><span>強調</span>${chip(cfg.emphDate, 'emphDate', '日期數字')}${chip(cfg.emphEff, 'emphEff', '法律效果')}
        ${chip(cfg.typing, 'typing', '打字作答')}
        <button data-rc="revealAll">全部揭曉</button><button data-rc="maskAll">重新遮罩</button>
        <button data-go="marks/weak">不熟清單</button>${IS_LABOR ? '<button data-go="exam/wrong">錯題本</button>' : ''}</div>
      <div class="rc-hint">${cfg.mode === 'mask' ? (cfg.typing ? '在空格打字作答，Enter 核對；👁 看答案。' : '先腦中答，再點空格對照；答不出的條文點下方「不熟」收進清單。') : cfg.mode === 'key' ? '重要文字保留、其餘淡化，適合快速掃讀要件與效果。' : '全部顯示，日期與法律效果可強調標示。'}</div>
    </div>`;
  }
  function reciteRerender() {
    const y = window.scrollY;
    view.dataset.law = '';
    route();
    requestAnimationFrame(() => window.scrollTo(0, y));
  }
  function bindReciteBar() {
    const bar = $('#reciteBar');
    if (!bar) return;
    bar.onclick = (e) => {
      const b = e.target.closest('[data-rc]');
      if (!b) return;
      const cfg = reciteCfg();
      const [kind, val] = b.dataset.rc.split(':');
      if (kind === 'off') cfg.on = false;
      else if (kind === 'mode') cfg.mode = val;
      else if (kind === 'cat') cfg.cats[val] = !cfg.cats[val];
      else if (kind === 'emphDate') cfg.emphDate = !cfg.emphDate;
      else if (kind === 'emphEff') cfg.emphEff = !cfg.emphEff;
      else if (kind === 'typing') cfg.typing = !cfg.typing;
      else if (kind === 'revealAll') {
        view.querySelectorAll('[data-rc-reveal]').forEach((x) => reciteRevealed.add(x.dataset.rcReveal));
        view.querySelectorAll('.rc-input').forEach((x) => reciteRevealed.add(x.dataset.rcBid));
      } else if (kind === 'maskAll') reciteRevealed.clear();
      saveNow();
      reciteRerender();
    };
  }

  function artBtns(lid, a) {
    const k = artKey(lid, a.id);
    const b = [];
    // 內容邊界（定版）：小六法預設只留憲釋；一般判解／大法庭／函釋／裁決／比較法
    // 不預放，設定加回後才出現。勞動小六法全放。
    if (a.rc) b.push(showJudgments() ? `<button data-act="rul">⚖️ 判解 ${a.rc}</button>` : `<button data-act="rul">📜 憲釋</button>`);
    const g = S.grandBy && S.grandBy[k];
    if (showJudgments() && g && g.length) b.push(`<button data-act="grand">🏛 大法庭 ${g.length}</button>`);
    const iss = S.issues && S.issues[k];
    if (iss && iss.length) b.push(`<button data-act="iss">💡 問題 ${iss.length}</button>`);
    const ex = S.refs[k];
    const uc = window.SixLawsUflb ? SixLawsUflb.countFor(k) : 0;
    if (showJudgments() && uc) b.push(`<button data-act="uf">⚖ 裁決 ${uc}</button>`);
    if (IS_LABOR || showJudgments()) b.push(`<button data-act="interp">🏛 函釋</button>`);
    // lm1 不用考題：條文不放考題晶片
    const fx = window.SixLawsForeign && S.fxReady ? SixLawsForeign.countFor(lid, a.id) : 0;
    if (showForeign() && fx) b.push(`<button data-act="fx">🌐 比較 ${fx}</button>`);
    b.push(`<button data-act="note">✎ 筆記${(U.photos[k] || []).length ? ' 📷' + U.photos[k].length : ''}${(U.pdfs[k] || []).length ? ' 📄' + U.pdfs[k].length : ''}${(U.audios[k] || []).length ? ' 🎙' + U.audios[k].length : ''}</button>`);
    const fl = U.flags[k] || {};
    b.push(`<button data-act="imp" class="${fl.imp ? 'on' : ''}">★ 重要</button>`);
    b.push(`<button data-act="weak" class="${fl.weak ? 'on' : ''}">不熟</button>`);
    if (!IS_LABOR && window.SixLawsMy) {
      const qq = SixLawsMy.qFor(k);
      b.push(`<button data-act="qnote" class="${qq && !qq.done ? 'on' : ''}">❓ 疑問${qq && !qq.done ? '・未解決' : qq ? '・已解決' : ''}</button>`);
      const tt = SixLawsMy.titlesFor(k);
      b.push(`<button data-act="mytitle" class="${tt.length ? 'on' : ''}">🧭 我的標題${tt.length ? ' ' + tt.length : ''}</button>`);
    }
    b.push(`<button data-act="custom">✎ 新法${U.customArts[k] ? '・對照' : ''}</button>`);
    if (showReason() && (S.lawMap.get(lid) || {}).hasHistory) b.push(`<button data-act="hist">沿革・理由</button>`);
    b.push(U.hidden[k] ? `<button data-act="unhide">還原顯示</button>` : `<button data-act="hide">隱藏</button>`);
    return b.join('');
  }
  // 星級：AI 依站內訊號評級（data/stars.json，方法見設定頁）；使用者覆寫 U.starOv 優先，
  // n=0 表示不顯示。點星可改，隨備份 mobile 欄位帶出、匯入逐條較新者勝。
  function aiStars(lid, art) { return (S.stars && S.stars[lid] && S.stars[lid][art]) || 0; }
  function effStars(lid, art) {
    const ov = U.starOv[artKey(lid, art)];
    return ov ? ov.n : aiStars(lid, art);
  }
  function starsHTML(lid, art) {
    const n = effStars(lid, art), ai = aiStars(lid, art);
    const ov = U.starOv[artKey(lid, art)];
    const label = ov ? `自訂星級 ${n}（AI ${ai || '未評級'}），點按修改` : ai ? `AI 星級 ${ai}，點按自訂` : '未評級，點按自訂星級';
    return `<button class="stars${ov ? ' stars-ov' : ''}" data-act="star" title="${label}" aria-label="${label}">${n ? '★'.repeat(n) + `<span class="stars-off">${'★'.repeat(3 - n)}</span>` : '<span class="stars-off">☆</span>'}</button>`;
  }
  function openStarEdit(lid, a, el) {
    const k = artKey(lid, a.id), ai = aiStars(lid, a.id), ov = U.starOv[k];
    openSheet(`★ ${artLabel(lid, a.id)} 星級`, `<div class="pad">
      <div class="hint" style="padding:0 0 8px">AI 星級：${ai ? '★'.repeat(ai) : '未評級'}（依考題／判解／問題意識／裁決／函釋掛載訊號，方法見設定頁）。自訂後以自訂為準。</div>
      <div class="seg" style="padding:0">${[0, 1, 2, 3].map((n) => `<button data-star-n="${n}" class="${ov && ov.n === n ? 'on' : ''}">${n ? '★'.repeat(n) : '不顯示'}</button>`).join('')}</div>
      ${ov ? '<button class="btn sec" id="starReset" style="margin:12px 0 0;width:100%">回復 AI 星級</button>' : ''}
      </div>`);
    $('#sheetBody').onclick = (e) => {
      const b = e.target.closest('[data-star-n]');
      if (b) {
        U.starOv[k] = { n: +b.dataset.starN, updatedAt: Date.now() };
        saveNow(); closeSheet();
        if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); }
        toast(+b.dataset.starN ? `已自訂為 ${'★'.repeat(+b.dataset.starN)}` : '已設定不顯示星級');
        return;
      }
      if (e.target.id === 'starReset') {
        delete U.starOv[k]; saveNow(); closeSheet();
        if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); }
        toast('已回復 AI 星級');
      }
    };
  }
  function artHTML(lid, a, q) {
    const k = artKey(lid, a.id);
    let content = reciteCfg().on && !q ? renderRecite(a, lid) : renderContent(a, lid);
    if (q) content = markText(content, q);
    const note = U.notes[k];
    const fl = U.flags[k] || {};
    const cu = U.customArts[k];
    const photos = U.photos[k] || [];
    return `<article class="art${a.d ? ' del' : ''}${U.hidden[k] ? ' is-hidden' : ''}" id="a-${esc(a.id)}" data-art="${esc(a.id)}">
      <div class="ah"><span class="ano">${esc(a.no)}</span>${starsHTML(lid, a.id)}<span class="ati">${esc(a.ti && a.ti !== a.c ? a.ti : '')}</span>${fl.imp ? '<span class="pill flag-imp">重要</span>' : ''}${fl.weak ? '<span class="pill flag-weak">不熟</span>' : ''}${!IS_LABOR && window.SixLawsMy && SixLawsMy.qFor(k) && !SixLawsMy.qFor(k).done ? '<span class="pill">❓ 疑問</span>' : ''}${U.hidden[k] ? '<span class="pill">已隱藏</span>' : ''}<button class="amark${U.marks[k] ? ' on' : ''}" data-act="mark" aria-label="書籤">${U.marks[k] ? '★' : '☆'}</button></div>
      <div class="ac">${content}</div>
      ${cu ? `<div class="acustom"><div class="acustom-h">✎ 新法（自訂）${cu.reason ? '・附修法理由' : ''}</div><div class="acustom-c">${esc(cu.text)}</div></div>` : ''}
      ${note ? `<div class="anote">${esc(note)}</div>` : ''}
      ${!IS_LABOR && window.SixLawsMy && SixLawsMy.qFor(k) ? `<div class="anote">❓ 疑問${SixLawsMy.qFor(k).done ? '（已解決）' : ''}：${esc(SixLawsMy.qFor(k).text || '')}</div>` : ''}
      ${!IS_LABOR && window.SixLawsMy && SixLawsMy.titlesFor(k).length ? `<div class="anote">🧭 ${SixLawsMy.titlesFor(k).map((t) => `<button class="pill" data-go="marks/titles">${esc(t)}</button>`).join(' ')}</div>` : ''}
      ${photos.length ? `<div class="aphotos">${photos.map((ph) => `<img data-photo="${esc(ph.id)}" alt="筆記照片">`).join('')}</div>` : ''}
      <div class="ab">${a.d ? '' : artBtns(lid, a)}</div>
    </article>`;
  }
  function customNewHTML(lid, cn) {
    const k = artKey(lid, cn.id);
    const fl = U.flags[k] || {};
    const photos = U.photos[k] || [];
    return `<article class="art custom-new" id="a-${esc(cn.id)}" data-art="${esc(cn.id)}" data-custom-new="1">
      <div class="ah"><span class="ano">${esc(cn.no || ('第 ' + cn.id.replace('-', '之') + ' 條'))}</span><span class="pill flag-new">自訂新法</span><span class="ati">${esc(cn.ti || '')}</span>${fl.imp ? '<span class="pill flag-imp">重要</span>' : ''}${fl.weak ? '<span class="pill flag-weak">不熟</span>' : ''}</div>
      <div class="ac">${reciteCfg().on ? renderRecite({ id: cn.id, c: cn.text }, lid) : renderContent({ id: cn.id, c: cn.text }, lid)}</div>
      ${cn.reason ? `<div class="acustom"><div class="acustom-h">修法理由（自訂）</div><div class="acustom-c">${esc(cn.reason)}</div></div>` : ''}
      ${U.notes[k] ? `<div class="anote">${esc(U.notes[k])}</div>` : ''}
      ${photos.length ? `<div class="aphotos">${photos.map((ph) => `<img data-photo="${esc(ph.id)}" alt="筆記照片">`).join('')}</div>` : ''}
      <div class="ab"><button data-act="note">✎ 筆記</button><button data-act="imp" class="${fl.imp ? 'on' : ''}">★ 重要</button><button data-act="weak" class="${fl.weak ? 'on' : ''}">不熟</button><button data-act="custom">✎ 編輯・對照</button></div>
    </article>`;
  }
  function markText(html, q) {
    const terms = q.split(/\s+/).filter(Boolean).map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!terms.length) return html;
    const re = new RegExp(`(${terms.join('|')})`, 'g');
    return html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, txt) => tag || txt.replace(re, '<mark>$1</mark>'));
  }

  async function showLaw(lid, art, q) {
    if (!S.lawMap.has(lid)) { go('laws', true); return; }
    setTitle(art ? artLabel(lid, art) : lawName(lid));
    if (!curLaw || curLaw.id !== lid || view.dataset.law !== lid) {
      view.innerHTML = '<div class="loading">載入條文…</div>';
      try { if (!curLaw || curLaw.id !== lid) curLaw = { id: lid, data: await loadLaw(lid) }; } catch (e) { view.innerHTML = `<div class="empty">無法載入（${esc(e.message)}）。離線時只能閱讀已下載的法規。</div>`; return; }
      // 等待問題意識／大法庭載入，才能顯示按鈕
      if (!S.issues || !S.grandBy) await Promise.race([new Promise((r) => setTimeout(r, 1500)), (async () => { while (!S.issues || !S.grandBy) await new Promise((r) => setTimeout(r, 60)); })()]);
      const d = curLaw.data, l = S.lawMap.get(lid);
      const items = d.items || [];
      const hiddenN = Object.keys(U.hidden).filter((k) => k.startsWith(lid + ':')).length;
      let html = `<div class="lawhead"><b>${esc(d.name)}</b>　${d.modifiedDate ? '修正 ' + fmtDate(d.modifiedDate) : ''}・${l.activeCount || ''} 條${IS_LABOR && lid === 'civil' ? '・僱傭節錄 §482–489' : ''}${hiddenN ? `・已隱藏 ${hiddenN} 條（書籤頁可還原）` : ''} <button class="pill" id="btnCustomNew" style="font-size:13px;padding:3px 10px">＋ 自訂新條文</button>${IS_LABOR ? '' : ` <button class="pill" id="btnRecite" style="font-size:13px;padding:3px 10px">🧠 背誦${reciteCfg().on ? '中' : ''}</button>`}${IS_LABOR ? ` <button class="pill" id="btnHideLaw" style="font-size:13px;padding:3px 10px">${U.hiddenLaws[lid] ? '還原整部顯示' : '隱藏整部'}</button>` : ''}</div>` + reciteBarHTML();
      const parts = [];
      const news = (U.customNew[lid] || []).slice().sort((x, y) => artSortKey(x.id) - artSortKey(y.id));
      let ni = 0;
      const pushNewsBefore = (key) => { while (ni < news.length && artSortKey(news[ni].id) < key) parts.push(customNewHTML(lid, news[ni++])); };
      items.forEach((it, i) => {
        if (IS_LABOR && lid === 'civil' && it.t === 'A' && !(+String(it.id).split('-')[0] >= 482 && +String(it.id).split('-')[0] <= 489)) return; // 民法僱傭節錄
        if (IS_LABOR && lid === 'civil' && it.t === 'C') return;
        if (it.t === 'C') { const lv = Math.min(3, Math.round((it.i || 0) / 3)); parts.push(`<div class="chap l${lv}" id="c-${i}">${esc(it.x)}</div>`); }
        else if (it.t === 'A') {
          pushNewsBefore(artSortKey(it.id));
          if (U.hidden[artKey(lid, it.id)] && art !== it.id) return; // 隱藏條文不顯示（直接跳該條時顯示，可還原）
          parts.push(artHTML(lid, it));
        }
      });
      pushNewsBefore(Infinity);
      view.innerHTML = html + parts.join('') + '<div class="hint">— 本法完 —</div>';
      view.dataset.law = lid;
      hydratePhotos(view);
      const bn = $('#btnCustomNew'); if (bn) bn.onclick = () => openCustomNew(lid, null);
      const br = $('#btnRecite'); if (br) br.onclick = () => { const cfg = reciteCfg(); cfg.on = !cfg.on; saveNow(); reciteRerender(); toast(cfg.on ? '🧠 背誦模式：先答再點開對照' : '已關閉背誦模式'); };
      const bh = $('#btnHideLaw'); if (bh) bh.onclick = () => {
        if (U.hiddenLaws[lid]) { delete U.hiddenLaws[lid]; saveNow(); computeSet(); view.dataset.law = ''; route(); toast('已還原顯示整部法規'); }
        else if (confirm(`隱藏整部「${lawName(lid)}」？只從勞動小六法清單刪減，筆記、畫線不刪，選法清單下方可還原。`)) {
          U.hiddenLaws[lid] = { t: Date.now() }; saveNow(); computeSet(); go('law/labor_std/1', true); setTimeout(openLawPicker, 350); toast('已隱藏整部法規（選法清單可還原）');
        }
      };
      bindReciteBar();
      addArtBar();
      trackCurrentArt(lid);
    }
    if (art) {
      const el = document.getElementById('a-' + art);
      if (el) {
        if (q && !q.startsWith('hl:')) { const a = findArt(lid, art); if (a) el.outerHTML = artHTML(lid, a, q); }
        const el2 = document.getElementById('a-' + art);
        if (!el2) return;
        requestAnimationFrame(() => {
          const mk = q && q.startsWith('hl:') ? el2.querySelector(`mark.hl[data-hl-id="${CSS.escape(q.slice(3))}"]`) : null;
          (mk || el2).scrollIntoView({ block: mk ? 'center' : 'start' });
          el2.classList.remove('flash'); void el2.offsetWidth; el2.classList.add('flash');
        });
        pushHist(artKey(lid, art));
      } else { toast(`${lawName(lid)}沒有第 ${art.replace('-', '之')} 條`); restoreScroll(); }
    } else restoreScroll();
  }
  function addArtBar() {
    const arts = [...view.querySelectorAll('.art')];
    if (arts.length < 8) return;
    const bar = document.createElement('div');
    bar.className = 'artbar';
    bar.innerHTML = `<span class="artbar-lbl">${esc(arts[0].dataset.art)}</span><input type="range" min="0" max="${arts.length - 1}" step="1" value="0" aria-label="快速拉到條號"><span class="artbar-lbl">${esc(arts[arts.length - 1].dataset.art)}</span>`;
    view.appendChild(bar);
    const range = bar.querySelector('input'), lbls = bar.querySelectorAll('.artbar-lbl');
    range.addEventListener('input', () => {
      const el = arts[+range.value];
      lbls[0].textContent = el.dataset.art;
      el.scrollIntoView({ block: 'start' });
    });
  }
  let artObs = null;
  function trackCurrentArt(lid) {
    if (artObs) artObs.disconnect();
    if (!('IntersectionObserver' in window)) return;
    let cur = '';
    artObs = new IntersectionObserver((es) => {
      for (const e of es) {
        if (e.isIntersecting && e.boundingClientRect.top < innerHeight * 0.45) {
          const art = e.target.dataset.art;
          if (art && art !== cur) { cur = art; $('#ttl').textContent = artLabel(lid, art); pushHist(artKey(lid, art)); }
        }
      }
    }, { rootMargin: '-8% 0px -55% 0px' });
    view.querySelectorAll('.art[data-art]').forEach((el) => artObs.observe(el));
  }
  function findArt(lid, art, data) {
    const d = data || (curLaw && curLaw.id === lid ? curLaw.data : null);
    return d ? (d.items || []).find((x) => x.t === 'A' && x.id === art) : null;
  }
  function pushHist(k) { U.hist = [k, ...U.hist.filter((x) => x !== k)].slice(0, 50); U.lastRead = { k, t: Date.now() }; save(); }

  // ---------------- 選法視窗（m12：按法規名開啟，可語音挑法） ----------------
  const BRAND3 = IS_LABOR ? '<span class="brand3"><span class="bs">勞動</span><span class="bm">筆記</span><span class="bs">小六法</span></span>' : '<span class="brand3"><span class="bs">考用</span><span class="bm">筆記</span><span class="bs">小六法</span></span>';
  function openLawPicker() {
    const srOk = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    openSheet('選法規', `<div class="pick-search"><input id="pickIn" type="search" placeholder="搜尋法規，或輸入「民法184」" autocomplete="off" enterkeyhint="search"><button id="btnVoice" class="voice-btn" aria-label="語音挑法律" title="用說的挑法律">🎙</button></div>
      <div class="hint pick-hint" id="pickHint">${srOk ? '點 🎙 說「民法一百八十四條」「工會法三十五」即可跳轉。' : '此瀏覽器不支援語音辨識，請用文字搜尋（iPhone Safari 需允許麥克風）。'}</div>
      ${curLaw ? '<div class="seg"><button id="btnPickToc">☰ 本法目錄・跳條</button></div>' : ''}
      <div id="pickList">${lawListHTML()}</div>`);
    $('#sheet').classList.add('picker');
    $('#sheetTitle').innerHTML = BRAND3 + ' <span class="pick-ttl">選法規</span>';
    bindPickList();
    const inp = $('#pickIn');
    inp.oninput = () => filterPick(inp.value.trim());
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const r = parseRef(inp.value.trim(), curLaw && curLaw.id); if (r) { go(`law/${r.lid}${r.art ? '/' + r.art : ''}`); } } };
    const bt = $('#btnPickToc'); if (bt) bt.onclick = () => openToc();
    $('#btnVoice').onclick = startVoicePick;
  }
  function bindPickList() {
    const pl = $('#pickList'); if (!pl) return;
    pl.onclick = (e) => {
      const ad = e.target.closest('[data-add-law]');
      if (ad) { U.addedLaws[ad.dataset.addLaw] = { t: Date.now() }; saveNow(); computeSet(); pl.innerHTML = lawListHTML(); toast('已加入勞動小六法'); return; }
      const uh = e.target.closest('[data-unhide-law]');
      if (uh) { delete U.hiddenLaws[uh.dataset.unhideLaw]; saveNow(); computeSet(); pl.innerHTML = lawListHTML(); toast('已還原顯示該法規'); return; }
      const sort = e.target.closest('[data-sort]');
      if (sort) { U.set.lawSort = sort.dataset.sort; save(); pl.innerHTML = lawListHTML(); const q = $('#pickIn'); if (q && q.value.trim()) filterPick(q.value.trim()); return; }
      const g = e.target.closest('[data-go]');
      if (g) { go(g.dataset.go); }
    };
  }
  function filterPick(q) {
    const pl = $('#pickList'); if (!pl) return;
    if (!q) { pl.innerHTML = lawListHTML(); return; }
    const r = parseRef(q, curLaw && curLaw.id);
    let h = '';
    if (r) h += `<div class="list"><button class="row" data-go="law/${r.lid}${r.art ? '/' + r.art : ''}"><div class="main"><div class="nm">→ ${esc(lawName(r.lid))}${r.art ? ' 第 ' + esc(r.art.replace('-', '之')) + ' 條' : ''}</div></div><span class="chev">›</span></button></div>`;
    const hits = S.set.filter((id) => { const l = S.lawMap.get(id); return l.name.includes(q) || (l.shorts || []).some((x) => x.includes(q)); });
    h += hits.length ? `<div class="sec-h">法規（${hits.length}）</div><div class="list">${hits.map(lawRow).join('')}</div>` : '<div class="empty">找不到符合的法規</div>';
    pl.innerHTML = h;
  }
  // 語音挑法：容錯同音字與口語前綴，比對法規簡稱＋條號
  const VOICE_FIX = [['明法', '民法'], ['冥法', '民法'], ['型法', '刑法'], ['行法', '刑法'], ['公會法', '工會法'], ['勞機法', '勞基法'], ['勞動基準法', '勞基法'], ['現法', '憲法'], ['憲訴法', '憲法訴訟法'], ['民訴法', '民事訴訟法'], ['刑訴法', '刑事訴訟法'], ['勞爭法', '勞資爭議處理法'], ['團協法', '團體協約法'], ['職安法', '職業安全衛生法'], ['性平法', '性別平等工作法'], ['就服法', '就業服務法'], ['勞保條例', '勞工保險條例'], ['勞退條例', '勞工退休金條例']];
  function voiceParse(text) {
    let s = String(text || '').replace(/[\s，。、！？,.!?「」『』]/g, '');
    s = s.replace(/^(請|幫我|我要|我想|打開|開啟|跳到|去|看|查)+/, '');
    for (const [a, b] of VOICE_FIX) s = s.split(a).join(b);
    const r = parseRef(s, curLaw && curLaw.id);
    if (r) return r;
    // 法規名在句中、條號在後（如「看工會法第三十五條」已去前綴；「工會法的三十五條」）
    for (const [nm, id] of shorts) {
      const i = s.indexOf(nm);
      if (i >= 0) { const rest = s.slice(i + nm.length).replace(/^的/, ''); const rr = parseRef(nm + rest, id); if (rr) return rr; return { lid: id, art: null }; }
    }
    return null;
  }
  function handleVoiceText(text) {
    const r = voiceParse(text);
    if (r && S.lawMap.has(r.lid)) { go(`law/${r.lid}${r.art ? '/' + r.art : ''}`); toast(`🎙 ${lawName(r.lid)}${r.art ? ' §' + r.art.replace('-', '之') : ''}`); return r; }
    const inp = $('#pickIn'), hint = $('#pickHint');
    if (inp) { inp.value = text || ''; filterPick(String(text || '').trim()); }
    if (hint) hint.textContent = `聽到「${text}」，找不到對應法規，請再說一次或用文字搜尋。`;
    toast('語音未辨識出法規');
    return null;
  }
  function startVoicePick() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const hint = $('#pickHint');
    if (!SR) { if (hint) hint.textContent = '此瀏覽器不支援語音辨識，請用文字搜尋。'; toast('不支援語音辨識'); return; }
    const rec = new SR();
    rec.lang = 'zh-TW'; rec.interimResults = false; rec.maxAlternatives = 3;
    if (hint) hint.textContent = '🎙 聆聽中，請說法規名與條號…';
    rec.onresult = (e) => {
      const alts = [...e.results[0]].map((x) => x.transcript);
      for (const t of alts) { if (voiceParse(t)) { handleVoiceText(t); return; } }
      handleVoiceText(alts[0] || '');
    };
    rec.onerror = (e) => { if (hint) hint.textContent = e.error === 'not-allowed' ? '麥克風未授權：請在瀏覽器設定允許麥克風，或用文字搜尋。' : '語音辨識失敗（' + e.error + '），請再試或用文字搜尋。'; };
    try { rec.start(); } catch (_) { if (hint) hint.textContent = '語音辨識無法啟動，請用文字搜尋。'; }
  }
  window.SixLawsMobile = { openLawPicker, voiceParse, handleVoiceText };

  // 捲動時收起上下列，法條最大空間；上滑或停頓再現
  (() => {
    let lastY = 0, idleT = 0;
    window.addEventListener('scroll', () => {
      const y = window.scrollY, dy = y - lastY; lastY = y;
      clearTimeout(idleT);
      idleT = setTimeout(() => document.body.classList.remove('chrome-hidden'), 1400);
      if (sheetOpen || noteMode) { document.body.classList.remove('chrome-hidden'); return; }
      if (y < 60 || dy < -6) document.body.classList.remove('chrome-hidden');
      else if (dy > 8 && y > 140) document.body.classList.add('chrome-hidden');
    }, { passive: true });
  })();

  // 條文內的操作
  view.addEventListener('click', (e) => {
    const rc = e.target.closest('[data-rc-reveal]');
    if (rc && curLaw) {
      const bid = rc.dataset.rcReveal;
      reciteRevealed.has(bid) ? reciteRevealed.delete(bid) : reciteRevealed.add(bid);
      const artEl = rc.closest('[data-art]');
      if (artEl) rerenderArt(curLaw.id, artEl.dataset.art);
      return;
    }
    const g = e.target.closest('[data-go]');
    if (g) { go(g.dataset.go); return; }
    const sort = e.target.closest('[data-sort]');
    if (sort) { U.set.lawSort = sort.dataset.sort; save(); const pl = $('#pickList'); if (pl) { pl.innerHTML = lawListHTML(); bindPickList(); } return; }
    const xr = e.target.closest('[data-xr]');
    if (xr) { const [l, t] = xr.dataset.xr.split(':'); previewArt(l, t); return; }
    const mk = e.target.closest('mark.hl[data-hl-id]');
    if (mk && curLaw && window.getSelection().isCollapsed) {
      const artEl0 = mk.closest('[data-art]');
      if (artEl0) { openHlEdit(curLaw.id, artEl0.dataset.art, mk.dataset.hlId); return; }
    }
    const act = e.target.closest('[data-act]');
    const artEl = e.target.closest('[data-art]');
    if (act && artEl && curLaw) {
      const lid = curLaw.id, art = artEl.dataset.art;
      let a = findArt(lid, art);
      if (!a && artEl.dataset.customNew) { const cn = (U.customNew[lid] || []).find((x) => x.id === art); if (cn) a = { id: cn.id, no: cn.no, ti: cn.ti, c: cn.text }; }
      if (a) artAction(act.dataset.act, lid, a, artEl);
    }
  });

  view.addEventListener('keydown', (e) => {
    const inp = e.target.closest && e.target.closest('.rc-input');
    if (!inp || e.key !== 'Enter') return;
    const ok = inp.value.trim() === inp.dataset.rcAns;
    inp.classList.toggle('rc-ok', ok);
    inp.classList.toggle('rc-ng', !ok);
    toast(ok ? '✅ 答對' : '❌ 再想想，或點 👁 看答案');
    if (ok) setTimeout(() => { reciteRevealed.add(inp.dataset.rcBid); const artEl = inp.closest('[data-art]'); if (artEl && curLaw) rerenderArt(curLaw.id, artEl.dataset.art); }, 600);
  });
  function openQNote(lid, a, el) {
    const k = artKey(lid, a.id), q = (window.SixLawsMy && SixLawsMy.qFor(k)) || {};
    openSheet(`❓ ${artLabel(lid, a.id)} 疑問專屬筆記`, `<div class="pad">
      <div class="hint" style="padding:0 0 8px">疑問與一般筆記分開；考前在書籤頁「❓ 疑問」篩出，逐條清掉。</div>
      <textarea class="note" id="qTa" placeholder="這條哪裡不懂？">${esc(q.text || '')}</textarea>
      <label style="display:block;margin:8px 0"><input type="checkbox" id="qDone" ${q.done ? 'checked' : ''}> 已解決</label>
      <button class="btn" id="qSave">儲存疑問</button>${q.text ? '<button class="btn sec" id="qDel">刪除疑問</button>' : ''}</div>`);
    $('#qSave').onclick = () => { SixLawsMy.setQ(k, $('#qTa').value.trim(), $('#qDone').checked); closeSheet(); if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); } toast('疑問已儲存'); };
    const del = $('#qDel'); if (del) del.onclick = () => { SixLawsMy.setQ(k, '', false); closeSheet(); if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); } toast('疑問已刪除'); };
  }
  function openMyTitle(lid, a, el) {
    const k = artKey(lid, a.id);
    const cur = window.SixLawsMy ? SixLawsMy.titlesFor(k) : [];
    const all = window.SixLawsMy ? Object.keys(SixLawsMy.allTitles()) : [];
    openSheet(`🧭 ${artLabel(lid, a.id)} 我的標題`, `<div class="pad">
      <div class="hint" style="padding:0 0 8px">另外開一個標題，連結本條到集中筆記分頁（書籤頁「🧭 我的標題」）；標題慢慢形成中心思想與關鍵字，關鍵字回大六法速查。${all.length ? '已有標題：' + esc(all.join('、')) : ''}</div>
      <input id="mtNames" style="width:100%;padding:10px" value="${esc(cur.join('、'))}" placeholder="標題，逗號分隔，例：附隨義務、競業禁止">
      <input id="mtKw" style="width:100%;padding:10px;margin-top:8px" placeholder="關鍵字（選填，空格分隔）">
      <button class="btn" id="mtSave" style="margin-top:10px">存標題並連結本條</button>
      <button class="btn sec" data-go="marks/titles" style="margin-top:8px">開啟集中筆記分頁</button></div>`);
    $('#mtSave').onclick = () => { SixLawsMy.setTitles(k, $('#mtNames').value.split(/[、,，]/), $('#mtKw').value.trim()); closeSheet(); if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); } toast('標題已連結本條'); };
  }
  function artAction(act, lid, a, el) {
    const k = artKey(lid, a.id);
    if (act === 'mark') {
      if (U.marks[k]) delete U.marks[k];
      else U.marks[k] = { t: Date.now(), no: a.no, ti: a.ti || '', c: (a.c || '').slice(0, 80) };
      save();
      const b = el.querySelector('.amark');
      b.classList.toggle('on', !!U.marks[k]); b.textContent = U.marks[k] ? '★' : '☆';
      toast(U.marks[k] ? '已加入書籤' : '已移除書籤');
    } else if (act === 'rul') openRulings(lid, a);
    else if (act === 'grand') openGrand(lid, a);
    else if (act === 'iss') openIssues(lid, a);
    else if (act === 'exam') openArtExams(lid, a);
    else if (act === 'note') openNote(lid, a, el);
    else if (act === 'qnote') openQNote(lid, a, el);
    else if (act === 'mytitle') openMyTitle(lid, a, el);
    else if (act === 'uf') openUflb(lid, a);
    else if (act === 'imp' || act === 'weak') {
      const fl = U.flags[k] = U.flags[k] || {};
      fl[act] = !fl[act]; fl.updatedAt = Date.now();
      if (!fl.imp && !fl.weak) delete U.flags[k];
      saveNow();
      if (el && el.isConnected) { el.outerHTML = el.dataset.customNew ? customNewHTML(lid, (U.customNew[lid] || []).find((x) => x.id === a.id)) : artHTML(lid, a); hydratePhotos(view); }
      toast(fl[act] ? (act === 'imp' ? '已標記重要' : '已標記不熟') : '已取消標記');
    } else if (act === 'hide') {
      if (!U.notes[k] && !(U.photos[k] || []).length && !confirm('建議先寫筆記再隱藏此條。仍要隱藏嗎？（書籤頁可還原）')) return;
      U.hidden[k] = { t: Date.now() };
      saveNow();
      if (el && el.isConnected) el.remove();
      toast('已隱藏此條（書籤頁「隱藏」可還原）');
    } else if (act === 'unhide') {
      delete U.hidden[k]; saveNow();
      if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); }
      toast('已還原顯示');
    } else if (act === 'custom') {
      if (el && el.dataset.customNew) openCustomNew(lid, (U.customNew[lid] || []).find((x) => x.id === a.id));
      else openCustom(lid, a, el);
    } else if (act === 'hist') openHistory(lid, a);
    else if (act === 'star') openStarEdit(lid, a, el);
    else if (act === 'fx') openForeign(lid, a);
    else if (act === 'interp') openInterp(lid, a);
  }

  // ---------------- 筆記照片（IndexedDB 存壓縮後 dataURL） ----------------
  function photoDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('sixlaws-m-photos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function photoPut(id, dataUrl) {
    const db = await photoDB();
    return new Promise((res, rej) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').put(dataUrl, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  }
  async function photoGet(id) {
    try {
      const db = await photoDB();
      return await new Promise((res) => { const q = db.transaction('photos').objectStore('photos').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
    } catch (_) { return null; }
  }
  async function photoDel(id) {
    try {
      const db = await photoDB();
      await new Promise((res) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').delete(id); tx.oncomplete = res; tx.onerror = res; });
    } catch (_) {}
  }
  function hydratePhotos(root) {
    (root || document).querySelectorAll('img[data-photo]:not([src])').forEach(async (img) => {
      const d = await photoGet(img.dataset.photo);
      if (d) img.src = d; else img.alt = '照片遺失';
    });
  }
  function compressImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const max = 1280, scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
        cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        res(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('圖片讀取失敗')); };
      img.src = url;
    });
  }
  function readAsDataUrl(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('圖片讀取失敗'));
      r.readAsDataURL(file);
    });
  }
  // 照片原圖選項（m29）：orig=true 存原檔（不縮圖，備份檔與本機空間大增）；
  // 預設壓縮至長邊 1280px JPEG。舊備份無 orig/bytes 欄位視為壓縮圖，相容匯入。
  async function addPhotos(k, files, orig) {
    let n = 0;
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      const dataUrl = orig ? await readAsDataUrl(f) : await compressImage(f);
      const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await photoPut(id, dataUrl);
      (U.photos[k] = U.photos[k] || []).push({ id, updatedAt: Date.now(), orig: !!orig, bytes: f.size });
      n++;
    }
    if (n) saveNow();
    return n;
  }
  function fmtBytes(n) {
    if (!n) return '';
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  // PDF 附帶（m33）：單檔上限 5MB，存 IndexedDB（與照片同庫），備份以 base64 帶出並註明體積。
  const PDF_MAX = 5 * 1024 * 1024;
  function pdfTotalBytes() {
    return Object.values(U.pdfs).reduce((n, v) => n + v.reduce((m, x) => m + (x.bytes || 0), 0), 0);
  }
  async function addPdfs(k, files) {
    let n = 0;
    for (const f of files) {
      if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast(`「${f.name}」不是 PDF，已略過`); continue; }
      if (f.size > PDF_MAX) { toast(`「${f.name}」${fmtBytes(f.size)} 超過單檔上限 5 MB，請先壓縮 PDF 再附上`); continue; }
      const dataUrl = await readAsDataUrl(f);
      const id = 'pdf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await photoPut(id, dataUrl);
      (U.pdfs[k] = U.pdfs[k] || []).push({ id, name: f.name, bytes: f.size, updatedAt: Date.now() });
      n++;
    }
    if (n) {
      saveNow();
      const total = pdfTotalBytes();
      if (total > 20 * 1024 * 1024) toast(`已附上 PDF；PDF 總量已達 ${fmtBytes(total)}，備份檔將同步變大`);
    }
    return n;
  }
  async function openPdf(ph) {
    const d = await photoGet(ph.id);
    if (!d) { toast('PDF 檔案遺失（可能未隨備份匯入）'); return; }
    let url = d;
    try {
      const bin = atob(d.split(',')[1]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    } catch (_) {}
    openSheet(`📄 ${ph.name}`, `<div class="pad">
      <iframe src="${esc(url)}" title="${esc(ph.name)}" style="width:100%;height:68dvh;border:1px solid var(--line);border-radius:10px;background:#fff"></iframe>
      <div class="hint" style="padding:8px 0 0">${fmtBytes(ph.bytes)}・離線儲存於本機。<a href="${esc(url)}" target="_blank" rel="noopener">在新分頁開啟</a>（頁內無法顯示時用此連結）</div>
      </div>`);
    $('#sheetBody').onclick = null;
  }
  // ---------------- 問題意識／筆記錄音（MediaRecorder，存 IndexedDB 與照片同庫） ----------------
  let recState = null; // {mr, chunks, stream, k, t0}
  function hydrateAudios(root) {
    (root || document).querySelectorAll('audio[data-audio]:not([src])').forEach(async (el) => {
      const d = await photoGet(el.dataset.audio);
      if (d) el.src = d; else el.replaceWith(document.createTextNode('錄音遺失'));
    });
  }
  async function toggleRecord(k, btn, titleInp, done) {
    if (recState) { try { recState.mr.stop(); } catch (_) {} return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('此瀏覽器不支援錄音（需 https 並允許麥克風）'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (_) { toast('麥克風未授權，請在瀏覽器設定允許後再錄'); return; }
    const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recState = { mr, chunks: [], stream, k, t0: Date.now() };
    mr.ondataavailable = (e) => { if (e.data && e.data.size) recState.chunks.push(e.data); };
    mr.onstop = async () => {
      const st = recState; recState = null;
      st.stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(st.chunks, { type: mr.mimeType || 'audio/webm' });
      if (!blob.size) { toast('沒有錄到聲音'); if (done) done(); return; }
      const dataUrl = await readAsDataUrl(blob);
      const id = 'au' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await photoPut(id, dataUrl);
      (U.audios[st.k] = U.audios[st.k] || []).push({
        id, title: (titleInp && titleInp.value.trim()) || '問題意識想法',
        bytes: blob.size, mime: blob.type, dur: Math.round((Date.now() - st.t0) / 1000), updatedAt: Date.now()
      });
      saveNow(); toast('已存錄音');
      if (done) done();
    };
    mr.start();
    if (btn) { btn.textContent = '⏹ 停止並儲存'; btn.classList.add('rec-on'); }
    toast('🎙 錄音中，再按一次停止');
  }
  // ---------------- 螢光筆重點（選字畫線） ----------------
  let pendingSel = null; // {lid, art, start, end, text}
  let noteMode = false; // 選字筆記模式：預設閱讀模式，選字不跳工具列
  let editingHl = null;  // {lid, art, id}
  const hlBar = () => $('#hlBar');
  function hideHlBar() { const b = hlBar(); if (b) b.hidden = true; pendingSel = null; editingHl = null; }
  function showHlBar(edit) {
    const b = hlBar(); if (!b) return;
    const cur = edit ? ((U.highlights[artKey(edit.lid, edit.art)] || []).find((h) => h.id === edit.id) || {}).color : null;
    b.innerHTML = `<span class="hlbar-t">🖍</span>` + hlColors().map((c) =>
      `<button data-hl-color="${c.id}" class="${c.id === cur ? 'on' : ''}" aria-label="${esc(c.name)}色：${esc(c.label)}"><i style="background:${c.bg}"></i>${esc(c.label)}</button>`).join('') +
      (edit ? '<button data-hl-del="1" class="hlbar-del">取消畫線</button>' : '') +
      '<button data-hl-close="1" class="hlbar-x" aria-label="關閉">✕</button>';
    b.hidden = false;
  }
  function rerenderArt(lid, art) {
    const el = document.getElementById('a-' + art);
    if (!el || !curLaw || curLaw.id !== lid) return;
    const a = findArt(lid, art);
    if (a) { el.outerHTML = artHTML(lid, a); return; }
    const cn = (U.customNew[lid] || []).find((x) => x.id === art);
    if (cn) el.outerHTML = customNewHTML(lid, cn);
  }
  function commitHl(colorId) {
    const meta = hlColors().find((c) => c.id === colorId);
    if (!meta) return;
    if (editingHl) {
      const { lid, art, id } = editingHl;
      const h = (U.highlights[artKey(lid, art)] || []).find((x) => x.id === id);
      if (h) { h.color = colorId; h.updatedAt = Date.now(); saveNow(); rerenderArt(lid, art); toast(`已改為「${meta.label}」`); }
    } else if (pendingSel) {
      const { lid, art, start, end, text } = pendingSel;
      const k = artKey(lid, art);
      if (!U.highlights[k]) U.highlights[k] = [];
      const same = U.highlights[k].find((h) => h.start === start && h.end === end);
      if (same) { same.color = colorId; same.updatedAt = Date.now(); }
      else {
        U.highlights[k].push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), start, end, text, color: colorId, note: '', updatedAt: Date.now() });
        U.highlights[k].sort((x, y) => x.start - y.start);
      }
      saveNow(); rerenderArt(lid, art); toast(`已畫上「${meta.label}」`);
    }
    window.getSelection().removeAllRanges();
    hideHlBar();
    setNoteMode(false); // 畫線/加註後回閱讀模式
  }
  function setNoteMode(on) {
    noteMode = !!on;
    document.body.classList.toggle('note-mode', noteMode);
    const b = $('#btnNoteMode'); if (b) { b.classList.toggle('on', noteMode); b.title = noteMode ? '筆記模式中：選字畫線，點此回閱讀模式' : '選字筆記模式：開啟後選字出現畫線工具列'; }
    if (!noteMode) hideHlBar();
  }
  function openHlEdit(lid, art, id) {
    pendingSel = null;
    editingHl = { lid, art, id };
    showHlBar(editingHl);
  }
  function selOffsets(ac, range) {
    let base = 0, start = -1, end = -1;
    for (const p of ac.querySelectorAll(':scope > p')) {
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let node, off = base;
      while ((node = walker.nextNode())) {
        if (node === range.startContainer) start = off + range.startOffset;
        if (node === range.endContainer) end = off + range.endOffset;
        off += node.nodeValue.length;
      }
      base += p.textContent.length + 1; // '\n'
    }
    if (start < 0 || end < 0 || start === end) return null;
    return start < end ? { start, end } : { start: end, end: start };
  }
  let selT = 0;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selT);
    selT = setTimeout(() => {
      if (!noteMode && !editingHl) return; // 閱讀模式：一般選字不跳工具列
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) { if (!editingHl) hideHlBar(); return; }
      const range = sel.getRangeAt(0);
      const sEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      const eEl = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
      const artEl = sEl && sEl.closest('#view .art[data-art]');
      if (!artEl || !eEl || eEl.closest('#view .art[data-art]') !== artEl || !curLaw) { hideHlBar(); return; }
      const ac = artEl.querySelector('.ac');
      if (!ac || !ac.contains(range.startContainer) || !ac.contains(range.endContainer)) { hideHlBar(); return; }
      let a = findArt(curLaw.id, artEl.dataset.art);
      if (!a && artEl.dataset.customNew) {
        const cn = (U.customNew[curLaw.id] || []).find((x) => x.id === artEl.dataset.art);
        if (cn) a = { id: cn.id, c: cn.text };
      }
      const off = a && selOffsets(ac, range);
      if (!off) { hideHlBar(); return; }
      let { start, end } = off;
      const c = a.c || '';
      while (start < end && /\s/.test(c[start])) start++;
      while (end > start && /\s/.test(c[end - 1])) end--;
      if (start >= end) { hideHlBar(); return; }
      editingHl = null;
      pendingSel = { lid: curLaw.id, art: a.id, start, end, text: c.slice(start, end) };
      showHlBar(null);
    }, 250);
  });
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('#hlBar button');
    if (b) e.preventDefault(); // 保住選取範圍（iOS 點工具列不取消選字）
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#hlBar button');
    if (!b) return;
    if (b.dataset.hlColor) commitHl(b.dataset.hlColor);
    else if (b.dataset.hlDel && editingHl) {
      const { lid, art, id } = editingHl;
      const k = artKey(lid, art);
      U.highlights[k] = (U.highlights[k] || []).filter((h) => h.id !== id);
      if (!U.highlights[k].length) delete U.highlights[k];
      saveNow(); rerenderArt(lid, art); hideHlBar(); toast('已取消畫線');
    } else if (b.dataset.hlClose) { window.getSelection().removeAllRanges(); hideHlBar(); }
  });

  // 長按條文進筆記模式；✎ 鈕手動切換
  (() => {
    let timer = 0;
    document.addEventListener('touchstart', (e) => {
      if (!e.target.closest('#view .art')) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (!noteMode) { setNoteMode(true); toast('筆記模式：選取文字畫線'); } }, 550);
    }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => document.addEventListener(ev, () => clearTimeout(timer), { passive: true }));
    const nb = $('#btnNoteMode');
    if (nb) nb.onclick = () => { setNoteMode(!noteMode); toast(noteMode ? '筆記模式：選取文字畫線' : '閱讀模式'); };
  })();

  // ---------------- 底部面板 ----------------
  const sheet = $('#sheet'), mask = $('#mask');
  let sheetOpen = false;
  function openSheet(title, html) {
    $('#sheetTitle').textContent = title;
    $('#sheetBody').innerHTML = html;
    $('#sheetBody').scrollTop = 0;
    sheet.classList.add('on'); mask.classList.add('on');
    if (!sheetOpen) { history.pushState({ sheet: 1 }, '', location.hash); sheetOpen = true; }
  }
  function hideSheet() { sheet.classList.remove('on'); sheet.classList.remove('picker'); mask.classList.remove('on'); sheetOpen = false; }
  function closeSheet() {
    if (!sheetOpen) return;
    hideSheet();
    if (history.state && history.state.sheet) { ignorePop = true; history.back(); }
  }
  mask.onclick = () => closeSheet();
  $('#sheetClose').onclick = () => closeSheet();
  // 往下滑關閉
  (() => {
    let y0 = null;
    sheet.addEventListener('touchstart', (e) => { if ($('#sheetBody').scrollTop <= 0) y0 = e.touches[0].clientY; else y0 = null; }, { passive: true });
    sheet.addEventListener('touchmove', (e) => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
    sheet.addEventListener('touchend', (e) => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; sheet.style.transform = ''; y0 = null; if (dy > 90) closeSheet(); });
  })();

  // 判解
  let rulFilter = 'all';
  async function openRulings(lid, a) {
    const xsOnly = !showJudgments(); // 小六法預設：判解只留憲釋（釋字＋憲判）
    if (xsOnly) rulFilter = 'XS'; else if (rulFilter === 'XS' && IS_LABOR) rulFilter = 'all';
    openSheet(`${xsOnly ? '📜' : '⚖️'} ${artLabel(lid, a.id)} ${xsOnly ? '憲釋' : '判解'}`, '<div class="loading">載入判解…</div>');
    let list;
    try { list = ((await getJSON(`rulings/${lid}.json`)) || {})[a.id] || []; } catch (e) { $('#sheetBody').innerHTML = '<div class="empty">判解尚未下載，離線時無法顯示。</div>'; return; }
    const draw = () => {
      const isImp = (r) => r.imp || r.ty === 'CJ' || r.ty === 'G';
      const isAb = (r) => r.ty === 'J' && /^廢/.test(r.no || '');
      const cnt = { all: list.length, imp: list.filter(isImp).length };
      list.forEach((r) => { cnt[r.ty] = (cnt[r.ty] || 0) + 1; });
      cnt.XS = (cnt.C || 0) + (cnt.CJ || 0); // 憲釋合併：釋字＋憲判同列（與大六法一致），資料/掛載不動
      const chips = (xsOnly ? [['XS', '憲釋']] : [['all', '全部'], ['imp', '★重要'], ['XS', '憲釋'], ['G', '大法庭'], ['J', '判例']]).filter(([k]) => cnt[k] || k === 'all')
        .map(([k, t]) => `<button data-rf="${k}" class="${rulFilter === k ? 'on' : ''}">${t} ${cnt[k] || 0}</button>`).join('');
      const noNum = (r) => { const m = String(r.no || r.short || '').match(/(\d+)\s*號/); return m ? +m[1] : 0; };
      const items = list.filter((r) => rulFilter === 'all' || (rulFilter === 'imp' ? isImp(r) : rulFilter === 'XS' ? (r.ty === 'C' || r.ty === 'CJ') : r.ty === rulFilter))
        .filter((r) => !(U.set.hideAb && isAb(r) && rulFilter !== 'J'))
        .sort((x, y) => rulFilter === 'XS'
          ? ((x.ty === 'C' ? 0 : 1) - (y.ty === 'C' ? 0 : 1)) || (x.ty === 'C' ? noNum(x) - noNum(y) : String(x.date || x.no || '').localeCompare(String(y.date || y.no || '')))
          : (isImp(y) - isImp(x)) || (ORDER[x.ty] - ORDER[y.ty]));
      const hidden = U.set.hideAb ? list.filter(isAb).length : 0;
      $('#sheetBody').innerHTML = `<div class="seg">${chips}</div>` + (items.map(rulingHTML).join('') || `<div class="empty">${xsOnly ? '本條無憲釋（釋字／憲法法庭判決）。一般判決未預放，可在設定「一般判決・函釋・裁決」加回。' : '沒有符合的判解'}</div>`) + (hidden && rulFilter !== 'J' && !xsOnly ? `<div class="hint">已隱藏 ${hidden} 則已廢止判例（設定可改）</div>` : '');
      $('#sheetBody').scrollTop = 0;
    };
    draw();
    $('#sheetBody').onclick = (e) => {
      const f = e.target.closest('[data-rf]'); if (f) { rulFilter = f.dataset.rf; draw(); return; }
      const b = e.target.closest('.rb.clamp'); if (b) b.classList.remove('clamp');
    };
  }
  function rulingHTML(r) {
    const imp = r.imp || r.ty === 'CJ' || r.ty === 'G';
    const ab = r.ty === 'J' && /^廢/.test(r.no || '');
    let body;
    if (r.ty === 'G') body = `${r.issue ? `<span class="rs">法律問題</span>${esc(r.issue)}\n` : ''}<span class="rs">主文</span>${esc(r.main)}`;
    else body = (r.parts || []).map((p) => `${(r.parts.length > 1 || p[0] !== '要旨') ? `<span class="rs">${esc(p[0])}</span>` : ''}${esc(p[1])}`).join('\n');
    return `<div class="ri${ab ? ' ab' : ''}"><div class="rh"><span class="badge ${r.ty}">${TYPE[r.ty] || r.ty}</span>${imp ? '<span class="badge imp">重要</span>' : ''}${ab ? '<span class="badge abl">已廢止</span>' : ''}<a class="rno" href="${esc(r.url || '#')}" target="_blank" rel="noopener">${esc(r.no || r.short)}</a><span class="rd">${esc(r.date || '')}</span></div><div class="rb clamp">${body}</div></div>`;
  }
  function openGrand(lid, a) {
    const list = (S.grandBy && S.grandBy[artKey(lid, a.id)]) || [];
    openSheet(`🏛 ${artLabel(lid, a.id)} 大法庭`, list.map(rulingHTML).join(''));
    $('#sheetBody').onclick = (e) => { const b = e.target.closest('.rb.clamp'); if (b) b.classList.remove('clamp'); };
  }
  function openIssues(lid, a) {
    const list = (S.issues && S.issues[artKey(lid, a.id)]) || [];
    openSheet(`💡 ${artLabel(lid, a.id)} 問題意識`, list.map((x) => `<div class="iss"><div class="q">${x.tag ? `<span class="pill">${esc(x.tag)}</span> ` : ''}${esc(x.q)}</div><div class="a">${esc(x.a)}</div></div>`).join('') + '<div class="hint">問題意識為學習整理，請以最新法令及官方判解全文為準。</div><button class="btn sec" id="issRec">🎙 錄一小段想法（存進本條筆記）</button>');
    $('#sheetBody').onclick = (e) => { if (e.target.id === 'issRec') openNote(lid, a, null); };
  }
  // 函釋（勞動小六法全放；小六法設定加回一般判決後才出現）：讀 data/interp/{lid}.json arts 掛載
  async function openInterp(lid, a) {
    openSheet(`🏛 ${artLabel(lid, a.id)} 函釋`, '<div class="loading">載入函釋…</div>');
    let d = null;
    try { d = await getJSON(`interp/${lid}.json`); } catch (_) {}
    if (d && d.shards) {
      d.docs = d.docs || {}; d.arts = d.arts || {};
      const parts = await Promise.all(Array.from({ length: d.shards }, (_, i) => getJSON(`interp/${lid}-${i}.json`).catch(() => null)));
      parts.forEach((p) => { if (p) { Object.assign(d.docs, p.docs || {}); for (const [k, v] of Object.entries(p.arts || {})) d.arts[k] = [...(d.arts[k] || []), ...v]; } });
    }
    const ids = (d && d.arts && d.arts[a.id]) || [];
    const docs = ids.map((id) => (d.docs || {})[id]).filter(Boolean)
      .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
    if (!docs.length) { $('#sheetBody').innerHTML = '<div class="empty">本條無函釋資料（或本法函釋尚未收錄）。可用頁首 🏛 以關鍵字查全部函釋。</div>'; return; }
    const show = docs.slice(0, 100);
    $('#sheetBody').innerHTML = `<div class="hint">共 ${docs.length} 筆${docs.length > show.length ? `，先顯示最新 ${show.length} 筆，其餘用頁首 🏛 查` : ''}。點標題展開全文，字號連原文。</div>` +
      show.map((doc, i) => `<div class="ri"><div class="rh"><span class="badge">函釋</span>${doc.src ? `<a class="rno" href="${esc(doc.src)}" target="_blank" rel="noopener">${esc(doc.no || '函釋原文')}</a>` : `<span class="rno">${esc(doc.no || '')}</span>`}<span class="rd">${esc(doc.date || '')}</span></div><div class="uf-meta">${esc(doc.unit || '')}</div><button class="rb clamp" data-interp-i="${i}" style="text-align:left;width:100%">${esc(doc.subject || '')}</button><div class="ir-fulltext" hidden></div></div>`).join('');
    $('#sheetBody').onclick = (e) => {
      const b = e.target.closest('[data-interp-i]'); if (!b) return;
      const box = b.parentElement.querySelector('.ir-fulltext');
      if (box.hidden) { box.textContent = joinPara(show[+b.dataset.interpI].body || show[+b.dataset.interpI].subject || ''); box.hidden = false; b.classList.remove('clamp'); }
      else { box.hidden = true; b.classList.add('clamp'); }
    };
  }
  async function openForeign(lid, a) {
    openSheet(`🌐 ${artLabel(lid, a.id)} 比較法`, '<div class="loading">載入比較法…</div>');
    try {
      const html = await SixLawsForeign.panelHTML(lid, a.id, artLabel(lid, a.id));
      $('#sheetBody').innerHTML = html;
      $('#sheetBody').onclick = null;
    } catch (e) { $('#sheetBody').innerHTML = '<div class="empty">比較法資料載入失敗（離線時需先下載）。</div>'; }
  }
  function openNote(lid, a, el) {
    const k = artKey(lid, a.id);
    const draw = () => {
      const photos = U.photos[k] || [];
      openSheet(`✎ ${artLabel(lid, a.id)} 筆記`, `
        <div class="pad"><textarea class="note" id="noteTa" placeholder="寫下這條的重點、記憶法…">${esc(U.notes[k] || '')}</textarea></div>
        <div class="pad">
          <div class="note-photos">${photos.map((ph, i) => `<figure><img data-photo="${esc(ph.id)}" alt="筆記照片"><figcaption><span class="pill">${ph.orig ? '原圖' : '壓縮'}${ph.bytes ? ' ' + fmtBytes(ph.bytes) : ''}</span><button data-ph-up="${i}" ${i === 0 ? 'disabled' : ''}>↑ 前移</button><button data-ph-del="${esc(ph.id)}">刪除照片</button></figcaption></figure>`).join('') || '<div class="hint" style="padding:0">尚無照片，可拍照或選圖置入筆記（多張，依序顯示）。</div>'}</div>
          <div class="seg" style="padding:0 0 8px">
            <button data-photo-mode="zip" class="${U.set.photoOrig ? '' : 'on'}">壓縮（長邊1280，省空間）</button>
            <button data-photo-mode="orig" class="${U.set.photoOrig ? 'on' : ''}">原圖（不縮圖）</button>
          </div>
          <div class="hint" style="padding:0 0 8px">${U.set.photoOrig ? '原圖每張可能數 MB，備份檔會同步變大、匯入較慢，本機儲存空間用量大增。' : '壓縮圖每張約數百 KB，備份檔較小；需要看清細字再選原圖。'}</div>
          <div class="note-photo-btns">
            <label class="btn sec note-file-btn">📷 拍照<input type="file" id="noteCam" accept="image/*" capture="environment" hidden></label>
            <label class="btn sec note-file-btn">🖼 選圖<input type="file" id="notePick" accept="image/*" multiple hidden></label>
          </div>
        </div>
        <div class="pad">
          <div class="sec-h" style="padding-left:0">🎙 問題意識／筆記錄音</div>
          <div class="note-audios">${(U.audios[k] || []).map((au) => `<div class="row" style="padding:10px 4px"><div class="main"><div class="nm" style="font-size:15px">${esc(au.title || '錄音')}</div><div class="sub">${au.dur ? au.dur + ' 秒・' : ''}${fmtBytes(au.bytes)}</div><audio data-audio="${esc(au.id)}" controls preload="none" style="width:100%;margin-top:6px"></audio></div><button class="pill" style="font-size:14px;padding:6px 14px" data-au-del="${esc(au.id)}">刪除</button></div>`).join('') || '<div class="hint" style="padding:0">尚無錄音。錄一小段想法，存在本機、可離線播放，隨備份帶出。</div>'}</div>
          <input id="auTitle" type="text" maxlength="40" placeholder="一句標題（如：競業禁止的獨立性？）" style="width:100%;height:42px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:0 12px;margin:8px 0">
          <button class="btn sec" id="btnRecord">🎙 開始錄音</button>
        </div>
        <div class="pad">
          <div class="sec-h" style="padding-left:0">📄 PDF 附帶（單檔上限 5 MB）</div>
          <div class="note-pdfs">${(U.pdfs[k] || []).map((ph) => `<div class="row" style="padding:10px 4px"><div class="main"><div class="nm" style="font-size:15px">${esc(ph.name)}</div><div class="sub">${fmtBytes(ph.bytes)}</div></div><button class="pill" style="font-size:14px;padding:6px 14px" data-pdf-open="${esc(ph.id)}">開啟閱讀</button><button class="pill" style="font-size:14px;padding:6px 14px" data-pdf-del="${esc(ph.id)}">刪除</button></div>`).join('') || '<div class="hint" style="padding:0">尚無 PDF，可附上判決、論文、講義等（離線儲存，隨備份帶出）。</div>'}</div>
          <div class="hint" style="padding:6px 0">PDF 總量 ${fmtBytes(pdfTotalBytes()) || '0 KB'}；備份檔會包含 PDF（base64 約再增三分之一體積）。超過 5 MB 請先壓縮。</div>
          <label class="btn sec note-file-btn" style="display:flex;align-items:center;justify-content:center">📄 附上 PDF<input type="file" id="notePdf" accept="application/pdf,.pdf" multiple hidden></label>
        </div>
        <button class="btn" id="noteSave">儲存筆記</button>${U.notes[k] ? '<button class="btn sec" id="noteDel">刪除筆記文字</button>' : ''}`);
      hydratePhotos($('#sheetBody')); hydrateAudios($('#sheetBody'));
      const rb = $('#btnRecord'); if (rb) rb.onclick = () => { const draft = $('#noteTa').value; toggleRecord(k, rb, $('#auTitle'), () => { draw(); $('#noteTa').value = draft; }); };
      const onFiles = async (input) => {
        if (!input.files.length) return;
        try {
          const draft = $('#noteTa').value;
          const n = await addPhotos(k, [...input.files], U.set.photoOrig);
          toast(n ? `已加入 ${n} 張照片` : '沒有可加入的圖片');
          draw();
          $('#noteTa').value = draft;
        } catch (e) { toast(e.message); }
      };
      $('#noteCam').onchange = (e) => onFiles(e.target);
      const pdfIn = $('#notePdf');
      if (pdfIn) pdfIn.onchange = async () => {
        if (!pdfIn.files.length) return;
        const draft = $('#noteTa').value;
        const n = await addPdfs(k, [...pdfIn.files]);
        if (n) toast(`已附上 ${n} 個 PDF（總量 ${fmtBytes(pdfTotalBytes())}）`);
        draw(); $('#noteTa').value = draft;
      };
      $('#notePick').onchange = (e) => onFiles(e.target);
      $('#sheetBody').onclick = async (e) => {
        const pm = e.target.closest('[data-photo-mode]');
        if (pm) { U.set.photoOrig = pm.dataset.photoMode === 'orig'; saveNow(); const draft = $('#noteTa').value; draw(); $('#noteTa').value = draft; return; }
        const up = e.target.closest('[data-ph-up]');
        if (up) {
          const i = +up.dataset.phUp, arr = U.photos[k];
          if (i > 0) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; saveNow(); const draft = $('#noteTa').value; draw(); $('#noteTa').value = draft; }
          return;
        }
        const po = e.target.closest('[data-pdf-open]');
        if (po) { const ph = (U.pdfs[k] || []).find((x) => x.id === po.dataset.pdfOpen); if (ph) openPdf(ph); return; }
        const pd = e.target.closest('[data-pdf-del]');
        if (pd) {
          U.pdfs[k] = (U.pdfs[k] || []).filter((x) => x.id !== pd.dataset.pdfDel);
          if (!U.pdfs[k].length) delete U.pdfs[k];
          await photoDel(pd.dataset.pdfDel);
          saveNow();
          const draft = $('#noteTa').value; draw(); $('#noteTa').value = draft;
          toast('已刪除 PDF');
          return;
        }
        const aud = e.target.closest('[data-au-del]');
        if (aud) {
          U.audios[k] = (U.audios[k] || []).filter((x) => x.id !== aud.dataset.auDel);
          if (!U.audios[k].length) delete U.audios[k];
          await photoDel(aud.dataset.auDel);
          saveNow();
          const draft = $('#noteTa').value; draw(); $('#noteTa').value = draft;
          toast('已刪除錄音');
          return;
        }
        const del = e.target.closest('[data-ph-del]');
        if (del) {
          U.photos[k] = (U.photos[k] || []).filter((ph) => ph.id !== del.dataset.phDel);
          if (!U.photos[k].length) delete U.photos[k];
          await photoDel(del.dataset.phDel);
          saveNow();
          const draft = $('#noteTa').value; draw(); $('#noteTa').value = draft;
          toast('已刪除照片');
          return;
        }
        if (e.target.id === 'noteSave' || e.target.id === 'noteDel') {
          const v = e.target.id === 'noteDel' ? '' : $('#noteTa').value.trim();
          if (v) { U.notes[k] = v; U.noteAt[k] = Date.now(); } else { delete U.notes[k]; delete U.noteAt[k]; }
          saveNow();
          if (el && el.isConnected) {
            el.outerHTML = el.dataset.customNew ? customNewHTML(lid, (U.customNew[lid] || []).find((x) => x.id === a.id)) : artHTML(lid, a);
            hydratePhotos(view);
          }
          closeSheet(); toast(v ? '已儲存筆記' : '已刪除筆記文字');
        }
      };
    };
    draw();
  }
  // ---------------- 自訂新法／修法理由對照 ----------------
  function diffHTML(oldText, newText) {
    const A = String(oldText || '').split('\n'), B = String(newText || '').split('\n');
    const dp = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0, out = '';
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { out += `<div class="diff-line">${esc(A[i])}</div>`; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out += `<div class="diff-line diff-del">− ${esc(A[i])}</div>`; i++; }
      else { out += `<div class="diff-line diff-add">＋ ${esc(B[j])}</div>`; j++; }
    }
    while (i < A.length) out += `<div class="diff-line diff-del">− ${esc(A[i++])}</div>`;
    while (j < B.length) out += `<div class="diff-line diff-add">＋ ${esc(B[j++])}</div>`;
    return out;
  }
  function openCustom(lid, a, el) {
    const k = artKey(lid, a.id);
    const cu = U.customArts[k] || { text: '', reason: '' };
    openSheet(`✎ ${artLabel(lid, a.id)} 新法（自訂）`, `
      <div class="pad">
        <div class="sec-h" style="padding-left:0">舊法（現行條文，保留不刪）</div>
        <div class="cmp-box">${esc(a.c || '')}</div>
        ${cu.text ? `<div class="sec-h" style="padding-left:0">新舊對照（＋新增／−刪除）</div><div class="cmp-box">${diffHTML(a.c, cu.text)}</div>
        ${cu.reason ? `<div class="sec-h" style="padding-left:0">修法理由（自訂）</div><div class="cmp-box">${esc(cu.reason)}</div>` : ''}` : ''}
        <div class="sec-h" style="padding-left:0">新法條文（自訂）</div>
        <textarea class="note" id="cuText" placeholder="輸入修訂後條文…">${esc(cu.text)}</textarea>
        <div class="sec-h" style="padding-left:0">修法理由</div>
        <textarea class="note" id="cuReason" placeholder="輸入修法理由…">${esc(cu.reason || '')}</textarea>
      </div>
      <button class="btn" id="cuSave">儲存新法</button>${U.customArts[k] ? '<button class="btn sec" id="cuDel">刪除自訂新法</button>' : ''}`);
    $('#sheetBody').onclick = (e) => {
      if (e.target.id === 'cuSave') {
        const text = $('#cuText').value.trim();
        if (!text) { toast('新法條文不可空白'); return; }
        U.customArts[k] = { text, reason: $('#cuReason').value.trim(), updatedAt: Date.now() };
        saveNow();
        if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); }
        closeSheet(); toast('已儲存自訂新法，舊法保留對照');
      } else if (e.target.id === 'cuDel') {
        delete U.customArts[k]; saveNow();
        if (el && el.isConnected) { el.outerHTML = artHTML(lid, a); hydratePhotos(view); }
        closeSheet(); toast('已刪除自訂新法');
      }
    };
  }
  function openCustomNew(lid, cn) {
    const isNew = !cn;
    cn = cn || { id: '', no: '', ti: '', text: '', reason: '' };
    openSheet(`✎ ${lawName(lid)}${isNew ? '新增自訂條文' : '自訂條文・對照'}`, `
      <div class="pad">
        ${isNew ? '<div class="hint" style="padding:0 0 8px">新增官方條文沒有的新條（例如 184-2），會依條號插入本法閱讀清單，標示「自訂新法」，不覆寫官方資料。</div>' : `<div class="sec-h" style="padding-left:0">對照</div><div class="cmp-box">官方現行法無此條；以下為自訂新法條文。${cn.reason ? '\n修法理由：' + esc(cn.reason) : ''}</div>`}
        <div class="sec-h" style="padding-left:0">條號（如 184-2）</div>
        <input id="cnId" type="text" inputmode="numeric" value="${esc(cn.id)}" ${isNew ? '' : 'disabled'} style="width:100%;height:44px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:0 12px">
        <div class="sec-h" style="padding-left:0">題旨</div>
        <input id="cnTi" type="text" value="${esc(cn.ti || '')}" style="width:100%;height:44px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:0 12px">
        <div class="sec-h" style="padding-left:0">條文</div>
        <textarea class="note" id="cnText" placeholder="輸入條文…">${esc(cn.text)}</textarea>
        <div class="sec-h" style="padding-left:0">修法理由</div>
        <textarea class="note" id="cnReason" placeholder="輸入修法理由…">${esc(cn.reason || '')}</textarea>
      </div>
      <button class="btn" id="cnSave">儲存</button>${isNew ? '' : '<button class="btn sec" id="cnDel">刪除此自訂條文</button>'}`);
    $('#sheetBody').onclick = (e) => {
      if (e.target.id === 'cnSave') {
        const id = $('#cnId').value.trim().replace('之', '-');
        const text = $('#cnText').value.trim();
        if (!/^\d+(-\d+)?$/.test(id)) { toast('條號格式如 184 或 184-2'); return; }
        if (!text) { toast('條文不可空白'); return; }
        if (isNew && findArt(lid, id)) { toast('官方已有此條，請在該條用「✎ 新法」修訂'); return; }
        const arr = U.customNew[lid] = U.customNew[lid] || [];
        if (isNew && arr.some((x) => x.id === id)) { toast('已有同號自訂條文'); return; }
        const item = { id, no: `第 ${id.replace('-', '之')} 條`, ti: $('#cnTi').value.trim(), text, reason: $('#cnReason').value.trim(), updatedAt: Date.now() };
        const ix = arr.findIndex((x) => x.id === id);
        if (ix >= 0) arr[ix] = item; else arr.push(item);
        saveNow();
        closeSheet();
        view.dataset.law = ''; go(`law/${lid}/${id}`, true);
        toast('已儲存自訂條文');
      } else if (e.target.id === 'cnDel') {
        U.customNew[lid] = (U.customNew[lid] || []).filter((x) => x.id !== cn.id);
        if (!U.customNew[lid].length) delete U.customNew[lid];
        saveNow(); closeSheet();
        view.dataset.law = ''; route();
        toast('已刪除自訂條文');
      }
    };
  }
  async function openHistory(lid, a) {
    openSheet(`沿革・理由 ${artLabel(lid, a.id)}`, '<div class="loading">載入修法沿革…</div>');
    let hist = null;
    try { hist = await getJSON(`history/${lid}.json`); } catch (_) {}
    const list = (hist && hist[a.id]) || [];
    const cu = U.customArts[artKey(lid, a.id)];
    let html = `<div class="pad"><div class="sec-h" style="padding-left:0">現行條文</div><div class="cmp-box">${esc(a.c || '')}</div>`;
    if (cu) html += `<div class="sec-h" style="padding-left:0">自訂新法對照（＋新增／−刪除）</div><div class="cmp-box">${diffHTML(a.c, cu.text)}</div>${cu.reason ? `<div class="sec-h" style="padding-left:0">自訂修法理由</div><div class="cmp-box">${esc(cu.reason)}</div>` : ''}`;
    if (!list.length) html += '<div class="empty">本條無修法沿革／理由資料</div>';
    else html += list.map((v) => `
      <div class="sec-h" style="padding-left:0">${esc(v.d || '')} ${esc(v.a || '')}</div>
      ${v.r ? `<div class="cmp-box cmp-reason"><b>修法理由</b>\n${esc(v.r)}</div>` : '<div class="hint" style="padding:4px 0">（此版無理由資料）</div>'}
      <div class="cmp-box"><b>該版條文</b>\n${esc(v.c || '')}</div>`).join('');
    html += '</div>';
    $('#sheetBody').innerHTML = html;
    $('#sheetBody').onclick = null;
  }
  // 引用條文預覽
  async function previewArt(lid, art) {
    if (!S.lawMap.has(lid)) { toast('此法規未收錄於手機版'); return; }
    openSheet(artLabel(lid, art), '<div class="loading">載入…</div>');
    try {
      const d = await loadLaw(lid);
      const a = findArt(lid, art, d);
      if (!a) { $('#sheetBody').innerHTML = '<div class="empty">找不到此條</div>'; return; }
      $('#sheetBody').innerHTML = `<div class="pad"><div class="ah"><span class="ano">${esc(d.name)} ${esc(a.no)}</span></div><div class="ati" style="display:block">${esc(a.ti || '')}</div><div class="ac">${renderContent(a, lid)}</div></div><button class="btn" data-goto="law/${lid}/${a.id}">前往本條</button>`;
      $('#sheetBody').onclick = (e) => {
        const g = e.target.closest('[data-goto]'); if (g) { go(g.dataset.goto); return; }
        const x = e.target.closest('[data-xr]'); if (x) { const [l, t] = x.dataset.xr.split(':'); previewArt(l, t); }
      };
    } catch (e) { $('#sheetBody').innerHTML = '<div class="empty">離線且尚未下載此法規</div>'; }
  }

  // 目錄
  function openToc() {
    if (!curLaw) return;
    const d = curLaw.data;
    const chs = (d.items || []).map((it, i) => (it.t === 'C' ? `<button class="row" data-toc="${i}" style="padding-left:${16 + Math.min(3, Math.round((it.i || 0) / 3)) * 14}px"><div class="main"><div class="nm" style="font-size:15px;font-weight:${it.i ? 400 : 700}">${esc(it.x)}</div></div></button>` : '')).join('');
    openSheet(`${d.name}・目錄`, `<div class="pad"><input id="tocJump" type="text" inputmode="numeric" placeholder="輸入條號，如 184 或 184-1" style="width:100%;height:44px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:0 12px"></div>` + (chs || '<div class="hint">本法無章節</div>'));
    $('#sheetBody').onclick = (e) => {
      const t = e.target.closest('[data-toc]');
      if (t) { closeSheet(); setTimeout(() => { const el = document.getElementById('c-' + t.dataset.toc); if (el) el.scrollIntoView({ block: 'start' }); }, 60); }
    };
    $('#tocJump').onkeydown = (e) => { if (e.key === 'Enter') { const r = parseRef(e.target.value, curLaw.id); if (r && r.art) { go(`law/${r.lid}/${r.art}`); } else toast('條號格式不正確'); } };
  };

  // 跳條（選法視窗搜尋已涵蓋，保留函數供目錄/備用）
  function openJump() {
    openSheet('跳到條文', `<div class="pad"><input id="jumpIn" type="text" placeholder="民184、刑法271、民訴277-1、184（本法）" autocomplete="off" style="width:100%;height:46px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:0 12px;font-size:17px"></div><div class="hint">可輸入簡稱＋條號；在法規頁面內只輸入條號即跳到本法該條。</div><div id="jumpSug"></div>`);
    const inp = $('#jumpIn');
    setTimeout(() => inp.focus(), 250);
    const sug = () => {
      const v = inp.value.trim();
      const r = parseRef(v, curLaw && curHash.startsWith('law/') ? curLaw.id : null);
      let h = '';
      if (r && r.art) h += `<div class="list"><button class="row" data-goto="law/${r.lid}/${r.art}"><div class="main"><div class="nm">→ ${esc(lawName(r.lid))} 第 ${esc(r.art.replace('-', '之'))} 條</div></div><span class="chev">›</span></button></div>`;
      else if (v) {
        const hits = shorts.filter(([n]) => n.includes(v)).map(([, id]) => id).filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 8);
        if (hits.length) h += `<div class="list">${hits.map((id) => `<button class="row" data-goto="law/${id}"><div class="main"><div class="nm">${esc(lawName(id))}</div></div><span class="chev">›</span></button>`).join('')}</div>`;
      }
      $('#jumpSug').innerHTML = h;
    };
    inp.oninput = sug;
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const b = $('#jumpSug [data-goto]'); if (b) b.click(); } };
    $('#sheetBody').onclick = (e) => { const g = e.target.closest('[data-goto]'); if (g) { go(g.dataset.goto); } };
  };
  $('#btnBack').onclick = () => {
    if (depth > 0) history.back();
    else go(curHash.startsWith('paper') ? 'exam' : 'laws', true);
  };
  $('#tabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    const t = b.dataset.tab;
    if (t === 'laws') { openLawPicker(); return; }
    go(t);
  };
  $('#btnLawPick').onclick = () => openLawPicker();

  // ---------------- 搜尋 ----------------
  let sIndex = null, sQuery = '';
  async function loadSearchIndex() {
    if (!sIndex) sIndex = (await getJSON('search-index.json')) || [];
    return sIndex;
  }
  function showSearch(q) {
    setTitle('搜尋');
    sQuery = q || sQuery;
    view.innerHTML = `<div class="sbox"><input id="sIn" type="search" placeholder="條號、題旨或條文關鍵字（空白分隔）" value="${esc(sQuery)}" autocomplete="off" enterkeyhint="search"></div><div id="sOut"></div>`;
    const inp = $('#sIn');
    let t = 0;
    inp.oninput = () => { clearTimeout(t); t = setTimeout(() => { sQuery = inp.value.trim(); history.replaceState(null, '', '#search/' + encodeURIComponent(sQuery)); curHash = 'search/' + sQuery; doSearch(sQuery); }, 250); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
    if (!sQuery) setTimeout(() => inp.focus(), 100);
    doSearch(sQuery);
  }
  let fullLoaded = false;
  async function doSearch(q) {
    const out = $('#sOut'); if (!out) return;
    if (!q) {
      out.innerHTML = `<div class="hint">・輸入「民184」「刑法第271條」直接跳條<br>・輸入關鍵字搜尋條文題旨（全部 ${S.set.length} 部法規）<br>・條文全文搜尋：已載入的法規會一併搜尋；按下方按鈕可載入全部法規再搜尋（約 5 MB，載入後可離線）</div>`;
      return;
    }
    let html = '';
    const r = parseRef(q, null);
    if (r && r.art && /\d|[一二三四五六七八九十]/.test(q)) html += `<div class="list"><button class="row" data-go="law/${r.lid}/${r.art}"><div class="main"><div class="nm">→ ${esc(lawName(r.lid))} 第 ${esc(r.art.replace('-', '之'))} 條</div></div><span class="chev">›</span></button></div>`;
    const terms = q.split(/\s+/).filter(Boolean);
    // 題旨搜尋
    try {
      const idx = await loadSearchIndex();
      const hits = [];
      for (const [lid, art, ti] of idx) {
        if (!S.inSet.has(lid) || !ti) continue;
        if (terms.every((t) => ti.includes(t))) { hits.push([lid, art, ti]); if (hits.length >= 60) break; }
      }
      if (hits.length) html += `<div class="sec-h">題旨（${hits.length >= 60 ? '60+' : hits.length}）</div><div class="list res">${hits.map(([lid, art, ti]) => `<button class="row" data-go="law/${lid}/${art}/${encodeURIComponent(q)}"><div class="main"><div class="nm">${esc(artLabel(lid, art))}</div><div class="sub">${markText(esc(ti), q)}</div></div><span class="chev">›</span></button>`).join('')}</div>`;
    } catch (_) {}
    // 全文搜尋（已載入的法規）
    const loaded = [];
    for (const id of S.set) { const p = cache.get(`laws/${id}.json`); if (p) loaded.push([id, p]); }
    const full = [];
    for (const [id, p] of loaded) {
      let d; try { d = await p; } catch (_) { continue; }
      for (const a of d.items || []) {
        if (a.t !== 'A' || a.d) continue;
        const c = a.c || '';
        if (terms.every((t) => c.includes(t))) { full.push([id, a]); if (full.length >= 200) break; }
      }
      if (full.length >= 200) break;
    }
    if (q !== sQuery) return;
    if (full.length) html += `<div class="sec-h">條文全文（${full.length >= 200 ? '200+' : full.length}，已搜尋 ${loaded.length}/${S.set.length} 部）</div><div class="list res">${full.map(([id, a]) => `<button class="row" data-go="law/${id}/${a.id}/${encodeURIComponent(q)}"><div class="main"><div class="nm">${esc(artLabel(id, a.id))}　<span style="font-weight:400;color:var(--mute);font-size:13px">${esc(a.ti || '')}</span></div><div class="snip">${markText(esc(snip(a.c, terms[0])), q)}</div></div><span class="chev">›</span></button>`).join('')}</div>`;
    else if (loaded.length) html += `<div class="hint">已載入的 ${loaded.length} 部法規條文中沒有符合的結果。</div>`;
    if (!fullLoaded && loaded.length < S.set.length) html += `<button class="btn sec" id="btnLoadAll">載入全部 ${S.set.length} 部法規以全文搜尋</button>`;
    // 自己的筆記與畫線
    const mine = [];
    for (const [k, v] of Object.entries(U.notes || {})) if (v && terms.every((t) => String(v).includes(t))) mine.push([k, '筆記', String(v)]);
    for (const [k, arr] of Object.entries(U.highlights || {})) for (const h of arr) if (terms.every((t) => (h.text || '').includes(t) || (h.note || '').includes(t))) mine.push([k, hlLabel(h.color), h.text || '']);
    if (mine.length) html += `<div class="sec-h">我的筆記與畫線（${mine.length}）</div><div class="list res">${mine.slice(0, 40).map(([k, kind, txt]) => { const [lid, art] = k.split(':'); return `<button class="row" data-go="law/${lid}/${art}"><div class="main"><div class="nm">${esc(artLabel(lid, art))}・${esc(kind)}</div><div class="sub">${markText(esc(txt.slice(0, 80)), q)}</div></div><span class="chev">›</span></button>`; }).join('')}</div>`;
    if (IS_LABOR) html += `<div class="sec-h">判解・考題・函釋</div><div class="list"><button class="row" data-go="ir"><div class="main"><div class="nm">🏛 以「${esc(q)}」查函釋／判決／憲釋／大法庭／裁決</div><div class="sub">開啟查詢面板（關鍵字已帶入）</div></div><span class="chev">›</span></button></div>`;
    if (window.__irKw !== undefined) window.__irKw = q;
    if (!html) html = '<div class="empty">沒有結果</div>';
    out.innerHTML = html;
    const b = $('#btnLoadAll');
    if (b) b.onclick = async () => {
      b.disabled = true;
      let n = 0;
      await pool(S.set.map((id) => () => loadLaw(id).catch(() => null).then(() => { n++; b.textContent = `載入中… ${n}/${S.set.length}`; })), 4);
      fullLoaded = true;
      doSearch(sQuery);
    };
  }
  function snip(c, t) {
    c = (c || '').replace(/\n/g, ' ');
    const i = Math.max(0, c.indexOf(t) - 20);
    return (i ? '…' : '') + c.slice(i, i + 90);
  }
  async function pool(tasks, n) {
    let i = 0;
    const run = async () => { while (i < tasks.length) { const t = tasks[i++]; await t(); } };
    await Promise.all(Array.from({ length: n }, run));
  }

  // ---------------- 考題 ----------------
  let exIndex = null;
  async function loadExIndex() { if (!exIndex) exIndex = (await getJSON('exams/index.json')) || []; return exIndex; }
  function loadPaper(id) { return getJSON(`exams/${id}.json`); }
  async function showExamList(f) {
    setTitle('歷屆考題');
    view.innerHTML = '<div class="loading">載入考題…</div>';
    let idx; try { idx = await loadExIndex(); } catch (e) { view.innerHTML = '<div class="empty">考題尚未下載，離線時無法顯示。</div>'; return; }
    const wrongN = Object.keys(U.wrong).length;
    let html = '<button class="btn" data-go="practice">🎯 考題練習模式（遮答案・判分・計時）</button>' + `<div class="seg">${[['all', '全部'], ['1', '律師一試'], ['2', '律師二試'], ...[...new Set(idx.map((m) => m.cat).filter(Boolean))].map((c) => [c, c]), ['wrong', `錯題本 ${wrongN}`]].map(([k, t]) => `<button data-ef="${k}" class="${f === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    if (f === 'wrong') {
      const keys = Object.keys(U.wrong).sort().reverse();
      html += keys.length ? `<div class="list">${keys.map((k) => { const [pid, n] = k.split('#'); const m = idx.find((x) => x.id === pid); return `<button class="row" data-go="paper/${pid}/${n}"><div class="main"><div class="nm">${m ? m.roc + '年 ' : ''}第 ${n} 題</div><div class="sub">${esc(m ? m.subject : pid)}</div></div><span class="chev">›</span></button>`; }).join('')}</div>` : '<div class="empty">還沒有錯題。第一試作答錯誤的題目會自動收進來。</div>';
    } else {
      const list = idx.filter((m) => f === 'all' || (m.cat ? m.cat === f : String(m.test) === f));
      const years = [...new Set(list.map((m) => m.roc))].sort((a, b) => b - a);
      years.forEach((y) => {
        html += `<div class="sec-h">${y} 年</div><div class="list">${list.filter((m) => m.roc === y).map((m) => {
          const done = Object.keys(U.ans).filter((k) => k.startsWith(m.id + '#')).length;
          return `<button class="row" data-go="paper/${m.id}/1"><div class="main"><div class="nm" style="font-size:15px">${examLabel(m)}・${esc(m.subject)}</div><div class="sub">${m.n} 題${m.test === 1 ? `・已答 ${done}` : ''}</div></div><span class="chev">›</span></button>`;
        }).join('')}</div>`;
      });
    }
    view.innerHTML = html;
    view.querySelectorAll('[data-ef]').forEach((b) => { b.onclick = () => go('exam/' + b.dataset.ef, true); });
    restoreScroll();
  }
  function examLabel(m) { return m.cat ? m.cat : (m.test === 1 ? '律師一試' : '律師二試'); }
  function qHTML(m, q, opts = {}) {
    const k = `${m.id}#${q.n}`;
    const my = U.ans[k];
    const answered = !!my;
    const optHTML = (q.o || []).map((o, i) => {
      const L = 'ABCDE'[i];
      let cls = '';
      if (answered) { if (q.a && q.a.includes(L)) cls = 'ok'; else if (my === L) cls = 'ng'; }
      return `<button class="opt ${cls}" data-pick="${L}" data-k="${k}"><b>${L}</b><span>${esc(o)}</span></button>`;
    }).join('');
    const refs = (q.refs || []).filter((r) => S.lawMap.has(r.split(':')[0]));
    return `<div class="q-card" data-qk="${k}"><div class="q-meta"><span>${m.roc}年 ${examLabel(m)}・第 ${q.n} 題${opts.showSubj ? '・' + esc(m.subject) : ''}</span>${answered && q.a ? `<span>${q.a.includes(my) ? '✅ 答對' : '❌ 答案 ' + esc(q.a)}</span>` : ''}</div>
      <div class="q-txt">${esc(q.q)}</div>
      ${optHTML ? `<div class="opts">${optHTML}</div>` : ''}
      ${refs.length ? `<div class="q-refs">${refs.map((r) => { const [l, a] = r.split(':'); return `<button data-xr="${esc(r)}">${esc(artLabel(l, a))}</button>`; }).join('')}</div>` : ''}
      ${answered && U.wrong[k] ? `<div class="q-refs"><button data-unwrong="${k}">從錯題本移除</button></div>` : ''}</div>`;
  }
  function pick(btn, m, q, redraw) {
    const k = btn.dataset.k, L = btn.dataset.pick;
    if (U.ans[k]) return;
    U.ans[k] = L;
    if (q.a && !q.a.includes(L)) U.wrong[k] = 1;
    save();
    redraw();
  }
  async function showPaper(pid, n) {
    const idx = await loadExIndex().catch(() => []);
    const m = idx.find((x) => x.id === pid);
    if (!m) { go('exam', true); return; }
    setTitle(`${m.roc}年 ${examLabel(m)}`);
    view.innerHTML = '<div class="loading">載入試題…</div>';
    let p; try { p = await loadPaper(pid); } catch (e) { view.innerHTML = '<div class="empty">此份試題尚未下載。</div>'; return; }
    const qs = p.qs || [];
    n = Math.min(Math.max(1, n), qs.length);
    const q = qs[n - 1];
    const draw = () => {
      const done = qs.filter((x) => U.ans[`${pid}#${x.n}`]);
      const right = done.filter((x) => x.a && x.a.includes(U.ans[`${pid}#${x.n}`])).length;
      view.innerHTML = `<div class="score">${esc(m.subject)}${m.test === 1 ? `　已答 ${done.length}/${qs.length}・答對 ${right}` : ''}</div>${qHTML(m, q)}
        <div class="q-nav"><button data-qn="${n - 1}" ${n <= 1 ? 'disabled' : ''}>‹ 上一題</button><button data-qlist>${n}/${qs.length}</button><button class="pri" data-qn="${n + 1}" ${n >= qs.length ? 'disabled' : ''}>下一題 ›</button></div>`;
    };
    draw();
    window.scrollTo(0, 0);
    if (paperH) view.removeEventListener('click', paperH);
    const h = paperH = (e) => {
      const b = e.target.closest('[data-pick]'); if (b) { pick(b, m, q, draw); return; }
      const nn = e.target.closest('[data-qn]'); if (nn && !nn.disabled) { go(`paper/${pid}/${nn.dataset.qn}`, true); return; }
      const uw = e.target.closest('[data-unwrong]'); if (uw) { delete U.wrong[uw.dataset.unwrong]; save(); draw(); toast('已移除'); return; }
      if (e.target.closest('[data-qlist]')) {
        openSheet('選擇題號', `<div class="pad" style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px">${qs.map((x) => { const a = U.ans[`${pid}#${x.n}`]; const c = !a ? '' : (x.a && x.a.includes(a) ? 'ok' : 'ng'); return `<button class="opt ${c}" style="justify-content:center;padding:10px 0" data-gq="${x.n}">${x.n}</button>`; }).join('')}</div>`);
        $('#sheetBody').onclick = (ev) => { const g = ev.target.closest('[data-gq]'); if (g) { hideSheet(); history.replaceState(null, '', '#paper/' + pid + '/' + g.dataset.gq); route(); } };
      }
    };
    view.addEventListener('click', h);
    // 左右滑換題
    swipe(view, (dir) => { const t = n + dir; if (t >= 1 && t <= qs.length && curHash.startsWith('paper/')) go(`paper/${pid}/${t}`, true); });
  }
  let swipeOff = null, paperH = null;
  function swipe(el, cb) {
    if (swipeOff) swipeOff();
    let x0 = null, y0 = null;
    const s = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
    const en = (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 50) cb(dx < 0 ? 1 : -1);
    };
    el.addEventListener('touchstart', s, { passive: true });
    el.addEventListener('touchend', en);
    swipeOff = () => { el.removeEventListener('touchstart', s); el.removeEventListener('touchend', en); swipeOff = null; };
  }
  // 條文 → 考題
  async function openArtExams(lid, a) {
    const list = S.refs[artKey(lid, a.id)] || [];
    openSheet(`📝 ${artLabel(lid, a.id)} 考題 ${list.length}`, '<div class="loading">載入考題…</div>');
    try {
      const idx = await loadExIndex();
      const html = [];
      for (const [pid, n] of list.slice(0, 40)) {
        const m = idx.find((x) => x.id === pid); if (!m) continue;
        const p = await loadPaper(pid); const q = (p.qs || []).find((x) => x.n === n); if (!q) continue;
        html.push(qHTML(m, q, { showSubj: true }));
      }
      const draw = () => {
        Promise.all(list.slice(0, 40).map(async ([pid, n]) => { const m = idx.find((x) => x.id === pid); const p = await loadPaper(pid); const q = (p.qs || []).find((x) => x.n === n); return m && q ? qHTML(m, q, { showSubj: true }) : ''; }))
          .then((h) => { const st = $('#sheetBody').scrollTop; $('#sheetBody').innerHTML = h.join(''); $('#sheetBody').scrollTop = st; });
      };
      $('#sheetBody').innerHTML = html.join('') + (list.length > 40 ? `<div class="hint">僅列前 40 題</div>` : '');
      $('#sheetBody').onclick = async (e) => {
        const b = e.target.closest('[data-pick]');
        if (b) { const [pid, n] = b.dataset.k.split('#'); const p = await loadPaper(pid); const q = p.qs.find((x) => x.n === +n); pick(b, null, q, draw); return; }
        const x = e.target.closest('[data-xr]'); if (x) { const [l, t] = x.dataset.xr.split(':'); go(`law/${l}/${t}`); }
        const uw = e.target.closest('[data-unwrong]'); if (uw) { delete U.wrong[uw.dataset.unwrong]; save(); draw(); }
      };
    } catch (e) { $('#sheetBody').innerHTML = '<div class="empty">考題尚未下載，離線時無法顯示。</div>'; }
  }

  // ---------------- 考題練習模式（m23） ----------------
  // 遮答案作答→揭曉判分；錯題進錯題本且相關條文標「不熟」；申論先寫要點再看參考
  // （站內無官方申論參考答案，參考＝本題相關條文，揭曉後自評熟練度）。
  // 出題池讀共用 data/exam-search.json 索引（法規/年份）＋ exams/index.json（題型），不另複製資料。
  // 進度（題組、作答、申論要點、計時起訖）存 U.practice，隨備份 mobile 欄位帶出。
  let prTimer = null, prPool = null;
  function prSave() { U.practice.updatedAt = Date.now(); saveNow(); }
  function prWeak(refs, on) {
    (refs || []).forEach((r) => {
      if (!S.lawMap.has(r.split(':')[0])) return;
      if (on) { const fl = U.flags[r] = U.flags[r] || {}; fl.weak = true; fl.updatedAt = Date.now(); }
    });
  }
  async function prLoadPool() {
    if (prPool) return prPool;
    const [idx, es] = await Promise.all([loadExIndex(), getJSON('exam-search.json')]);
    const meta = new Map(idx.map((m) => [m.id, m]));
    const laws = new Map();
    const items = [];
    for (const e of es.e || []) {
      const m = meta.get(e[10]); if (!m) continue;
      const refs = [...new Set(String(e[12] || '').split(',').filter(Boolean).map((x) => x.split(':').slice(0, 2).join(':')))];
      refs.forEach((r) => { const lid = r.split(':')[0]; if (S.lawMap.has(lid)) laws.set(lid, (laws.get(lid) || 0) + 1); });
      items.push({ pid: e[10], n: e[11], roc: m.roc, subj: m.subject, type: m.test === 1 ? 'choice' : 'essay', refs });
    }
    prPool = { items, laws: [...laws.entries()].sort((a, b) => b[1] - a[1]) };
    return prPool;
  }
  function prFiltered(cfg) {
    return prPool.items.filter((it) =>
      (!cfg.law || it.refs.some((r) => r.split(':')[0] === cfg.law)) &&
      (!cfg.year || it.roc === +cfg.year) &&
      (cfg.type === 'all' || it.type === cfg.type));
  }
  function prSessionStats(sess) {
    const ans = Object.values(sess.answers || {});
    return {
      total: sess.queue.length,
      done: ans.filter((a) => a.revealed).length,
      choice: ans.filter((a) => a.kind === 'choice' && a.revealed).length,
      right: ans.filter((a) => a.kind === 'choice' && a.revealed && a.ok).length,
      essay: ans.filter((a) => a.kind === 'essay' && a.revealed).length
    };
  }
  async function showPractice() {
    setTitle('考題練習');
    view.innerHTML = '<div class="loading">載入出題索引…</div>';
    try { await prLoadPool(); } catch (e) { view.innerHTML = '<div class="empty">出題索引尚未下載，離線時無法出題。</div>'; return; }
    if (curHash !== 'practice') return;
    const cfg = U.practice.cfg, sess = U.practice.session;
    const years = [...new Set(prPool.items.map((i) => i.roc))].sort((a, b) => b - a);
    const sel = (id, opts, val) => `<select id="${id}" class="pr-sel">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    let html = '<div class="sec-h">🎯 考題練習模式</div><div class="hint" style="padding-top:0">遮答案作答，揭曉後判分；答錯進錯題本，相關條文自動標「不熟」。申論題先寫要點，再看相關條文參考並自評。進度自動保存，可中途離開續作。</div>';
    if (sess && !sess.finished) {
      const st = prSessionStats(sess);
      html += `<div class="list"><div class="row"><div class="main"><div class="nm">進行中的練習</div><div class="sub">第 ${Math.min(sess.i + 1, st.total)}/${st.total} 題・已揭曉 ${st.done}・選擇答對 ${st.right}/${st.choice}</div></div></div></div>`
        + '<button class="btn" id="prResume">▶ 繼續練習</button><button class="btn sec" id="prDrop">放棄這一組</button>';
    }
    html += '<div class="sec-h">出題設定</div><div class="list">'
      + `<div class="set-row"><span>法規</span>${sel('prLaw', [['', '全部法規'], ...prPool.laws.map(([id, n]) => [id, `${lawName(id)}（${n}）`])], cfg.law)}</div>`
      + `<div class="set-row"><span>年份</span>${sel('prYear', [['', '全部年份'], ...years.map((y) => [y, y + ' 年'])], cfg.year)}</div>`
      + `<div class="set-row"><span>題型</span>${sel('prType', [['all', '選擇＋申論'], ['choice', '選擇題'], ['essay', '申論題']], cfg.type)}</div>`
      + `<div class="set-row"><span>題數</span>${sel('prN', [[5, '5 題'], [10, '10 題'], [20, '20 題'], [30, '30 題']], cfg.n)}</div>`
      + `<div class="set-row"><span>計時</span>${sel('prTimerSel', [['off', '不計時'], ['up', '計時（正數）'], [10, '限時 10 分'], [20, '限時 20 分'], [30, '限時 30 分'], [60, '限時 60 分']], cfg.timer)}</div>`
      + '</div><div class="hint" id="prCount"></div>'
      + '<button class="btn" id="prStart">開始練習</button>'
      + `<button class="btn sec" data-go="exam/wrong">錯題本（${Object.keys(U.wrong).length}）</button>`;
    view.innerHTML = html;
    const readCfg = () => {
      cfg.law = $('#prLaw').value; cfg.year = $('#prYear').value; cfg.type = $('#prType').value;
      cfg.n = +$('#prN').value; cfg.timer = $('#prTimerSel').value;
      prSave();
      const pool = prFiltered(cfg);
      const c = pool.filter((i) => i.type === 'choice').length;
      $('#prCount').textContent = `符合條件 ${pool.length} 題（選擇 ${c}・申論 ${pool.length - c}），隨機抽 ${Math.min(cfg.n, pool.length)} 題。`;
      return pool;
    };
    ['prLaw', 'prYear', 'prType', 'prN', 'prTimerSel'].forEach((id) => { $('#' + id).onchange = readCfg; });
    readCfg();
    const rs = $('#prResume'); if (rs) rs.onclick = () => go('practice/run');
    const dr = $('#prDrop'); if (dr) dr.onclick = () => { if (confirm('放棄進行中的練習？（已判分的錯題與不熟標記保留）')) { U.practice.session = null; prSave(); showPractice(); } };
    $('#prStart').onclick = () => {
      const pool = readCfg().slice();
      if (!pool.length) { toast('沒有符合條件的題目'); return; }
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const queue = pool.slice(0, cfg.n);
      U.practice.session = {
        queue, i: 0, answers: {}, startedAt: Date.now(), finished: false,
        timer: cfg.timer, deadline: /^\d+$/.test(cfg.timer) ? Date.now() + (+cfg.timer) * 60000 : 0,
        cfg: { ...cfg }
      };
      prSave();
      go('practice/run');
    };
    restoreScroll();
  }
  function prFmtMs(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  async function showPracticeRun() {
    const sess = U.practice.session;
    if (!sess || !sess.queue.length) { go('practice', true); return; }
    setTitle('考題練習');
    sess.i = Math.min(Math.max(0, sess.i), sess.queue.length - 1);
    const item = sess.queue[sess.i];
    const k = `${item.pid}#${item.n}`;
    view.innerHTML = '<div class="loading">載入題目…</div>';
    let q, m;
    try {
      const [idx, p] = await Promise.all([loadExIndex(), loadPaper(item.pid)]);
      m = idx.find((x) => x.id === item.pid);
      q = (p.qs || []).find((x) => x.n === item.n);
    } catch (e) { view.innerHTML = '<div class="empty">此題尚未下載，離線時無法顯示。</div>'; return; }
    if (!q || curHash !== 'practice/run') return;
    const refs = (q.refs && q.refs.length ? q.refs : item.refs).filter((r) => S.lawMap.has(r.split(':')[0]));
    const draw = () => {
      const a = sess.answers[k] || {};
      const st = prSessionStats(sess);
      const isChoice = !!(q.o && q.o.length);
      let body = '';
      if (isChoice) {
        body = `<div class="opts">${q.o.map((o, i) => {
          const L = 'ABCDE'[i];
          let cls = '';
          if (a.revealed) { if (q.a && q.a.includes(L)) cls = 'ok'; else if (a.pick === L) cls = 'ng'; }
          else if (a.pick === L) cls = 'sel';
          return `<button class="opt ${cls}" data-pr-pick="${L}" ${a.revealed ? 'disabled' : ''}><b>${L}</b><span>${esc(o)}</span></button>`;
        }).join('')}</div>`;
        if (!a.revealed) body += `<button class="btn" id="prReveal" ${a.pick ? '' : 'disabled'}>揭曉答案・判分</button>`;
        else body += `<div class="pr-verdict ${a.ok ? 'ok' : 'ng'}">${a.ok ? '✅ 答對' : `❌ 答錯，答案 ${esc(q.a || '')}；已進錯題本，相關條文標「不熟」`}</div>`;
      } else {
        body = `<div class="sec-h" style="padding-left:0">先寫要點（自動保存）</div>
          <textarea class="note" id="prEssay" placeholder="爭點、構成要件、涵攝、結論…" ${a.revealed ? 'readonly' : ''}>${esc(a.essay || '')}</textarea>`;
        if (!a.revealed) body += '<button class="btn" id="prReveal">寫好了，看參考</button>';
        else {
          body += `<div class="pr-ref"><b>參考（相關條文）</b><div class="hint" style="padding:4px 0">站內無官方申論參考答案；請點相關條文對照自己寫的要點，再自評。</div>`
            + (refs.length ? `<div class="q-refs">${refs.map((r) => { const [l, t] = r.split(':'); return `<button data-xr="${esc(r)}">${esc(artLabel(l, t))}</button>`; }).join('')}</div>` : '<div class="hint">本題無相關條文掛載。</div>')
            + `</div><div class="sec-h" style="padding-left:0">自評</div><div class="seg" style="padding-left:0">
              ${[['good', '熟練'], ['mid', '普通'], ['weak', '不熟']].map(([v, t]) => `<button data-pr-grade="${v}" class="${a.grade === v ? 'on' : ''}">${t}</button>`).join('')}</div>`
            + (a.grade === 'weak' ? '<div class="pr-verdict ng">已進錯題本，相關條文標「不熟」</div>' : '');
        }
      }
      if (a.revealed && isChoice && refs.length)
        body += `<div class="q-refs">${refs.map((r) => { const [l, t] = r.split(':'); return `<button data-xr="${esc(r)}">${esc(artLabel(l, t))}</button>`; }).join('')}</div>`;
      const last = sess.i >= sess.queue.length - 1;
      view.innerHTML = `<div class="score">第 ${sess.i + 1}/${sess.queue.length} 題・已揭曉 ${st.done}・選擇答對 ${st.right}/${st.choice}${sess.timer !== 'off' ? `・<span id="prClock">--:--</span>` : ''}</div>
        <div class="prog"><i style="width:${Math.round(st.done / st.total * 100)}%"></i></div>
        <div class="q-card"><div class="q-meta"><span>${item.roc}年 ${esc(examLabel(m))}・${esc(item.subj)}・第 ${q.n} 題（${isChoice ? '選擇' : '申論'}）</span></div>
        <div class="q-txt">${esc(q.q)}</div>${body}</div>
        <div class="q-nav"><button data-pr-nav="-1" ${sess.i <= 0 ? 'disabled' : ''}>‹ 上一題</button>
        <button data-pr-nav="0">設定・進度</button>
        <button class="pri" data-pr-nav="1">${last ? '完成 ✓' : '下一題 ›'}</button></div>`;
      const tick = () => {
        const el = $('#prClock'); if (!el) return;
        if (sess.deadline) {
          const left = sess.deadline - Date.now();
          el.textContent = '剩 ' + prFmtMs(left);
          el.classList.toggle('pr-timeup', left <= 0);
          if (left <= 0 && !sess.timeUpNoted) { sess.timeUpNoted = true; prSave(); toast('⏰ 時間到，可繼續作答或按完成'); }
        } else el.textContent = '已用 ' + prFmtMs(Date.now() - sess.startedAt);
      };
      if (prTimer) clearInterval(prTimer);
      if (sess.timer !== 'off') { tick(); prTimer = setInterval(tick, 1000); }
      const ta = $('#prEssay');
      if (ta) ta.oninput = () => { const cur = sess.answers[k] = sess.answers[k] || { kind: 'essay' }; cur.essay = ta.value; prSave(); };
      view.querySelectorAll('[data-pr-pick]').forEach((b) => {
        b.onclick = () => { const cur = sess.answers[k] = sess.answers[k] || { kind: 'choice' }; if (cur.revealed) return; cur.pick = b.dataset.prPick; prSave(); draw(); };
      });
      const rv = $('#prReveal');
      if (rv) rv.onclick = () => {
        const cur = sess.answers[k] = sess.answers[k] || { kind: isChoice ? 'choice' : 'essay' };
        cur.kind = isChoice ? 'choice' : 'essay';
        cur.revealed = true; cur.at = Date.now();
        if (isChoice) {
          cur.ok = !!(q.a && q.a.includes(cur.pick));
          U.ans[k] = cur.pick;
          if (cur.ok) delete U.wrong[k];
          else { U.wrong[k] = 1; prWeak(refs, true); }
        }
        prSave(); draw();
      };
      view.querySelectorAll('[data-pr-grade]').forEach((b) => {
        b.onclick = () => {
          const cur = sess.answers[k]; cur.grade = b.dataset.prGrade;
          if (cur.grade === 'weak') { U.wrong[k] = 1; prWeak(refs, true); }
          else if (cur.grade === 'good') delete U.wrong[k];
          prSave(); draw();
        };
      });
      view.querySelectorAll('[data-pr-nav]').forEach((b) => {
        b.onclick = () => {
          const d = +b.dataset.prNav;
          if (d === 0) { go('practice'); return; }
          if (d === 1 && sess.i >= sess.queue.length - 1) { sess.finished = true; sess.finishedAt = Date.now(); prSave(); showPracticeDone(); return; }
          sess.i = Math.min(sess.queue.length - 1, Math.max(0, sess.i + d));
          prSave(); showPracticeRun();
        };
      });
      view.querySelectorAll('[data-xr]').forEach((b) => {
        b.onclick = () => { const [l, t] = b.dataset.xr.split(':'); previewArt(l, t); };
      });
    };
    draw();
    window.scrollTo(0, 0);
  }
  function showPracticeDone() {
    const sess = U.practice.session;
    if (!sess) { go('practice', true); return; }
    setTitle('練習完成');
    const st = prSessionStats(sess);
    const used = prFmtMs((sess.finishedAt || Date.now()) - sess.startedAt);
    const wrongItems = sess.queue.filter((it) => U.wrong[`${it.pid}#${it.n}`]);
    view.innerHTML = `<div class="sec-h">🎯 練習完成</div>
      <div class="list">
        <div class="row"><div class="main"><div class="nm">選擇題答對 ${st.right}/${st.choice}${st.choice ? `（${Math.round(st.right / st.choice * 100)}%）` : ''}</div><div class="sub">申論 ${st.essay} 題・共 ${st.total} 題・用時 ${used}</div></div></div>
        <div class="row"><div class="main"><div class="nm">本組錯題 ${wrongItems.length} 題</div><div class="sub">已進錯題本，相關條文標「不熟」，可在複習頁批次管理</div></div></div>
      </div>
      <button class="btn" data-go="practice">再來一組</button>
      <button class="btn sec" data-go="exam/wrong">看錯題本</button>
      <button class="btn sec" data-go="marks/weak">看不熟清單</button>`;
    window.scrollTo(0, 0);
  }

  // ---------------- 書籤／筆記／歷史 ----------------
  // 批次管理（m27）：重要/不熟/隱藏清單多選，批次還原/移除/標記/隱藏
  let batchMode = false, batchList = '', batchSel = new Set();
  function batchToolbar(f, total) {
    if (!['imp', 'weak', 'hidden'].includes(f) || !total) return '';
    if (!batchMode) return '<button class="btn sec" id="batchEnter">☑ 批次管理（多選）</button>';
    const acts = f === 'hidden'
      ? [['unhide', '還原顯示'], ['imp', '標重要'], ['weak', '標不熟']]
      : f === 'imp'
        ? [['unimp', '移除重要'], ['weak', '標不熟'], ['hide', '隱藏']]
        : [['unweak', '移除不熟'], ['imp', '標重要'], ['hide', '隱藏']];
    return `<div class="batch-bar"><span>已選 ${batchSel.size}/${total}</span>
      <button data-batch-all="1">${batchSel.size === total ? '取消全選' : '全選'}</button>
      ${acts.map(([v, t]) => `<button data-batch-act="${v}" ${batchSel.size ? '' : 'disabled'}>${t}</button>`).join('')}
      <button data-batch-exit="1">完成</button></div>`;
  }
  function batchApply(f, act) {
    const keys = [...batchSel];
    if (!keys.length) return;
    if ((act === 'hide' || act.startsWith('un')) && act !== 'unhide' && !confirm(`確定對 ${keys.length} 條執行此批次操作？`)) return;
    keys.forEach((k) => {
      const fl = U.flags[k] = U.flags[k] || {};
      if (act === 'unhide') delete U.hidden[k];
      else if (act === 'hide') U.hidden[k] = { t: Date.now() };
      else if (act === 'imp') { fl.imp = true; fl.updatedAt = Date.now(); }
      else if (act === 'weak') { fl.weak = true; fl.updatedAt = Date.now(); }
      else if (act === 'unimp') { delete fl.imp; fl.updatedAt = Date.now(); }
      else if (act === 'unweak') { delete fl.weak; fl.updatedAt = Date.now(); }
      if (!fl.imp && !fl.weak) delete U.flags[k];
    });
    saveNow();
    view.dataset.law = '';
    batchSel.clear();
    toast(`已批次處理 ${keys.length} 條`);
    showMarks(f);
  }
  function showMarks(f, sub) {
    if (batchList !== f) { batchList = f; batchMode = false; batchSel.clear(); }
    setTitle('書籤與筆記');
    const hlCount = Object.values(U.highlights).reduce((n, v) => n + v.length, 0);
    const impN = Object.values(U.flags).filter((f) => f.imp).length;
    const weakN = Object.values(U.flags).filter((f) => f.weak).length;
    const tabs = [...(!IS_LABOR && window.SixLawsMy ? [['q', `❓ 疑問 ${SixLawsMy.qOpenCount()}`], ['titles', `🧭 我的標題 ${Object.keys(SixLawsMy.allTitles()).length}`]] : []), ['mark', `★ 書籤 ${Object.keys(U.marks).length}`], ['note', `✎ 筆記 ${Object.keys(U.notes).length}`], ['hl', `🖍 畫線 ${hlCount}`], ['imp', `★ 重要 ${impN}`], ['weak', `不熟 ${weakN}`], ['hidden', `隱藏 ${Object.keys(U.hidden).length}`], ['hist', '最近閱讀']];
    let html = `<div class="seg">${tabs.map(([k, t]) => `<button data-go="marks/${k}" class="${f === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const row = (k, sub) => { const [lid, art] = k.split(':'); if (!S.lawMap.has(lid)) return '';
      if (batchMode && ['imp', 'weak', 'hidden'].includes(f))
        return `<button class="row batch-row${batchSel.has(k) ? ' sel' : ''}" data-batch-key="${esc(k)}"><span class="batch-check">${batchSel.has(k) ? '☑' : '☐'}</span><div class="main"><div class="nm">${esc(artLabel(lid, art))}</div><div class="sub">${esc(sub || '')}</div></div></button>`;
      return `<button class="row" data-go="law/${lid}/${art}"><div class="main"><div class="nm">${esc(artLabel(lid, art))}</div><div class="sub">${esc(sub || '')}</div></div><span class="chev">›</span></button>`; };
    let keys;
    if (f === 'mark') {
      keys = Object.entries(U.marks).sort((a, b) => b[1].t - a[1].t);
      html += keys.length ? `<div class="list">${keys.map(([k, v]) => row(k, (v.ti ? v.ti + '｜' : '') + v.c)).join('')}</div>` : '<div class="empty">條文右上角 ☆ 可加入書籤</div>';
    } else if (f === 'q' && window.SixLawsMy) {
      const all = Object.entries(SixLawsMy.load().q).sort((x, y) => (x[1].done - y[1].done) || ((y[1].updatedAt || 0) - (x[1].updatedAt || 0)));
      html += all.length ? `<div class="hint">未解決在前；點入條文按「❓ 疑問」勾已解決，逐條清掉。</div><div class="list">${all.map(([k, v]) => row(k, (v.done ? '✅ 已解決｜' : '❓ 未解決｜') + (v.text || ''))).join('')}</div>` : '<div class="empty">條文下方「❓ 疑問」可標疑問、寫專屬筆記</div>';
    } else if (f === 'titles' && window.SixLawsMy) {
      const cl = SixLawsMy.clusters();
      const names = Object.keys(cl).sort((a, b) => cl[b].keys.length - cl[a].keys.length);
      html += '<div class="hint">集中筆記：依我的標題聚類，散亂標題形成中心；點條文回法條，關鍵字回大六法速查。</div>';
      html += names.length ? names.map((n) => {
        const c = cl[n];
        const kws = String(c.keywords || '').split(/[\s、,，]+/).filter(Boolean);
        return `<div class="sec-h">🧭 ${esc(n)}（${c.keys.length} 條）${kws.length ? '・關鍵字 ' + kws.map((w) => `<a href="../#search:${encodeURIComponent(w)}">${esc(w)}</a>`).join(' ') : ''}</div>`
          + (c.keys.length ? `<div class="list">${c.keys.map((k) => row(k, (U.notes[k] || '') + (SixLawsMy.qFor(k) && !SixLawsMy.qFor(k).done ? ' ❓' : ''))).join('')}</div>` : '<div class="empty">尚無連結條文</div>');
      }).join('') : '<div class="empty">條文下方「🧭 我的標題」開標題，連結會集中到這裡</div>';
    } else if (f === 'note') {
      keys = Object.entries(U.notes);
      html += keys.length ? `<div class="list">${keys.map(([k, v]) => row(k, v)).join('')}</div>` : '<div class="empty">條文下方「✎ 筆記」可寫筆記</div>';
    } else if (f === 'hl') {
      // 五色複習清單：依顏色篩選、依法規分組，點入跳回條文並定位該畫線
      const cols = hlColors();
      const all = [];
      Object.entries(U.highlights).forEach(([k, v]) => v.forEach((h) => all.push([k, h])));
      const cntOf = (id) => all.filter(([, h]) => h.color === id).length;
      const legacyCols = [...new Set(all.map(([, h]) => h.color))].filter((id) => !cols.some((c) => c.id === id))
        .map((id) => ({ id, label: hlLabel(id), bg: (HL_EXTRA.find((c) => c.id === id) || palOf(id)).bg }));
      html += `<div class="seg"><button data-go="marks/hl" class="${!sub ? 'on' : ''}">全部 ${all.length}</button>${[...cols, ...legacyCols].map((c) => `<button data-go="marks/hl/${c.id}" class="${sub === c.id ? 'on' : ''}" style="background:${sub === c.id ? '' : c.bg}">${esc(c.label)} ${cntOf(c.id)}</button>`).join('')}</div>`;
      const items = all.filter(([, h]) => !sub || h.color === sub);
      items.sort((x, y) => {
        const [lx, ax] = x[0].split(':'), [ly, ay] = y[0].split(':');
        return lawName(lx).localeCompare(lawName(ly), 'zh-Hant') || artSortKey(ax) - artSortKey(ay) || (x[1].start || 0) - (y[1].start || 0);
      });
      if (!items.length) {
        html += '<div class="empty">在條文中選取字句，即可畫螢光筆重點</div>';
      } else {
        let curLid = '';
        items.forEach(([k, h]) => {
          const [lid, art] = k.split(':');
          if (!S.lawMap.has(lid)) return;
          if (lid !== curLid) { if (curLid) html += '</div>'; curLid = lid; html += `<div class="sec-h">${esc(lawName(lid))}（${items.filter(([kk]) => kk.split(':')[0] === lid).length}）</div><div class="list">`; }
          const meta = cols.find((c) => c.id === h.color) || HL_EXTRA.find((c) => c.id === h.color) || {};
          html += `<button class="row" data-go="law/${lid}/${art}/hl:${esc(h.id)}"><div class="main"><div class="nm">${esc(artLabel(lid, art))} <span class="hl-chip" style="background:${meta.bg || ''}">${esc(hlLabel(h.color))}</span></div><div class="sub">${esc(h.text)}</div></div><span class="chev">›</span></button>`;
        });
        if (curLid) html += '</div>';
      }
    } else if (f === 'imp' || f === 'weak') {
      keys = Object.entries(U.flags).filter(([, v]) => v[f]).sort((x, y) => x[0].localeCompare(y[0]));
      html += batchToolbar(f, keys.length);
      html += keys.length ? `<div class="list">${keys.map(([k]) => row(k, (U.notes[k] || '') + ((U.photos[k] || []).length ? ` 📷${U.photos[k].length}` : ''))).join('')}</div>` : `<div class="empty">條文下方「${f === 'imp' ? '★ 重要' : '不熟'}」可標記，彙整於此</div>`;
    } else if (f === 'hidden') {
      keys = Object.entries(U.hidden).sort((x, y) => y[1].t - x[1].t);
      html += batchToolbar(f, keys.length);
      html += keys.length ? `<div class="list">${keys.map(([k]) => { const [lid, art] = k.split(':'); if (!S.lawMap.has(lid)) return '';
        if (batchMode) return row(k, U.notes[k] || '（無筆記）');
        return `<div class="row"><button class="main" data-go="law/${lid}/${art}" style="text-align:left"><div class="nm">${esc(artLabel(lid, art))}</div><div class="sub">${esc(U.notes[k] || '（無筆記）')}</div></button><button class="pill" style="font-size:14px;padding:6px 14px" data-unhide="${esc(k)}">還原顯示</button></div>`; }).join('')}</div>` : '<div class="empty">尚無隱藏條文（條文下方「隱藏」，建議先寫筆記）</div>';
    } else {
      html += U.hist.length ? `<div class="list">${U.hist.map((k) => row(k, '')).join('')}</div><button class="btn sec" id="clrHist">清除閱讀紀錄</button>` : '<div class="empty">尚無閱讀紀錄</div>';
    }
    view.innerHTML = html;
    const c = $('#clrHist'); if (c) c.onclick = () => { U.hist = []; save(); showMarks('hist'); };
    view.querySelectorAll('[data-unhide]').forEach((b) => {
      b.onclick = () => { delete U.hidden[b.dataset.unhide]; saveNow(); view.dataset.law = ''; toast('已還原顯示'); showMarks('hidden'); };
    });
    const be2 = $('#batchEnter');
    if (be2) be2.onclick = () => { batchMode = true; batchSel.clear(); showMarks(f, sub); };
    view.querySelectorAll('[data-batch-key]').forEach((b) => {
      b.onclick = () => { const k = b.dataset.batchKey; batchSel.has(k) ? batchSel.delete(k) : batchSel.add(k); showMarks(f, sub); };
    });
    view.querySelectorAll('[data-batch-all]').forEach((b) => {
      b.onclick = () => {
        const all = [...view.querySelectorAll('[data-batch-key]')].map((x) => x.dataset.batchKey);
        if (batchSel.size === all.length) batchSel.clear(); else all.forEach((k) => batchSel.add(k));
        showMarks(f, sub);
      };
    });
    view.querySelectorAll('[data-batch-act]').forEach((b) => { b.onclick = () => batchApply(f, b.dataset.batchAct); });
    view.querySelectorAll('[data-batch-exit]').forEach((b) => {
      b.onclick = () => { batchMode = false; batchSel.clear(); showMarks(f, sub); };
    });
    restoreScroll();
  }

  // ---------------- 同步備份（匯出／匯入 JSON，與桌機版同格式） ----------------
  // 靜態站無後端：備份檔存 iCloud Drive 等雲端硬碟，另一裝置匯入即同步；
  // 匯入採合併（較新者勝、聯集保留），不覆蓋遺失。格式與桌機版 exportJSON 相同，
  // 另附 mobile 欄位完整保存手機版資料（標記/隱藏/自訂條文/照片等）。
  async function buildBackup() {
    const photosData = {};
    for (const list of Object.values(U.photos)) for (const ph of list) {
      const d = await photoGet(ph.id);
      if (d) photosData[ph.id] = d;
    }
    const pdfsData = {};
    for (const list of Object.values(U.pdfs)) for (const ph of list) {
      const d = await photoGet(ph.id);
      if (d) pdfsData[ph.id] = d;
    }
    const audiosData = {};
    for (const list of Object.values(U.audios)) for (const au of list) {
      const d = await photoGet(au.id);
      if (d) audiosData[au.id] = d;
    }
    const notes = {}, bookmarks = {};
    Object.entries(U.notes).forEach(([k, v]) => { notes[k] = { content: v, updatedAt: U.noteAt[k] || Date.now() }; });
    Object.entries(U.marks).forEach(([k, v]) => { bookmarks[k] = { updatedAt: v.t || Date.now() }; });
    const colorLabels = { orange: '例外', green: '要件', pink: '爭點', yellow: '重點', grassorange: '分類' };
    if (U.set.hlCustom && U.set.hlCustom.color && !(U.set.hlCustom.color in colorLabels)) colorLabels[U.set.hlCustom.color] = U.set.hlCustom.label; // 舊第六色標籤保留
    return {
      version: 1, updatedAt: Date.now(),
      highlights: U.highlights, notes, bookmarks,
      customLinks: [], customTitles: {}, stickies: {}, attachments: {}, userIssues: {},
      rulingMarks: {}, userTerms: {}, examMarks: {}, mastered: {}, tombstones: {},
      settings: { colorLabels },
      mobile: JSON.parse(JSON.stringify(U)),
      photosData, pdfsData, audiosData
    };
  }
  async function backupFile() {
    const snap = await buildBackup();
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const name = `${ED_NAME}_筆記備份_${stamp}.json`;
    const blob = new Blob([JSON.stringify(snap)], { type: 'application/json;charset=utf-8' });
    return { snap, blob, name };
  }
  function markExported(snap, verb) {
    U.backup = U.backup || {};
    U.backup.exportedAt = Date.now();
    delete U.backup.snoozeDate;
    saveNow();
    if (curHash === 'more') { const y = window.scrollY; showMore(); window.scrollTo(0, y); }
    const bn = document.querySelector('.backup-banner'); if (bn) bn.remove();
    toast(`已${verb}備份（畫線 ${Object.values(U.highlights).reduce((n, v) => n + v.length, 0)}、筆記 ${Object.keys(U.notes).length}、照片 ${Object.keys(snap.photosData).length}、PDF ${Object.keys(snap.pdfsData || {}).length} 個 ${fmtBytes(pdfTotalBytes())}）`);
  }
  async function exportBackup() {
    const { snap, blob, name } = await backupFile();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    markExported(snap, '匯出');
  }
  // 一鍵分享備份檔：優先系統分享（存 iCloud Drive／檔案／傳另一裝置），不支援則直接下載。
  async function shareBackup() {
    const { snap, blob, name } = await backupFile();
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: ED_NAME + '備份' });
        markExported(snap, '分享');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('已取消分享，尚未備份'); return; }
        // 其他錯誤落到下載
      }
    }
    await exportBackup();
  }
  function mergeByIdList(cur, inc) {
    const byId = new Map((cur || []).map((x) => [x.id, x]));
    for (const x of inc || []) {
      const ex = byId.get(x.id);
      if (!ex || (x.updatedAt || 0) > (ex.updatedAt || 0)) byId.set(x.id, x);
    }
    return [...byId.values()];
  }
  async function importBackup(file) {
    const raw = JSON.parse(await file.text());
    const inc = raw.mobile || null;
    let hlN = 0, noteN = 0;
    // 畫線：桌機/手機共通欄位，依 id 合併
    for (const [k, list] of Object.entries(raw.highlights || {})) {
      const before = (U.highlights[k] || []).length;
      U.highlights[k] = mergeByIdList(U.highlights[k], list).sort((x, y) => x.start - y.start);
      hlN += Math.max(0, U.highlights[k].length - before);
      if (!U.highlights[k].length) delete U.highlights[k];
    }
    // 筆記：桌機格式 {content,updatedAt} 或手機 mobile.notes
    const incNotes = {};
    Object.entries(raw.notes || {}).forEach(([k, v]) => { incNotes[k] = typeof v === 'string' ? { content: v, updatedAt: 0 } : v; });
    if (inc) Object.entries(inc.notes || {}).forEach(([k, v]) => { incNotes[k] = { content: v, updatedAt: (inc.noteAt || {})[k] || 0 }; });
    for (const [k, v] of Object.entries(incNotes)) {
      if (!v.content) continue;
      if (!U.notes[k] || (v.updatedAt || 0) > (U.noteAt[k] || 0)) { U.notes[k] = v.content; U.noteAt[k] = v.updatedAt || Date.now(); noteN++; }
    }
    if (inc) {
      for (const [k, v] of Object.entries(inc.marks || {})) if (!U.marks[k]) U.marks[k] = v;
      for (const bucket of ['flags', 'hidden', 'customArts']) {
        for (const [k, v] of Object.entries(inc[bucket] || {})) {
          const ex = U[bucket][k];
          const t = (x) => (x && (x.updatedAt || x.t)) || 0;
          if (!ex || t(v) > t(ex)) U[bucket][k] = v;
        }
      }
      for (const [lid, list] of Object.entries(inc.customNew || {})) {
        U.customNew[lid] = mergeByIdList(U.customNew[lid], list);
      }
      for (const [k, list] of Object.entries(inc.photos || {})) {
        U.photos[k] = mergeByIdList(U.photos[k], list);
      }
      for (const [k, list] of Object.entries(inc.pdfs || {})) {
        U.pdfs[k] = mergeByIdList(U.pdfs[k], list);
      }
      for (const [k, list] of Object.entries(inc.audios || {})) {
        U.audios[k] = mergeByIdList(U.audios[k], list);
      }
      for (const [id, v] of Object.entries(inc.hiddenLaws || {})) if (!U.hiddenLaws[id]) U.hiddenLaws[id] = v;
      for (const [id, v] of Object.entries(inc.addedLaws || {})) if (!U.addedLaws[id]) U.addedLaws[id] = v; // 匯入聯集合併
      U.inbox = mergeByIdList(U.inbox, inc.inbox || []);
      if (inc.set && inc.set.hlCustom) U.set.hlCustom = inc.set.hlCustom;
      for (const [k, v] of Object.entries(inc.ans || {})) if (!(k in U.ans)) U.ans[k] = v;
      for (const [k, v] of Object.entries(inc.wrong || {})) if (!(k in U.wrong)) U.wrong[k] = v;
      if (inc.practice && (inc.practice.updatedAt || 0) > (U.practice.updatedAt || 0)) U.practice = inc.practice;
      for (const [k, v] of Object.entries(inc.starOv || {})) { const ex = U.starOv[k]; if (!ex || (v.updatedAt || 0) > (ex.updatedAt || 0)) U.starOv[k] = v; }
    }
    let photoN = 0;
    for (const [id, dataUrl] of Object.entries(raw.photosData || {})) {
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) { await photoPut(id, dataUrl); photoN++; }
    }
    for (const [id, dataUrl] of Object.entries(raw.pdfsData || {})) {
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:application/pdf')) { await photoPut(id, dataUrl); photoN++; }
    }
    for (const [id, dataUrl] of Object.entries(raw.audiosData || {})) {
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:audio/')) { await photoPut(id, dataUrl); photoN++; }
    }
    computeSet();
    U.backup = U.backup || {};
    U.backup.importedAt = Date.now(); // 匯入時間以本機為準；不倒退 exportedAt
    saveNow();
    return { hlN, noteN, photoN };
  }

  // ---------------- 設定與離線 ----------------
  function showMore() {
    setTitle('設定');
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, t]) => `<button data-set="${key}" data-v="${v}" class="${String(U.set[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    view.innerHTML = `
      <div class="sec-h">閱讀</div>
      <div class="list">
        <div class="set-row"><span>字級</span>${seg('fs', [[15, '小'], [17, '中'], [19, '大'], [22, '特大']])}</div>
        <div class="set-row"><span>主題</span>${seg('theme', [['light', '亮'], ['sepia', '米'], ['dark', '暗']])}</div>
        <div class="set-row"><span>字型</span>${seg('font', [['sans', '黑體'], ['serif', '明體'], ['kai', '楷體'], ['heavy', '粗黑']])}</div>
        <div class="set-row"><span>顯示題旨</span>${seg('ti', [[true, '開'], [false, '關']])}</div>
        <div class="set-row"><span>加強重點</span>${seg('emph', [[false, '關'], [true, '開']])}</div>
        <div class="set-row"><span>隱藏已廢止判例</span>${seg('hideAb', [[true, '隱藏'], [false, '顯示']])}</div>
        ${IS_LABOR ? `<div class="set-row"><span>法規範圍</span><span class="sub">勞動四法起步共 ${S.set.length} 部${Object.keys(U.hiddenLaws).length ? `（已隱藏 ${Object.keys(U.hiddenLaws).length} 部）` : ''}</span></div>`
          : `<div class="set-row"><span>法規範圍</span>${seg('all', [[false, `國考 ${Array.from(S.cnt.keys()).filter((id) => S.lawMap.has(id)).length} 部`], [true, `全部 ${S.catalog.length} 部`]])}</div>`}
      </div>
      ${IS_LABOR ? `<div class="sec-h">勞動小六法：先全給，再刪減</div>
      <div class="hint">lm1 勞動四法＋民法僱傭節錄起步，其他勞動法規在選法清單加入；隱藏整部可還原，筆記畫線不刪。</div>
      ${Object.keys(U.hiddenLaws).length ? `<div class="list">${Object.keys(U.hiddenLaws).filter((id) => S.lawMap.has(id)).map((id) => `<div class="set-row"><span>${esc(lawName(id))}</span><button class="pill" style="font-size:14px;padding:6px 14px" data-unhide-law-set="${esc(id)}">還原顯示</button></div>`).join('')}</div>` : ''}`
      : `<div class="sec-h">小六法內容：先精簡，再自己加</div>
      <div class="hint">預設只放條文、你的筆記重點畫線與憲釋（釋字＋憲法法庭判決）。需要參考資料時，逐項加回：</div>
      <div class="list">
        <div class="set-row"><span>比較法</span>${seg('showForeign', [[false, '不預放'], [true, '加回']])}</div>
        <div class="set-row"><span>立法理由・沿革</span>${seg('showReason', [[false, '不預放'], [true, '加回']])}</div>
        <div class="set-row"><span>一般判決・函釋・裁決・大法庭</span>${seg('showJudgments', [[false, '不預放'], [true, '加回']])}</div>
      </div>`}
      <div class="sec-h">🖍 螢光筆五色（條文中選取字句即可畫線，點已畫線處可改色或取消）</div>
      <div class="list">
        ${HL_FIXED.map((c) => `<div class="set-row"><span><span class="hl-chip" style="background:${c.bg}">${esc(c.label)}</span></span><span class="sub">${esc(c.name)}色</span></div>`).join('')}
        <div class="set-row"><span class="sub">五色定版；舊第六色畫線仍顯示、不遺失（複習頁可依舊色篩選）</span></div>
      </div>
      <div class="sec-h">大小六法同步（使用者勾選）</div>
      <div class="hint">只同步勾選項目；未勾選只留本版，不刪資料。筆記重點最終回歸大六法。</div>
      <div class="list">${[['notes','筆記'],['highlights','畫線重點'],['marks','書籤']].map(([k,t])=>`<div class="set-row"><span>${t}</span><button class="pill" data-syncsel="${k}">${U.set.syncSel[k]?'☑ 同步':'☐ 不同步'}</button></div>`).join('')}</div>
      <div class="sec-h">同步備份（筆記・畫線・照片・標記・自訂條文）</div>
      <div class="hint">靜態站無即時雲端同步：點「一鍵分享備份檔」存到 iCloud Drive／檔案，另一裝置（手機/桌機版）匯入即同步；匯入採合併，不覆蓋既有資料。有未備份變更時開啟會提醒（可今日不再提醒），續讀分頁顯示紅點。</div>
      <div class="list"><div class="set-row"><span>備份狀態</span><span class="sub" id="backupStatus">${esc(backupStatusText())}</span></div></div>
      <button class="btn" id="btnShare">一鍵分享備份檔</button>
      <button class="btn sec" id="btnExport">下載備份 JSON</button>
      <label class="btn sec note-file-btn" style="display:flex;align-items:center;justify-content:center">匯入備份（合併）<input type="file" id="importFile" accept="application/json,.json" hidden></label>
      <div class="sec-h">條文星級</div>
      <div class="hint">★–★★★ 為 AI 依站內訊號評級（非逐條閱讀評級）：分數＝考題掛載×4＋判解（上限30）＋問題意識×6＋裁決掛載（上限20）÷2＋函釋掛載（上限40）÷8，≥25 為★★★、≥8 為★★、其餘★。範圍：核心法典＋國考曾引用法規＋勞動法群（勞動主法與有函釋之法規，勞動法規命令不逐條評級）${S.stars ? `，目前涵蓋 ${Object.keys(S.stars).length} 部法律 ${Object.values(S.stars).reduce((n, v) => n + Object.keys(v).length, 0).toLocaleString()} 條` : ''}；其餘法規未評級。點條文旁的星可自訂星級（或不顯示），自訂優先於 AI 並隨備份保存；目前自訂 ${Object.keys(U.starOv).length} 條。</div>
      ${Object.keys(U.starOv).length ? '<button class="btn sec" id="btnStarResetAll">清除全部自訂星級（回復 AI）</button>' : ''}
      <div class="sec-h">離線下載（下載後無網路也能用）</div>
      <div class="list" id="offList">
        ${offRow('laws', IS_LABOR ? '勞動法典條文' : '國考法典條文', IS_LABOR ? '勞動法規全放' : '約 5 MB')}
        ${IS_LABOR ? offRow('exams', '歷屆國考考題', '約 7 MB') : ''}
        ${offRow('rul', IS_LABOR ? '勞動法典判解' : '國考法典判解', '約 18 MB')}
      </div>
      <div class="hint" id="offInfo">　</div>
      <button class="btn sec" id="btnClearOff">清除離線資料</button>
      <div class="sec-h">功能說明</div><div class="hint"><a href="../guide/">開啟功能說明頁（三部對照、筆記、考題、背誦、比較法）</a></div>
      <div class="sec-h">安裝到主畫面</div>
      <div class="hint">iPhone：Safari 開啟本頁 → 分享 → 加入主畫面。<br>Android：Chrome 選單 → 安裝應用程式／加到主畫面。</div>
      <div class="sec-h">關於</div>
      <div class="hint">${BRAND3} ${IS_LABOR ? LM_BUILD : BUILD}・資料更新 ${esc(S.updateDate)}${S.desktopBuild ? `・資料來源：大六法 ${esc(S.desktopBuild)}` : ''}<br>${IS_LABOR ? '勞動小六法 lm1（2026-12-30）：勞動四法＋民法僱傭節錄起步，只留函釋與沿革・理由，不用考題；筆記拍照待歸位同步回勞動六法與大六法。' : '小六法：承載大六法的筆記、重點、畫線，先精簡再自己加；預設只放條文、筆記與憲釋，比較法、立法理由、一般判決在設定加回。'}<br>兩種小法典共用同一份筆記資料，並與大／勞動六法的筆記、畫線、書籤雙向合併（同裝置）；跨裝置仍用備份檔匯入合併。<br><a href="../">大六法</a>・<a href="../labor/">勞動六法</a>・<a href="../m/">小六法</a>・<a href="../ml/">勞動小六法</a></div>`;
    view.querySelectorAll('[data-set]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.set; let v = b.dataset.v;
        v = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v;
        U.set[k] = v; save(); applySet();
        if (k === 'all') { computeSet(); curLaw = curLaw && S.inSet.has(curLaw.id) ? curLaw : null; }
        if (['showForeign', 'showReason', 'showJudgments', 'emph', 'font'].includes(k)) view.dataset.law = '';
        if (k === 'ti' || k === 'fs') { /* CSS 處理 */ }
        showMore();
      };
    });
    view.querySelectorAll('[data-syncsel]').forEach((b)=>{ b.onclick=()=>{ const k=b.dataset.syncsel; U.set.syncSel[k]=!U.set.syncSel[k]; saveNow(); showMore(); toast(U.set.syncSel[k]?'已勾選同步':'已取消同步（資料保留）'); }; });
    view.querySelectorAll('[data-unhide-law-set]').forEach((b) => {
      b.onclick = () => { delete U.hiddenLaws[b.dataset.unhideLawSet]; saveNow(); computeSet(); view.dataset.law = ''; showMore(); toast('已還原顯示該法規'); };
    });
    const bs = $('#btnStarResetAll'); if (bs) bs.onclick = () => { if (confirm('清除全部自訂星級，回復 AI 星級？')) { U.starOv = {}; saveNow(); view.dataset.law = ''; showMore(); toast('已回復 AI 星級'); } };
    const be = $('#btnExport'); if (be) be.onclick = () => exportBackup().catch((e) => toast('匯出失敗：' + e.message));
    const bsh = $('#btnShare'); if (bsh) bsh.onclick = () => shareBackup().catch((e) => toast('備份失敗：' + e.message));
    const imp = $('#importFile');
    if (imp) imp.onchange = async () => {
      if (!imp.files.length) return;
      try {
        const r = await importBackup(imp.files[0]);
        toast(`匯入合併完成：新增畫線 ${r.hlN}、筆記 ${r.noteN}、照片 ${r.photoN}`);
        view.dataset.law = '';
        showMore();
      } catch (e) { toast('匯入失敗：' + e.message); }
    };
    view.querySelectorAll('[data-off]').forEach((b) => { b.onclick = () => download(b.dataset.off, b); });
    $('#btnClearOff').onclick = clearOffline;
    offStatus();
  }
  function offRow(k, t, s) { return `<div class="set-row"><div><div>${t}</div><div class="sub" style="font-size:12px;color:var(--mute)" id="off-${k}">${s}</div></div><button class="pill" style="font-size:14px;padding:6px 14px" data-off="${k}">下載</button></div>`; }
  async function offUrls(k) {
    if (k === 'laws') return ['index.json', 'taxonomy.json', 'search-index.json', 'issues.json', 'grand.json', 'exams/refs.json', ...S.set.map((id) => `laws/${id}.json`)];
    if (k === 'exams') { const idx = await loadExIndex(); return ['exams/index.json', 'exams/refs.json', ...idx.map((m) => `exams/${m.id}.json`)]; }
    if (k === 'rul') return S.set.filter((id) => (S.lawMap.get(id) || {}).rulingCount).map((id) => `rulings/${id}.json`);
    return [];
  }
  async function download(k, btn) {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) { toast('離線功能需要以 https 開啟並重新整理一次'); return; }
    const urls = await offUrls(k);
    btn.disabled = true;
    let n = 0, fail = 0;
    const lab = $('#off-' + k);
    await pool(urls.map((u) => async () => {
      try { const r = await fetch(D + u); if (!r.ok) fail++; else await r.blob(); } catch (_) { fail++; }
      n++; if (lab) lab.textContent = `下載中… ${n}/${urls.length}`;
    }), 4);
    btn.disabled = false;
    toast(fail ? `完成，${fail} 個檔案失敗` : '下載完成');
    offStatus();
  }
  function idbKeys() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open('sixlaws-m', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => { try { const q = r.result.transaction('files').objectStore('files').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); } catch (_) { res([]); } };
        r.onerror = () => res([]);
      } catch (_) { res([]); }
    });
  }
  async function offStatus() {
    const keys = new Set((await idbKeys()).map((k) => k.replace(/^.*?\/data\//, '')));
    for (const k of ['laws', 'exams', 'rul']) {
      const el = $('#off-' + k); if (!el) continue;
      let urls; try { urls = await offUrls(k); } catch (_) { continue; }
      const have = urls.filter((u) => keys.has(u)).length;
      el.textContent = have >= urls.length ? `✅ 已下載（${urls.length} 檔）` : `${have}/${urls.length} 檔已離線・${{ laws: '約 5 MB', exams: '約 7 MB', rul: '約 18 MB' }[k]}`;
    }
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      const info = $('#offInfo'); if (info) info.textContent = `本機已用 ${(e.usage / 1048576).toFixed(1)} MB`;
    }
  }
  async function clearOffline() {
    if (!confirm(`清除${ED_NAME}的離線資料？（書籤與筆記不會刪除）`)) return;
    await new Promise((res) => { const r = indexedDB.open('sixlaws-m', 1); r.onsuccess = () => { const tx = r.result.transaction('files', 'readwrite'); tx.objectStore('files').clear(); tx.oncomplete = res; tx.onerror = res; }; r.onerror = res; });
    toast('已清除'); offStatus();
  }

  // ---------------- 其他 ----------------
  let toastT = 0;

  // ---------------- m2：⚖ 不當勞動行為裁決（共用 ../js/uflb.js） ----------------
  const UF_RES = { 成立: 'uf-yes', 駁回: 'uf-no', 不受理: 'uf-na' };
  function openUflb(lid, a) {
    const list = (window.SixLawsUflb ? SixLawsUflb.forKey(artKey(lid, a.id)) : []).slice()
      .sort((x, y) => String(y.date || y.y).localeCompare(String(x.date || x.y)));
    const n = { 成立: 0, 駁回: 0, 不受理: 0 };
    list.forEach((e) => { if (e.res in n) n[e.res]++; });
    const html = `<div class="hint">共 ${list.length} 則（成立 ${n.成立}・駁回 ${n.駁回}・不受理 ${n.不受理}），新到舊。點案號開原始 PDF。</div>` + list.map((e) => `<div class="ri" data-uf="${esc(e.k)}"><div class="rh"><span class="badge UF">裁決</span><a class="rno" href="${esc(e.url || e.drive || '#')}" target="_blank" rel="noopener">${esc(e.no)}</a><span class="rd">${esc(e.date || e.y + '年')}</span>${e.res ? `<span class="uf-res ${UF_RES[e.res] || ''}">${esc(e.res)}</span>` : ''}</div>
      <div class="uf-meta">${esc([e.app, e.resp].filter(Boolean).join(' ／ '))}${e.type ? '｜' + esc(e.type) : ''}</div>
      <div class="rb clamp">${e.gist ? `<span class="rs">裁決要旨</span>${esc(e.gist)}\n` : ''}${e.main ? `<span class="rs">主文</span>${esc(e.main)}` : ''}</div>
      <div class="irh-act"><button class="pill" style="font-size:13px;padding:4px 12px" data-uf-full="${esc(e.k)}">全文 ▾</button>${e.ocr ? ' <span class="pill">掃描檔 OCR</span>' : ''}</div><div class="uf-full" hidden></div></div>`).join('');
    openSheet(`⚖ ${artLabel(lid, a.id)} 不當勞動行為裁決`, html || '<div class="empty">本條無裁決</div>');
    $('#sheetBody').onclick = (e) => { const b = e.target.closest('.rb.clamp'); if (b) b.classList.remove('clamp'); };
  }

  // ---------------- m2：🏛 函釋・判決・裁決・考題查詢（共用 ../js/ir-search.js 索引與全文） ----------------
  window.SixLawsApp = window.SixLawsApp || { catalog: () => S.catalog };
  const CJK = '\\u3000-\\u303f\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
  const RE_SP = new RegExp(`(?<=[${CJK}])[ \\t\\u00a0]+(?=[${CJK}])`, 'g');
  const RE_ITEM = /^(?:[一二三四五六七八九十]+、|[（(][一二三四五六七八九十\d]+[)）]|\d+[.、．]|主旨|說明|辦法|附件|備註|參考法條|【)/;
  function joinPara(t) { // 與主程式 js/interp.js 相同：函釋全文接成段落
    const s = String(t == null ? '' : t).replace(/\r/g, '').replace(/\s*:::\s*$/, '');
    const out = [];
    for (const l of s.split('\n').map((x) => x.replace(/^[ \t\u3000]+|[ \t\u3000]+$/g, '')).filter(Boolean)) {
      if (out.length && ((!RE_ITEM.test(l) && !/[。：:；;」]$/.test(out[out.length - 1])) || /^[，。、；：）」』]$/.test(l))) out[out.length - 1] += l; else out.push(l);
    }
    return out.join('\n').replace(RE_SP, '').replace(/[ \t]+(?=[，。、；：」）？！])/g, '')
      .replace(/([。；：])[ \t]*((?:[一二三四五六七八九十]+、)|(?:[（(][一二三四五六七八九十]+[)）]))/g, '$1\n$2').replace(/[ \t]{2,}/g, ' ');
  }
  window.SixLawsInterp = window.SixLawsInterp || {
    joinPara,
    load: async (lid) => {
      const d = (await getJSON(`interp/${lid}.json`).catch(() => null)) || { docs: {} };
      if (d.shards) {
        d.docs = d.docs || {};
        const parts = await Promise.all(Array.from({ length: d.shards }, (_, i) => getJSON(`interp/${lid}-${i}.json`).catch(() => null)));
        parts.forEach((p) => { if (p && p.docs) Object.assign(d.docs, p.docs); });
      }
      return d;
    }
  };
  window.SixLawsBook = window.SixLawsBook || { loadLaw: (lid) => getJSON(`book/${lid}.json`) };
  window.SixLawsStudy = window.SixLawsStudy || { loadRulings: (lid) => getJSON(`rulings/${lid}.json`), loadGrand: () => getJSON('grand.json') };
  const IR_TAG = ['🏛 函釋', '⚖️ 判決', '📜 憲釋', '🏛️ 大法庭', '⚖ 裁決', '📝 考題'];
  const IR = { kw: '', y1: '', y2: '', type: 'all', cat: '', res: null, shown: 0 };
  function showIr() {
    if (sQuery) IR.kw = sQuery;
    setTitle('函釋・判決・裁決查詢');
    const cats = [];
    S.catalog.forEach((l) => { if (l.category && !cats.includes(l.category)) cats.push(l.category); });
    view.innerHTML = `<div class="irf">
      <input id="irY1" inputmode="numeric" placeholder="起年（民國或西元）" value="${esc(IR.y1)}">
      <input id="irY2" inputmode="numeric" placeholder="訖年" value="${esc(IR.y2)}">
      <select id="irCat"><option value="">全部科別</option>${cats.map((c) => `<option${IR.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="irTy">${[['all', '全部類型'], ['1', '判決・判例'], ['2', '憲釋（釋字・憲判）'], ['3', '大法庭'], ['0', '函釋'], ['4', '不當勞動行為裁決'], ].map(([v, t]) => `<option value="${v}"${IR.type === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <input id="irKw" class="full" type="search" enterkeyhint="search" placeholder="關鍵字（空白分隔，可空白）" value="${esc(IR.kw)}">
      <button id="irGo">查詢</button></div>
      <div class="ir-presets"><span>判解：</span><button data-irpreset="2">憲釋</button><button data-irpreset="3">大法庭</button><button data-irpreset="judge2012">判決（2012年後）</button></div><div id="irOut"><div class="hint">可按年份、科別、類型與關鍵字查函釋、判決、憲釋、大法庭、不當勞動行為裁決；每筆可展開全文，點標題前往所屬條文。<br>第一次查詢需下載索引，之後可離線。</div></div>`;
    $('#irGo').onclick = runIr;
    view.querySelectorAll('[data-irpreset]').forEach((b) => { b.onclick = () => {
      if (b.dataset.irpreset === 'judge2012') { $('#irTy').value = '1'; $('#irY1').value = '2012'; $('#irY2').value = '9999'; }
      else { $('#irTy').value = b.dataset.irpreset; $('#irY1').value = ''; $('#irY2').value = ''; }
      runIr();
    }; });
    ['irKw', 'irY1', 'irY2'].forEach((id) => { $('#' + id).onkeydown = (e) => { if (e.key === 'Enter') { e.target.blur(); runIr(); } }; });
    ['irCat', 'irTy'].forEach((id) => { $('#' + id).onchange = () => { if (IR.res) runIr(); }; });
    if (IR.res) drawIr(true);
  }
  async function runIr() {
    IR.kw = $('#irKw').value.trim(); IR.y1 = $('#irY1').value.trim(); IR.y2 = $('#irY2').value.trim(); IR.type = $('#irTy').value; IR.cat = $('#irCat').value;
    const out = $('#irOut'); out.innerHTML = '<div class="loading">載入索引中…</div>';
    try {
      const X = window.SixLawsIrSearch;
      const data = IR.type === '5' ? await X.loadExams() : await X.load();
      const y1 = X.parseYear(IR.y1), y2 = X.parseYear(IR.y2) || y1;
      IR.data = data;
      IR.res = X.search(data, { kw: IR.kw, y1, y2, type: IR.type, cat: IR.cat });
      IR.shown = 0;
      drawIr();
    } catch (e) { out.innerHTML = `<div class="empty">無法載入查詢索引（${esc(e.message)}）。</div>`; }
  }
  function irHit(e, i) {
    const X = window.SixLawsIrSearch, law = IR.data.laws[e[5]] || ['', ''];
    const cat = X.lawCat(law[0]);
    return `<div class="irh" data-iri="${i}"><div class="hd" data-irgo="${i}"><span class="tg">${IR_TAG[e[0]] || '判決'}</span><span>${esc(e[2] || (e[1] ? (e[1] - 1911) + '年' : ''))}</span><span class="no">${esc(X.fixNo(e[3]))}</span><span class="lw">${esc(law[1])}${e[6] ? ' 第' + esc(String(e[6]).replace('-', '條之')) + (String(e[6]).includes('-') ? '' : '條') : ''}${cat ? '・' + esc(cat) : ''}</span></div>
      <div class="tx">${esc(e[8] && e[8].length > e[4].length ? e[8] : e[4])}</div>
      <div class="act"><button data-irfull="${i}">全文 ▾</button><button data-irgo="${i}">前往條文 ›</button></div><div class="irft"></div></div>`;
  }
  function drawIr(keep) {
    const out = $('#irOut'); if (!out) return;
    if (!keep) IR.shown = 0;
    const n = Math.max(IR.shown, 50);
    IR.shown = Math.min(n, IR.res.length);
    out.innerHTML = `<div class="hint">共 ${IR.res.length} 筆${IR.res.length > IR.shown ? `，顯示前 ${IR.shown} 筆` : ''}。</div>` + IR.res.slice(0, IR.shown).map(irHit).join('') +
      (IR.res.length > IR.shown ? `<button class="btn sec" id="irMore">再顯示 ${Math.min(50, IR.res.length - IR.shown)} 筆</button>` : '');
    const more = $('#irMore'); if (more) more.onclick = () => { IR.shown += 50; drawIr(true); };
    out.onclick = async (ev) => {
      const f = ev.target.closest('[data-irfull]');
      if (f) {
        const box = f.closest('.irh').querySelector('.irft');
        if (box.dataset.on) { box.innerHTML = ''; delete box.dataset.on; f.textContent = '全文 ▾'; return; }
        box.dataset.on = '1'; f.textContent = '收合 ▴'; box.innerHTML = '<span class="ir-loading">載入中…</span>';
        const e = IR.res[+f.dataset.irfull], law = (IR.data.laws[e[5]] || [''])[0];
        const t = await window.SixLawsIrSearch.fullText(e, law);
        box.innerHTML = `<div class="ir-fulltext">${esc(t || (e[8] || e[4]) + '\n（無法載入全文，顯示摘要）')}</div>`;
        return;
      }
      const g = ev.target.closest('[data-irgo]');
      if (g) {
        const e = IR.res[+g.dataset.irgo], lid = (IR.data.laws[e[5]] || [''])[0];
        if (!S.lawMap.has(lid)) { toast('此法規未收錄於手機版'); return; }
        go(`law/${lid}${e[6] ? '/' + e[6] : ''}`);
        if (e[6] && (e[7] === 'uflb' || e[7] === 'rulings' || e[7] === 'exams')) setTimeout(async () => {
          const d = curLaw && curLaw.id === lid ? curLaw.data : await loadLaw(lid); const a = findArt(lid, e[6], d);
          if (a) (e[7] === 'uflb' ? openUflb : e[7] === 'exams' ? openArtExams : openRulings)(lid, a);
        }, 600);
      }
    };
  }
  { const bi = $('#btnIr'); if (bi) { if (!IS_LABOR) bi.style.display = 'none'; else bi.onclick = () => go('ir'); } }
  function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800); }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }
  boot();
})();
