/* ==========================================================================
   SixLawsStudy - 判解（憲法法庭判決、大法官解釋、大法庭裁定、判例）、
   問題意識、名詞解釋的資料載入與畫面產生
   ========================================================================== */
(function (global) {
  const rulingCache = new Map();
  const rulingPromises = new Map();
  let issues = null;      // { "lawId:artId": [ { q, a, tag } ] }
  let glossary = null;    // [ { t, d, a: [keys], al: [alias] } ]
  let termIndex = null;   // Map term/alias -> entry
  let termRegex = null;
  let termsByArt = null;  // Map "lawId:artId" -> [entry]
  let grandList = null;
  let rulingIndex = null;

  const TYPE_META = {
    CJ: { name: '憲法法庭判決', short: '憲判', cls: 'rb-cj', order: 0 },
    C: { name: '大法官解釋', short: '釋字', cls: 'rb-c', order: 1 },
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
      .then((d) => { const out = d || {}; rulingCache.set(lawId, out); rulingPromises.delete(lawId); return out; });
    rulingPromises.set(lawId, p);
    return p;
  }

  async function loadStudyBase() {
    const [iss, glo] = await Promise.all([
      loadData('./data/issues.json', './data/issues.js', '__ISSUES__'),
      loadData('./data/glossary.json', './data/glossary.js', '__GLOSSARY__')
    ]);
    issues = iss || {};
    glossary = glo || [];
    rebuildTermIndex({});
  }

  async function loadGrand() {
    if (grandList) return grandList;
    grandList = (await loadData('./data/grand.json', './data/grand.js', '__GRAND__')) || [];
    return grandList;
  }

  async function loadRulingIndex() {
    if (rulingIndex) return rulingIndex;
    rulingIndex = (await loadData('./data/ruling-index.json', './data/ruling-index.js', '__RULING_INDEX__')) || [];
    return rulingIndex;
  }

  function rebuildTermIndex(userTerms) {
    termIndex = new Map();
    for (const g of glossary || []) {
      termIndex.set(g.t, g);
      for (const al of g.al || []) if (!termIndex.has(al)) termIndex.set(al, g);
    }
    for (const [t, v] of Object.entries(userTerms || {})) {
      const base = termIndex.get(t);
      termIndex.set(t, { ...(base || {}), t: base ? base.t : t, d: base ? base.d : '', ud: v.def, user: true, a: base ? base.a : [] });
    }
    termsByArt = new Map();
    for (const g of glossary || []) {
      for (const k of g.a || []) {
        if (!termsByArt.has(k)) termsByArt.set(k, []);
        termsByArt.get(k).push(g);
      }
    }
    const keys = Array.from(termIndex.keys()).filter((k) => k.length >= 2).sort((a, b) => b.length - a.length);
    termRegex = keys.length ? new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null;
  }

  /** Return [[start, end, term]] for first occurrence of each glossary term in text. */
  function findTerms(text) {
    if (!termRegex || !text) return [];
    const out = [];
    const seen = new Set();
    termRegex.lastIndex = 0;
    let m;
    while ((m = termRegex.exec(text)) !== null) {
      const entry = termIndex.get(m[0]);
      const canon = entry ? entry.t : m[0];
      if (seen.has(canon)) continue;
      seen.add(canon);
      out.push([m.index, m.index + m[0].length, m[0]]);
    }
    return out;
  }

  function getTerm(t) { return termIndex ? termIndex.get(t) : null; }

  /** Canonical term names relevant to an article: those in its text, then those the glossary links to it. */
  function termsForArticle(text, key) {
    const out = [];
    const seen = new Set();
    for (const [, , t] of findTerms(text)) {
      const g = getTerm(t);
      const c = g ? g.t : t;
      if (!seen.has(c)) { seen.add(c); out.push(c); }
    }
    for (const g of (termsByArt && key && termsByArt.get(key)) || []) {
      if (!seen.has(g.t)) { seen.add(g.t); out.push(g.t); }
    }
    return out;
  }
  function allTerms() { return glossary || []; }
  function getIssues(key) { return (issues && issues[key]) || []; }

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
            <a class="ruling-no" href="${esc(r.url || '#')}" target="_blank" rel="noopener" title="開啟官方全文">${esc(r.no)}</a>
            <span class="ruling-date">${esc(r.date || '')}</span>
            ${imp ? `<span class="r-imp" title="${r.ty === 'CJ' || r.ty === 'G' ? '新制憲法法庭判決／大法庭裁定' : '編者標記之重要／常考解釋'}">重要</span>` : ''}
            ${ab ? '<span class="r-ab" title="此判例經最高法院決議不再援用">已廢止</span>' : ''}
            <span class="ruling-tools">
              <button class="art-btn${mk.star ? ' bookmarked' : ''}" data-rstar="${esc(r.no)}" title="標記為我的重要判解">${mk.star ? '★' : '☆'}</button>
              <button class="art-btn" data-rnote="${esc(r.no)}" title="為此判解寫筆記">💬</button>
            </span>
          </div>
          <div class="ruling-body clamp" data-rexpand>${content}</div>
          ${mk.note ? `<div class="ruling-note">💬 ${esc(mk.note)}</div>` : ''}
        </div>`;
    }).join('');
    return `<div class="ruling-filters">${chips}<label class="r-hide-ab"><input type="checkbox" data-rhideab ${opts.hideAbolished ? 'checked' : ''}> 隱藏已廢止判例</label></div>
      ${body || '<div class="empty-hint" style="padding:12px;">此分類無資料</div>'}
      <div class="study-foot">資料來源：全國法規資料庫「相關判解」、司法院裁判書系統（大法庭裁定）。判例依法院組織法第57條之1，於108年7月4日後與未經選編之裁判效力相同。</div>`;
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

  function renderTermsHTML(text, labelFn, key) {
    const lbl = labelFn || ((k) => k);
    const found = termsForArticle(text, key);
    if (!found.length) return '<div class="empty-hint" style="padding:10px;">本條未收錄名詞解釋，可選取文字後點「📖 名詞」自行新增。</div>';
    return found.map((t) => {
      const g = getTerm(t);
      return `<div class="term-item"><div class="term-h">📖 ${esc(g ? g.t : t)}${g && g.user ? ' <span class="r-imp">自訂</span>' : ''}<button class="art-btn" data-term-edit="${esc(g ? g.t : t)}" title="編輯我的解釋">✎</button></div>
        ${g && g.d ? `<div class="term-d">${esc(g.d)}</div>` : ''}${g && g.ud ? `<div class="term-d mine">✍️ ${esc(g.ud)}</div>` : ''}
        ${g && g.a && g.a.length ? `<div class="term-refs">${g.a.map((k) => `<a class="xref-link" data-law="${k.split(':')[0]}" data-art="${k.split(':')[1]}" href="#${k}">${esc(lbl(k))}</a>`).join(' ')}</div>` : ''}</div>`;
    }).join('');
  }

  global.SixLawsStudy = {
    TYPE_META,
    loadRulings,
    loadStudyBase,
    loadGrand,
    loadRulingIndex,
    rebuildTermIndex,
    findTerms,
    termsForArticle,
    getTerm,
    allTerms,
    getIssues,
    isImportant,
    isAbolished,
    rulingText,
    renderRulingsHTML,
    renderIssuesHTML,
    renderTermsHTML
  };
})(window);
