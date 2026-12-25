/* ==========================================================================
   SixLawsMindMap - 心智圖編輯器（左右展開、十色分支、可連結法條）
   資料格式：{ root: { id, text, color, link, collapsed, children: [...] } }
   ========================================================================== */
(function (global) {
  const NODE_H = 36;
  const V_GAP = 12;
  const H_GAP = 56;
  const BRANCH = ['blue', 'pink', 'green', 'orange', 'purple', 'cyan', 'red', 'lime', 'yellow', 'gray'];

  let seq = 0;
  const nid = () => 'n' + Date.now().toString(36) + (seq++).toString(36);
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function textWidth(t, fs) {
    let w = 0;
    for (const ch of String(t || '')) w += /[\x00-\xff]/.test(ch) ? fs * 0.58 : fs;
    return w;
  }
  function wrap(t, maxChars) {
    const out = [];
    for (const para of String(t || '').split('\n')) {
      let line = '';
      let units = 0;
      for (const ch of para) {
        const u = /[\x00-\xff]/.test(ch) ? 0.58 : 1;
        if (units + u > maxChars && line) { out.push(line); line = ''; units = 0; }
        line += ch; units += u;
      }
      out.push(line);
    }
    return out.length ? out : [''];
  }

  function nodeSize(n, depth) {
    const fs = depth === 0 ? 18 : depth === 1 ? 15.5 : 14.5;
    const lines = wrap(n.text || ' ', depth === 0 ? 14 : 16);
    const w = Math.max(56, Math.max(...lines.map((l) => textWidth(l, fs))) + 28 + (n.link ? 22 : 0));
    const h = Math.max(NODE_H, lines.length * fs * 1.35 + 16);
    return { w, h, fs, lines };
  }

  /** Compute positions: returns list of { node, x, y, w, h, depth, side, color, parent } */
  function layout(root) {
    const P = global.SixLawsPalette;
    const placed = [];
    const sizeOf = new Map();
    const measure = (n, d) => {
      const s = nodeSize(n, d);
      sizeOf.set(n.id, s);
      let sub = 0;
      if (!n.collapsed && n.children && n.children.length) {
        for (const c of n.children) sub += measure(c, d + 1) + V_GAP;
        sub -= V_GAP;
      }
      s.sub = Math.max(s.h, sub);
      return s.sub;
    };
    measure(root, 0);
    const rs = sizeOf.get(root.id);
    placed.push({ node: root, x: 0, y: 0, ...rs, depth: 0, side: 0, color: root.color || 'navy', parent: null });

    const kids = root.collapsed ? [] : (root.children || []);
    const right = [];
    const left = [];
    kids.forEach((c, i) => (i % 2 === 0 || kids.length <= 3 ? right : left).push(c));
    const placeSide = (list, side) => {
      const total = list.reduce((a, c) => a + sizeOf.get(c.id).sub, 0) + Math.max(0, list.length - 1) * V_GAP;
      let y = -total / 2;
      list.forEach((c, i) => {
        const col = c.color || BRANCH[(kids.indexOf(c)) % BRANCH.length];
        const s = sizeOf.get(c.id);
        place(c, 1, side, y + s.sub / 2, rs.w / 2, 0, col, placed[0]);
        y += s.sub + V_GAP;
      });
    };
    const place = (n, depth, side, cy, parentEdge, parentX, color, parentRec) => {
      const s = sizeOf.get(n.id);
      const x = parentX + side * (parentEdge + H_GAP + s.w / 2);
      const rec = { node: n, x, y: cy, ...s, depth, side, color: n.color || color, parent: parentRec };
      placed.push(rec);
      if (n.collapsed || !n.children || !n.children.length) return;
      const total = n.children.reduce((a, c) => a + sizeOf.get(c.id).sub, 0) + (n.children.length - 1) * V_GAP;
      let y = cy - total / 2;
      for (const c of n.children) {
        const cs = sizeOf.get(c.id);
        place(c, depth + 1, side, y + cs.sub / 2, s.w / 2, x, rec.color, rec);
        y += cs.sub + V_GAP;
      }
    };
    placeSide(right, 1);
    placeSide(left, -1);
    void P;
    return placed;
  }

  function colorOf(id, dark) {
    const P = global.SixLawsPalette;
    if (id === 'navy') return { fill: '#1e3a5f', stroke: '#1e3a5f', ink: '#fff' };
    const c = P.get(id);
    return dark ? { fill: c.hex, stroke: c.bd, ink: '#1f2328' } : { fill: c.bg, stroke: c.bd, ink: c.ink };
  }

  function toSVG(data, opts = {}) {
    const placed = layout(data.root);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const r of placed) {
      minX = Math.min(minX, r.x - r.w / 2); maxX = Math.max(maxX, r.x + r.w / 2);
      minY = Math.min(minY, r.y - r.h / 2); maxY = Math.max(maxY, r.y + r.h / 2);
    }
    const pad = 24;
    const vb = [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2];
    const parts = [];
    for (const r of placed) {
      if (!r.parent) continue;
      const p = r.parent;
      const c = colorOf(r.color);
      const x1 = p.x + r.side * p.w / 2, y1 = p.y;
      const x2 = r.x - r.side * r.w / 2, y2 = r.y;
      const mx = (x1 + x2) / 2;
      parts.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${c.stroke}" stroke-width="${r.depth === 1 ? 3 : 2}" stroke-linecap="round"/>`);
    }
    for (const r of placed) {
      const c = r.depth === 0 ? colorOf('navy') : colorOf(r.color, r.depth === 1);
      const sel = opts.selected === r.node.id;
      const fill = r.depth >= 2 ? '#ffffff' : c.fill;
      parts.push(`<g class="mm-node${sel ? ' sel' : ''}" data-nid="${r.node.id}">`);
      parts.push(`<rect x="${r.x - r.w / 2}" y="${r.y - r.h / 2}" width="${r.w}" height="${r.h}" rx="${r.depth === 0 ? 14 : 9}" fill="${fill}" stroke="${sel ? '#e11d48' : c.stroke}" stroke-width="${sel ? 3 : r.depth >= 2 ? 1.6 : 1.2}"/>`);
      const ink = r.depth === 0 ? '#fff' : r.depth === 1 ? '#1f2328' : c.ink;
      const startY = r.y - (r.lines.length - 1) * r.fs * 1.35 / 2;
      r.lines.forEach((l, i) => {
        parts.push(`<text x="${r.x - (r.node.link ? 9 : 0)}" y="${startY + i * r.fs * 1.35}" font-size="${r.fs}" font-weight="${r.depth <= 1 ? 700 : 500}" fill="${ink}" text-anchor="middle" dominant-baseline="central" font-family="PingFang TC, Noto Sans TC, sans-serif">${esc(l)}</text>`);
      });
      if (r.node.link) parts.push(`<text x="${r.x + r.w / 2 - 14}" y="${r.y}" font-size="13" text-anchor="middle" dominant-baseline="central" class="mm-link" data-link="${esc(r.node.link)}">🔗</text>`);
      if (r.node.collapsed && r.node.children && r.node.children.length) {
        const cx = r.x + (r.side || 1) * (r.w / 2 + 10);
        parts.push(`<circle cx="${cx}" cy="${r.y}" r="9" fill="#fff" stroke="${c.stroke}" stroke-width="1.5"/><text x="${cx}" y="${r.y}" font-size="11" text-anchor="middle" dominant-baseline="central" fill="${c.stroke}">${r.node.children.length}</text>`);
      }
      parts.push('</g>');
    }
    const size = opts.fit ? `width="100%" height="${opts.height || 220}" preserveAspectRatio="xMidYMid meet"` : `width="${vb[2]}" height="${vb[3]}"`;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" ${size}>${parts.join('')}</svg>`, vb, placed };
  }

  function find(root, id, parent = null) {
    if (root.id === id) return { node: root, parent };
    for (const c of root.children || []) {
      const r = find(c, id, root);
      if (r) return r;
    }
    return null;
  }

  /** Build a skeleton mind map from an article (each 項/款 becomes a branch). */
  function skeletonFromArticle(lawName, art, title) {
    const root = { id: nid(), text: `${lawName} ${art.no.replace(/\s/g, '')}${title ? '\n' + title : ''}`, children: [] };
    const paras = (art.c || '').split('\n').map((s) => s.trim()).filter(Boolean);
    let lastItem = null;
    let idx = 0;
    for (const p of paras) {
      const short = p.length > 30 ? p.slice(0, 30) + '…' : p;
      if (/^([一二三四五六七八九十]+、|（[一二三四五六七八九十]+）)/.test(p) && lastItem) {
        lastItem.children.push({ id: nid(), text: short, children: [] });
      } else {
        idx++;
        lastItem = { id: nid(), text: paras.length > 1 ? `第${idx}項：${short}` : short, children: [] };
        root.children.push(lastItem);
      }
    }
    root.children.push({ id: nid(), text: '構成要件', children: [] }, { id: nid(), text: '法律效果', children: [] }, { id: nid(), text: '實務／學說爭點', children: [] });
    return { root };
  }

  let modal = null;
  function buildModal() {
    modal = document.createElement('div');
    modal.className = 'editor-modal';
    modal.id = 'mindModal';
    modal.innerHTML = `
      <div class="editor-shell">
        <div class="editor-top">
          <input type="text" class="text-input editor-title" id="mmTitle" placeholder="心智圖標題（例：債務不履行體系）">
          <div class="editor-top-actions">
            <button class="btn-secondary" id="mmCancel">取消</button>
            <button class="btn-danger" id="mmDelete" style="display:none;">刪除</button>
            <button class="btn-primary" id="mmSave">儲存並插入</button>
          </div>
        </div>
        <div class="editor-toolbar">
          <div class="tb-group">
            <button class="tb-btn" id="mmAddChild" title="新增子節點 (Tab)">＋子<span class="tb-lbl">子節點</span></button>
            <button class="tb-btn" id="mmAddSib" title="新增同層節點 (Enter)">＋同層<span class="tb-lbl">同層</span></button>
            <button class="tb-btn" id="mmEdit" title="編輯文字 (F2 / 雙擊)">✎<span class="tb-lbl">編輯</span></button>
            <button class="tb-btn" id="mmDel" title="刪除節點 (Delete)">✕<span class="tb-lbl">刪除</span></button>
            <button class="tb-btn" id="mmUp" title="上移">▲</button>
            <button class="tb-btn" id="mmDown" title="下移">▼</button>
            <button class="tb-btn" id="mmFold" title="收合／展開">⊖<span class="tb-lbl">收合</span></button>
            <button class="tb-btn" id="mmLink" title="連結法條（如 民184）">🔗<span class="tb-lbl">法條</span></button>
          </div>
          <div class="tb-group" id="mmColors"></div>
          <div class="tb-group">
            <button class="tb-btn" id="mmZoomOut" title="縮小">－</button>
            <button class="tb-btn" id="mmFit" title="適合畫面">⤢</button>
            <button class="tb-btn" id="mmZoomIn" title="放大">＋</button>
            <button class="tb-btn" id="mmUndo" title="復原 (⌘Z)">↶</button>
          </div>
        </div>
        <div class="editor-stage mm-stage" id="mmStage"><div class="mm-canvas" id="mmCanvas"></div>
          <input type="text" class="mm-edit-input" id="mmEditInput">
        </div>
        <div class="editor-hint">操作：點選節點 → Tab 新增子節點、Enter 新增同層、雙擊編輯；拖曳空白處平移，雙指或滾輪縮放。節點可連結法條，點 🔗 即開啟。</div>
      </div>`;
    document.body.appendChild(modal);
  }

  /** open({ data, title, onSave(data,title), onDelete(), onOpenLink(link) }) */
  function open(opts) {
    if (!modal) buildModal();
    const P = global.SixLawsPalette;
    const data = JSON.parse(JSON.stringify(opts.data || { root: { id: nid(), text: '中心主題', children: [] } }));
    let selected = data.root.id;
    let scale = 1, tx = 0, ty = 0;
    const undo = [];
    const stage = modal.querySelector('#mmStage');
    const canvasEl = modal.querySelector('#mmCanvas');
    const inp = modal.querySelector('#mmEditInput');
    let editing = null;
    let lastPlaced = [];
    let lastVB = [0, 0, 100, 100];

    modal.querySelector('#mmTitle').value = opts.title || '';
    modal.querySelector('#mmDelete').style.display = opts.onDelete ? '' : 'none';
    modal.querySelector('#mmColors').innerHTML = P.dotsHTML('data-mm-color', null);

    const snapshot = () => { undo.push(JSON.stringify(data)); if (undo.length > 60) undo.shift(); };
    const draw = () => {
      const { svg, vb, placed } = toSVG(data, { selected });
      lastPlaced = placed; lastVB = vb;
      canvasEl.innerHTML = svg;
      canvasEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      const s = canvasEl.querySelector('svg');
      s.style.overflow = 'visible';
    };
    const fit = () => {
      const r = stage.getBoundingClientRect();
      const { vb } = toSVG(data);
      scale = Math.min(1.6, Math.max(0.25, Math.min((r.width - 20) / vb[2], (r.height - 20) / vb[3])));
      tx = (r.width - vb[2] * scale) / 2;
      ty = (r.height - vb[3] * scale) / 2;
      draw();
    };
    const recOf = (id) => lastPlaced.find((p) => p.node.id === id);

    const startEdit = (id) => {
      const rec = recOf(id); if (!rec) return;
      editing = id;
      const sr = stage.getBoundingClientRect();
      const cx = tx + (rec.x - lastVB[0]) * scale;
      const cy = ty + (rec.y - lastVB[1]) * scale;
      inp.style.display = 'block';
      inp.style.width = `${Math.max(160, rec.w * scale + 40)}px`;
      inp.style.left = `${cx - Math.max(160, rec.w * scale + 40) / 2}px`;
      inp.style.top = `${cy - 18}px`;
      inp.value = rec.node.text;
      void sr;
      setTimeout(() => { inp.focus(); inp.select(); }, 10);
    };
    const endEdit = (save = true) => {
      if (!editing) return;
      const f = find(data.root, editing);
      if (save && f && inp.value !== f.node.text) { snapshot(); f.node.text = inp.value; }
      editing = null;
      inp.style.display = 'none';
      draw();
    };
    inp.onkeydown = (e) => { e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); endEdit(true); }
      else if (e.key === 'Escape') { endEdit(false); }
      else if (e.key === 'Tab') { e.preventDefault(); endEdit(true); addChild(); }
    };
    inp.onblur = () => endEdit(true);

    const addChild = () => {
      const f = find(data.root, selected); if (!f) return;
      snapshot();
      const n = { id: nid(), text: '新節點', children: [] };
      f.node.children = f.node.children || [];
      f.node.children.push(n); f.node.collapsed = false;
      selected = n.id; draw(); startEdit(n.id);
    };
    const addSibling = () => {
      const f = find(data.root, selected); if (!f) return;
      if (!f.parent) { addChild(); return; }
      snapshot();
      const n = { id: nid(), text: '新節點', children: [] };
      const i = f.parent.children.indexOf(f.node);
      f.parent.children.splice(i + 1, 0, n);
      selected = n.id; draw(); startEdit(n.id);
    };
    const delNode = () => {
      const f = find(data.root, selected); if (!f || !f.parent) return;
      snapshot();
      const i = f.parent.children.indexOf(f.node);
      f.parent.children.splice(i, 1);
      selected = (f.parent.children[i] || f.parent.children[i - 1] || f.parent).id;
      draw();
    };
    const move = (d) => {
      const f = find(data.root, selected); if (!f || !f.parent) return;
      const arr = f.parent.children; const i = arr.indexOf(f.node); const j = i + d;
      if (j < 0 || j >= arr.length) return;
      snapshot(); [arr[i], arr[j]] = [arr[j], arr[i]]; draw();
    };

    modal.querySelector('#mmAddChild').onclick = addChild;
    modal.querySelector('#mmAddSib').onclick = addSibling;
    modal.querySelector('#mmEdit').onclick = () => startEdit(selected);
    modal.querySelector('#mmDel').onclick = delNode;
    modal.querySelector('#mmUp').onclick = () => move(-1);
    modal.querySelector('#mmDown').onclick = () => move(1);
    modal.querySelector('#mmFold').onclick = () => { const f = find(data.root, selected); if (f && f.node.children && f.node.children.length) { snapshot(); f.node.collapsed = !f.node.collapsed; draw(); } };
    modal.querySelector('#mmLink').onclick = () => {
      const f = find(data.root, selected); if (!f) return;
      const v = prompt('連結法條（例：民184、刑271、民法:184-1；留空移除）', f.node.link || '');
      if (v === null) return;
      snapshot(); f.node.link = v.trim(); draw();
    };
    modal.querySelector('#mmColors').onclick = (e) => {
      const b = e.target.closest('[data-mm-color]'); if (!b) return;
      const f = find(data.root, selected); if (!f || !f.parent) return;
      snapshot(); f.node.color = b.dataset.mmColor; draw();
    };
    modal.querySelector('#mmZoomIn').onclick = () => { scale = Math.min(3, scale * 1.2); draw(); };
    modal.querySelector('#mmZoomOut').onclick = () => { scale = Math.max(0.2, scale / 1.2); draw(); };
    modal.querySelector('#mmFit').onclick = fit;
    const doUndo = () => { if (!undo.length) return; const d = JSON.parse(undo.pop()); data.root = d.root; draw(); };
    modal.querySelector('#mmUndo').onclick = doUndo;

    // Pointer: select / pan / pinch
    const pointers = new Map();
    let panStart = null;
    let pinchStart = null;
    let lastTap = { id: null, t: 0 };
    stage.onpointerdown = (e) => {
      if (e.target === inp) return;
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = Array.from(pointers.values());
        pinchStart = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), scale, tx, ty, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 };
        panStart = null;
        return;
      }
      const g = e.target.closest && e.target.closest('.mm-node');
      const link = e.target.closest && e.target.closest('.mm-link');
      if (link && opts.onOpenLink) { opts.onOpenLink(link.dataset.link); return; }
      if (g) {
        endEdit(true);
        const id = g.dataset.nid;
        const now = Date.now();
        if (lastTap.id === id && now - lastTap.t < 380) { startEdit(id); lastTap = { id: null, t: 0 }; return; }
        lastTap = { id, t: now };
        selected = id; draw();
        return;
      }
      endEdit(true);
      panStart = { x: e.clientX, y: e.clientY, tx, ty };
    };
    stage.onpointermove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinchStart && pointers.size === 2) {
        const [a, b] = Array.from(pointers.values());
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const ns = Math.max(0.2, Math.min(3, pinchStart.scale * d / pinchStart.d));
        const sr = stage.getBoundingClientRect();
        const px = pinchStart.cx - sr.left, py = pinchStart.cy - sr.top;
        tx = px - (px - pinchStart.tx) * ns / pinchStart.scale;
        ty = py - (py - pinchStart.ty) * ns / pinchStart.scale;
        scale = ns;
        canvasEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
        return;
      }
      if (panStart) {
        tx = panStart.tx + e.clientX - panStart.x;
        ty = panStart.ty + e.clientY - panStart.y;
        canvasEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      }
    };
    const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchStart = null; if (!pointers.size) panStart = null; };
    stage.onpointerup = up;
    stage.onpointercancel = up;
    stage.onwheel = (e) => {
      e.preventDefault();
      const sr = stage.getBoundingClientRect();
      const px = e.clientX - sr.left, py = e.clientY - sr.top;
      const ns = Math.max(0.2, Math.min(3, scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      tx = px - (px - tx) * ns / scale; ty = py - (py - ty) * ns / scale; scale = ns;
      canvasEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    };
    stage.style.touchAction = 'none';

    const keyHandler = (e) => {
      if (editing || document.activeElement === modal.querySelector('#mmTitle')) return;
      if (e.key === 'Tab') { e.preventDefault(); addChild(); }
      else if (e.key === 'Enter') { e.preventDefault(); addSibling(); }
      else if (e.key === 'F2' || e.key === ' ') { e.preventDefault(); startEdit(selected); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delNode(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    };
    document.addEventListener('keydown', keyHandler);

    const close = () => {
      modal.classList.remove('open');
      document.removeEventListener('keydown', keyHandler);
      document.documentElement.classList.remove('editor-open');
    };
    modal.querySelector('#mmCancel').onclick = () => { if (undo.length && !confirm('放棄未儲存的修改？')) return; close(); };
    modal.querySelector('#mmSave').onclick = () => { endEdit(true); close(); opts.onSave && opts.onSave({ root: data.root }, modal.querySelector('#mmTitle').value.trim()); };
    modal.querySelector('#mmDelete').onclick = () => { if (!confirm('確定刪除這張心智圖？')) return; close(); opts.onDelete && opts.onDelete(); };

    modal.classList.add('open');
    document.documentElement.classList.add('editor-open');
    requestAnimationFrame(fit);
  }

  global.SixLawsMindMap = { open, toSVG, skeletonFromArticle, nid };
})(window);
