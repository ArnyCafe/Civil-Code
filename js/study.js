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
        // 釋字過度掛載收斂：161號（原掛載>10）+714，僅保留解釋文主體法條／憲法依據掛載
        const SHIZI_KEEP = {"336":["urban_plan:50","const:15"],"392":["const:8","const:77","crim_proc:101","crim_proc:121","crim_proc:259","habeas:1"],"395":["const:23","discipline:85","const:16"],"419":["const:49","const:51","const:57","const:63"],"491":["const:18","const:23","civil_merit:12","civil_merit:18","const:7","const:15"],"492":["const:15","company:25","company:26","trademark:63"],"498":["const:67","const:111"],"504":["comp_exec:51","comp_exec:113","comp_exec:134","comp_exec:140","crsl:5","const:15","exec_notice:70"],"508":["income_tax:2","equal_land:11","income_tax:8","income_tax:14","const:15","const:19","const:23","const:7"],"520":["const_add:3","legis_power:17"],"527":["local_gov:28","local_gov:54","local_gov:62","local_gov:43","local_gov:30","local_gov:38","local_gov:39","local_gov:75","local_gov:77"],"530":["const:80","court_org:63","court_org:64","court_org:111","const:77","const:16","const:81"],"533":["const:16","admin_lit:2","nhi:6","admin_lit:8"],"540":["const:16"],"549":["const:153","const:155","const_add:10","labor_ins:27","labor_ins:63","labor_ins:64","labor_ins:65","const:15"],"550":["const:155","const:157","const_add:10","nhi:27","fiscal_div:37"],"553":["local_gov:83","local_gov:75","const:118","admin_app:79","const:78","const_add:5","admin_app:1","admin_lit:4"],"560":["labor_ins:62","const:7","const:15"],"569":["const:16","const:23","crim_proc:321"],"576":["const:22","insurance:36","const:23","insurance:37"],"578":["const:153","labor_std:55","labor_std:56","const:23","const:15","const:7","const:22"],"582":["const:16","const:8"],"583":["const:18","civil_merit:12","discipline:20","const:23"],"584":["const:15","const:23","traffic:37","const:7"],"585":["crim:165","crim:214","const:10","const:22"],"588":["admin_exec:17","const:23","const:8","admin_exec:19"],"596":["const:7","labor_std:58","civil_retire:69"],"598":["land:69","const:15","const:23","land:37","const:172","land_reg_rules:28"],"602":["const:23","const:8","const:15","law_j0150017:18","law_j0150017:29"],"621":["admin_exec:15"],"622":["const:19","estate_tax:15","const:15"],"625":["tax_coll:28"],"626":["const:7","const:159","const:21"],"627":["const:52","civ_proc:304","crim_proc:134","crim_proc:179","crim_proc:183","law_i0060003:2","law_i0060003:4","law_i0060003:11","law_i0060003:12","const:8"],"629":["admin_lit:229","const:16","const:23"],"631":["const:12","comm_surv:5","const:23"],"634":["securities:18","const:11","const:15"],"635":["land_tax:39-2","const:7","const:19","const:15"],"636":["const:23","const:8","const:16"],"637":["const:23","civil_service:16","const:15"],"639":["const:8","crim_proc:416","crim_proc:418","const:16","const:23","crim_proc:403","crim_proc:404","const:7"],"642":["tax_coll:44","const:23","const:15"],"645":["referendum:15","const:2","const:17"],"656":["civil:195","const:23","const:11","const:22"],"657":["const:19","const:23"],"658":["const:23","civil_retirement_old:17","civil_retirement_old:9","const:18"],"659":["const:23","law_h0020001:25","const:15","const:21"],"660":["vat_enf:52","const:19","vat:35","vat:43","vat:51"],"662":["crim:41","const:23"],"663":["tax_coll:19","const:16"],"664":["juvenile:26","juvenile:42","const:23","const:22","const:8"],"665":["const:16","crim_proc:101","const:23","const:8","crim_proc:403"],"666":["social_order:80","const:7"],"667":["admin_app:47","admin_lit:73","const:16"],"668":["civil_succ_enf:8"],"669":["gun:8","crim:59","const:8","const:23"],"670":["const:23","crim_comp:3","const:7","const:8"],"671":["const:15","civil:868","land_reg_rules:107"],"672":["fx_control:11","fx_control:24","const:15","const:23"],"673":["income_tax:89","const:23","income_tax:114","const:15","tax_coll:48-3"],"675":["const:7"],"676":["const:15","const:23","law_l0060002:46","const_add:10"],"677":["const:8","const:23","law_i0040001:138"],"678":["law_k0060001:48","law_k0060001:58","law_k0060001:60","const:23","const:11","const:15"],"679":["const:23"],"680":["law_c0000006:2","const:23"],"681":["crim_proc:484","const:16"],"682":["const:23","const:7","const:15","const:18"],"683":["labor_ins_rules:49","const:153"],"684":["const:16","const:21"],"685":["vat:3","vat:32","const:19","tax_coll:44","const:23","const:15","vat:2"],"686":["const:78"],"687":["tax_coll:47","const:7"],"688":["const:7","const:23","const:15","vat:32"],"689":["social_order:89","const:11","const:15","const:8","const:22","const:23"],"690":["const:23","const:8","infect:48"],"691":["const:16"],"692":["income_tax:17","const:19"],"693":["income_tax:4-1","const:19","const:7"],"694":["income_tax:17","const:7"],"695":["const:16"],"696":["income_tax:15","const:7"],"697":["commodity_tax:8","const:7","commodity_tax:32","commodity_tax:2","const:19","const:23"],"698":["commodity_tax:11","const:7","const:19"],"699":["traffic:35","traffic:67","traffic:68","const:23","const:15","const:22"],"700":["vat:51","vat:15","vat:33","vat:35","vat:43","const:19","vat_enf:52"],"701":["income_tax:17","const:7"],"702":["teacher:14","const:23","const:15","teacher:15","teacher:19"],"703":["const:19"],"704":["const:16","const:80"],"705":["const:19"],"706":["vat_enf:38","const:19"],"707":["const:23"],"708":["law_d0080132:38","const:8"],"709":["law_d0070008:7","law_d0070008:22","law_d0070008:32","law_d0070008:33","law_d0070008:37","law_d0070008:38","const:15","const:10","const:23"],"710":["cross_strait:18","const:10","const:8","const:23","law_q0010002:15"],"711":["law_l0030066:11","const:23","const:15"],"712":["cross_strait:65","const:22","const:23"],"713":["const:23","const:15"],"715":["const:23","const:18"],"716":["const:23","const:15","const:22","conflict_int:14","conflict_int:18"],"717":["const:15","const:23"],"718":["assembly:8","assembly:9","assembly:12","const:23","const:14"],"719":["law_d0130006:12","gov_proc:98","const:7","const:23","const:15"],"720":["const:16","crim_proc:416","detention:85","detention:102"],"721":["const_add:4","election:67"],"722":["const:7"],"723":["const:15","const:23"],"724":["const:23","const:14","const:15"],"725":["admin_lit:273","const:16"],"726":["labor_std:84-1","labor_std:30","labor_std:32","labor_std:36","labor_std:37","labor_std:49","labor_std:24","labor_std:39"],"727":["const:7","old_village:22","old_village:5","old_village:23"],"728":["law_d0020063:4","const:7","const:15"],"729":["const:57","const:63"],"730":["const:15","const:23","teacher_retire:16"],"731":["law_d0060058:40","law_d0060058:18","const:15"],"732":["land:208","const:23","law_k0120001:7","law_d0060058:3","const:15","const:10"],"733":["law_d0050091:17","const:23","const:14"],"734":["waste:27","const:23"],"735":["const_add:3","const:69","ly_org:6"],"736":["const:16","teacher:42","teacher:44"],"737":["const:8","const:16","crim_proc:33","crim_proc:101"],"738":["const:23"],"739":["law_d0060012:8","equal_land:58","law_d0060012:9","law_d0060012:20","law_d0060012:26","const:15","const:10","const:7","const:23"],"740":["labor_std:2"],"741":["const:78","const:16"],"742":["const:16"],"743":["law_k0120001:6","law_k0120001:7","const:15"],"744":["const:23","const:11","law_l0030013:10","law_l0030013:20"],"745":["income_tax:14","income_tax:17","const:7","const:19","const:23"],"746":["tax_coll:20","estate_tax:51","const:23","const:15","tax_coll:39","const:19"],"747":["const:15","law_d0060058:3","law_d0060058:11","law_d0060058:57"],"748":["const:22","const:7","civil:972"],"749":["traffic:37","const:23","const:15","const:22","traffic:68","traffic:67"],"750":["const:23","const:15","const:18","const:7","law_l0020002:12"],"751":["admin_pen:26","crim_proc:253-2","const:23","const:15","admin_pen:45"],"752":["crim_proc:376","const:16"],"753":["nhi:66","const:15","const:23"],"754":["law_g0350029:37","commodity_tax:32","vat:51"],"755":["const:23","const:16","law_i0040001:93","law_i0040001:111"],"756":["const:12","const:23","const:11","law_i0040001:74"],"757":["vat:33"],"762":["crim_proc:33","const:16"],"764":["soe_privatize:8","const:23","const:18","const:7"],"769":["local_gov:44","local_gov:46","const_add:9","const:129"],"770":["ma:4","ma:18","const:15","ma:12"],"771":["civil:767","civil:125","const:15","civil:1146"],"775":["crim:47","crim:59","const:8","const:23","crim:48"],"778":["pharm:102","const:23","const:15"],"780":["traffic:54","traffic:67","traffic:24","const:23","const:15","const:22"],"785":["const:16","civil_protect:77","civil_protect:78","civil_protect:84","civil_protect:23","const:18","civil_service:12","const:22","const:23"],"788":["waste:16","const:15","waste:15","const:7","const:23"],"790":["drug:12","crim:59","const:8","const:23","drug:17","const:7"],"793":["const_add:3","const:7","const:23","law_a0030286:2","law_a0030286:4","law_a0030286:8","law_a0030286:14"],"795":["admin_app:14","const:16"],"796":["crim:78","const:23","const:8"],"797":["admin_proc:74"],"799":["crim:91-1","crim_proc:481","sex_assault:37","sex_assault:38","const:8","const:16","const:23"],"803":["gun:20","law_m0120001:21-1","const:23","const:22","const_add:10"],"805":["juvenile:36","const:16"],"808":["social_order:38"],"714":["law_o0110001:48","const:15","const:23","const_add:10"]};
        for (const art of Object.keys(out)) out[art] = out[art].filter(e => { const m = String(e.no||'').match(/釋字第\s*(\d+)\s*號/); return !(e.ty==='C' && m && SHIZI_KEEP[m[1]] && !SHIZI_KEEP[m[1]].includes(lawId+':'+art)); });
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
    let ip = [];
    if (global.SixLawsInterp && global.SixLawsInterp.issuesFor) {
      const i = key.indexOf(':');
      if (i > 0) ip = global.SixLawsInterp.issuesFor(key.slice(0, i), key.slice(i + 1));
    }
    return base.concat(sz, xf, ip);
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
