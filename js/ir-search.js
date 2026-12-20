/* 函釋／判決查詢：年份（民國或西元）＋關鍵字，索引 data/ir-search-*.json（分片，開啟查詢時才載入）
 * entry: [type 0函釋/1判決/2解釋/3大法庭, yearCE, date, no, title, lawIdx, art, panel, text] */
(function () {
  const CHUNKS = 14;
  let cache = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  async function loadChunk(i) {
    try {
      const r = await fetch(`./data/ir-search-${i}.json`);
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    } catch (_) {
      await loadScript(`./data/ir-search-${i}.js`);
      return (window.__IR_SEARCH__ || {})[i] || { e: [] };
    }
  }
  function load() {
    if (!cache) cache = Promise.all(Array.from({ length: CHUNKS }, (_, i) => loadChunk(i)))
      .then((parts) => ({ laws: parts.reduce((a,p)=>((p.laws||[]).length>a.length?p.laws:a),[]), e: parts.flatMap((p) => p.e || []) }));
    return cache;
  }
  // 年份輸入：115 → 2026；2026 → 2026；空 → null
  function parseYear(v) {
    const n = parseInt(String(v || '').replace(/\D/g, ''), 10);
    if (!n) return null;
    return n < 500 ? n + 1911 : n;
  }
  function search(data, { kw, y1, y2, type }) {
    const words = String(kw || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    return data.e.filter((e) => {
      if (type !== 'all' && e[0] !== Number(type)) return false;
      if (y1 && (!e[1] || e[1] < y1)) return false;
      if (y2 && (!e[1] || e[1] > y2)) return false;
      if (words.length) {
        const hay = (e[3] + ' ' + e[4] + ' ' + e[8]).toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }
  function init(onOpen) {
    const modal = document.getElementById('irSearchModal');
    if (!modal) return;
    const $ = (id) => document.getElementById(id);
    const run = async () => {
      const box = $('irResults');
      box.innerHTML = '<div class="empty-hint" style="padding:12px;">載入索引中…</div>';
      const data = await load();
      const y1 = parseYear($('irYearFrom').value), y2 = parseYear($('irYearTo').value) || y1;
      const res = search(data, { kw: $('irKw').value, y1, y2, type: $('irType').value });
      const show = res.slice(0, 200);
      box.innerHTML = `<div class="ip-note">共 ${res.length} 筆${res.length > 200 ? '（顯示前 200 筆，請加關鍵字或年份縮小範圍）' : ''}。點任一筆跳到所屬條文並開啟面板。</div>`
        + show.map((e) => {
          const law = data.laws[e[5]] || ['', ''];
          return `<button class="ir-hit" data-ir-law="${esc(law[0])}" data-ir-art="${esc(e[6])}" data-ir-panel="${esc(e[7])}">
            <span class="ir-tag">${['🏛 函釋','⚖️ 判決','📜 釋字','🏛️ 大法庭'][e[0]] || '判決'}</span>
            <span class="ir-date">${esc(e[2] || (e[1] ? (e[1] - 1911) + '年' : ''))}</span>
            <span class="ir-no">${esc((({ '117年台抗字第145號': '27年渝抗字第145號', '104年度台抗字第2429號': '104年度台上字第2429號', '44年台上字第7002號': '44年台上字第702號', '58年台上字第107197號': '58年台上字第1071號', '63年台上字第965013號': '63年台上字第965號', '68年台上字第268695號': '68年台上字第2686號', '94年度台上字第0號': '94年度台上字第652號', '97年度台上字第17433號': '97年度台上字第2593號', '台中高分院九三勞簡上四': '台中地院93年度勞簡上字第4號', '台北地院九三勞上三一': '高院93年度勞上字第31號' })[String(e[3] || '').replace(/\s+/g, '')] || String(e[3] || '')).replace(/^最高法院?(?=\d+年(?:度)?台)/, '').replace(/^最高(?=[零〇一二三四五六七八九\d]+台)/, ''))}</span>
            <span class="ir-law">${esc(law[1])}${e[6] ? ' 第' + esc(e[6]) + '條' : ''}</span>
            <div class="ir-title">${esc(e[4])}</div></button>`;
        }).join('');
    };
    $('btnIrSearchGo').addEventListener('click', run);
    ['irKw', 'irYearFrom', 'irYearTo'].forEach((id) =>
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }));
    $('irResults').addEventListener('click', (e) => {
      const hit = e.target.closest('[data-ir-law]');
      if (!hit) return;
      modal.classList.remove('open');
      onOpen(hit.dataset.irLaw, hit.dataset.irArt, hit.dataset.irPanel);
    });
    window.__irSearchRun = run;
  }
  window.SixLawsIrSearch = { init, load, search, parseYear };
})();
