/* 筆記 PDF 總覽＋分屏閱讀（v246）
   - 意識面板注入「📄 我的 PDF」：搜尋檔名／所附法條／筆記內容，顯示附在哪一條
   - 點 PDF 不再跳新分頁：覆蓋分屏，左 PDF、右大六法／小六法查詢（橫向並排、直向上下）
   - 平日讀 PDF 時，右側即法條查詢，不必切換分頁 */
(function () {
  'use strict';
  if (/\/m\/?$/.test(location.pathname) || /\/ml\/?$/.test(location.pathname) || /\/labor\/?$/.test(location.pathname)) return;
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function lawLabel(k) {
    const [lid, art] = String(k).split(':');
    const name = (window.SixLawsApp && SixLawsApp.lawName) ? SixLawsApp.lawName(lid) : lid;
    return name + '第' + String(art || '').replace('-', '之') + '條';
  }
  function noteOf(k) {
    try { const n = window.SixLawsStorage && SixLawsStorage.getNote(k); if (n && n.content) return n.content; } catch (_) {}
    try { const m = JSON.parse(localStorage.getItem('sixlaws_mobile_v1') || '{}'); if (m.notes && m.notes[k]) return m.notes[k]; } catch (_) {}
    return '';
  }
  // 全部 PDF：大六法附件（attachments type=pdf）＋小六法附的（sixlaws_mobile_v1.pdfs）
  function listPdfs() {
    const out = [];
    try {
      const atts = (window.SixLawsStorage && SixLawsStorage.state.attachments) || {};
      Object.entries(atts).forEach(([k, list]) => (list || []).filter((a) => a.type === 'pdf')
        .forEach((a) => out.push({ key: k, id: a.id, title: a.title || 'PDF', src: 'desk', at: a.updatedAt || 0 })));
    } catch (_) {}
    try {
      const m = JSON.parse(localStorage.getItem('sixlaws_mobile_v1') || '{}');
      Object.entries(m.pdfs || {}).forEach(([k, list]) => (list || [])
        .forEach((p) => out.push({ key: k, id: p.id, title: p.name || 'PDF', src: 'mobile', at: p.at || 0 })));
    } catch (_) {}
    return out.sort((a, b) => b.at - a.at);
  }
  async function pdfUrl(item) {
    let data = null;
    if (item.src === 'desk' && window.SixLawsAttach) {
      const rec = await SixLawsAttach.get(item.id);
      data = rec && rec.data;
    } else {
      // 小六法 PDF 與照片同庫（IndexedDB sixlaws-m / photos，值為 dataURL）
      data = await new Promise((res) => {
        try {
          const req = indexedDB.open('sixlaws-m-photos');
          req.onsuccess = () => {
            try {
              const g = req.result.transaction('photos').objectStore('photos').get(item.id);
              g.onsuccess = () => res(g.result || null); g.onerror = () => res(null);
            } catch (_) { res(null); }
          };
          req.onerror = () => res(null);
        } catch (_) { res(null); }
      });
    }
    if (!data) return null;
    try {
      const bin = atob(String(data).split(',')[1] || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    } catch (_) { return data; }
  }
  // ---- 分屏閱讀器 ----
  let overlay = null, curUrl = null;
  function closeSplit() {
    if (overlay) overlay.remove();
    overlay = null;
    if (curUrl && curUrl.startsWith('blob:')) URL.revokeObjectURL(curUrl);
    curUrl = null;
  }
  async function openSplit(item) {
    const url = await pdfUrl(item);
    if (!url) { alert('此裝置尚無這份 PDF 內容（可能在另一台裝置附的，請先同步／備份匯入）。'); return; }
    closeSplit(); curUrl = url;
    const [lid, art] = item.key.split(':');
    overlay = document.createElement('div');
    overlay.id = 'pdfSplit';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2000;background:var(--surface,#fff);color:var(--text,#111);display:flex;flex-direction:column';
    overlay.innerHTML =
      '<div style="display:flex;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid var(--border,#ccc);flex-wrap:wrap">'
      + '<b style="flex:1;min-width:140px;word-break:break-all">📄 ' + esc(item.title) + '</b>'
      + '<span style="font-size:13px;opacity:.85">附於 ' + esc(lawLabel(item.key)) + '</span>'
      + '<button class="btn-secondary" id="pdfGoArt">回所附法條</button>'
      + '<button class="btn-secondary" id="pdfSideBig">右：大六法</button>'
      + '<button class="btn-secondary" id="pdfSideSmall">右：小六法</button>'
      + '<a class="btn-secondary" style="text-decoration:none;padding:4px 10px" href="' + esc(url) + '" target="_blank" rel="noopener">新分頁開 PDF</a>'
      + '<button class="icon-btn" id="pdfSplitClose" title="關閉">✕</button></div>'
      + '<div id="pdfSplitBody" style="flex:1;display:flex;min-height:0">'
      + '<iframe title="PDF" src="' + esc(url) + '" style="flex:1.2;border:0;min-width:0;min-height:0;background:#fff"></iframe>'
      + '<iframe id="pdfSideFrame" title="法條查詢" src="./#' + esc(item.key) + '" style="flex:1;border:0;border-left:1px solid var(--border,#ccc);min-width:0;min-height:0"></iframe>'
      + '</div>';
    document.body.appendChild(overlay);
    const body = overlay.querySelector('#pdfSplitBody');
    const layout = () => { body.style.flexDirection = window.innerWidth >= window.innerHeight ? 'row' : 'column'; };
    layout(); window.addEventListener('resize', layout);
    overlay.querySelector('#pdfSplitClose').onclick = () => { window.removeEventListener('resize', layout); closeSplit(); };
    overlay.querySelector('#pdfGoArt').onclick = () => { closeSplit(); location.hash = item.key; };
    overlay.querySelector('#pdfSideBig').onclick = () => { overlay.querySelector('#pdfSideFrame').src = './#' + item.key; };
    overlay.querySelector('#pdfSideSmall').onclick = () => { overlay.querySelector('#pdfSideFrame').src = 'm/#law/' + lid + '/' + art; };
  }
  // 條文旁 PDF 磚改開分屏（capture 先於 app.js 的 click 處理）
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-open-att][data-att-type="pdf"]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    const meta = ((window.SixLawsStorage && SixLawsStorage.listFor('attachments', t.dataset.artKey)) || [])
      .find((a) => a.id === t.dataset.openAtt);
    openSplit({ key: t.dataset.artKey, id: t.dataset.openAtt, title: meta ? meta.title : 'PDF', src: 'desk' });
  }, true);
  // ---- 意識面板注入 PDF 總覽 ----
  function inject(panel) {
    if (!panel || panel.querySelector('#pdfOverview')) return;
    const box = document.createElement('div');
    box.id = 'pdfOverview';
    box.style.cssText = 'margin-top:14px;border-top:1px solid var(--border,#ddd);padding-top:10px';
    panel.appendChild(box);
    const renderList = (q) => {
      const all = listPdfs();
      const kw = String(q || '').trim();
      const hits = kw ? all.filter((p) => (p.title + ' ' + lawLabel(p.key) + ' ' + noteOf(p.key)).includes(kw)) : all;
      box.innerHTML = '<b>📄 我的 PDF（' + all.length + '）</b>'
        + '<div style="font-size:13px;opacity:.8;margin:4px 0">忘記附在哪條：搜檔名、法條或筆記內容。點開即分屏，左 PDF 右查法條（橫向並排）。</div>'
        + '<input id="pdfSearch" style="width:100%" placeholder="搜尋 PDF 檔名／法條／筆記" value="' + esc(kw) + '">'
        + (hits.length ? hits.map((p, i) =>
            '<div style="padding:7px 0;border-bottom:1px solid var(--border,#eee)">'
            + '<button class="btn-secondary" data-pdf-i="' + i + '" style="text-align:left">📄 ' + esc(p.title) + '</button> '
            + '<a href="#' + esc(p.key) + '" data-pdf-go="' + esc(p.key) + '">' + esc(lawLabel(p.key)) + '</a>'
            + (noteOf(p.key) ? '<div style="font-size:13px;opacity:.85">' + esc(noteOf(p.key).slice(0, 100)) + '</div>' : '')
            + '</div>').join('')
          : '<div style="opacity:.7;padding:6px 0">' + (all.length ? '查無符合的 PDF。' : '尚無 PDF。在條文筆記按「附上 PDF」即可附，之後在這裡找。') + '</div>');
      const inp = box.querySelector('#pdfSearch');
      inp.oninput = () => { const v = inp.value; renderList(v); const n = box.querySelector('#pdfSearch'); n.focus(); n.setSelectionRange(v.length, v.length); };
      box.querySelectorAll('[data-pdf-i]').forEach((b) => { b.onclick = () => { panel.style.display = 'none'; openSplit(hits[+b.dataset.pdfI]); }; });
      box.querySelectorAll('[data-pdf-go]').forEach((a) => { a.onclick = () => { panel.style.display = 'none'; }; });
    };
    renderList('');
  }
  inject(document.querySelector('#myTitlesPanel'));
  new MutationObserver(() => inject(document.querySelector('#myTitlesPanel')))
    .observe(document.body, { childList: true, subtree: true });
  window.SixLawsPdfNotes = { listPdfs, openSplit };
})();
