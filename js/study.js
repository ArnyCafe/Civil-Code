/* ==========================================================================
   SixLawsStudy - 判解（憲法法庭判決、大法官解釋、大法庭裁定、判例）、
   問題意識的資料載入與畫面產生
   ========================================================================== */
(function (global) {
  const rulingCache = new Map();
  const rulingPromises = new Map();
  let issues = null;      // { "lawId:artId": [ { q, a, tag } ] }
  let grandList = null;
  let shiziList = null;
  let shiziIssues = null;
  let xianfaIssues = null;
  let rulingIndex = null;
  let rulingCounts = null;

  const TYPE_META = {
    CJ: { name: '憲判', short: '憲判', cls: 'rb-cj', order: 0 },
    C: { name: '釋字', short: '釋字', cls: 'rb-c', order: 1 },
    G: { name: '大法庭裁定', short: '大法庭', cls: 'rb-g', order: 2 },
    J: { name: '判例', short: '判例', cls: 'rb-j', order: 3 }
  };

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadData(jsonPath, jsPath, globalName, key) {
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch(jsonPath);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    try {
      await loadScript(jsPath);
      const g = global[globalName];
      return key ? (g && g[key]) : g;
    } catch (_) {
      return null;
    }
  }

  function loadRulings(lawId) {
    if (rulingCache.has(lawId)) return Promise.resolve(rulingCache.get(lawId));
    if (rulingPromises.has(lawId)) return rulingPromises.get(lawId);
    global.__RULINGS__ = global.__RULINGS__ || {};
    const p = loadData(`./data/rulings/${lawId}.json`, `./data/rulings/${lawId}.js`, '__RULINGS__', lawId)
      .then((d) => { const out = d || {};
        // 釋字714（土污法案）誤掛清理：僅保留土污法48、憲法15/23、增修10
        const keep714 = {law_o0110001:['48'],const:['15','23'],const_add:['10']};
        for (const art of Object.keys(out)) out[art] = out[art].filter(e => !(String(e.no||'').replace(/\s/g,'')==='釋字第714號' && !(keep714[lawId]||[]).includes(art)));
        rulingCache.set(lawId, out); rulingPromises.delete(lawId); return out; });
    rulingPromises.set(lawId, p);
    return p;
  }

  async function loadStudyBase() {
    const [base, sz, xf] = await Promise.all([
      loadData('./data/issues.json', './data/issues.js', '__ISSUES__'),
      loadData('./data/shizi-issues.json', './data/shizi-issues.js', '__SHIZI_ISSUES__'),
      loadData('./data/xianfa-issues.json', './data/xianfa-issues.js', '__XIANFA_ISSUES__')
    ]);
    issues = base || {};
    shiziIssues = sz || [];
    xianfaIssues = xf || [];
  }

  async function loadGrand() {
    if (grandList) return grandList;
    grandList = (await loadData('./data/grand.json', './data/grand.js', '__GRAND__')) || [];
    return grandList;
  }

  async function loadShizi() {
    if (shiziList) return shiziList;
    shiziList = (await loadData('./data/shizi.json', './data/shizi.js', '__SHIZI__')) || [];
    return shiziList;
  }

  async function loadRulingIndex() {
    if (rulingIndex) return rulingIndex;
    rulingIndex = (await loadData('./data/ruling-index.json', './data/ruling-index.js', '__RULING_INDEX__')) || [];
    return rulingIndex;
  }

  async function loadRulingCounts() {
    if (rulingCounts) return rulingCounts;
    rulingCounts = (await loadData('./data/ruling-counts.json', './data/ruling-counts.js', '__RULING_COUNTS__')) || {};
    return rulingCounts;
  }
  // [釋字C, 憲判CJ, 判例J, 大法庭G]；計數檔未載入時回 null（呼叫端以舊 rc 退回）
  function rulingCountsFor(lawId, artId) {
    if (!rulingCounts) return null;
    const v = (rulingCounts[lawId] || {})[artId] || [0, 0, 0, 0];
    return { C: v[0] || 0, CJ: v[1] || 0, J: v[2] || 0, G: v[3] || 0 };
  }

  function getIssues(key) {
    const base = (issues && issues[key]) || [];
    const sz = (shiziIssues || []).filter((x) => (x.arts || []).includes(key))
      .map((x) => ({ q: x.q, a: x.a, tag: '釋字' }));
    const xf = (xianfaIssues || []).filter((x) => (x.arts || []).includes(key))
      .map((x) => ({ q: x.q, a: x.a, tag: '憲判' }));
    return base.concat(sz, xf);
  }
  function grandFor(key) { return (grandList || []).filter((g) => (g.arts || []).includes(key)); }
  function grandCountFor(key) { return grandFor(key).length; }
  function shiziFor(key, ty) { return (shiziList || []).filter((g) => (g.arts || []).includes(key) && (!ty || g.ty === ty)); }
  function shiziCountFor(key, ty) { return shiziFor(key, ty).length; }

  function isImportant(r) {
    return Boolean(r.imp) || r.ty === 'CJ' || r.ty === 'G';
  }
  function isAbolished(r) {
    return r.ty === 'J' && /^廢/.test(r.no || '');
  }

  function rulingText(r) {
    if (r.ty === 'G') return r.main || '';
    return (r.parts || []).map((p) => p[1]).join('\n');
  }

  /**
   * Render rulings list. opts: { filter, hideAbolished, marks(no)->{star,note} }
   */
  function renderRulingsHTML(list, opts = {}) {
    const f = opts.filter || 'all';
    const marks = opts.marks || (() => null);
    const counts = { all: list.length, star: 0, CJ: 0, C: 0, G: 0, J: 0 };
    for (const r of list) {
      counts[r.ty] = (counts[r.ty] || 0) + 1;
      const mk = marks(r.no);
      if (isImportant(r) || (mk && mk.star)) counts.star++;
    }
    const chips = [['all', '全部'], ['star', '★ 重要'], ['CJ', '憲判'], ['C', '釋字'], ['G', '大法庭'], ['J', '判例']]
      .filter(([k]) => k === 'all' || k === 'star' || counts[k])
      .map(([k, l]) => `<button class="filter-chip${f === k ? ' active' : ''}" data-rfilter="${k}">${l} ${counts[k] || 0}</button>`).join('');
    const sorted = list.slice().sort((a, b) => {
      const ia = isImportant(a) ? 0 : 1, ib = isImportant(b) ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return (TYPE_META[a.ty] || {}).order - (TYPE_META[b.ty] || {}).order;
    });
    const items = sorted.filter((r) => {
      const mk = marks(r.no);
      if (f === 'star') return isImportant(r) || (mk && mk.star);
      if (f !== 'all') return r.ty === f;
      return true;
    }).filter((r) => !(opts.hideAbolished && isAbolished(r)));

    const body = items.map((r) => {
      const tm = TYPE_META[r.ty] || { name: r.ty, cls: '' };
      const mk = marks(r.no) || {};
      const ab = isAbolished(r);
      const imp = isImportant(r);
      let content = '';
      if (r.ty === 'G') {
        content = `${r.issue ? `<div class="r-sec"><span class="r-sec-h">法律問題</span>${esc(r.issue)}</div>` : ''}<div class="r-sec"><span class="r-sec-h">主文</span>${esc(r.main)}</div>`;
      } else {
        content = (r.parts || []).map((p) => `<div class="r-sec">${(r.parts.length > 1 || p[0] !== '要旨') ? `<span class="r-sec-h">${esc(p[0])}</span>` : ''}${esc(p[1])}</div>`).join('');
      }
      return `
        <div class="ruling-item${ab ? ' abolished' : ''}" data-rno="${esc(r.no)}">
          <div class="ruling-head">
            <span class="rbadge ${tm.cls}">${tm.short || tm.name}</span>
            <a class="ruling-no" href="${esc(r.url || '#')}" target="_blank" rel="noopener" title="開啟官方全文">${esc(String(r.no || '').replace(/\s+/g, '').replace(/^最高法院(?=\d+年度台)/, ''))}</a>
            <span class="ruling-date">${esc(r.date || '')}</span>
            ${imp ? `<span class="r-imp" title="${r.ty === 'CJ' || r.ty === 'G' ? '新制憲法法庭判決／大法庭裁定' : '編者標記之重要／常考解釋'}">重要</span>` : ''}
            ${ab ? '<span class="r-ab" title="此判例經最高法院決議不再援用">已廢止</span>' : ''}
            <span class="ruling-tools">
              <button class="art-btn${mk.star ? ' bookmarked' : ''}" data-rstar="${esc(r.no)}" title="標記為重要">${mk.star ? '★' : '☆'}</button>
              <button class="art-btn" data-rnote="${esc(r.no)}" title="寫筆記">💬</button>
            </span>
          </div>
          <div class="ruling-body clamp" data-rexpand>${content}</div>
          ${mk.note ? `<div class="ruling-note">💬 ${esc(mk.note)}</div>` : ''}
        </div>`;
    }).join('');
    return `<div class="ruling-filters">${chips}<label class="r-hide-ab"><input type="checkbox" data-rhideab ${opts.hideAbolished ? 'checked' : ''}> 隱藏已廢止判例</label></div>
      ${body || '<div class="empty-hint" style="padding:12px;">此分類無資料</div>'}
      <div class="study-foot">資料來源：全國法規資料庫、司法院裁判書系統（大法庭裁定）。判例依法院組織法第57條之1，於108年7月4日後與未經選編之裁判效力相同。</div>`;
  }

  function renderIssuesHTML(key, userList) {
    const authored = getIssues(key);
    const a = authored.map((it, i) => `
      <div class="issue-item">
        <div class="issue-q"><span class="issue-tag t-${esc(it.tag || '爭點')}">${esc(it.tag || '爭點')}</span>${esc(it.q)}</div>
        ${it.a ? `<details class="issue-a"><summary>💡 解析</summary><div>${esc(it.a)}</div></details>` : ''}
      </div>`).join('');
    const u = (userList || []).map((it) => `
      <div class="issue-item mine">
        <div class="issue-q"><span class="issue-tag t-我的">我的</span>${esc(it.text)}
          <span class="ruling-tools"><button class="art-btn" data-uissue-edit="${it.id}" title="編輯">✎</button><button class="art-btn" data-uissue-del="${it.id}" title="刪除" style="color:var(--danger)">✕</button></span></div>
        ${it.answer ? `<details class="issue-a"><summary>💡 我的解答</summary><div>${esc(it.answer)}</div></details>` : ''}
      </div>`).join('');
    return `${a}${u}${!a && !u ? '<div class="empty-hint" style="padding:10px;">本條尚無整理的問題意識，可自行新增。</div>' : ''}
      <button class="btn-secondary" data-uissue-add="1" style="margin-top:6px;">＋ 新增我的問題意識</button>`;
  }

  global.SixLawsStudy = {
    TYPE_META,
    loadRulings,
    loadStudyBase,
    loadGrand,
    grandFor,
    grandCountFor,
    loadShizi,
    shiziFor,
    shiziCountFor,
    loadRulingIndex,
    loadRulingCounts,
    rulingCountsFor,
    getIssues,
    isImportant,
    isAbolished,
    rulingText,
    renderRulingsHTML,
    renderIssuesHTML
  };
})(window);
