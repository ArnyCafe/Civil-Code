/**
 * 比較法（範圍：債法與勞動法；既有總則/物權等對照保留）：民法債編 ↔ 德國 BGB／瑞士 OR／日本民法債權編；
 * 勞動基準法等 ↔ 日本労働基準法（日中對照）・德國勞動法規・瑞士 OR 勞動契約（韓國勤勞基準法為既有收錄）。
 * 資料：data/compare/foreign_map.json、labor_map.json（輕量對照表）、foreign.json（BGB 全文＋自譯）、
 * foreign_ch.json（OR・ZGB 全文＋自譯）、labor_jpkr.json，皆按需載入。大六法與小六法共用本模組
 * （小六法以 window.__DATA_BASE__='../data/' 載入）。譯文為自譯，僅供參考，原文連結附於每條。
 */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DB = window.__DATA_BASE__ || './data/';
  const LAW = 'civil';
  const LABOR = 'labor_std';
  const LABOR_LAWS = { labor_std: ['労働基準法','jp','JP'], labor_union: ['労働組合法','jp_union','JP_UNION'], coll_agree: ['労働関係調整法','jp_coll','JP_COLL'], labor_inc: ['労働審判法','jp_tribunal','JP_TRIBUNAL'], labor_disp: ['労働組合法','jp_union','JP_UNION'], gender_work: ['労働組合法','jp_union','JP_UNION'] };
  let MAP = null, FULL = null, fullP = null, mapP = null, CH = null, chP = null;
  let LMAP = null, lmapP = null, JK = null, jkP = null, CORE = null, coreP = null;
  let ADD = null, addP = null;

  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  async function get(name, g) {
    if (window[g]) return window[g];
    try {
      if (location.protocol !== 'file:') { const r = await fetch(`${DB}compare/${name}.json`); if (r.ok) return (window[g] = await r.json()); }
    } catch (_) {}
    await loadScript(`${DB}compare/${name}.js`);
    return window[g];
  }
  function loadAdd() {
    if (ADD) return Promise.resolve(ADD);
    if (!addP) addP = get('foreign_add', '__FOREIGN_ADD__').then((d) => (ADD = d || {})).catch(() => (ADD = {}));
    return addP;
  }
  function loadMap(lid) {
    if (LABOR_LAWS[lid]) return loadLaborMap();
    if (MAP) return Promise.resolve(MAP);
    if (!mapP) mapP = Promise.all([get('foreign_map', '__FOREIGN_MAP__'), loadAdd()]).then(([d, add]) => {
      MAP = d || { map: {}, rel: {} };
      // 補充對照（foreign_add）：德國 BGB 掛載直接併入，面板開啟即列出，不必再選 BGB 查閱
      if (add && add.map) for (const [aid, list] of Object.entries(add.map)) {
        const cur = MAP.map[aid] || (MAP.map[aid] = []);
        for (const e of list) if (!cur.some((x) => x.s === e.s && JSON.stringify(x.r) === JSON.stringify(e.r))) cur.unshift(e);
      }
      return MAP;
    }).catch(() => (MAP = { map: {}, rel: {} }));
    return mapP;
  }
  function loadFull() {
    if (FULL) return Promise.resolve(FULL);
    if (!fullP) fullP = Promise.all([get('foreign', '__FOREIGN__'), loadAdd()]).then(([d, add]) => {
      FULL = d;
      if (FULL && FULL.bgb && add && add.bgb_zh) for (const [k, z] of Object.entries(add.bgb_zh)) if (FULL.bgb[k] && !FULL.bgb[k].z) FULL.bgb[k].z = z;
      return FULL;
    }).catch(() => { fullP = null; return null; });
    return fullP;
  }
  function loadCH() {
    if (CH) return Promise.resolve(CH);
    if (!chP) chP = get('foreign_ch', '__FOREIGN_CH__').then((d) => (CH = d)).catch(() => { chP = null; return null; });
    return chP;
  }
  function loadLaborMap() {
    if (LMAP) return Promise.resolve(LMAP);
    if (!lmapP) lmapP = get('labor_map', '__LABOR_MAP__').then((d) => (LMAP = d || { map: {}, rel: {} })).catch(() => (LMAP = { map: {}, rel: {} }));
    return lmapP;
  }
  function loadCore() {
    if (CORE) return Promise.resolve(CORE);
    if (!coreP) coreP = get('core_texts', '__COMPARE_CORE__').then((d) => (CORE = d || {})).catch(() => (CORE = {}));
    return coreP;
  }
  function loadJK() {
    if (JK) return Promise.resolve(JK);
    if (!jkP) jkP = get('labor_jpkr', '__LABOR_JPKR__').then((d) => (JK = d)).catch(() => { jkP = null; return null; });
    return jkP;
  }
  function entries(lid, aid) {
    if (lid === LABOR) return (LMAP && LMAP.map[aid]) || [];
    if (lid === 'labor_union') return (LMAP && LMAP.union && LMAP.union[aid]) || [];
    if (lid === 'coll_agree') return (LMAP && LMAP.coll && LMAP.coll[aid]) || [];
    if (lid === 'labor_inc') return (LMAP && LMAP.inc && LMAP.inc[aid]) || [];
    if (lid === 'labor_disp') return (LMAP && LMAP.disp && LMAP.disp[aid]) || [];
    if (lid === 'gender_work') return (LMAP && LMAP.gender && LMAP.gender[aid]) || [];
    return (MAP && lid === LAW && MAP.map[aid]) || [];
  }
  function countFor(lid, aid) { return entries(lid, aid).length; }
  function flagFor(lid, aid) {
    const s = new Set(entries(lid, aid).map((e) => e.s));
    return (s.has('BGB') || s.has('DE_LABOR') ? '🇩🇪' : '') + (s.has('OR') || s.has('ZGB') || s.has('CH_LABOR') ? '🇨🇭' : '') + (s.has('JP') || s.has('JP_CIVIL') || s.has('JP_CONTRACT') || s.has('JP_TRIBUNAL') ? '🇯🇵' : '') + (s.has('KR') ? '🇰🇷' : '') + (s.has('US_NLRA') ? '🇺🇸' : '');
  }

  const modeKey = (lid) => (LABOR_LAWS[lid] ? 'sixlaws_foreignModeLabor' : 'sixlaws_foreignMode');
  function mode(lid) { try { return localStorage.getItem(modeKey(lid)) || 'both'; } catch (_) { return 'both'; } }
  function setMode(m, lid) { try { localStorage.setItem(modeKey(lid), m); } catch (_) {} }

  // ---- 勞動基準法：日本（日中對照）・韓國（中譯） ----
  const jpKey = (k) => String(k).trim().replace(/^第|条$|條$/g, '').replace(/[之の-]/g, '_');
  const jpNum = (k) => { const r = /^R/.test(k); const b = String(k).replace(/^R/, '').split('_'); return (r ? '施行規則' : '') + `第${b[0]}条${b[1] ? 'の' + b.slice(1).join('の') : ''}`; };
  function jpHTML(k, m, pick, lawId) {
    const key = jpKey(k);
    const conf = LABOR_LAWS[lawId] || LABOR_LAWS[LABOR];
    const a = JK && JK[conf[1]] && JK[conf[1]][key];
    const label = `${conf[0]} ${key.replace(/_/g, '之')}`;
    if (!a) return `<div class="fx-art"><div class="fx-h">${esc(label)}</div><div class="empty-hint">現行労働基準法無此條。</div></div>`;
    const isR = /^R/.test(key);
    const url = `${(isR && JK.src.JPR ? JK.src.JPR : JK.src[conf[2]]).url}#Mp-At_${encodeURIComponent(key.replace(/^R/, ''))}`;
    const zh = a.z || null;
    const idx = Array.isArray(pick) && pick.length ? pick : a.p.map((_, i) => i);
    const rows = idx.map((i) => { const ja = a.p[i]; if (ja == null) return '';
      const z = zh ? zh[i] : '';
      const jaH = `<div class="fx-de fx-ja" lang="ja">${esc(ja)}</div>`;
      const zhH = z ? `<div class="fx-zh">${esc(z)}</div>` : '';
      if (m === 'jp') return jaH;
      if (m === 'zh') return zhH || jaH;
      return `<div class="fx-pair fx-pair-cols">${jaH}${zhH || '<div></div>'}</div>`;
    }).join('');
    return `<div class="fx-art">
      <div class="fx-h"><span class="fx-no" lang="ja">${esc(a.t)}</span> ${a.c ? `<span class="fx-ti fx-ti-ja" lang="ja">（${esc(a.c)}）</span>` : ''}
        <a class="fx-src" href="${esc(url)}" target="_blank" rel="noopener" title="日本 e-Gov 法令檢索">原文 ↗</a></div>
      ${idx.length < a.p.length ? '<div class="fx-nozh">（節錄）</div>' : ''}
      ${rows}
      ${!zh && m !== 'jp' ? '<div class="fx-nozh">（本條尚無中文自譯，僅列日文原文）</div>' : ''}
    </div>`;
  }
  function krHTML(k) {
    const key = String(k).trim().replace(/^第|條$|조$/g, '').replace(/[之의_]/g, '-');
    const a = JK && JK.kr[key];
    if (!a) return `<div class="fx-art"><div class="fx-h">韓國勤勞基準法 第${esc(key)}條</div><div class="empty-hint">本條尚未收錄中譯（目前收錄與我國勞基法對照之條文）。</div></div>`;
    const url = `${JK.src.KR.url}/제${encodeURIComponent(key.replace('-', '조의'))}${key.includes('-') ? '' : '조'}`;
    return `<div class="fx-art">
      <div class="fx-h"><span class="fx-no">${esc(a.t)}</span> <span class="fx-ti">（${esc(a.c)}）</span>
        <a class="fx-src" href="${esc(url)}" target="_blank" rel="noopener" title="韓國國家法令資訊中心">韓文原文 ↗</a></div>
      ${a.z.map((z) => `<div class="fx-kr">${esc(z)}</div>`).join('')}
    </div>`;
  }
  // 日本民法（債權編）／德國勞動法規／瑞士 OR 勞動契約：對照說明（編者自撰）＋原文連結；
  // 全文自譯尚未逐條收錄者明示，不冒充官方譯文。
  const DE_LABOR_LAWS = { KSchG: ['Kündigungsschutzgesetz（解僱保護法）', 'kschg'], ArbZG: ['Arbeitszeitgesetz（工作時間法）', 'arbzg'], BUrlG: ['Bundesurlaubsgesetz（聯邦休假法）', 'burlg'], MiLoG: ['Mindestlohngesetz（最低工資法）', 'milog'], MuSchG: ['Mutterschutzgesetz（母性保護法）', 'muschg'], EntgFG: ['Entgeltfortzahlungsgesetz（工資續付法）', 'entgfg'], TVG: ['Tarifvertragsgesetz（團體協約法）', 'tvg'], BetrVG: ['Betriebsverfassungsgesetz（企業組織法）', 'betrvg'], TzBfG: ['Teilzeit- und Befristungsgesetz（部分工時及定期契約法）', 'tzbfg'], BEEG: ['Bundeselterngeld- und Elternzeitgesetz（育嬰津貼及育嬰假法）', 'beeg'], AGG: ['Allgemeines Gleichbehandlungsgesetz（一般平等待遇法）', 'agg'], ArbSchG: ['Arbeitsschutzgesetz（勞動保護法）', 'arbschg'], ArbGG: ['Arbeitsgerichtsgesetz（勞動法院法）', 'arbgg'], BGB: ['Bürgerliches Gesetzbuch（德國民法典）', 'bgb'] };
  const JP_LAW_IDS = { JP_CIVIL: ['日本民法', '129AC0000000089'], JP_CONTRACT: ['日本勞動契約法', '419AC0000000128'], JP_TRIBUNAL: ['日本勞動審判法', '416AC0000000045'] };
  function coreEntryHTML(e, m) {
    return e.r.map((r) => {
      let label, url, srcName, lang = 'ja', core = null;
      if (JP_LAW_IDS[e.s]) {
        label = `${JP_LAW_IDS[e.s][0]} 第${esc(String(r).replace('-','之'))}条`;
        url = `https://laws.e-gov.go.jp/law/${JP_LAW_IDS[e.s][1]}#Mp-At_${encodeURIComponent(r)}`;
        srcName = '日本 e-Gov 法令檢索';
        core = CORE && CORE[e.s] && CORE[e.s][r];
      } else if (e.s === 'KR') {
        label = `韓國勤勞基準法 第${esc(r)}條`;
        url = `https://www.law.go.kr/법령/근로기준법/제${encodeURIComponent(r)}조`;
        srcName = '韓國國家法令資訊中心';
        lang = 'ko';
        core = CORE && CORE.KR && CORE.KR[r];
      } else if (e.s === 'US_NLRA') {
        const sec = r.startsWith('10') ? '160' : '158';
        label = `NLRA §${esc(r.replace(/^(\d+)([a-z])(\d*)$/, '$1($2)$3'))}（29 U.S.C. §${sec}）`;
        url = `https://www.law.cornell.edu/uscode/text/29/${sec}`;
        srcName = 'Cornell LII（U.S. Code；官方文本見 OLRC uscode.house.gov）';
        lang = 'en';
        core = CORE && CORE.US_NLRA && CORE.US_NLRA[r];
      } else if (e.s === 'DE_LABOR') {
        const [law, num] = String(r).split(':');
        const conf = DE_LABOR_LAWS[law] || [law, law.toLowerCase()];
        label = `${esc(law)} § ${esc(num)}`;
        url = `https://www.gesetze-im-internet.de/${conf[1]}/__${encodeURIComponent(num)}.html`;
        srcName = '德國聯邦司法部 Gesetze im Internet';
        lang = 'de';
        core = CORE && CORE.DE_LABOR && CORE.DE_LABOR[r];
        if (!core && law === 'BGB' && FULL && FULL.bgb[num]) core = FULL.bgb[num];
      } else {
        const num = String(r).split(':')[1] || r;
        label = `OR Art. ${esc(num)}`;
        url = `https://www.fedlex.admin.ch/eli/cc/27/317_321_377/de#art_${encodeURIComponent(String(num).toLowerCase())}`;
        srcName = '瑞士聯邦法規 Fedlex';
        lang = 'de';
        const orig = CH && CH.OR && CH.OR[String(num).toLowerCase()];
        const zh = (CORE && CORE.CH_LABOR && CORE.CH_LABOR[num] && CORE.CH_LABOR[num].z) || (orig && orig.z);
        core = orig ? { t: orig.t, p: orig.p, z: zh } : null;
      }
      const head = `<div class="fx-h"><span class="fx-no">${label}</span>${core && core.t ? ` <span class="fx-ti" lang="${lang}">${esc(core.t)}</span>` : ''}
        <a class="fx-src" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(srcName)}">原文 ↗</a></div>`;
      if (!core || !core.p) return `<div class="fx-art">${head}<div class="fx-nozh">（本條原文與自譯尚未收錄；對照說明為編者自撰，請點原文連結核對）</div></div>`;
      const rows = core.p.map((orig, i) => {
        const z = core.z ? core.z[i] : '';
        const oH = `<div class="fx-de" lang="${lang}">${esc(orig)}</div>`;
        const zH = z ? `<div class="fx-zh">${esc(z)}</div>` : '';
        if (m === 'jp' || m === 'de') return oH;
        if (m === 'zh') return zH || oH;
        return `<div class="fx-pair">${oH}${zH}</div>`;
      }).join('');
      return `<div class="fx-art">${head}${rows}<div class="fx-nozh">${core.zs ? esc(core.zs) : '譯文為自譯，僅供參考，非官方譯本，以原文為準。'}</div></div>`;
    }).join('');
  }
  async function laborPanelHTML(lid, aid, title) {
    await loadLaborMap();
    const list = entries(lid, aid);
    const m = mode(lid);
    const wrap = (inner) => `<div class="fx-panel" data-fx-lid="${esc(lid)}" data-fx-aid="${esc(aid)}" data-fx-title="${esc(title || '')}">${inner}</div>`;
    const head = `<div class="fx-top">
      <div class="fx-title">比較法：日本勞動法・美國 NLRA・德國勞動法規・瑞士 OR 勞動契約・韓國勤勞基準法</div>
      <div class="seg-group fx-mode" role="group" aria-label="日本法顯示語言">
        ${[['both', '原文與譯文對照'], ['zh', '只顯示翻譯'], ['jp', '只顯示原文']].map(([v, l]) => `<button class="seg-btn${m === v ? ' active' : ''}" data-fx-mode="${v}">${l}</button>`).join('')}
      </div></div>`;
    const jump = `<div class="fx-jump"><label>查閱</label><select class="fx-jump-sys select-input"><option value="JP">日本 第…条</option></select><input type="text" class="fx-jump-in" placeholder="如 20、32之2" inputmode="text"><button class="btn-secondary fx-jump-go">查看</button><div class="fx-jump-out"></div></div>`;
    if (!list.length) return wrap(head + '<div class="empty-hint">本條目前沒有整理比較法對照。<br>可於下方輸入條號直接查閱日本法。</div>' + jump);
    if (list.some((e) => e.s === 'JP') && !(await loadJK())) return wrap(head + '<div class="empty-hint">比較法資料載入失敗，請檢查網路或重新整理。</div>');
    await loadCore();
    if (list.some((e) => e.s === 'CH_LABOR')) await loadCH();
    if (list.some((e) => e.s === 'DE_LABOR' && e.r.some((r) => String(r).startsWith('BGB:')))) await loadFull();
    const rel = (LMAP && LMAP.rel) || {};
    const sysName = { JP: '日本' + ((LABOR_LAWS[lid]||[])[0]||'労働基準法'), JP_CONTRACT: '日本勞動契約法', JP_TRIBUNAL: '日本勞動審判法', DE_LABOR: '德國勞動法規', CH_LABOR: '瑞士債務法（勞動契約）', KR: '韓國勤勞基準法', US_NLRA: '🇺🇸 美國 NLRA（不當勞動行為）' };
    const body = list.map((e) => {
      const refs = e.s === 'JP' ? e.r.map((k) => jpHTML(k, m, e.pi && e.pi[k], e.law === 'union' ? 'labor_union' : lid)).join('') : coreEntryHTML(e, m);
      const nums = e.s === 'JP' ? e.r.map((k) => esc(jpNum(k))).join('、') : e.s === 'US_NLRA' ? e.r.map((k) => '§' + esc(k.replace(/^(\d+)([a-z])(\d*)$/, '$1($2)$3'))).join('、') : e.s.startsWith('JP_') || e.s === 'KR' ? e.r.map((k) => '第' + esc(k) + '條').join('、') : e.r.map((k) => esc(String(k).replace(':', ' § '))).join('、');
      return `<section class="fx-entry">
        <div class="fx-meta"><span class="fx-rel rel-${esc(e.rel)}">${esc(rel[e.rel] || e.rel)}</span>
          <span class="fx-sys">${sysName[e.s] || esc(e.s)}　${nums}</span></div>
        ${e.t ? `<div class="fx-etitle">${esc(e.t)}</div>` : ''}
        <div class="fx-note">${esc(e.n)}</div>
        ${refs}
      </section>`;
    }).join('');
    return wrap(head + body + jump + `<div class="fx-foot">日文原文取自日本 e-Gov 法令檢索${JK && JK.src.JP ? `（${esc(JK.src.JP.stand)}）` : ''}；美國 NLRA 原文取自 Cornell LII 之 U.S. Code（官方文本 OLRC）、德國原文取自 Gesetze im Internet、瑞士原文取自 Fedlex（點各條「原文」連結）。譯文原則為自譯，僅供參考，非官方譯本；日本勞動審判法第2、5、11、14、20、22、24之2、28、29條譯文出自司法院中譯外國法規《日本勞動審判法部分條文》星友康譯（2004-2017修正版，全部9條全文收錄，各條附出處），德國勞動法院法第2、12條節錄自司法院中譯外國法規沈冠伶譯。立法院公開資料為法規資源引介與法制局研析，未查得日德勞動法公開全文譯本。對照說明為編者自撰，僅供學習參考，以各國官方原文為準。</div>`);
  }

  function bgbHTML(k, m) {
    const a = FULL && FULL.bgb[k];
    if (!a) return `<div class="fx-art"><div class="fx-h">BGB § ${esc(k)}</div><div class="empty-hint">現行 BGB 無此條。</div></div>`;
    const url = `https://www.gesetze-im-internet.de/bgb/__${encodeURIComponent(k)}.html`;
    const zh = a.z || null;
    const rows = a.p.map((de, i) => {
      const z = zh ? zh[i] : '';
      const deH = `<div class="fx-de" lang="de">${esc(de)}</div>`;
      const zhH = z ? `<div class="fx-zh">${esc(z)}</div>` : '';
      if (m === 'de') return deH;
      if (m === 'zh') return zhH || deH;
      return `<div class="fx-pair">${deH}${zhH}</div>`;
    }).join('');
    return `<div class="fx-art">
      <div class="fx-h"><span class="fx-no">BGB § ${esc(k)}</span> <span class="fx-ti" lang="de">${esc(a.t)}</span>
        <a class="fx-src" href="${url}" target="_blank" rel="noopener" title="德國聯邦司法部 Gesetze im Internet">原文 ↗</a></div>
      ${rows}
      ${!zh && m !== 'de' ? '<div class="fx-nozh">（本條尚無中文自譯，僅列德文原文）</div>' : ''}
    </div>`;
  }

  function swissHTML(sys, ref, m) {
    const k = String(ref).replace(/^Art\.?\s*/i, '').replace(/\s+/g, '').toLowerCase();
    const a = CH && CH[sys] && CH[sys][k];
    const label = `${sys} Art. ${k}`;
    if (!a) return `<div class="fx-art"><div class="fx-h">${esc(label)}</div><div class="empty-hint">現行 ${esc(sys)} 無此條。</div></div>`;
    const base = CH.src && CH.src[sys] ? CH.src[sys].url : '#';
    const zh = a.z || null;
    const rows = a.p.map((de, i) => {
      const z = zh ? zh[i] : '';
      const deH = `<div class="fx-de" lang="de">${esc(de)}</div>`;
      const zhH = z ? `<div class="fx-zh">${esc(z)}</div>` : '';
      if (m === 'de') return deH;
      if (m === 'zh') return zhH || deH;
      return `<div class="fx-pair">${deH}${zhH}</div>`;
    }).join('') || '<div class="empty-hint">（本條已刪除）</div>';
    return `<div class="fx-art">
      <div class="fx-h"><span class="fx-no">${esc(label)}</span> <span class="fx-ti" lang="de">${esc(a.t)}</span>
        <a class="fx-src" href="${esc(base)}#art_${esc(k)}" target="_blank" rel="noopener" title="瑞士聯邦法規 Fedlex">原文 ↗</a></div>
      ${rows}
      ${!zh && m !== 'de' ? '<div class="fx-nozh">（本條尚無中文自譯，僅列德文原文）</div>' : ''}
    </div>`;
  }

  async function panelHTML(lid, aid, title) {
    if (LABOR_LAWS[lid]) return laborPanelHTML(lid, aid, title);
    await loadMap();
    const list = entries(lid, aid);
    const m = mode(lid);
    const wrap = (inner) => `<div class="fx-panel" data-fx-lid="${esc(lid)}" data-fx-aid="${esc(aid)}" data-fx-title="${esc(title || '')}">${inner}</div>`;
    const head = `<div class="fx-top">
      <div class="fx-title">比較法：德國民法（BGB）・瑞士債務法（OR）・日本民法（債權編）</div>
      <div class="seg-group fx-mode" role="group" aria-label="語言">
        ${[['both', '原文與譯文對照'], ['zh', '只顯示翻譯'], ['de', '只顯示原文']].map(([v, l]) => `<button class="seg-btn${m === v ? ' active' : ''}" data-fx-mode="${v}">${l}</button>`).join('')}
      </div></div>`;
    if (!list.length) {
      return wrap(head + `<section class="fx-entry"><div class="fx-meta"><span class="fx-sys">🇩🇪 德國民法</span></div><div class="empty-hint">此條無相關條文可對照。</div></section><div class="empty-hint">本條目前沒有整理其他國家比較法對照。<br>可於下方輸入條號直接查閱德國或瑞士法原文。</div>` + jumpHTML());
    }
    const needCH = list.some((e) => e.s === 'OR' || e.s === 'ZGB');
    const [full, ch] = await Promise.all([list.some((e) => e.s === 'BGB') ? loadFull() : Promise.resolve(FULL || true), needCH ? loadCH() : Promise.resolve(CH || true)]);
    if (!full || !ch) return wrap(head + '<div class="empty-hint">比較法資料載入失敗，請檢查網路或重新整理。</div>');
    if (list.some((e) => e.s === 'JP_CIVIL')) await loadCore();
    const rel = (MAP && MAP.rel) || {};
    const sysName = { BGB: '🇩🇪 德國民法', OR: '🇨🇭 瑞士債務法', ZGB: '🇨🇭 瑞士民法', JP_CIVIL: '🇯🇵 日本民法（債權編）' };
    const ordered = [...list].sort((a, b) => (a.s === 'BGB' ? 0 : 1) - (b.s === 'BGB' ? 0 : 1));
    const noBGB = list.some((e) => e.s === 'BGB') ? '' : `<section class="fx-entry"><div class="fx-meta"><span class="fx-sys">🇩🇪 德國民法</span></div><div class="empty-hint">此條無相關條文可對照。</div></section>`;
    const body = noBGB + ordered.map((e) => {
      const refs = e.s === 'BGB' ? e.r.map((k) => bgbHTML(k, m)).join('') : e.s === 'JP_CIVIL' ? coreEntryHTML(e, m) : e.r.map((r) => swissHTML(e.s, r, m)).join('');
      const nums = e.s === 'BGB' ? e.r.map((k) => '§ ' + esc(k)).join('、') : e.s === 'JP_CIVIL' ? e.r.map((k) => '第' + esc(k) + '条').join('、') : e.r.map(esc).join('、');
      return `<section class="fx-entry">
        <div class="fx-meta"><span class="fx-rel rel-${esc(e.rel)}">${esc(rel[e.rel] || e.rel)}</span>
          <span class="fx-sys">${sysName[e.s] || esc(e.s)}　${nums}</span></div>
        <div class="fx-note">${esc(e.n)}</div>
        ${refs}
      </section>`;
    }).join('');
    const st = (k, d) => d && d.src && d.src[k] && d.src[k].stand ? `（${esc(d.src[k].stand)}）` : '';
    return wrap(head + body + jumpHTML() + `<div class="fx-foot">BGB 德文原文取自德國聯邦司法部 Gesetze im Internet${st('BGB', FULL)}；OR／ZGB 德文原文取自瑞士聯邦法規 Fedlex${st('OR', CH)}。譯文為自譯，僅供參考，非官方譯本，以原文為準。</div>`);
  }

  function jumpHTML() {
    return `<div class="fx-jump"><label>查閱</label><select class="fx-jump-sys select-input"><option value="BGB">BGB §</option><option value="OR">OR Art.</option><option value="ZGB">ZGB Art.</option></select><input type="text" class="fx-jump-in" placeholder="如 823、41" inputmode="text"><button class="btn-secondary fx-jump-go">查看</button><div class="fx-jump-out"></div></div>`;
  }

  // 面板內互動：語言切換（就地重繪）、條號查閱
  document.addEventListener('click', async (e) => {
    const mb = e.target.closest && e.target.closest('[data-fx-mode]');
    if (mb) {
      const pn = mb.closest('.fx-panel');
      setMode(mb.dataset.fxMode, pn ? pn.dataset.fxLid : LAW);
      if (pn) {
        const html = await panelHTML(pn.dataset.fxLid, pn.dataset.fxAid, pn.dataset.fxTitle);
        pn.outerHTML = html;
      }
      document.dispatchEvent(new CustomEvent('foreign:rerender'));
      return;
    }
    const go = e.target.closest && e.target.closest('.fx-jump-go');
    if (go) {
      const box = go.closest('.fx-jump');
      const sys = box.querySelector('.fx-jump-sys').value;
      const k = (box.querySelector('.fx-jump-in').value || '').replace(/[§\s]|art\.?/gi, '').toLowerCase();
      if (!k) return;
      const out = box.querySelector('.fx-jump-out');
      if (sys === 'JP' || sys === 'KR') {
        const raw = (box.querySelector('.fx-jump-in').value || '').trim();
        await loadJK();
        out.innerHTML = sys === 'JP' ? jpHTML(raw, mode(LABOR)) : krHTML(raw);
      } else if (sys === 'BGB') { await loadFull(); out.innerHTML = bgbHTML(k, mode()); }
      else { await loadCH(); out.innerHTML = swissHTML(sys, k, mode()); }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('fx-jump-in')) {
      e.preventDefault();
      e.target.closest('.fx-jump').querySelector('.fx-jump-go').click();
    }
  });

  window.SixLawsForeign = { loadMap, countFor, flagFor, panelHTML, LAW };
})();
