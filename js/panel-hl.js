/* 附加資料面板畫重點＋筆記（勞動六法 L17 補齊；大六法共用同一機制）：
 * 參照／判解／判決(bk-ref/bk-notes/fk-list/bk-stars/bk-seg)、憲釋／大法庭／裁決
 * (ruling-head/ruling-body/uf-meta/ir-fulltext 裁決全文)、函釋(ip-subj/ip-body)、
 * 修法理由／沿革(hist-reason/hist-old-text)、命令說明(ip-note/ip-reglist li)、
 * 適用範圍(sc-table td)、新舊對照(cmp-diff li)、比較法(fx-note/fx-etitle/fx-de/fx-zh/fx-kr)、
 * 問答答案(labor-faq-answer)、勞動問題答案(labor-problem-a)。
 * 選取文字 → 十色螢光（比照條文 Palette）或加筆記；存 localStorage，重開面板還原；
 * 備份匯出匯入由 storage.js panelData 一併處理，筆記總覽（labor-l2）彙整跳回。
 * 重點 key = 定位|來源|項目[|區]（body/item 沿用舊 key 相容），定位 = 區內純文字 offset；
 * 定位多為 lawId:artId，問答 faq:<id>、勞動問題 problem:<id>、法規層說明 law:<lawId>。
 * 筆記 key = 定位|來源|項目，顯示於項目下方，可編輯/刪除。 */
(function () {
  const KEY = 'sixlaws_panelHl';
  const NKEY = 'sixlaws_panelNotes';
  const SEL = '.bk-notes li, .bk-ref li, .bk-stars li, .bk-seg, .ruling-head, .ruling-body, .uf-meta, .ir-fulltext, ' +
    '.ip-subj, .ip-body, .ip-note, .ip-reglist li, .hist-reason, .hist-old-text, ' +
    '.fx-note, .fx-etitle, .fx-de, .fx-zh, .fx-kr, .sc-table td, .cmp-diff li, ' +
    '.labor-faq-answer, .labor-problem-a';
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (_) { return {}; } };
  const save = (k, d) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch (_) {} };
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function zoneOf(el) {
    const c = el.classList;
    if (c.contains('ip-subj')) return 'subj';
    if (c.contains('ruling-head')) return 'head';
    if (c.contains('uf-meta')) return 'meta';
    if (c.contains('ir-fulltext')) return 'full';
    if (c.contains('hist-reason')) return 'reason';
    if (c.contains('hist-old-text')) return 'old';
    if (c.contains('fx-de')) return 'orig';
    if (c.contains('fx-zh') || c.contains('fx-kr')) return 'zh';
    if (c.contains('fx-note')) return 'note';
    if (c.contains('fx-etitle')) return 'title';
    return 'body';
  }
  function artKeyOf(el) {
    const card = el.closest('.article-card');
    const panel = el.closest('[data-art-key]');
    const lawBox = el.closest('[data-phl-law]');
    return (card && card.dataset.artKey) || (panel && panel.dataset.artKey) ||
      (lawBox ? 'law:' + lawBox.dataset.phlLaw : 'unknown');
  }
  function baseKey(el) {
    const c = el.classList;
    let artKey = artKeyOf(el);
    let kind = 'book', id = '';
    if (c.contains('labor-faq-answer')) {
      const item = el.closest('.labor-faq-item');
      id = (item && (item.dataset.faqId || item.dataset.faqKey)) || hash(cleanText(el));
      kind = 'faq'; artKey = 'faq:' + id;
    } else if (c.contains('labor-problem-a')) {
      const item = el.closest('.labor-problem');
      id = (item && item.dataset.problemId) || hash(cleanText(el));
      kind = 'problem'; artKey = 'problem:' + id;
    } else if (c.contains('hist-reason') || c.contains('hist-old-text')) {
      kind = 'history';
      const entry = el.closest('.hist-entry');
      const meta = entry && entry.querySelector('.hist-meta');
      id = hash(((meta && meta.textContent) || '') + '|' + cleanText(el).slice(0, 80));
    } else if (c.contains('fx-note') || c.contains('fx-etitle') || c.contains('fx-de') || c.contains('fx-zh') || c.contains('fx-kr')) {
      kind = 'foreign';
      const art = el.closest('.fx-art');
      const entry = el.closest('.fx-entry');
      if (art) {
        // 段落序號以同類（原文／譯文）計，顯示模式切換（對照／只原文／只譯文）key 不變，
        // 筆記原文與譯文共用（baseKey 相同），畫線以 zone 區分。
        const head = art.querySelector('.fx-h');
        const peers = art.querySelectorAll(c.contains('fx-de') ? '.fx-de' : '.fx-zh, .fx-kr');
        id = hash((head && head.textContent) || cleanText(art).slice(0, 60)) + 'p' + [...peers].indexOf(el);
      } else {
        const meta = entry && entry.querySelector('.fx-meta');
        id = hash(((meta && meta.textContent) || '') + '|' + cleanText(entry || el).slice(0, 80));
      }
    } else if (c.contains('ip-body') || c.contains('ip-subj')) {
      // 子法母法依據理由在法規層說明盒（law:<id>）：來源標 basis，總覽可跳回該法
      kind = artKey.startsWith('law:') ? 'basis' : 'interp';
      const item = el.closest('.ip-item');
      id = (item && item.dataset.ipId) || hash(cleanText(item || el));
    } else if (c.contains('ip-note') || el.closest('.ip-reglist')) {
      const panelKind = (el.closest('[data-panel-kind]') || {}).dataset?.panelKind;
      kind = artKey.startsWith('law:') ? 'basis' : (panelKind || 'regs');
      id = hash(cleanText(el).replace(/\s+/g, ''));
    } else if (c.contains('sc-table') || el.closest('.sc-table')) {
      kind = 'scope';
      const tr = el.closest('tr');
      id = hash(cleanText(tr || el).replace(/\s+/g, '') + '|' + (tr ? [...tr.children].indexOf(el) : 0));
    } else if (c.contains('cmp-diff') || el.closest('.cmp-diff')) {
      kind = 'compare';
      id = hash(cleanText(el).replace(/\s+/g, ''));
    } else if (c.contains('ruling-body') || c.contains('ruling-head') || c.contains('uf-meta') || c.contains('ir-fulltext')) {
      kind = 'ruling';
      const item = el.closest('.ruling-item');
      // 裁決以 data-uf 為穩定 id（舊版以整項文字 hash，展開全文後 key 會變，見 migrateLegacy）
      id = (item && (item.dataset.rno || item.dataset.uf)) || hash(cleanText(item || el));
    } else {
      id = hash(cleanText(el).replace(/\s+/g, ''));
    }
    return `${artKey}|${kind}|${id}`;
  }
  // 舊 key 遷移：子法說明盒舊定位 unknown|interp|…、裁決舊 id 為整項文字 hash。
  // 新 key 無資料而舊 key 有時搬移，避免既有畫線／筆記遺失。
  const migrated = new Set();
  function migrateLegacy(el) {
    const bk = baseKey(el);
    if (migrated.has(bk)) return;
    migrated.add(bk);
    const item = el.closest('.ruling-item');
    let legacy = null;
    if (bk.includes('|basis|')) legacy = bk.replace(/^law:[^|]+/, 'unknown').replace('|basis|', '|interp|');
    else if (item && item.dataset.uf && bk.includes('|ruling|' + item.dataset.uf)) {
      legacy = bk.replace('|ruling|' + item.dataset.uf, '|ruling|' + hash(cleanTextEx(item, '.uf-full')));
    }
    if (!legacy || legacy === bk) return;
    for (const storeKey of [KEY, NKEY]) {
      const data = load(storeKey);
      let changed = false;
      for (const k of Object.keys(data)) {
        if (k === legacy || k.startsWith(legacy + '|')) {
          const nk = bk + k.slice(legacy.length);
          if (!data[nk]) { data[nk] = data[k]; delete data[k]; changed = true; }
        }
      }
      if (changed) save(storeKey, data);
    }
  }
  function hlKey(el) {
    const z = zoneOf(el);
    return baseKey(el) + (z === 'body' ? '' : '|' + z);
  }
  // 排除筆記盒/按鈕/問答出處與法條 chips 文字，避免影響 hash 與 offset；
  // 命令清單 li 的文字全在按鈕內，該區例外不排除按鈕。
  function textNodes(el, extraExcl) {
    const inRegList = el.closest && el.closest('.ip-reglist');
    const excl = '.phl-notes, .labor-faq-meta, .labor-faq-refs' +
      (inRegList ? '' : ', button, .phl-note-btn') + (extraExcl ? ', ' + extraExcl : '');
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (!n.parentElement) return NodeFilter.FILTER_ACCEPT;
        const hit = n.parentElement.closest(excl);
        // 排除範圍須在區內（區本身在 .uf-full 內時，ir-fulltext 文字不排除）
        return (hit && hit !== el && el.contains(hit)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    let n; while ((n = w.nextNode())) out.push(n);
    return out;
  }
  function cleanText(el) {
    let t = '';
    for (const n of textNodes(el)) t += n.nodeValue;
    return t;
  }
  function cleanTextEx(el, extraExcl) {
    let t = '';
    for (const n of textNodes(el, extraExcl)) t += n.nodeValue;
    return t;
  }
  function offsets(el, range) {
    let off = 0, start = -1, end = -1;
    for (const n of textNodes(el)) {
      if (n === range.startContainer) start = off + range.startOffset;
      if (n === range.endContainer) end = off + range.endOffset;
      off += n.nodeValue.length;
    }
    return (start >= 0 && end > start) ? { start, end } : null;
  }
  function wrap(el, hl) {
    let off = 0; const segs = [];
    for (const n of textNodes(el)) {
      const len = n.nodeValue.length;
      const s = Math.max(hl.start, off), e = Math.min(hl.end, off + len);
      if (e > s) segs.push({ n, s: s - off, e: e - off });
      off += len;
    }
    for (const seg of segs.reverse()) {
      let node = seg.n;
      if (seg.e < node.nodeValue.length) node.splitText(seg.e);
      if (seg.s > 0) node = node.splitText(seg.s);
      const m = document.createElement('mark');
      m.className = `hl phl hl-${hl.color}`;
      m.dataset.phlId = hl.id;
      m.title = '點一下改色／清除重點／加筆記';
      node.parentNode.insertBefore(m, node);
      m.appendChild(node);
    }
  }

  // ---- 筆記顯示 ----
  function noteAnchor(el) {
    return el.closest('.ip-item, .ruling-item, .hist-entry, .fx-art, .fx-entry, .labor-faq-item, .labor-problem') || el;
  }
  function renderNotes(root) {
    const notes = load(NKEY);
    const seen = new Set();
    (root || document).querySelectorAll(SEL).forEach((el) => {
      migrateLegacy(el);
      const bk = baseKey(el);
      if (seen.has(bk)) return;
      seen.add(bk);
      const anchor = noteAnchor(el);
      // 同一 anchor 可有多個筆記盒（如比較法同一外國條文多段），以 key 對應不互相覆寫
      let box = [...anchor.children].find((x) => x.classList.contains('phl-notes') && x.dataset.phlNoteKey === bk);
      const list = notes[bk] || [];
      if (!list.length) { if (box) box.remove(); return; }
      if (!box) {
        box = document.createElement('div');
        box.className = 'phl-notes';
        anchor.appendChild(box);
      }
      const html = list.map((n) =>
        `<div class="phl-note" data-phl-note="${esc(n.id)}">📝 ${n.quote ? `<span class="phl-note-quote">「${esc(n.quote)}」</span> ` : ''}<span class="phl-note-text">${esc(n.text)}</span>` +
        `<button class="phl-note-btn" data-phl-note-edit="${esc(n.id)}" title="編輯筆記">✎</button>` +
        `<button class="phl-note-btn" data-phl-note-del="${esc(n.id)}" title="刪除筆記">✕</button></div>`).join('');
      if (box.innerHTML !== html) box.innerHTML = html;
      box.dataset.phlNoteKey = bk;
    });
  }

  function decorate(root) {
    (root || document).querySelectorAll(SEL).forEach(migrateLegacy);
    const data = load(KEY);
    (root || document).querySelectorAll(SEL).forEach((el) => {
      const k = hlKey(el);
      if (el.dataset.phlKey === k && el.dataset.phlDone) return;
      el.dataset.phlKey = k; el.dataset.phlDone = '1';
      const list = (data[k] || []).slice().sort((a, b) => b.start - a.start);
      const text = cleanText(el);
      for (const hl of list) {
        if (text.slice(hl.start, hl.end) === hl.text) wrap(el, hl);
      }
    });
    renderNotes(root);
  }
  function redraw(el) {
    el.querySelectorAll('mark.phl').forEach((m) => m.replaceWith(...m.childNodes));
    el.normalize();
    delete el.dataset.phlDone;
    decorate(document);
  }

  // ---- 選字工具列＋筆記編輯 ----
  let pop = null, pending = null;
  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'hl-popover phl-pop';
    document.body.appendChild(pop);
    pop.addEventListener('mousedown', (e) => { if (!e.target.closest('textarea')) e.preventDefault(); });
    const onPopTap = (e) => {
      if (!pending) return;
      const dot = e.target.closest('[data-phl-color]');
      const del = e.target.closest('[data-phl-del]');
      const noteBtn = e.target.closest('[data-phl-note-add]');
      const saveBtn = e.target.closest('[data-phl-note-save]');
      const cancelBtn = e.target.closest('[data-phl-note-cancel]');
      if (cancelBtn) { hidePop(); return; }
      if (noteBtn) { showNoteEditor(); return; }
      if (saveBtn) {
        const ta = pop.querySelector('.phl-note-input');
        const text = ta ? ta.value.trim() : '';
        const notes = load(NKEY);
        const list = notes[pending.noteKey] || (notes[pending.noteKey] = []);
        if (pending.noteId) {
          const n = list.find((x) => x.id === pending.noteId);
          if (n) { if (text) n.text = text; else notes[pending.noteKey] = list.filter((x) => x.id !== n.id); }
        } else if (text) {
          list.push({ id: 'n' + Date.now().toString(36), text, quote: (pending.text || '').slice(0, 60) });
        }
        if (notes[pending.noteKey] && !notes[pending.noteKey].length) delete notes[pending.noteKey];
        save(NKEY, notes);
        hidePop();
        window.getSelection().removeAllRanges();
        renderNotes(document);
        return;
      }
      if (!dot && !del) return;
      const data = load(KEY);
      const list = data[pending.key] || (data[pending.key] = []);
      if (del) {
        data[pending.key] = list.filter((h) => h.id !== pending.hlId &&
          !(h.start < pending.end && pending.start < h.end));
      } else if (pending.hlId) {
        const h = list.find((x) => x.id === pending.hlId);
        if (h) h.color = dot.dataset.phlColor;
      } else {
        list.push({ id: 'p' + Date.now().toString(36), start: pending.start, end: pending.end, text: pending.text, color: dot.dataset.phlColor });
      }
      if (!data[pending.key].length) delete data[pending.key];
      save(KEY, data);
      const el = pending.el;
      hidePop();
      window.getSelection().removeAllRanges();
      redraw(el);
    };
    // L29：Pencil 點十色 popover 三路徑任一啟動，序號去重（click 被吞時 touchend 備援）
    { let down=null,touchDown=null,seq=0,acted=-1,lastDownAt=0;
      const act=(e)=>{ if(acted===seq) return; acted=seq; onPopTap(e); };
      pop.addEventListener('pointerdown',(e)=>{ seq++; lastDownAt=Date.now(); if(e.pointerType==='pen'||e.pointerType==='mouse') down={x:e.clientX,y:e.clientY,id:e.pointerId}; });
      pop.addEventListener('pointerup',(e)=>{ if(!down||e.pointerId!==down.id) return; const d=down; down=null; if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>12) return; act(e); });
      pop.addEventListener('pointercancel',()=>{ down=null; });
      pop.addEventListener('touchstart',(e)=>{ const x=[...(e.changedTouches||[])].find((y)=>y.touchType==='stylus'); if(!x) return; if(Date.now()-lastDownAt>200) seq++; touchDown={x:x.clientX,y:x.clientY,target:e.target}; },{passive:true});
      pop.addEventListener('touchend',(e)=>{ const x=[...(e.changedTouches||[])].find((y)=>y.touchType==='stylus'); if(!x||!touchDown) return; const d=touchDown; touchDown=null; if(Math.hypot(x.clientX-d.x,x.clientY-d.y)>12) return; act({target:d.target,clientX:x.clientX,clientY:x.clientY,pointerType:'pen'}); },{passive:true});
      pop.addEventListener('click',act); }
    return pop;
  }
  function placePop(rect) {
    const p = pop;
    p.classList.add('open');
    const w = p.offsetWidth || 360, h = p.offsetHeight || 44;
    p.style.left = Math.max(10, Math.min(window.innerWidth - w - 10, rect.left + rect.width / 2 - w / 2)) + 'px';
    p.style.top = (rect.top - h - 10 < 64 ? rect.bottom + 10 : rect.top - h - 10) + 'px';
  }
  function showPop(rect) {
    const p = ensurePop();
    const dots = window.SixLawsPalette ? SixLawsPalette.dotsHTML('data-phl-color', 'yellow') : '';
    p.innerHTML = `<span class="phl-label">畫重點</span>${dots}` +
      `<button class="hl-popover-btn" data-phl-note-add="1">📝 筆記</button>` +
      `<button class="hl-popover-btn danger" data-phl-del="1">清除</button>`;
    placePop(rect);
  }
  function showNoteEditor() {
    const p = ensurePop();
    const cur = pending.noteId
      ? ((load(NKEY)[pending.noteKey] || []).find((x) => x.id === pending.noteId) || {}).text || ''
      : '';
    p.innerHTML = `<div class="phl-note-editor">` +
      (pending.text ? `<div class="phl-note-quote">「${esc(pending.text.slice(0, 60))}」</div>` : '') +
      `<textarea class="phl-note-input" rows="3" placeholder="寫筆記…">${esc(cur)}</textarea>` +
      `<div class="phl-note-actions"><button class="hl-popover-btn" data-phl-note-save="1">儲存</button>` +
      `<button class="hl-popover-btn" data-phl-note-cancel="1">取消</button></div></div>`;
    placePop(pending.rect || { left: window.innerWidth / 2 - 150, width: 300, top: 120, bottom: 160 });
    const ta = p.querySelector('.phl-note-input');
    if (ta) ta.focus();
  }
  function hidePop() { if (pop) pop.classList.remove('open'); pending = null; }

  let timer = null;
  function inspect() {
    if (pop && pop.classList.contains('open') && pop.querySelector('.phl-note-input')) return; // 編輯筆記中不干擾
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { hidePop(); return; }
    const range = sel.getRangeAt(0);
    const node = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    if (!node || node.closest('.phl-notes, .phl-pop, .labor-faq-meta, .labor-faq-refs')) { hidePop(); return; }
    // 命令清單文字在按鈕內，例外放行；其餘按鈕（釘選／工具）不畫線
    if (node.closest('button') && !node.closest('.ip-reglist')) { hidePop(); return; }
    const el = node.closest(SEL);
    if (!el || !el.contains(range.endContainer)) { hidePop(); return; }
    const o = offsets(el, range);
    if (!o) { hidePop(); return; }
    const text = cleanText(el).slice(o.start, o.end);
    if (!text.trim()) { hidePop(); return; }
    pending = { el, key: hlKey(el), noteKey: baseKey(el), start: o.start, end: o.end, text, hlId: null, noteId: null, rect: range.getBoundingClientRect() };
    showPop(pending.rect);
  }
  document.addEventListener('selectionchange', () => { clearTimeout(timer); timer = setTimeout(inspect, 250); });
  document.addEventListener('mouseup', () => setTimeout(inspect, 30));
  document.addEventListener('touchend', () => setTimeout(inspect, 60), { passive: true });

  document.addEventListener('click', (e) => {
    // 筆記編輯/刪除
    const ed = e.target.closest && e.target.closest('[data-phl-note-edit]');
    const dl = e.target.closest && e.target.closest('[data-phl-note-del]');
    if (ed || dl) {
      e.preventDefault(); e.stopPropagation();
      const box = e.target.closest('.phl-notes');
      const noteKey = box && box.dataset.phlNoteKey;
      const id = (ed || dl).dataset.phlNoteEdit || (ed || dl).dataset.phlNoteDel;
      if (dl) {
        if (!confirm('刪除這則筆記？')) return;
        const notes = load(NKEY);
        notes[noteKey] = (notes[noteKey] || []).filter((x) => x.id !== id);
        if (!notes[noteKey].length) delete notes[noteKey];
        save(NKEY, notes);
        renderNotes(document);
        return;
      }
      const note = (load(NKEY)[noteKey] || []).find((x) => x.id === id) || {};
      pending = { el: null, key: noteKey, noteKey, start: 0, end: 0, text: note.quote || '', hlId: null, noteId: id, rect: e.target.getBoundingClientRect() };
      ensurePop();
      showNoteEditor();
      return;
    }
    const m = e.target.closest && e.target.closest('mark.phl');
    if (m && window.getSelection().isCollapsed) {
      const el = m.closest(SEL);
      if (!el) return;
      e.preventDefault(); // 在 summary 內點重點不要收合 details
      e.stopPropagation();
      pending = { el, key: hlKey(el), noteKey: baseKey(el), start: 0, end: 0, text: m.textContent, hlId: m.dataset.phlId, noteId: null, rect: m.getBoundingClientRect() };
      showPop(pending.rect);
      return;
    }
    // summary 內選字：click 不要觸發 details 展開/收合
    if (e.target.closest && e.target.closest('summary') && !window.getSelection().isCollapsed) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // 附加資料區內選字後放開滑鼠的 click 不要觸發導航（命令清單、法條 chips、原文連結等）
    if (e.target.closest && e.target.closest(SEL) && !window.getSelection().isCollapsed &&
        e.target.closest('a, button')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (pop && !e.target.closest('.phl-pop')) hidePop();
  }, true);

  // 面板內容以 innerHTML 動態填入，觀察 DOM 自動還原重點與筆記
  let moTimer = null;
  const mo = new MutationObserver(() => {
    clearTimeout(moTimer);
    moTimer = setTimeout(() => { mo.disconnect(); decorate(document); mo.observe(document.body, { childList: true, subtree: true }); }, 60);
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  window.SixLawsPanelHL = {
    decorate,
    // 右欄 drawer_hl 自動畫線讓位：本機制區內選字改出十色＋筆記 popover，不再自動上預設色
    isZone: (node) => {
      const el = node && (node.nodeType === 3 ? node.parentElement : node);
      return !!(el && el.closest && el.closest(SEL) && !el.closest('.phl-notes, .labor-faq-meta, .labor-faq-refs'));
    },
    keys: { hl: KEY, notes: NKEY }
  };
})();
