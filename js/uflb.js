/* 不當勞動行為裁決決定（勞動部不當勞動行為裁決委員會，100 年起）
 * 資料：data/uflb.json（或 .js）＝[{k,no,date,y,gist,main,arts,app,resp,type,res,url,drive,ocr}]
 *       data/uflb/<民國年>.json＝{k: 全文}（展開全文時才載入）
 * 掛載（v133）：每則掛第一實體法一處（多為工會法第35條／團體協約法第6條）＋主要程序法一處（勞資爭議處理法）。
 */
(function () {
  const DB = window.__DATA_BASE__ || './data/'; // 手機版 m/ 設為 '../data/'
  let list = null, loading = null, byKey = null;
  const fullCache = {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  function load() {
    if (list) return Promise.resolve(list);
    if (loading) return loading;
    loading = (async () => {
      try {
        const r = await fetch(DB + 'uflb.json');
        if (!r.ok) throw new Error(String(r.status));
        list = await r.json();
      } catch (_) {
        try { await loadScript(DB + 'uflb.js'); list = window.__UFLB__ || []; } catch (__) { list = []; }
      }
      byKey = new Map();
      for (const e of list) for (const a of e.arts || []) {
        if (!byKey.has(a)) byKey.set(a, []);
        byKey.get(a).push(e);
      }
      return list;
    })();
    return loading;
  }
  function forKey(key) { return (byKey && byKey.get(key)) || []; }
  function countFor(key) { return forKey(key).length; }
  async function fullText(e) {
    const y = String(e.y);
    if (!fullCache[y]) fullCache[y] = fetch(`${DB}uflb/${y}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(() => { delete fullCache[y]; return null; });
    const d = await fullCache[y];
    return d ? d[e.k] || null : null;
  }
  function find(no) {
    const n = String(no || '').replace(/\s+/g, '');
    return (list || []).find((e) => e.no === n || e.k === n) || null;
  }
  const link = (t) => (window.SixLawsStudy && window.SixLawsStudy.linkLaws ? window.SixLawsStudy.linkLaws(t) : esc(t));
  const RES_CLS = { 成立: 'uf-yes', 駁回: 'uf-no', 不受理: 'uf-na' };

  function itemHTML(e) {
    const src = e.url || e.drive;
    return `<div class="ruling-item uf-item" data-uf="${esc(e.k)}">
      <div class="ruling-head">
        <span class="rbadge rb-uf">裁決</span>
        <a class="ruling-no" href="${esc(src || '#')}" target="_blank" rel="noopener" title="開啟原始決定書 PDF">${esc(e.no)}</a>
        <span class="ruling-date">${esc(e.date || (e.y + '年'))}</span>
        ${e.res ? `<span class="uf-res ${RES_CLS[e.res] || ''}">${esc(e.res)}</span>` : ''}
      </div>
      <div class="uf-meta">${esc([e.app, e.resp].filter(Boolean).join(' ／ '))}${e.type ? `<span class="uf-type">${esc(e.type)}</span>` : ''}</div>
      <div class="ruling-body clamp" data-rexpand>
        ${e.gist ? `<div class="r-sec"><span class="r-sec-h">裁決要旨</span>${link(e.gist)}</div>` : ''}
        ${e.main ? `<div class="r-sec"><span class="r-sec-h">主文</span>${link(e.main)}</div>` : ''}
      </div>
      <div class="uf-tools"><button class="ir-more" data-uf-full="${esc(e.k)}">全文 ▾</button>${e.drive && e.url ? ` <a class="uf-alt" href="${esc(e.drive)}" target="_blank" rel="noopener">備份 PDF</a>` : ''}${e.ocr ? ' <span class="uf-note">（掃描檔，全文為 OCR）</span>' : ''}</div>
      <div class="uf-full" hidden></div>
    </div>`;
  }
  function panelHTML(key) {
    const items = forKey(key).slice().sort((a, b) => String(b.date || b.y).localeCompare(String(a.date || a.y)));
    if (!items.length) return '<div class="empty-hint" style="padding:10px;">本條無不當勞動行為裁決決定。</div>';
    const n = { 成立: 0, 駁回: 0, 不受理: 0 };
    for (const e of items) if (e.res in n) n[e.res]++;
    return `<div class="ip-note">共 ${items.length} 則（成立 ${n.成立}・駁回 ${n.駁回}・不受理 ${n.不受理}），新到舊。點案號開原始 PDF；「全文」展開決定書全文。</div>
      <div class="uf-list">${items.map(itemHTML).join('')}</div>
      <div class="study-foot">資料來源：勞動部不當勞動行為裁決委員會裁決決定書（100 年起）。掛載：每則掛所涉實體條文（工會法第35條、團體協約法第6條等）及勞資爭議處理法程序條文各一處。</div>`;
  }
  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-uf-full]');
    if (!btn) return;
    ev.preventDefault(); ev.stopPropagation();
    const item = btn.closest('[data-uf]');
    const box = item && item.querySelector('.uf-full');
    if (!box) return;
    if (!box.hidden) { box.hidden = true; btn.textContent = '全文 ▾'; return; }
    box.hidden = false; btn.textContent = '收合 ▴';
    if (box.dataset.loaded) return;
    box.innerHTML = '<span class="ir-loading">載入中…</span>';
    const e = (list || []).find((x) => x.k === btn.dataset.ufFull);
    const t = e ? await fullText(e) : null;
    box.dataset.loaded = t ? '1' : '';
    box.innerHTML = t ? `<div class="ir-fulltext">${link(t)}</div>` : '<span class="ir-loading">（無法載入全文，請開原始 PDF）</span>';
  });
  window.SixLawsUflb = { load, forKey, countFor, fullText, find, panelHTML, list: () => list || [] };
})();
