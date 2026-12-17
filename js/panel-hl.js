/* 判解／函釋面板畫重點＋筆記：參照(bk-ref/bk-notes/fk-list/bk-stars)、
 * 判解(ruling-head/ruling-body)、函釋(ip-subj 主旨＋ip-body 內文)。
 * 選取文字 → 十色螢光（比照條文 Palette）或加筆記；存 localStorage，重開面板還原。
 * 重點 key = lawId:artId|來源|項目[|subj/head]（body/item 沿用舊 key 相容），定位 = 區內純文字 offset。
 * 筆記 key = lawId:artId|來源|項目，顯示於項目下方，可編輯/刪除。 */
(function () {
  const KEY = 'sixlaws_panelHl';
  const NKEY = 'sixlaws_panelNotes';
  const SEL = '.bk-notes li, .bk-ref li, .bk-stars li, .ruling-head, .ruling-body, .ip-subj, .ip-body';
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (_) { return {}; } };
  const save = (k, d) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch (_) {} };
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function zoneOf(el) {
    if (el.classList.contains('ip-subj')) return 'subj';
    if (el.classList.contains('ruling-head')) return 'head';
    return 'body';
  }
  function baseKey(el) {
    const card = el.closest('.article-card');
    const panel = el.closest('[data-art-key]');
    const artKey = (card && card.dataset.artKey) || (panel && panel.dataset.artKey) || 'unknown';
    let kind = 'book', id = '';
    if (el.classList.contains('ip-body') || el.classList.contains('ip-subj')) {
      kind = 'interp';
      const item = el.closest('.ip-item');
      id = (item && item.dataset.ipId) || hash(cleanText(item || el));
    } else if (el.classList.contains('ruling-body') || el.classList.contains('ruling-head')) {
      kind = 'ruling';
      const item = el.closest('.ruling-item');
      id = (item && item.dataset.rno) || hash(cleanText(item || el));
    } else {
      id = hash(cleanText(el).replace(/\s+/g, ''));
    }
    return `${artKey}|${kind}|${id}`;
  }
  function hlKey(el) {
    const z = zoneOf(el);
    return baseKey(el) + (z === 'body' ? '' : '|' + z);
  }
  // 排除筆記盒/按鈕文字，避免筆記內容影響 hash 與 offset
  function cleanText(el) {
    let t = '';
    for (const n of textNodes(el)) t += n.nodeValue;
    return t;
  }
  function textNodes(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest('.phl-notes, button, .phl-note-btn'))
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    let n; while ((n = w.nextNode())) out.push(n);
    return out;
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
    return el.closest('.ip-item, .ruling-item') || el;
  }
  function renderNotes(root) {
    const notes = load(NKEY);
    const seen = new Set();
    (root || document).querySelectorAll(SEL).forEach((el) => {
      const bk = baseKey(el);
      if (seen.has(bk)) return;
      seen.add(bk);
      const anchor = noteAnchor(el);
      let box = anchor.querySelector(':scope > .phl-notes');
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
    pop.addEventListener('click', (e) => {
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
    });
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
    if (!node || node.closest('.phl-notes, .phl-pop, button')) { hidePop(); return; }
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

  window.SixLawsPanelHL = { decorate };
})();
