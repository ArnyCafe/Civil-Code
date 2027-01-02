/* 行政函釋（勞動部法令查詢系統）：依條文顯示相關函釋
 * 資料：data/interp/<法規 id>.json（或 .js），由 tools/build_interp.py 產生。
 * 結構：{ docs: { id: {unit,no,date,subject,body,src} }, arts: { 條號: [id, …] } }
 */
(function () {
  const cache = {};   // lid → Promise
  const values = {};  // lid → 已載入的資料
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function loadOne(name) {
    try {
      const r = await fetch(`./data/interp/${name}.json`);
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    } catch (_) {
      await loadScript(`./data/interp/${name}.js`);
      return (window.__INTERP__ || {})[name] || (window.__INTERP_SHARDS__ || {})[name] || null;
    }
  }
  async function load(lid) {
    if (cache[lid]) return cache[lid];
    cache[lid] = (async () => {
      const d = (await loadOne(lid)) || { docs: {}, arts: {} };
      if (d.shards) { // 大型函釋庫分片（著作權法）：manifest 含 arts，docs 在 <lid>-<i> 分片
        d.docs = d.docs || {};
        const parts = await Promise.all(Array.from({ length: d.shards }, (_, i) => loadOne(`${lid}-${i}`)));
        for (const part of parts) if (part && part.docs) Object.assign(d.docs, part.docs);
      }
      return d;
    })().then((d) => { values[lid] = d; return d; })
      .catch(() => { delete cache[lid]; return { docs: {}, arts: {} }; });
    return cache[lid];
  }

  function data(lid) {
    return values[lid] || null;
  }

  // 同一函釋在來源中可能重複收錄（不同 id、相同日期字號主旨），顯示時去重
  const dedupCache = new Map();
  // v271 函釋誤掛覆寫共用（大六法與勞動六法同一套資料，不各修一套）：
  // 工作規則審核要點修正函只掛勞基法第70條（移除第20/30/54條、災保法第84條配合修正掛載）；
  // 身障獎勵「情節重大」函移除勞基法第21條（附件七款之一，改掛獎勵辦法第13條，見 labor-l2）；
  // 僱用安定公告跨檔誤植就業保險法第12條移除。
  const IS_LABOR = window.__EDITION__ === 'labor';
  function laborMisMount(lid, artId, x) {
    const s = x.subject || '';
    if (/修正「工作規則審核要點」/.test(s)) return !(lid === 'labor_std' && artId === '70');
    if (/266750/.test(x.no || '')) return !(lid === 'labor_std' && artId === '70'); // L35 原令只掛§70
    if (/1150507593/.test(x.no || '') || /進用身心障礙者工作績優機關.*獎勵辦法.*違反勞\s*動法令情節重大/.test(s)) return lid === 'labor_std' && artId === '21';
    if (/1050131753/.test(x.no || '')) return lid === 'labor_std' && artId === '30'; // 職災平均工資留§59
    if (/1040130819/.test(x.no || '')) return lid === 'labor_std' && artId === '30'; // 產假留性平法
    if (/1150517244/.test(x.no || '')) return lid === 'emp_ins';
    return false;
  }
  function idsFor(lid, artId) {
    const d = data(lid);
    let raw = (d && d.arts && d.arts[artId]) || [];
    if (d) {
      raw = raw.filter((id) => !laborMisMount(lid, artId, d.docs[id] || {}));
      if (lid === 'labor_std' && artId === '70') {
        Object.keys(d.docs).forEach((id) => {
          if ((/修正「工作規則審核要點」/.test(d.docs[id].subject || '') || /266750/.test(d.docs[id].no || '')) && !raw.includes(id)) raw = raw.concat(id);
        });
      }
    }
    const ck = lid + ':' + artId;
    if (dedupCache.has(ck)) return dedupCache.get(ck);
    const seen = new Set();
    const out = raw.filter((id) => {
      const x = d.docs[id] || {};
      const k = `${x.date}|${(x.no || '').replace(/\s/g, '')}|${(x.subject || '').replace(/\s/g, '')}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
    dedupCache.set(ck, out);
    return out;
  }

  function countFor(lid, artId) {
    return idsFor(lid, artId).length;
  }

  // 已不適用函釋：勞動部法令查詢系統以字號「廢」開頭標示，或內文註記「本筆資料…停止適用」
  function isObsolete(x) {
    if (!x) return false;
    if (x.abolished) return true;
    if (/^廢/.test(x.no || '')) return true;
    return /本筆資料[^:]*停止適用/.test(x.body || '');
  }
  // 函釋重要性星等（2027-01-01 Arny 定：越新越重要；其次實務使用訊號）。
  // 方法寫明、不造假網路次數：新近度最高 50 分（1年內50、3年42、5年34、10年24、20年14、更舊6），
  // 使用訊號最高 50 分（掛載條數每條2分上限20、跨法10、被其他函釋內文引用每則5分上限20），
  // 已不適用扣30分。>=55 ★★★、>=35 ★★、其餘 ★。網路被指出次數站內無可靠資料，不列入、不虛構。
  function importance(x, mounts, laws, cites) {
    const y = parseInt(String((x && x.date) || '').slice(0, 4), 10);
    const age = isNaN(y) ? 99 : Math.max(0, new Date().getFullYear() - y);
    const rec = age <= 1 ? 50 : age <= 3 ? 42 : age <= 5 ? 34 : age <= 10 ? 24 : age <= 20 ? 14 : 6;
    const use = Math.min(mounts || 0, 10) * 2 + ((laws || 0) >= 2 ? 10 : 0) + Math.min(cites || 0, 4) * 5;
    const score = Math.max(0, rec + use - (isObsolete(x) ? 30 : 0));
    return { score, stars: score >= 55 ? 3 : score >= 35 ? 2 : 1 };
  }
  const starText = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
  const citeCache = new Map();
  function citesFor(lid) {
    if (citeCache.has(lid)) return citeCache.get(lid);
    const d = data(lid); const byNum = {}; const cites = {};
    if (d && d.docs) {
      Object.keys(d.docs).forEach((id) => { const num = String(d.docs[id].no || '').replace(/\D/g, ''); if (num.length >= 8) byNum[num] = id; });
      Object.keys(d.docs).forEach((id) => {
        const toks = new Set(String(d.docs[id].body || '').replace(/\D/g, ' ').split(/\s+/).filter(Boolean));
        toks.forEach((t) => { const tId = byNum[t]; if (tId && tId !== id) cites[tId] = (cites[tId] || 0) + 1; });
      });
    }
    citeCache.set(lid, cites); return cites;
  }
  function countsFor(lid, artId) {
    const d = data(lid);
    const ids = idsFor(lid, artId);
    let obsolete = 0;
    for (const id of ids) if (d && isObsolete(d.docs[id])) obsolete++;
    return { total: ids.length, obsolete, valid: ids.length - obsolete };
  }
  const SHOW_OBS_KEY = 'sixlaws_ipShowObsolete';
  function showObsolete() { try { return localStorage.getItem(SHOW_OBS_KEY) === '1'; } catch (_) { return true; } }

  // 子法命令反查：data/regs/<母法 id>.json，由 tools/build_regs.py 產生
  const regsCache = {};
  const regsValues = {};
  function loadRegs(lid) {
    if (regsCache[lid]) return regsCache[lid];
    regsCache[lid] = (async () => {
      try {
        const r = await fetch(`./data/regs/${lid}.json`);
        if (!r.ok) throw new Error(String(r.status));
        return await r.json();
      } catch (_) {
        await loadScript(`./data/regs/${lid}.js`);
        return (window.__REGS__ || {})[lid] || { arts: {}, children: [] };
      }
    })().then((d) => { regsValues[lid] = d; return d; })
      .catch(() => { delete regsCache[lid]; return { arts: {}, children: [] }; });
    return regsCache[lid];
  }

  function regsFor(lid, artId) {
    const d = regsValues[lid];
    return (d && d.arts && d.arts[artId]) || [];
  }

  function childrenFor(lid) {
    const d = regsValues[lid];
    return (d && d.children) || [];
  }

  function childrenHTML(lid) {
    const list = childrenFor(lid);
    if (!list.length) return '';
    const groups = new Map();
    for (const c of list) {
      if (!groups.has(c.cat)) groups.set(c.cat, []);
      groups.get(c.cat).push(c);
    }
    const body = Array.from(groups.entries()).map(([cat, arr]) =>
      `<div class="ip-note" style="margin-top:6px;">${esc(cat)}（${arr.length}）</div><ul class="ip-reglist">`
      + arr.map((c) => `<li><button class="ip-reg" data-open-basis="${esc(c.law)}">${esc(c.name)} ›</button></li>`).join('')
      + '</ul>').join('');
    return `<details class="law-children"><summary>📜 本法之子法命令 ${list.length} 部</summary><div class="lc-body">${body}</div></details>`;
  }

  function regsCountFor(lid, artId) {
    return regsFor(lid, artId).length;
  }

  function regsPanelHTML(lid, artId) {
    const list = regsFor(lid, artId);
    if (!list.length) return '<div class="empty-hint" style="padding:10px;">本條目前沒有其他法規引用。</div>';
    const row = (r) => `<li><button class="ip-reg" data-open-reg="${esc(r.law)}:${esc(r.art)}">${esc(r.name)} ${esc(r.no)} ›</button></li>`;
    // L11：引用者分法律／命令兩組（勞資爭議處理法等法律不列入子法命令）
    const cat = {};
    ((window.SixLawsApp && SixLawsApp.catalog && SixLawsApp.catalog()) || []).forEach((l) => { cat[l.id] = l.category; });
    const laws = list.filter((r) => cat[r.law] && !/命令/.test(cat[r.law]));
    const orders = list.filter((r) => !laws.includes(r));
    const group = (label, arr) => arr.length
      ? `<div class="ip-note" style="margin-top:6px;font-weight:700;">${label}（${arr.length}）</div><ul class="ip-reglist">${arr.map(row).join('')}</ul>` : '';
    return `<div class="ip-note">下列法規的條文引用了本條（依 App 內的條文交叉參照）：</div>`
      + group('子法命令', orders) + group('相關法律', laws);
  }

  // 函釋釘選（本機）：釘選者排最前
  const PIN_KEY = 'sixlaws_ipPins';
  function pins() { try { return new Set(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')); } catch (_) { return new Set(); } }

  // v135 函釋全文接成段落：去除勞動部原檔換行留下的字間空白與硬換行，條次（一、（一）、1.）另起一段
  const CJK = '\\u3000-\\u303f\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
  const RE_SP = new RegExp(`(?<=[${CJK}])[ \\t\\u00a0]+(?=[${CJK}])`, 'g');
  const RE_ITEM = /^(?:[一二三四五六七八九十]+、|[（(][一二三四五六七八九十\d]+[)）]|\d+[.、．]|主旨|說明|辦法|附件|備註|參考法條|【)/;
  function joinPara(t) {
    const s = String(t == null ? '' : t).replace(/\r/g, '').replace(/\s*:::\s*$/, '');
    const lines = s.split('\n').map((l) => l.replace(/^[ \t\u3000]+|[ \t\u3000]+$/g, '')).filter(Boolean);
    const out = [];
    for (const l of lines) {
      if (out.length && !RE_ITEM.test(l) && !/[。：:；;」]$/.test(out[out.length - 1])) out[out.length - 1] += l;
      else out.push(l);
    }
    return out.join('\n')
      .replace(RE_SP, '')
      .replace(/[ \t]+(?=[，。、；：」）？！])/g, '')
      .replace(/([。；：])[ \t]*((?:[一二三四五六七八九十]+、)|(?:[（(][一二三四五六七八九十]+[)）]))/g, '$1\n$2')
      .replace(/[ \t]{2,}/g, ' ');
  }
  function savePins(set) { try { localStorage.setItem(PIN_KEY, JSON.stringify([...set])); } catch (_) {} }

  function panelHTML(lid, artId) {
    const d = data(lid);
    const ids = idsFor(lid, artId);
    if (!d || !ids.length) return '<div class="empty-hint" style="padding:10px;">本條目前沒有行政函釋。</div>';
    const pinned = pins();
    const mountCount = {}; Object.keys(d.arts || {}).forEach((a) => (d.arts[a] || []).forEach((i) => { mountCount[i] = (mountCount[i] || 0) + 1; }));
    const citeCount = citesFor(lid);
    const obsCount = ids.filter((id) => isObsolete(d.docs[id])).length;
    const impOf = (id) => importance(d.docs[id] || {}, mountCount[id] || 0, 1, citeCount[id] || 0);
    const items = ids.slice().sort((a, b) => (pinned.has(b) - pinned.has(a)) || (impOf(b).score - impOf(a).score) || String((d.docs[b]||{}).date||'').localeCompare(String((d.docs[a]||{}).date||''))).map((id) => {
      const x = d.docs[id] || {};
      const obs = isObsolete(x);
      const abolLine = x.abolished ? `廢止時間：${x.abolitionDate || '官方未載'}｜廢止依據：${x.abolitionBasis || '官方未載'}${x.abolitionNotes ? '｜' + x.abolitionNotes : ''}` : '';
      const body = (abolLine ? `<div class="ip-abol-line">${esc(abolLine)}</div>` : '') + esc(x.body ? joinPara(x.body) : '（無內容，請按原文連結）').replace(/\n/g, '<br>');
      const hay = esc(`${x.date || ''} ${x.no || ''} ${x.subject || ''} ${x.body || ''}`.toLowerCase());
      const pin = pinned.has(id);
      const imp = impOf(id);
      return `<details class="ip-item${pin ? ' pinned' : ''}${obs ? ' ip-obsolete' : ''}" data-ip-id="${esc(id)}" data-date="${esc(x.date || '')}" data-obsolete="${obs ? 1 : 0}" data-score="${imp.score}" data-hay="${hay}">
        <summary><button class="ip-pin" data-ip-pin="${esc(id)}" title="${pin ? '取消釘選' : '釘選到最前'}">${pin ? '📌' : '📍'}</button><span class="ip-date">${esc(x.date || '')}</span> <span class="ip-no">${esc(x.no || '')}</span> <span class="ip-stars" title="重要性 ${starText(imp.stars)}（${imp.score}分）：越新越重要，另計掛載條數與被其他函釋引用；已不適用扣分">${starText(imp.stars)}</span>${obs ? '<span class="ip-obs-badge" title="勞動部已標示停止適用／廢止">【廢止】</span>' : ''}
          <div class="ip-subj">${x.abolished ? '<span class="ip-abol-mark">【廢止】</span>' : ''}${esc(joinPara(x.subject || ''))}${IS_LABOR && /1010088029/.test(x.no || '') ? '<div class="ip-note">編註：要旨「勞動基本法」應為勞動基準法，內文正確。</div>' : ''}${IS_LABOR && /1080130246/.test(x.no || '') ? '<div class="ip-note">編註：要旨所載「第24-1條」應為勞動基準法第24條第1項（延長工作時間之工資）；勞動基準法無第24條之1，本函說明四亦明載「第24條第1項」。</div>' : ''}</div></summary>
        <div class="ip-body">${body}</div>
        <div class="ip-foot">${esc(x.unit || '')}　${x.src ? `<a href="${esc(x.src)}" target="_blank" rel="noopener">原文連結 ↗</a>` : ''}</div>
      </details>`;
    }).join('');
    const tools = (ids.length > 3 || obsCount) ? `<div class="ip-tools">
        <input type="search" class="ip-q" placeholder="在 ${ids.length} 份函釋中篩選（多關鍵字用空白）">
        <select class="ip-sort"><option value="imp" selected>重要性 ★</option><option value="desc">新 → 舊</option><option value="asc">舊 → 新</option></select>
        ${obsCount ? `<label class="ip-show-obs"><input type="checkbox" class="ip-obs-toggle" ${showObsolete() ? 'checked' : ''}> 顯示廢止函釋（${obsCount}）</label>` : ''}
        <span class="ip-cnt"></span></div>` : '';
    const srcName = lid === 'copyright' ? '經濟部智慧財產局著作權解釋' : '勞動部行政函釋';
    const srcSys = lid === 'copyright' ? '智慧財產局著作權主題網解釋資料檢索' : '勞動部法令查詢系統';
    return `<div class="ip-wrap${showObsolete() ? '' : ' ip-hide-obs'}"><div class="ip-note">${srcName}（有效 ${ids.length - obsCount} 份${obsCount ? `，廢止 ${obsCount} 份` : ''}）。內容摘自${srcSys}；點開可看主旨與說明；★ 為重要性（越新越重要，另計掛載與被引用，已不適用扣分）；按 📍 可把核心函釋釘選到最前；選取文字可畫重點。</div>${tools}<div class="ip-list">${items}</div></div>`;
  }

  function arrange(wrap) {
    const list = wrap.querySelector('.ip-list');
    if (!list) return;
    const q = ((wrap.querySelector('.ip-q') || {}).value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const sortMode = ((wrap.querySelector('.ip-sort') || {}).value) || 'imp';
    const showObs = showObsolete();
    const els = Array.from(list.children);
    let shown = 0;
    for (const el of els) {
      const ok = q.every((w) => el.dataset.hay.includes(w)) && (showObs || el.dataset.obsolete !== '1');
      el.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    els.sort((a, b) => (b.classList.contains('pinned') - a.classList.contains('pinned')) ||
      (sortMode === 'imp' ? ((+b.dataset.score || 0) - (+a.dataset.score || 0)) || b.dataset.date.localeCompare(a.dataset.date)
        : sortMode === 'asc' ? a.dataset.date.localeCompare(b.dataset.date) : b.dataset.date.localeCompare(a.dataset.date)));
    els.forEach((el) => list.appendChild(el));
    const c = wrap.querySelector('.ip-cnt');
    if (c) c.textContent = q.length ? `${shown} 份符合` : '';
  }
  document.addEventListener('input', (e) => {
    const w = e.target.closest && e.target.closest('.ip-wrap');
    if (w && (e.target.classList.contains('ip-q') || e.target.classList.contains('ip-sort'))) arrange(w);
  });
  document.addEventListener('change', (e) => {
    const w = e.target.closest && e.target.closest('.ip-wrap');
    if (!w) return;
    if (e.target.classList.contains('ip-obs-toggle')) {
      try { localStorage.setItem(SHOW_OBS_KEY, e.target.checked ? '1' : '0'); } catch (_) {}
      document.querySelectorAll('.ip-obs-toggle').forEach((t) => { t.checked = e.target.checked; });
      document.querySelectorAll('.ip-wrap').forEach(arrange);
    } else if (e.target.classList.contains('ip-sort')) arrange(w);
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ip-pin]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const set = pins(); const id = b.dataset.ipPin;
    const item = b.closest('.ip-item');
    if (set.has(id)) set.delete(id); else set.add(id);
    savePins(set);
    item.classList.toggle('pinned', set.has(id));
    b.textContent = set.has(id) ? '📌' : '📍';
    b.title = set.has(id) ? '取消釘選' : '釘選到最前';
    const w = b.closest('.ip-wrap'); if (w) arrange(w);
  }, true);

  // 適用範圍整理表（如勞基法第3條之適用／不適用行業）：data/interp/<id>.json 的 scope 欄
  function scopeFor(lid, artId) {
    const d = data(lid);
    return (d && d.scope && d.scope[artId]) || null;
  }
  function scopeCountFor(lid, artId) {
    const s = scopeFor(lid, artId);
    return s ? s.sections.reduce((n, x) => n + x.rows.length, 0) : 0;
  }
  function scopeLabelFor(lid, artId) {
    const s = scopeFor(lid, artId);
    return (s && s.chip) || '🏭 適用行業';
  }
  function scopeHTML(lid, artId) {
    const s = scopeFor(lid, artId);
    if (!s) return '';
    const d = data(lid) || { docs: {} };
    const badge = (st) => `<span class="sc-st sc-${st === '適用' ? 'yes' : (st === '不適用' || st === '已廢止') ? 'no' : 'part'}">${esc(st)}</span>`;
    const secs = s.sections.map((sec) => `<div class="sc-h">${esc(sec.h)}</div>
      <table class="sc-table"><thead><tr><th>行業／工作者</th><th>結果</th><th>生效</th><th>依據</th></tr></thead><tbody>${sec.rows.map((r) => {
        const doc = r.doc && d.docs[r.doc];
        const basis = doc
          ? `<details><summary>${esc(r.no)}${r.date ? `<br><span class="ip-date">${esc(r.date)}</span>` : ''}</summary><div class="ip-subj">${esc(joinPara(doc.subject || ''))}</div><div class="ip-body">${esc(joinPara(String(doc.body || '').replace(/\s*:::[\s\S]*$/, ''))).replace(/\n/g, '<br>')}</div>${doc.src ? `<a href="${esc(doc.src)}" target="_blank" rel="noopener">原文連結 ↗</a>` : ''}</details>`
          : esc(r.no || '');
        return `<tr><td>${esc(r.who)}${r.memo ? `<div class="sc-memo">${esc(r.memo)}</div>` : ''}</td><td>${badge(r.st)}</td><td class="sc-eff">${esc(r.eff || '')}</td><td class="sc-basis">${basis}</td></tr>`;
      }).join('')}</tbody></table>`).join('');
    return `<div class="ip-note"><b>${esc(s.title)}</b><br>${esc(s.intro)}</div>${secs}<div class="ip-note" style="margin-top:8px;">${esc(s.foot || '')}${s.src ? `<br><a href="${esc(s.src)}" target="_blank" rel="noopener">資料來源 ↗</a>` : ''}</div>`;
  }

  // 舊法／新法對照（舊職保法體系 ↔ 災保法體系）：data/interp/compare.json，由 tools/build_compare.py 產生
  function compareHTML(lid) {
    const list = (data('compare') || {})[lid];
    if (!list || !list.length) return '';
    const isOld = list.every((e) => e.side === 'old');
    const head = list.every((e) => !e.other.length) ? '🔁 新舊制說明' : isOld ? '🔁 新法對照' : '🔁 舊法對照';
    const body = list.map((e) => {
      const tag = e.rel === '取代' ? (e.side === 'old' ? '已由下列規定取代' : '取代下列舊規定') : e.rel;
      const others = e.other.length
        ? `<ul class="ip-reglist">${e.other.map(([o, name, lab]) => `<li><button class="ip-reg" data-open-basis="${esc(o)}">${esc(name)}${lab && lab !== '全文' && lab !== '全法' ? `（${esc(lab)}）` : ''} ›</button></li>`).join('')}</ul>`
        : '';
      return `<div class="cmp-item"><div class="ip-subj">${esc(e.gist)}${e.self && e.self !== '全文' && e.self !== '全法' ? `<span class="ip-no">本法規：${esc(e.self)}</span>` : ''}</div>
        ${e.other.length ? `<div class="ip-foot">${esc(tag)}：</div>${others}` : `<div class="ip-foot">${esc(tag)}</div>`}
        <ul class="cmp-diff">${e.diff.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }).join('');
    return `<details class="law-children law-compare"${isOld ? ' open' : ''}><summary>${head} ${list.length} 項</summary><div class="lc-body">
      <div class="ip-note">以規範意旨為主軸對照。災保法自111.05.01施行；依同法第103～106條，施行前事故仍可能適用舊規定。</div>${body}</div></details>`;
  }

  // 母法依據（勞基法子法）：data/interp/basis.json，由 tools/build_basis.py 產生
  function basisHTML(lid) {
    const d = data('basis');
    const b = d && d[lid];
    if (!b) return '';
    const rows = (b.hist || []).map((h) => {
      const head = `<span class="ip-date">${esc(h.mod)}</span> 公布（${h.a === '制定' ? '制定' : '修正'}）`;
      if (h.miss) {
        return `<div class="ip-item"><div class="ip-subj">${head} <span class="ip-miss">理由缺</span></div>
          <div class="ip-foot">查無立法院修正理由。</div></div>`;
      }
      return `<details class="ip-item"><summary>${head}${h.d ? `<span class="ip-no">立法院議決 ${esc(h.d)}</span>` : ''}</summary>
        <div class="ip-body">${esc(h.r || '（無內容）').replace(/\n/g, '<br>')}</div></details>`;
    }).join('');
    return `<div class="ip-note">母法依據：勞動基準法第 ${esc(b.art)} 條${esc(b.para ? ' ' + b.para : '')}
      <button class="ip-reg" data-open-basis="labor_std" data-art="${esc(b.art)}">查看勞基法第 ${esc(b.art)} 條 ›</button>
      <br>以下為該條沿革之立法院修正理由（依公布日比對）：</div>${rows || '<div class="empty-hint">無沿革資料。</div>'}`;
  }


  // 函釋作成問題意識：由已載入函釋即時產生（勞動法／著作權法），不另複製大檔
  const issueCache = new Map();
  function issuesFor(lid, artId) {
    const d = data(lid);
    if (!d || !d.docs) return [];
    const ck = lid + ':' + artId;
    if (issueCache.has(ck)) return issueCache.get(ck);
    const out = idsFor(lid, artId).map((id) => {
      const x = d.docs[id] || {};
      let subj = String(x.subject || '').replace(/\s+/g, ' ').trim();
      if (!subj) subj = String(x.body || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (subj.length > 90) subj = subj.slice(0, 90) + '…';
      const q = /[？?]$/.test(subj) ? subj : `「${subj}」應如何認定或處理？`;
      let body = String(x.body || '').replace(/\s*:::[\s\S]*$/, '').trim();
      if (body.length > 420) body = body.slice(0, 420) + '…（全文見函釋面板）';
      const head = [x.unit, x.no, x.date].filter(Boolean).join(' ');
      // L5：標記自動產生與已不適用，供勞動版與真問題意識分開呈現（大六法呈現不變）
      return { q, a: `【${head}】${body}`, tag: '函釋', auto: true, obsolete: isObsolete(x) };
    });
    issueCache.set(ck, out);
    return out;
  }

  window.SixLawsInterp = { joinPara, load, importance, starText, issuesFor, countFor, countsFor, isObsolete, panelHTML, loadRegs, regsCountFor, regsPanelHTML, childrenFor, childrenHTML, basisHTML, scopeCountFor, scopeLabelFor, scopeHTML, compareHTML };
})();
