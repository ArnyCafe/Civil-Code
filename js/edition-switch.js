/* ==========================================================================
   SixLawsEditionSwitch - 「大｜勞動｜小｜勞小」切換鈕（共用邏輯，只寫一處）
   大六法（根目錄）、勞動六法（/labor/，殼由 sync_labor_shell.py 產生）、
   小六法（/m/）、勞動小六法（/ml/，可獨立安裝）同讀本檔；
   差別只在介面與選擇呈現資料，資料同一份。上方切換不精簡（定版）。
   切換盡量保留目前條文：大/勞動 hash 為 #lawId:artId，
   小六法 hash 為 #law/lawId/artId，互轉。目標為勞動六法而該法規不在
   勞動範圍時，回勞動六法首頁並提示，不空白、不錯誤。
   ========================================================================== */
(function (global) {
  const path = location.pathname;
  const current = global.__EDITION__ === 'labor-small' || /\/ml\/?$/.test(path) || /\/ml\//.test(path)
    ? 'small-labor'
    : global.__EDITION__ === 'labor' || /\/labor\/?$/.test(path) || /\/labor\//.test(path)
      ? 'labor'
      : (/\/m\/?$/.test(path) || /\/m\//.test(path) ? 'small' : 'big');
  // 法典根目錄：去掉尾端的 labor/、m/ 或 ml/
  const root = path.replace(/\/(labor|ml|m)\/?$/, '/').replace(/\/(labor|ml|m)\/[^/]*$/, '/')
    .replace(/\/[^/]*\.html?$/, '/');
  const EDITIONS = [
    { id: 'big', label: '大', title: '大六法（完整版）', href: root, color: '#1d3557' },
    { id: 'labor', label: '勞動', labelLong: '勞動六法', title: '勞動六法', href: root + 'labor/', color: '#14532d' },
    { id: 'small', label: '小', title: '小六法（考用筆記，先精簡再自己加）', href: root + 'm/', color: '#8f2a20' },
    { id: 'small-labor', label: '勞小', labelLong: '勞動小六法', title: '勞動小六法（先全給再刪減）', href: root + 'ml/', color: '#14532d' },
  ];

  function currentArticle() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (!h) return null;
    if (current === 'small' || current === 'small-labor') {
      const p = h.split('/');
      return p[0] === 'law' && p[1] ? { lid: p[1], aid: p[2] || null } : null;
    }
    const [lid, aid] = h.split(':');
    return lid ? { lid, aid: aid || null } : null;
  }

  function hashFor(target, art) {
    if (!art) return '';
    return (target === 'small' || target === 'small-labor')
      ? '#law/' + encodeURIComponent(art.lid) + (art.aid ? '/' + encodeURIComponent(art.aid) : '')
      : '#' + encodeURIComponent(art.lid) + (art.aid ? ':' + encodeURIComponent(art.aid) : '');
  }

  async function isLabor(art) {
    if (!art) return true;
    const L = global.SixLawsLabor;
    if (L && L.EXTRA_IDS.includes(art.lid)) return true;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 1500);
      const r = await fetch(root + 'data/index.json', { signal: ctl.signal }).finally(() => clearTimeout(timer));
      if (!r.ok) return true; // 查不到就不擋：勞動六法仍可經法條連結開啟
      const idx = await r.json();
      const law = (idx.laws || []).find((l) => l.id === art.lid);
      if (!law) return !art.lid.startsWith('civil_'); // 民法分編為虛擬 id，不在 index，非勞動範圍
      return !L || L.isLaborLaw(law);
    } catch (_) { return true; }
  }

  async function go(target) {
    if (target === current) return;
    const art = currentArticle();
    const ed = EDITIONS.find((e) => e.id === target);
    if (target === 'labor' && art && !(await isLabor(art))) {
      try { sessionStorage.setItem('editionSwitchNotice', '該條不在勞動六法範圍，已回到勞動六法首頁；原條文可在大六法對照。'); } catch (_) {}
      location.href = ed.href;
      return;
    }
    location.href = ed.href + hashFor(target, art);
  }

  function injectStyle() {
    if (document.getElementById('editionSwitchStyle')) return;
    const s = document.createElement('style');
    s.id = 'editionSwitchStyle';
    s.textContent = `
      .edition-switch{display:inline-flex;align-items:center;gap:0;border:1px solid rgba(128,128,128,.45);
        border-radius:999px;overflow:hidden;flex:none;margin:0 4px;background:rgba(128,128,128,.08)}
      .edition-switch button{appearance:none;border:0;background:transparent;color:inherit;cursor:pointer;
        font-size:12px;line-height:1;padding:5px 7px;white-space:nowrap}
      .edition-switch button + button{border-left:1px solid rgba(128,128,128,.35)}
      .edition-switch button.on{color:#fff;font-weight:700}
      .edition-notice{position:fixed;left:50%;transform:translateX(-50%);bottom:76px;z-index:9999;
        max-width:92vw;background:#222;color:#fff;font-size:13px;padding:9px 14px;border-radius:10px;
        box-shadow:0 4px 18px rgba(0,0,0,.3)}`;
    document.head.appendChild(s);
  }

  const VISIBLE = current === 'small-labor'
    ? EDITIONS.filter((e) => e.id === 'labor' || e.id === 'small-labor')
    : EDITIONS;
  function render() {
    injectStyle();
    document.querySelectorAll('.edition-switch').forEach((nav) => {
      nav.innerHTML = VISIBLE.map((e) =>
        `<button type="button" data-edition="${e.id}" title="切換到${e.title}" aria-label="切換到${e.title}"` +
        (e.id === current ? ` class="on" aria-current="true" style="background:${e.color}"` : '') +
        `>${current === 'small-labor' ? e.labelLong : e.label}</button>`).join('');
      nav.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => go(b.dataset.edition)));
    });
    // 非勞動條文切到勞動六法的提示
    try {
      const notice = sessionStorage.getItem('editionSwitchNotice');
      if (notice) {
        sessionStorage.removeItem('editionSwitchNotice');
        const d = document.createElement('div');
        d.className = 'edition-notice';
        d.textContent = notice;
        document.body.appendChild(d);
        setTimeout(() => d.remove(), 5200);
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
  global.SixLawsEditionSwitch = { current, go };
})(window);
