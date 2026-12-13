/**
 * 比較法：民法 ↔ 德國 BGB／瑞士 OR・ZGB（於條文下方展開）
 * 資料：data/compare/foreign_map.json（輕量對照表）、foreign.json（BGB 全文＋試譯）、foreign_ch.json（OR・ZGB 全文＋試譯），皆按需載入
 */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LAW = 'civil';
  let MAP = null, FULL = null, fullP = null, mapP = null, CH = null, chP = null;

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
  function loadMap() {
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
  function entries(lid, aid) { return (MAP && lid === LAW && MAP.map[aid]) || []; }
  function countFor(lid, aid) { return entries(lid, aid).length; }
  function flagFor(lid, aid) {
    const s = new Set(entries(lid, aid).map((e) => e.s));
    return (s.has('BGB') ? '🇩🇪' : '') + (s.has('OR') || s.has('ZGB') ? '🇨🇭' : '');
  }

  function mode() { try { return localStorage.getItem('sixlaws_foreignMode') || 'both'; } catch (_) { return 'both'; } }
  function setMode(m) { try { localStorage.setItem('sixlaws_foreignMode', m); } catch (_) {} }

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
    await loadMap();
    const list = entries(lid, aid);
    const m = mode();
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
      setMode(mb.dataset.fxMode);
      const pn = mb.closest('.fx-panel');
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
      if (sys === 'BGB') { await loadFull(); box.querySelector('.fx-jump-out').innerHTML = bgbHTML(k, mode()); }
      else { await loadCH(); box.querySelector('.fx-jump-out').innerHTML = swissHTML(sys, k, mode()); }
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
