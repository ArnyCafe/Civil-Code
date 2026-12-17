/* 判解／函釋面板畫重點：參照(bk-notes/fk-list)、判解(ruling-body)、函釋(ip-body)
 * 選取文字 → 十色螢光（比照條文 Palette）；存 localStorage，重開面板還原；點重點可改色/清除。
 * key = lawId:artId|來源|項目雜湊，定位 = 項目純文字 offset。 */
(function () {
  const KEY = 'sixlaws_panelHl';
  const SEL = '.bk-notes li, .ruling-body, .ip-body';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) {} };
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };

  function itemKey(el) {
    const card = el.closest('.article-card');
    const panel = el.closest('[data-art-key]');
    const artKey = (card && card.dataset.artKey) || (panel && panel.dataset.artKey) || 'unknown';
    let kind = 'book', id = '';
    if (el.classList.contains('ip-body')) {
      kind = 'interp';
      const item = el.closest('.ip-item');
      id = (item && item.dataset.ipId) || hash(el.textContent);
    } else if (el.classList.contains('ruling-body')) {
      kind = 'ruling';
      const item = el.closest('.ruling-item');
      id = (item && item.dataset.rno) || hash(el.textContent);
    } else {
      id = hash(el.textContent.replace(/\s+/g, ''));
    }
    return `${artKey}|${kind}|${id}`;
  }

  function textNodes(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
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
    // 由後往前包，避免 offset 位移；跨節點逐段包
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
      m.title = '點一下改色／清除重點';
      node.parentNode.insertBefore(m, node);
      m.appendChild(node);
    }
  }
  function decorate(root) {
    const data = load();
    (root || document).querySelectorAll(SEL).forEach((el) => {
      const k = itemKey(el);
      if (el.dataset.phlKey === k && el.dataset.phlDone) return;
      el.dataset.phlKey = k; el.dataset.phlDone = '1';
      const list = (data[k] || []).slice().sort((a, b) => b.start - a.start);
      for (const hl of list) {
        if (el.textContent.slice(hl.start, hl.end) === hl.text) wrap(el, hl);
      }
    });
  }

  // ---- 選字工具列 ----
  let pop = null, pending = null;
  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'hl-popover phl-pop';
    document.body.appendChild(pop);
    pop.addEventListener('mousedown', (e) => e.preventDefault());
    pop.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-phl-color]');
      const del = e.target.closest('[data-phl-del]');
      if (!pending) return;
      const data = load();
      const list = data[pending.key] || (data[pending.key] = []);
      if (del) {
        data[pending.key] = list.filter((h) => h.id !== pending.hlId &&
          !(h.start < pending.end && pending.start < h.end));
      } else if (dot) {
        if (pending.hlId) {
          const h = list.find((x) => x.id === pending.hlId);
          if (h) h.color = dot.dataset.phlColor;
        } else {
          list.push({ id: 'p' + Date.now().toString(36), start: pending.start, end: pending.end, text: pending.text, color: dot.dataset.phlColor });
        }
      } else return;
      if (!data[pending.key].length) delete data[pending.key];
      save(data);
      const el = pending.el;
      hidePop();
      window.getSelection().removeAllRanges();
      // 重繪該項目：先拆掉舊 mark 再還原
      el.querySelectorAll('mark.phl').forEach((m) => m.replaceWith(...m.childNodes));
      el.normalize();
      delete el.dataset.phlDone;
      decorate(el.parentNode || document);
    });
    return pop;
  }
  function showPop(rect, withDel) {
    const p = ensurePop();
    const dots = window.SixLawsPalette ? SixLawsPalette.dotsHTML('data-phl-color', 'yellow') : '';
    p.innerHTML = `<span class="phl-label">畫重點</span>${dots}${withDel ? '<button class="hl-popover-btn danger" data-phl-del="1">清除</button>' : ''}`;
    p.classList.add('open');
    const w = p.offsetWidth || 360, h = p.offsetHeight || 44;
    p.style.left = Math.max(10, Math.min(window.innerWidth - w - 10, rect.left + rect.width / 2 - w / 2)) + 'px';
    p.style.top = (rect.top - h - 10 < 64 ? rect.bottom + 10 : rect.top - h - 10) + 'px';
  }
  function hidePop() { if (pop) pop.classList.remove('open'); pending = null; }

  let timer = null;
  function inspect() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { hidePop(); return; }
    const range = sel.getRangeAt(0);
    const node = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const el = node && node.closest(SEL);
    if (!el || !el.contains(range.endContainer)) { hidePop(); return; }
    const o = offsets(el, range);
    if (!o) { hidePop(); return; }
    const text = el.textContent.slice(o.start, o.end);
    if (!text.trim()) { hidePop(); return; }
    pending = { el, key: itemKey(el), start: o.start, end: o.end, text, hlId: null };
    showPop(range.getBoundingClientRect(), true);
  }
  document.addEventListener('selectionchange', () => { clearTimeout(timer); timer = setTimeout(inspect, 250); });
  document.addEventListener('mouseup', () => setTimeout(inspect, 30));
  document.addEventListener('click', (e) => {
    const m = e.target.closest && e.target.closest('mark.phl');
    if (m && window.getSelection().isCollapsed) {
      const el = m.closest(SEL);
      if (!el) return;
      pending = { el, key: itemKey(el), start: 0, end: 0, text: m.textContent, hlId: m.dataset.phlId };
      showPop(m.getBoundingClientRect(), true);
      e.stopPropagation();
      return;
    }
    if (pop && !e.target.closest('.phl-pop')) hidePop();
  }, true);

  // 面板內容以 innerHTML 動態填入，觀察 DOM 自動還原重點
  let moTimer = null;
  const mo = new MutationObserver(() => {
    clearTimeout(moTimer);
    moTimer = setTimeout(() => { mo.disconnect(); decorate(document); mo.observe(document.body, { childList: true, subtree: true }); }, 60);
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  window.SixLawsPanelHL = { decorate };
})();
