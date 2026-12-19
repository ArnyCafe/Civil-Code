/**
 * 比較法：民法 ↔ 德國 BGB／瑞士 OR・ZGB；勞動基準法 ↔ 日本労働基準法（日中對照）・韓國勤勞基準法（中譯）（於條文下方展開）
 * 資料：data/compare/foreign_map.json（輕量對照表）、foreign.json（BGB 全文＋試譯）、foreign_ch.json（OR・ZGB 全文＋試譯），皆按需載入
 */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LAW = 'civil';
  const LABOR = 'labor_std';
  const LABOR_LAWS = { labor_std: ['労働基準法','jp','JP'], labor_union: ['労働組合法','jp_union','JP_UNION'], coll_agree: ['労働関係調整法','jp_coll','JP_COLL'] };
  let MAP = null, FULL = null, fullP = null, mapP = null, CH = null, chP = null;
  let LMAP = null, lmapP = null, JK = null, jkP = null;

  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  async function get(name, g) {
    if (window[g]) return window[g];
    try {
      if (location.protocol !== 'file:') { const r = await fetch(`./data/compare/${name}.json`); if (r.ok) return (window[g] = await r.json()); }
    } catch (_) {}
    await loadScript(`./data/compare/${name}.js`);
    return window[g];
  }
  function loadMap(lid) {
    if (LABOR_LAWS[lid]) return loadLaborMap();
    if (MAP) return Promise.resolve(MAP);
    if (!mapP) mapP = get('foreign_map', '__FOREIGN_MAP__').then((d) => (MAP = d || { map: {}, rel: {} })).catch(() => (MAP = { map: {}, rel: {} }));
    return mapP;
  }
  function loadFull() {
    if (FULL) return Promise.resolve(FULL);
    if (!fullP) fullP = get('foreign', '__FOREIGN__').then((d) => (FULL = d)).catch(() => { fullP = null; return null; });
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
  function loadJK() {
    if (JK) return Promise.resolve(JK);
    if (!jkP) jkP = get('labor_jpkr', '__LABOR_JPKR__').then((d) => (JK = d)).catch(() => { jkP = null; return null; });
    return jkP;
  }
  function entries(lid, aid) {
    if (lid === LABOR) return (LMAP && LMAP.map[aid]) || [];
    if (lid === 'labor_union') return (LMAP && LMAP.union && LMAP.union[aid]) || [];
    if (lid === 'coll_agree') return (LMAP && LMAP.coll && LMAP.coll[aid]) || [];
    return (MAP && lid === LAW && MAP.map[aid]) || [];
  }
  function countFor(lid, aid) { return entries(lid, aid).length; }
  function flagFor(lid, aid) {
    const s = new Set(entries(lid, aid).map((e) => e.s));
    return (s.has('BGB') ? '🇩🇪' : '') + (s.has('OR') || s.has('ZGB') ? '🇨🇭' : '') + (s.has('JP') ? '🇯🇵' : '') + (s.has('KR') ? '🇰🇷' : '');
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
      ${!zh && m !== 'jp' ? '<div class="fx-nozh">（本條尚無中文試譯，僅列日文原文）</div>' : ''}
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
  async function laborPanelHTML(lid, aid, title) {
    await loadLaborMap();
    const list = entries(lid, aid);
    const m = mode(lid);
    const wrap = (inner) => `<div class="fx-panel" data-fx-lid="${esc(lid)}" data-fx-aid="${esc(aid)}" data-fx-title="${esc(title || '')}">${inner}</div>`;
    const head = `<div class="fx-top">
      <div class="fx-title">比較法：日本${esc((LABOR_LAWS[lid]||[])[0]||'労働基準法')}${lid==='coll_agree'?'・労働組合法':''}</div>
      <div class="seg-group fx-mode" role="group" aria-label="日本法顯示語言">
        ${[['both', '日中對照'], ['jp', '日'], ['zh', '中']].map(([v, l]) => `<button class="seg-btn${m === v ? ' active' : ''}" data-fx-mode="${v}">${l}</button>`).join('')}
      </div></div>`;
    const jump = `<div class="fx-jump"><label>查閱</label><select class="fx-jump-sys select-input"><option value="JP">日本 第…条</option></select><input type="text" class="fx-jump-in" placeholder="如 20、32之2" inputmode="text"><button class="btn-secondary fx-jump-go">查看</button><div class="fx-jump-out"></div></div>`;
    if (!list.length) return wrap(head + '<div class="empty-hint">本條目前沒有整理日本比較法對照。<br>可於下方輸入條號直接查閱日本法。</div>' + jump);
    if (!(await loadJK())) return wrap(head + '<div class="empty-hint">比較法資料載入失敗，請檢查網路或重新整理。</div>');
    const rel = (LMAP && LMAP.rel) || {};
    const sysName = { JP: '🇯🇵 日本' + ((LABOR_LAWS[lid]||[])[0]||'労働基準法') };
    const body = list.map((e) => {
      const refs = e.r.map((k) => jpHTML(k, m, e.pi && e.pi[k], e.law === 'union' ? 'labor_union' : lid)).join('');
      const nums = e.r.map((k) => esc(jpNum(k))).join('、');
      return `<section class="fx-entry">
        <div class="fx-meta"><span class="fx-rel rel-${esc(e.rel)}">${esc(rel[e.rel] || e.rel)}</span>
          <span class="fx-sys">${sysName[e.s] || esc(e.s)}　${nums}</span></div>
        ${e.t ? `<div class="fx-etitle">${esc(e.t)}</div>` : ''}
        <div class="fx-note">${esc(e.n)}</div>
        ${refs}
      </section>`;
    }).join('');
    return wrap(head + body + jump + `<div class="fx-foot">日文原文取自日本 e-Gov 法令檢索（${esc(JK.src.JP.stand)}${JK.src.JPR ? `；施行規則為${esc(JK.src.JPR.stand)}` : ''}）；中文皆為編者試譯，僅供學習參考，以各國官方原文為準。</div>`);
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
      ${!zh && m !== 'de' ? '<div class="fx-nozh">（本條尚無中文試譯，僅列德文原文）</div>' : ''}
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
      ${!zh && m !== 'de' ? '<div class="fx-nozh">（本條尚無中文試譯，僅列德文原文）</div>' : ''}
    </div>`;
  }

  async function panelHTML(lid, aid, title) {
    if (LABOR_LAWS[lid]) return laborPanelHTML(lid, aid, title);
    await loadMap();
    const list = entries(lid, aid);
    const m = mode(lid);
    const wrap = (inner) => `<div class="fx-panel" data-fx-lid="${esc(lid)}" data-fx-aid="${esc(aid)}" data-fx-title="${esc(title || '')}">${inner}</div>`;
    const head = `<div class="fx-top">
      <div class="fx-title">比較法：德國民法（BGB）・瑞士債務法（OR）・瑞士民法（ZGB）</div>
      <div class="seg-group fx-mode" role="group" aria-label="語言">
        ${[['both', '雙語'], ['de', 'DE'], ['zh', '中']].map(([v, l]) => `<button class="seg-btn${m === v ? ' active' : ''}" data-fx-mode="${v}">${l}</button>`).join('')}
      </div></div>`;
    if (!list.length) {
      return wrap(head + `<div class="empty-hint">本條目前沒有整理比較法對照。<br>可於下方輸入條號直接查閱德國或瑞士法原文。</div>` + jumpHTML());
    }
    const needCH = list.some((e) => e.s !== 'BGB');
    const [full, ch] = await Promise.all([list.some((e) => e.s === 'BGB') ? loadFull() : Promise.resolve(FULL || true), needCH ? loadCH() : Promise.resolve(CH || true)]);
    if (!full || !ch) return wrap(head + '<div class="empty-hint">比較法資料載入失敗，請檢查網路或重新整理。</div>');
    const rel = (MAP && MAP.rel) || {};
    const sysName = { BGB: '🇩🇪 德國民法', OR: '🇨🇭 瑞士債務法', ZGB: '🇨🇭 瑞士民法' };
    const body = list.map((e) => {
      const refs = e.s === 'BGB' ? e.r.map((k) => bgbHTML(k, m)).join('') : e.r.map((r) => swissHTML(e.s, r, m)).join('');
      const nums = e.s === 'BGB' ? e.r.map((k) => '§ ' + esc(k)).join('、') : e.r.map(esc).join('、');
      return `<section class="fx-entry">
        <div class="fx-meta"><span class="fx-rel rel-${esc(e.rel)}">${esc(rel[e.rel] || e.rel)}</span>
          <span class="fx-sys">${sysName[e.s] || esc(e.s)}　${nums}</span></div>
        <div class="fx-note">${esc(e.n)}</div>
        ${refs}
      </section>`;
    }).join('');
    const st = (k, d) => d && d.src && d.src[k] && d.src[k].stand ? `（${esc(d.src[k].stand)}）` : '';
    return wrap(head + body + jumpHTML() + `<div class="fx-foot">BGB 德文原文取自德國聯邦司法部 Gesetze im Internet${st('BGB', FULL)}；OR／ZGB 德文原文取自瑞士聯邦法規 Fedlex${st('OR', CH)}。中文為編者試譯，僅供學習參考，以德文原文為準。</div>`);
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
