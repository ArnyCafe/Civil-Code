/* 我的標題＋疑問專屬筆記（v232/m39）
   大六法與小六法同源共用 localStorage sixlaws_my_v1：
   q:     { "lawId:artId": { text, done, updatedAt } } 疑問專屬筆記
   titles:{ "標題名": { keywords, updatedAt } } 我的標題（中心思想）
   links: { "lawId:artId": ["標題名", ...] } 條文→標題連結
   集中筆記分頁依標題/關鍵字聚類，點條文回法條；關鍵字回歸大六法速查。 */
(function (global) {
  'use strict';
  const KEY = 'sixlaws_my_v1';
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY)) || {};
      return { q: d.q || {}, titles: d.titles || {}, links: d.links || {} };
    } catch (_) { return { q: {}, titles: {}, links: {} }; }
  }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) {} }
  const api = {
    load, save,
    qFor(k) { return load().q[k] || null; },
    qOpenCount() { return Object.values(load().q).filter((x) => x && !x.done).length; },
    setQ(k, text, done) {
      const d = load();
      if (!text && !done) delete d.q[k];
      else d.q[k] = { text: text || '', done: !!done, updatedAt: Date.now() };
      save(d); return d.q[k] || null;
    },
    titlesFor(k) { return (load().links[k] || []).slice(); },
    allTitles() { return load().titles; },
    setTitles(k, names, keywords) {
      const d = load();
      const clean = [...new Set((names || []).map((x) => String(x).trim()).filter(Boolean))];
      if (clean.length) d.links[k] = clean; else delete d.links[k];
      clean.forEach((n) => {
        d.titles[n] = d.titles[n] || { keywords: '', updatedAt: Date.now() };
        if (keywords != null && keywords !== '') d.titles[n].keywords = keywords;
        d.titles[n].updatedAt = Date.now();
      });
      save(d); return clean;
    },
    // 依標題聚類：{ 標題: {keywords, keys:[artKey]} }，另含未歸類疑問
    clusters() {
      const d = load(), out = {};
      Object.keys(d.titles).forEach((n) => { out[n] = { keywords: d.titles[n].keywords || '', keys: [] }; });
      Object.entries(d.links).forEach(([k, names]) => (names || []).forEach((n) => {
        if (!out[n]) out[n] = { keywords: '', keys: [] };
        if (!out[n].keys.includes(k)) out[n].keys.push(k);
      }));
      return out;
    }
  };
  global.SixLawsMy = api;

  // ---- 大六法：集中筆記面板（小六法由 m.js 自行呈現，不在此注入） ----
  if (/\/m\/?$/.test(location.pathname) || /\/ml\/?$/.test(location.pathname) || /\/labor\/?$/.test(location.pathname)) return;
  function curKey() {
    // v270 右欄同步：與右欄共用單一目前條文狀態（hash 優先、次中央條文），
    // 不再 hash 無條號時說「先選一條」而右欄已顯示某條。
    const appKey = global.SixLawsApp && global.SixLawsApp.currentArtKey
      ? global.SixLawsApp.currentArtKey() : null;
    if (appKey) return appKey;
    const m = decodeURIComponent(location.hash || '').replace(/^#/, '').match(/^([\w-]+):([\w-]+)$/);
    return m ? m[1] + ':' + m[2] : null;
  }
  function lawLabel(k) {
    const [lid, art] = k.split(':');
    const cat = (global.SixLawsApp && global.SixLawsApp.catalog && global.SixLawsApp.catalog()) || [];
    const l = cat.find((x) => x.id === lid);
    return (l ? l.name : lid) + '第' + String(art).replace('-', '之') + '條';
  }
  function noteText(k) {
    try {
      const desk = JSON.parse(localStorage.getItem('sixlaws_userdata_v1') || '{}');
      if (desk.notes && desk.notes[k]) return desk.notes[k].content || '';
    } catch (_) {}
    try {
      const mob = JSON.parse(localStorage.getItem('sixlaws_mobile_v1') || '{}');
      if (mob.notes && mob.notes[k]) return mob.notes[k];
    } catch (_) {}
    return '';
  }
  function render(panel) {
    const d = load(), k = curKey();
    const cl = api.clusters();
    const openQ = Object.entries(d.q).filter(([, v]) => v && !v.done);
    let html = '<div style="display:flex;justify-content:space-between;align-items:center"><b>🧭 我的標題・集中筆記</b><button id="myClose" class="icon-btn">✕</button></div>'
      + '<div style="font-size:13px;opacity:.8;margin:6px 0">散亂標題慢慢形成中心思想與關鍵字；點條文回法條，點關鍵字用大六法速查。<br>舉例（民法第184條）：為何第1項前段不包括債權？什麼是純粹經濟上損失？有不純粹的嗎？「純粹」只是沒有其他考慮嗎？——照這樣把疑問拆成要件、概念、相對概念，寫進疑問筆記，再開標題連結本條。</div>';
    if (k) {
      const q = d.q[k] || {};
      html += `<div style="border:1px solid var(--border,#ccc);border-radius:8px;padding:10px;margin:8px 0"><b>${esc(lawLabel(k))}</b>`
        + `<div style="margin-top:8px">❓ 疑問專屬筆記</div><textarea id="myQ" rows="3" style="width:100%" placeholder="這條哪裡不懂？考前篩出清掉">${esc(q.text || '')}</textarea>`
        + `<label style="font-size:13px"><input type="checkbox" id="myQDone" ${q.done ? 'checked' : ''}> 已解決</label> `
        + `<button id="myQSave" class="btn-secondary">存疑問</button>`
        + `<div style="margin-top:10px">🏷 我的標題（逗號分隔，可開新標題）</div><input id="myTitles" style="width:100%" value="${esc((d.links[k] || []).join('、'))}" placeholder="例：附隨義務、競業禁止">`
        + `<div style="margin-top:6px">關鍵字（回歸大六法速查）</div><input id="myKw" style="width:100%" placeholder="例：保護義務 忠誠義務">`
        + `<button id="myTitleSave" class="btn-secondary" style="margin-top:6px">存標題並連結本條</button></div>`;
    } else {
      html += '<div style="font-size:13px;margin:8px 0">先選一條法條，即可在此標疑問、開標題連結本條。</div>';
    }
    html += `<div style="margin-top:10px"><b>❓ 未解決疑問 ${openQ.length}</b></div>`
      + (openQ.length ? openQ.map(([kk, v]) => `<div><a href="#${esc(kk)}" data-my-go="${esc(kk)}">${esc(lawLabel(kk))}</a> ${esc(v.text || '')}</div>`).join('') : '<div style="opacity:.7">無</div>');
    html += '<div style="margin-top:12px"><b>🏷 我的標題（中心）</b></div>';
    const names = Object.keys(cl).sort((a, b) => cl[b].keys.length - cl[a].keys.length);
    html += names.length ? names.map((n) => {
      const c = cl[n];
      const kws = String(c.keywords || '').split(/[\s、,，]+/).filter(Boolean);
      return `<div style="border-top:1px solid var(--border,#ddd);padding:8px 0"><b>${esc(n)}</b>（${c.keys.length} 條）`
        + (kws.length ? ' ' + kws.map((w) => `<button class="filter-chip" data-my-kw="${esc(w)}">${esc(w)}</button>`).join(' ') : '')
        + c.keys.map((kk) => `<div style="margin-left:12px"><a href="#${esc(kk)}" data-my-go="${esc(kk)}">${esc(lawLabel(kk))}</a>${d.q[kk] && !d.q[kk].done ? ' ❓' : ''}${noteText(kk) ? `<div style="opacity:.85;font-size:13px">${esc(noteText(kk).slice(0, 120))}</div>` : ''}</div>`).join('')
        + '</div>';
    }).join('') : '<div style="opacity:.7">尚無標題。在法條上開一個標題，連結會集中到這裡。</div>';
    panel.innerHTML = html;
    panel.querySelector('#myClose').onclick = () => { panel.style.display = 'none'; };
    const qs = panel.querySelector('#myQSave');
    if (qs) qs.onclick = () => { api.setQ(k, panel.querySelector('#myQ').value.trim(), panel.querySelector('#myQDone').checked); render(panel); };
    const ts = panel.querySelector('#myTitleSave');
    if (ts) ts.onclick = () => {
      api.setTitles(k, panel.querySelector('#myTitles').value.split(/[、,，]/), panel.querySelector('#myKw').value.trim());
      render(panel);
    };
    panel.querySelectorAll('[data-my-kw]').forEach((b) => {
      b.onclick = () => {
        const inp = document.querySelector('#omniSearch');
        panel.style.display = 'none';
        if (inp) { inp.value = b.dataset.myKw; inp.focus(); inp.dispatchEvent(new Event('input', { bubbles: true })); }
      };
    });
    panel.querySelectorAll('[data-my-go]').forEach((a) => { a.onclick = () => { panel.style.display = 'none'; }; });
  }
  function init() {
    const bar = document.querySelector('.topbar-actions');
    if (!bar || document.querySelector('#btnMyTitles')) return;
    const btn = document.createElement('button');
    btn.className = 'icon-btn'; btn.id = 'btnMyTitles';
    btn.title = '我的標題・集中筆記・疑問';
    btn.innerHTML = '<span>🧭</span><span class="btn-lbl">意識</span>';
    bar.insertBefore(btn, document.querySelector('#btnGuide'));
    const panel = document.createElement('div');
    panel.id = 'myTitlesPanel';
    panel.style.cssText = 'display:none;position:fixed;top:56px;right:12px;z-index:1200;width:min(480px,94vw);max-height:84vh;overflow:auto;background:var(--surface,#fff);color:var(--text,#111);border:1px solid var(--border,#ccc);border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.25);padding:14px';
    document.body.appendChild(panel);
    btn.onclick = () => {
      const show = panel.style.display === 'none';
      panel.style.display = show ? 'block' : 'none';
      if (show) render(panel);
    };
    window.addEventListener('hashchange', () => { if (panel.style.display !== 'none') render(panel); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
