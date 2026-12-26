/* ==========================================================================
   SixLawsDraw - 手繪圖編輯器（支援 Apple Pencil 壓力感應、觸控、滑鼠）
   資料格式：{ w, h, bg: 'blank'|'grid'|'lined'|'dots'|'article', bgText, strokes: [...] }
   ========================================================================== */
(function (global) {
  const W = 1200;
  const H = 800;
  // L15 勞動版：明確計算 canvas CSS 顯示尺寸，避免 iPad Safari 以 backing
  // store 的固有尺寸撐爆 flex stage，造成畫布偏移／被裁切。
  const IS_LABOR = window.__EDITION__ === 'labor';
  // L25 Arny 定案：手寫筆顏色刪紅、紫、橘、藍（含淺藍）、灰，
  // 留黑、綠與螢光黃、粉紅、淺綠。既有筆跡顏色不變（只改色盤）。
  // L27 Arny 補充：維持工具列寬度下再加兩個螢光色——螢光桃紅
  // （比粉紅飽和鮮明）、螢光青綠（比淺綠鮮明偏青），不加回已刪一般色。
  // 小法典螢光五色語意（橙定義等）是畫線系統，不在此列、未動。
  // L28 Arny 定案：筆與馬克筆色盤分開。鋼筆非螢光三色，馬克筆（螢光筆）
  // 螢光三色；粉紅與螢光桃紅、綠與淺綠／青綠重複色全刪，既有筆跡不變。
  // L29 Arny 定案：下排鋼筆改正紅、正黑、正藍純色；螢光筆五色。
  const INKS = ['#ff0000', '#000000', '#0000ff']; // 鋼筆：正紅、正黑、正藍
  const HL_INKS = ['#ffd400', '#ff2ea6', '#00d99a', '#ff7a00', '#a100ff']; // 馬克筆：螢光黃、桃紅、青綠、橙、紫
  const INK_NAMES = { '#ff0000': '正紅', '#000000': '正黑', '#0000ff': '正藍', '#ffd400': '螢光黃', '#ff2ea6': '螢光桃紅', '#00d99a': '螢光青綠', '#ff7a00': '螢光橙', '#a100ff': '螢光紫' };
  const paletteFor = (tool) => tool === 'hl' ? HL_INKS : INKS;
  const colorDots = (attr, cls, tool, cur) => paletteFor(tool).map((c) =>
    `<button type="button" class="${cls}" ${attr}="${c}" style="background:${c}" title="顏色 ${INK_NAMES[c] || c}" aria-label="顏色 ${INK_NAMES[c] || c}"></button>`).join('');
  const PEN_TYPES = ['fountain']; // 筆型只留鋼筆（＋螢光筆）
  // L24 三條工具列共用筆寬檔位（CSS px 基準）；L27 Arny 定案去掉中3、粗5，
  // 只留極細1／細1.5／中細2三檔，舊偏好3／5由下方吸附遷移至中細2。
  const PEN_WIDTHS = [1, 1.5, 2];
  const PEN_WIDTH_LABELS = ['極細', '細', '中細'];
  const DEFAULT_PEN_WIDTH = 1.5; // 預設細筆，適合條文旁註
  // L29：螢光筆寬只留細6／中粗12兩檔（實際墨寬 CSS px 基準），與鋼筆寬分開記住
  const HL_WIDTHS = [6, 12];
  const HL_WIDTH_LABELS = ['細', '中粗'];
  const DEFAULT_HL_WIDTH = 12;
  const widthsFor = (tool) => tool === 'hl' ? HL_WIDTHS : PEN_WIDTHS;
  const widthButtons = (attr, cls, tool) => widthsFor(tool).map((w, i) => {
    const lbl = tool === 'hl' ? HL_WIDTH_LABELS[i] : PEN_WIDTH_LABELS[i];
    return `<button type="button" class="${cls}" ${attr}="${w}" title="${tool === 'hl' ? '螢光筆寬' : '筆寬'} ${lbl} ${w}px" aria-label="${tool === 'hl' ? '螢光筆寬' : '筆寬'} ${lbl}"><span style="font-size:${7 + i * 3}px;line-height:1">●</span><span class="tb-lbl">${lbl}</span></button>`;
  }).join('');
  // L24 橡皮擦大小：舊版固定半徑 14–16px 且整筆刪除，一次擦掉太多，
  // 只想擦一點點錯誤無從選。三檔半徑（CSS px），預設小；筆劃改局部擦除，
  // 只去掉碰到的一段，其餘保留（形狀／文字仍整件，依半徑判定）。
  const ERASER_SIZES = [6, 14, 28];
  const ERASER_LABELS = ['小', '中', '大'];
  const DEFAULT_ERASER_SIZE = 6;
  const eraserButtons = (attr, cls) => ERASER_SIZES.map((r, i) =>
    `<button type="button" class="${cls}" ${attr}="${r}" title="橡皮擦${ERASER_LABELS[i]}（半徑 ${r}px）" aria-label="橡皮擦${ERASER_LABELS[i]}"><span style="font-size:${8 + i * 5}px;line-height:1">○</span><span class="tb-lbl">擦${ERASER_LABELS[i]}</span></button>`).join('');
  const TOOLS = [
    ['fountain', '🖋', '鋼筆'],
    ['hl', '🖍', '螢光筆'],
    ['line', '╱', '直線'],
    ['arrow', '➜', '箭頭'],
    ['underline', 'U̲', '底線'],
    ['wavy', '∿', '波浪線'],
    ['bracket', '⎡', '括號'],
    ['star', '★', '星號'],
    ['question', '？', '問號'],
    ['text', 'T', '文字'],
    ['eraser', '🧽', '筆擦']
  ];

  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // L18×v265 合併：只攔截 Pencil 的 stylus touch（防被瀏覽器當捲動取消落筆），
  // 手指 touch 完全不攔截、照常上下捲動（v265 手勢分工）；gesturestart 防
  // 書寫中雙指縮放造成版面跳。modal canvas 重用，dataset 防重複掛 listener。
  function guardStylusTouch(el) {
    if (el.dataset.stylusGuard) return;
    el.dataset.stylusGuard = '1';
    const guard = (e) => {
      for (const t of e.changedTouches || []) {
        if (t.touchType === 'stylus') { e.preventDefault(); return; }
      }
    };
    el.addEventListener('touchstart', guard, { passive: false });
    el.addEventListener('touchmove', guard, { passive: false });
    el.addEventListener('gesturestart', (e) => e.preventDefault());
  }
  // L18 ink-lock：只在落筆期間鎖閱讀區捲動，抬筆即解鎖（筆劃間手指可捲長條文）
  function lockInkScroll(on) { document.documentElement.classList.toggle('ink-lock', on); }

  // L23：Pencil 點按鈕無反應根因——全域 stylus touch 攔截對所有目標
  // preventDefault，iOS Safari 因此不產生 compatibility click，工具列
  // （筆擦／顏色／收起／完成）用筆點整排失效，手指點卻正常。
  // 修整類：互動元素豁免 stylus 攔截；工具列另以 pointerup 啟動
  // （pen／mouse，位移小才算點按），click 去重，任一路徑被吞仍可用。
  function isInteractiveTarget(t) {
    return !!(t && t.nodeType === 1 && t.closest &&
      t.closest('button,a,input,select,textarea,label,[contenteditable="true"],.penink-bar,.ink-toolbar,.editor-toolbar,.editor-top'));
  }
  function bindTap(el, handler) {
    // L28：工具列 overflow-x:auto＋touch-action:pan-x，Pencil 點按被瀏覽器
    // 當橫捲手勢吞掉（pointercancel、click 不產生），只等 pointerup／click
    // 整排失效（筆上功能還是不能用）。三路徑任一啟動：pointerup、stylus
    // touchend、click；以同一次落筆序號去重（不用時間窗，快速連點同鈕、
    // 連點不同鈕都不被擋）。CSS 另給按鈕 touch-action:manipulation。
    let down = null, touchDown = null, seq = 0, actedSeq = -1, lastDownAt = 0;
    const act = (e) => { if (actedSeq === seq) return; actedSeq = seq; handler(e); };
    const onDown = (e) => {
      seq++; lastDownAt = Date.now();
      if (e.pointerType === 'pen' || e.pointerType === 'mouse')
        down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      // L34 筆上按鍵實機仍無用：Pencil 落筆即啟動，不等 pointerup／click
      // （iOS 可能 pointercancel 且 touchend 不到，up 路徑整排失效）。
      if (e.pointerType === 'pen') act(e);
    };
    const onUp = (e) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down; down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
      act(e);
    };
    const onTouchStart = (e) => {
      const t = [...(e.changedTouches || [])].find((x) => x.touchType === 'stylus');
      if (!t) return;
      if (Date.now() - lastDownAt > 200) seq++; // 無 pointerdown 的純 stylus touch
      touchDown = { x: t.clientX, y: t.clientY, target: e.target };
    };
    const onTouchEnd = (e) => {
      const t = [...(e.changedTouches || [])].find((x) => x.touchType === 'stylus');
      if (!t || !touchDown) return;
      const d = touchDown; touchDown = null;
      if (Math.hypot(t.clientX - d.x, t.clientY - d.y) > 12) return;
      act({ target: d.target, clientX: t.clientX, clientY: t.clientY, pointerType: 'pen' });
    };
    const onClick = (e) => act(e);
    const onCancel = () => { down = null; }; // pointercancel 後 touchend 仍會到，touchDown 留給備援啟動
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('click', onClick);
    // L24：回傳解綁。modal DOM 只建一次、open() 每次重綁，舊 handler
    // 閉包著上一輪 data/tool/width 不解綁會累積重複觸發（上排功能失效）。
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('click', onClick);
    };
  }

  function wrapText(ctx, text, maxW) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
      let line = '';
      for (const ch of para) {
        if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
      }
      out.push(line);
    }
    return out;
  }

  const imgCache = new Map();
  function getImg(src) {
    if (!imgCache.has(src)) {
      const im = new Image();
      im.src = src;
      imgCache.set(src, im);
    }
    return imgCache.get(src);
  }
  function preload(data) {
    if (!data || !data.img) return Promise.resolve();
    const im = getImg(data.img);
    if (im.complete && im.naturalWidth) return Promise.resolve();
    return new Promise((res) => { im.addEventListener('load', res, { once: true }); im.addEventListener('error', res, { once: true }); });
  }

  function drawBackground(ctx, data) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const bg = data.bg || 'blank';
    if (data.img) {
      const im = getImg(data.img);
      if (im.complete && im.naturalWidth) {
        const sc = Math.min(W / im.naturalWidth, H / im.naturalHeight);
        const iw = im.naturalWidth * sc, ih = im.naturalHeight * sc;
        ctx.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih);
      }
    }
    ctx.save();
    if (bg === 'grid' || bg === 'lined' || bg === 'dots') {
      ctx.strokeStyle = '#dfe6ee';
      ctx.fillStyle = '#c5ced8';
      ctx.lineWidth = 1;
      const step = 40;
      if (bg === 'dots') {
        for (let x = step; x < W; x += step) for (let y = step; y < H; y += step) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
      } else {
        for (let y = step; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        if (bg === 'grid') for (let x = step; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      }
    } else if (bg === 'article' && data.bgText) {
      ctx.fillStyle = '#3a3f47';
      // 條文全文放得下：字級自動縮小（30→最低 13px），不再截斷
      let fs = 30, lines = [];
      while (fs >= 13) {
        ctx.font = `${fs}px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif`;
        lines = wrapText(ctx, data.bgText, W - 120);
        if (70 + lines.length * fs * 1.85 <= H - 16) break;
        fs -= 1;
      }
      ctx.font = `${fs}px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif`;
      let y = 40 + fs;
      for (const l of lines) { ctx.fillText(l, 60, y); y += fs * 1.85; }
    }
    ctx.restore();
  }

  function drawStroke(ctx, s) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c;
    ctx.fillStyle = s.c;
    if (s.t === 'hl') { ctx.globalAlpha = 0.35; ctx.lineCap = 'butt'; }
    if (s.t === 'pen' && s.pen === 'marker') { ctx.globalAlpha = 0.5; ctx.lineCap = 'butt'; }
    if (s.t === 'pen' && s.pen === 'pencil') ctx.globalAlpha = 0.65;
    const p = s.p || [];
    if (s.t === 'pen' || s.t === 'hl') {
      if (p.length === 3) {
        ctx.beginPath(); ctx.arc(p[0], p[1], s.w * 0.6, 0, Math.PI * 2); ctx.fill();
      } else if (s.t === 'hl') {
        ctx.lineWidth = s.w;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]);
        for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i], p[i + 1]);
        ctx.stroke();
      } else {
        for (let i = 3; i < p.length; i += 3) {
          const pr = (p[i + 2] || 0.5);
          ctx.lineWidth = s.pen === 'ball' ? s.w * 0.8
            : s.pen === 'marker' ? s.w * 2.4
            : s.pen === 'pencil' ? Math.max(0.5, s.w * 0.55 * (0.6 + pr * 0.7))
            : Math.max(0.6, s.w * (0.25 + pr * 1.5)); // 鋼筆：壓力粗細明顯
          ctx.beginPath();
          ctx.moveTo(p[i - 3], p[i - 2]);
          ctx.lineTo(p[i], p[i + 1]);
          ctx.stroke();
        }
      }
    } else if (s.t === 'line' || s.t === 'arrow') {
      ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[3], p[4]); ctx.stroke();
      if (s.t === 'arrow') {
        const ang = Math.atan2(p[4] - p[1], p[3] - p[0]);
        const len = 14 + s.w * 2.5;
        ctx.beginPath();
        ctx.moveTo(p[3], p[4]);
        ctx.lineTo(p[3] - len * Math.cos(ang - 0.45), p[4] - len * Math.sin(ang - 0.45));
        ctx.lineTo(p[3] - len * Math.cos(ang + 0.45), p[4] - len * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
      }
    } else if (s.t === 'rect') {
      ctx.lineWidth = s.w;
      ctx.strokeRect(Math.min(p[0], p[3]), Math.min(p[1], p[4]), Math.abs(p[3] - p[0]), Math.abs(p[4] - p[1]));
    } else if (s.t === 'ellipse') {
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.ellipse((p[0] + p[3]) / 2, (p[1] + p[4]) / 2, Math.abs(p[3] - p[0]) / 2 || 1, Math.abs(p[4] - p[1]) / 2 || 1, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.t === 'underline' || s.t === 'wavy') {
      ctx.lineWidth = s.w;
      const x0=p[0],x1=p[3],y=(p[1]+p[4])/2;
      ctx.beginPath();
      if(s.t==='underline'){ctx.moveTo(x0,y);ctx.lineTo(x1,y);}
      else{const n=Math.max(4,Math.round(Math.abs(x1-x0)/18));for(let i=0;i<=n*8;i++){const x=x0+(x1-x0)*i/(n*8);const yy=y+Math.sin(i/(n*8)*n*Math.PI*2)*5;i?ctx.lineTo(x,yy):ctx.moveTo(x,yy);}}
      ctx.stroke();
    } else if (s.t === 'bracket') {
      ctx.lineWidth=s.w;const x=p[0],y0=Math.min(p[1],p[4]),y1=Math.max(p[1],p[4]),d=(p[3]>=p[0]?1:-1)*18;
      ctx.beginPath();ctx.moveTo(x+d,y0);ctx.lineTo(x,y0);ctx.lineTo(x,(y0+y1)/2-10);ctx.lineTo(x-d*0.7,(y0+y1)/2);ctx.lineTo(x,(y0+y1)/2+10);ctx.lineTo(x,y1);ctx.lineTo(x+d,y1);ctx.stroke();
    } else if (s.t === 'star' || s.t === 'question') {
      const r=Math.max(18,Math.hypot(p[3]-p[0],p[4]-p[1])||28);
      ctx.font=`bold ${r*1.6}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(s.t==='star'?'★':'？',p[0],p[1]);
    } else if (s.t === 'text') {
      ctx.font = `${s.w}px "PingFang TC","Noto Sans TC",sans-serif`;
      ctx.textBaseline = 'top';
      String(s.s || '').split('\n').forEach((l, i) => ctx.fillText(l, s.x, s.y + i * s.w * 1.3));
    }
    ctx.restore();
  }

  function render(data, canvas) {
    const scale = 2; // 輸出 2400x1600，Retina 不糊
    canvas.width = W * scale; canvas.height = H * scale;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawBackground(ctx, data);
    for (const s of (data.strokes || [])) drawStroke(ctx, s);
  }

  function toPNG(data) {
    const c = document.createElement('canvas');
    render(data, c);
    return c.toDataURL('image/png');
  }

  function strokeHit(s, x, y, r) {
    const p = s.p || [];
    if (s.t === 'text') {
      const lines = String(s.s || '').split('\n');
      const w = Math.max(...lines.map((l) => l.length)) * s.w;
      return x >= s.x - r && x <= s.x + w + r && y >= s.y - r && y <= s.y + lines.length * s.w * 1.3 + r;
    }
    if (s.t === 'star' || s.t === 'question') return Math.hypot(x-p[0],y-p[1])<r+30;
    if (s.t === 'rect' || s.t === 'ellipse') {
      const x0 = Math.min(p[0], p[3]), x1 = Math.max(p[0], p[3]), y0 = Math.min(p[1], p[4]), y1 = Math.max(p[1], p[4]);
      const inside = x >= x0 - r && x <= x1 + r && y >= y0 - r && y <= y1 + r;
      const deep = x > x0 + r && x < x1 - r && y > y0 + r && y < y1 - r;
      return inside && !deep;
    }
    const segDist = (ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
    };
    if (p.length === 3) return Math.hypot(x - p[0], y - p[1]) < r + s.w;
    for (let i = 3; i < p.length; i += 3) {
      if (segDist(p[i - 3], p[i - 2], p[i], p[i + 1]) < r + s.w / 2) return true;
    }
    return false;
  }

  // 局部擦除：pen／hl 筆劃只移除半徑內的點與線段，切成保留的子筆劃；
  // 其他類型（形狀／文字／星號）以 strokeHit 整件判定。
  // x,y,r 為顯示 px；sx,sy 把筆劃座標換成顯示 px（overlay 正規化座標用）。
  function eraseFromStrokes(list, x, y, r, sx, sy) {
    sx = sx || 1; sy = sy || 1;
    let changed = false;
    const out = [];
    const segDist = (ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
    };
    for (const s of list) {
      if ((s.t === 'pen' || s.t === 'hl') && s.p && s.p.length >= 3) {
        const rr = r + (s.w || 2) / 2;
        const pts = [];
        for (let i = 0; i < s.p.length; i += 3) pts.push([s.p[i], s.p[i + 1], s.p[i + 2]]);
        let run = [];
        const flush = () => {
          if (run.length) out.push({ ...s, p: run.flat() });
          run = [];
        };
        for (let i = 0; i < pts.length; i++) {
          const px = pts[i][0] * sx, py = pts[i][1] * sy;
          const inside = Math.hypot(x - px, y - py) < rr;
          if (inside) { changed = true; flush(); continue; }
          if (run.length) {
            const prev = run[run.length - 1];
            if (segDist(prev[0] * sx, prev[1] * sy, px, py) < rr) { changed = true; flush(); }
          }
          run.push(pts[i]);
        }
        flush();
      } else {
        const q = JSON.parse(JSON.stringify(s));
        if (q.p) for (let i = 0; i < q.p.length; i += 3) { q.p[i] *= sx; q.p[i + 1] *= sy; }
        if (q.t === 'text') { q.x *= sx; q.y *= sy; }
        if (strokeHit(q, x, y, r)) changed = true;
        else out.push(s);
      }
    }
    return { list: out, changed };
  }

  let modal = null;

  function buildModal() {
    modal = document.createElement('div');
    modal.className = 'editor-modal';
    modal.id = 'drawModal';
    modal.innerHTML = `
      <div class="editor-shell">
        <div class="editor-top">
          <input type="text" class="text-input editor-title" id="drawTitle" placeholder="手繪圖標題（例：侵權行為要件圖）">
          <div class="editor-top-actions">
            <button class="btn-secondary" id="drawCancel">取消</button>
            <button class="btn-danger" id="drawDelete" style="display:none;">刪除</button>
            <button class="btn-primary" id="drawSave">儲存並插入</button>
          </div>
        </div>
        <div class="editor-toolbar" id="drawToolbar">
          <div class="tb-group" id="drawTools">${TOOLS.map(([id, ic, nm]) => `<button class="tb-btn" data-tool="${id}" title="${nm}">${ic}<span class="tb-lbl">${nm}</span></button>`).join('')}</div>
          <div class="tb-group" id="drawColors"></div>
          <div class="tb-group" id="drawWidths">${widthButtons('data-width', 'tb-btn')}</div>
          <div class="tb-group" id="drawErasers" style="display:none">${eraserButtons('data-eraser-size', 'tb-btn')}</div>
          <div class="tb-group">
            <button class="tb-btn" id="drawUndo" title="復原 (⌘Z)">↶</button>
            <button class="tb-btn" id="drawRedo" title="重做 (⇧⌘Z)">↷</button>
            <button class="tb-btn" id="drawClear" title="清除全部">🗑</button>
          </div>
        </div>
        <div class="editor-stage" id="drawStage">
          <canvas id="drawCanvas" width="${W}" height="${H}"></canvas>
          <textarea id="drawTextInput" class="draw-text-input" placeholder="輸入文字，點畫布其他處完成"></textarea>
        </div>
      </div>`;
    document.body.appendChild(modal);
  }

  /**
   * open({ data, title, bgText, onSave(data, title), onDelete() })
   */
  function open(opts) {
    if (!modal) buildModal();
    const P = global.SixLawsPalette;
    const data = JSON.parse(JSON.stringify(opts.data || { w: W, h: H, bg: 'grid', strokes: [] }));
    if (opts.bgText) { data.bgText = opts.bgText; if (!opts.data || data.bg === 'article' || !data.strokes.length) data.bg = 'article'; }
    const pref0 = loadPenTool(); // L24：與常駐列／overlay 共用偏好，不再每次重置粗筆
    let tool = pref0.tool;
    let penColor = pref0.penColor, hlColor = pref0.hlColor;
    const curColor = () => tool === 'hl' ? hlColor : penColor;
    let width = pref0.width, hlWidth = pref0.hlWidth;
    const curWidth = () => tool === 'hl' ? hlWidth : width;
    let eraserSize = pref0.eraserSize;
    const undoStack = [];
    let redoStack = [];
    let cur = null;
    let activePointerId = null;
    let activePointerType = null;
    let lastPenAt = 0;
    const canvas = modal.querySelector('#drawCanvas');
    const stage = modal.querySelector('#drawStage');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr;
    // 未存草稿暫存：關閉重開可回復（儲存/刪除後清除）
    const draftKey = 'sixlaws-draw-draft:' + (opts.draftKey || opts.title || 'untitled');
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (draft && draft.strokes && draft.strokes.length) {
        if (!data.strokes.length || confirm('有未儲存的手繪草稿，要回復嗎？（取消＝用目前內容）')) {
          data.strokes = draft.strokes; if (draft.bg) data.bg = draft.bg;
          
        }
      }
    } catch (e) { /* 草稿損壞忽略 */ }
    let draftTimer = null;
    const saveDraft = () => {
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        try { localStorage.setItem(draftKey, JSON.stringify({ bg: data.bg, strokes: data.strokes, t: Date.now() })); } catch (e) { /* 空間不足忽略 */ }
      }, 400);
    };
    const clearDraft = () => { clearTimeout(draftTimer); try { localStorage.removeItem(draftKey); } catch (e) {} };
    const textInp = modal.querySelector('#drawTextInput');
    let pendingText = null;

    // L15 勞動版畫布定位：backing store 維持 Retina 解析度，但 CSS 顯示尺寸
    // 一律依 stage 實際可視區等比例計算並置中；旋轉／分割畫面改變時重算。
    let fitRaf = 0, fitPending = false;
    const fitCanvas = () => {
      if (!modal.classList.contains('open')) return;
      // L18：書寫中 iOS 工具列收合觸發 visualViewport resize，畫布 refit 會
      // 在筆下改變尺寸／位置（版面跳）；延到抬筆後再 fit
      if (cur) { fitPending = true; return; }
      const r = stage.getBoundingClientRect();
      const availW = Math.max(0, r.width - 16);
      const availH = Math.max(0, r.height - 16);
      if (!availW || !availH) return;
      const w = Math.max(1, Math.floor(Math.min(availW, availH * W / H)));
      const h = Math.max(1, Math.floor(w * H / W));
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    };
    const scheduleFit = () => {
      cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(fitCanvas);
    };
    let stageObserver = null;
    if (window.ResizeObserver) {
      stageObserver = new ResizeObserver(fitCanvas);
      stageObserver.observe(stage);
    }
    const onViewportResize = () => { fitCanvas(); scheduleFit(); };
    { window.addEventListener('resize', onViewportResize);
      window.addEventListener('orientationchange', onViewportResize);
      if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportResize);
    }

    const renderColors = () => { modal.querySelector('#drawColors').innerHTML = colorDots('data-ink', 'ink-dot', tool); modal.querySelector('#drawWidths').innerHTML = widthButtons('data-width', 'tb-btn', tool); };
    renderColors();
    modal.querySelector('#drawTitle').value = opts.title || '';
    
    
    modal.querySelector('#drawDelete').style.display = opts.onDelete ? '' : 'none';

    const syncUI = () => {
      modal.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
      modal.querySelectorAll('[data-ink]').forEach((b) => b.classList.toggle('active', b.dataset.ink === curColor()));
      modal.querySelectorAll('[data-width]').forEach((b) => b.classList.toggle('active', Number(b.dataset.width) === curWidth()));
      modal.querySelectorAll('[data-eraser-size]').forEach((b) => b.classList.toggle('active', Number(b.dataset.eraserSize) === eraserSize));
      modal.querySelector('#drawErasers').style.display = tool === 'eraser' ? '' : 'none';
      modal.querySelector('#drawWidths').style.display = tool === 'eraser' ? 'none' : '';
    };
    // 底層（背景＋已完成筆劃）快取：畫新筆劃時只疊當前筆，不重畫全部
    const base = document.createElement('canvas');
    base.width = W * dpr; base.height = H * dpr;
    let baseDirty = true;
    const redraw = () => {
      if (baseDirty) {
        const bctx = base.getContext('2d');
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawBackground(bctx, data);
        for (const s of data.strokes) drawStroke(bctx, s);
        baseDirty = false;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      if (cur) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawStroke(ctx, cur); }
    };
    const invalidate = () => { baseDirty = true; saveDraft(); };
    const pushUndo = () => { invalidate(); undoStack.push(JSON.stringify(data.strokes)); if (undoStack.length > 80) undoStack.shift(); redoStack = []; };

    // L22：落筆時量一次 rect 快取（書寫中 fit 延後、捲動鎖定，rect 不變），
    // 不再每個 coalesced 事件 getBoundingClientRect 量版面拖慢跟筆
    let rectCache = null;
    const toLogical = (e) => {
      const r = rectCache || canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
    };

    const commitText = () => {
      if (pendingText && textInp.value.trim()) {
        pushUndo();
        data.strokes.push({ t: 'text', c: penColor, w: 16 + width * 4, x: pendingText[0], y: pendingText[1], s: textInp.value });
      }
      pendingText = null;
      textInp.style.display = 'none';
      textInp.value = '';
      redraw();
    };

    const isPalmTouch = (e) => e.pointerType === 'touch' &&
      (activePointerType === 'pen' || Date.now() - lastPenAt < 700);
    const onDown = (e) => {
      if (e.pointerType === 'touch') return; // 手指只捲動，不畫線
      if (e.pointerType === 'pen') lastPenAt = Date.now();
      if (isPalmTouch(e)) return; // Pencil 使用中／剛抬筆時忽略手掌
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      e.preventDefault();
      activePointerId = e.pointerId;
      activePointerType = e.pointerType || 'mouse';
      if (pendingText) { commitText(); activePointerId = null; activePointerType = null; return; }
      lockInkScroll(true); // L18：落筆期間鎖捲，抬筆解鎖（手指 touch 已在上方 return，不受影響）
      rectCache = canvas.getBoundingClientRect(); // L22 鎖捲後量一次，整筆共用
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件無 active pointer */ }
      const [x, y] = toLogical(e);
      const pr = e.pressure || 0.5;
      if (tool === 'text') {
        pendingText = [x, y];
        const r = canvas.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        textInp.style.left = `${e.clientX - stageRect.left}px`;
        textInp.style.top = `${e.clientY - stageRect.top}px`;
        textInp.style.display = 'block';
        textInp.style.color = penColor;
        textInp.style.fontSize = `${(16 + width * 4) * r.width / W}px`;
        setTimeout(() => textInp.focus(), 10);
        return;
      }
      if (tool === 'eraser') {
        pushUndo();
        cur = { t: 'eraser' };
        // 半徑以 CSS px 定義，換算 logical 座標（畫布顯示寬 vs W）
        const r = eraserSize * W / (rectCache ? rectCache.width : W);
        const res = eraseFromStrokes(data.strokes, x, y, r);
        data.strokes = res.list;
        if (!res.changed) undoStack.pop(); else invalidate();
        redraw();
        return;
      }
      const isPen = PEN_TYPES.includes(tool);
      const t = isPen ? 'pen' : tool;
      const w = t === 'hl' ? hlWidth : width;
      const c = curColor();
      cur = { t, pen: isPen ? tool : undefined, c, w, p: t === 'pen' || t === 'hl' ? [x, y, pr] : [x, y, 0, x, y, 0] };
      redraw();
    };
    const onMove = (e) => {
      if (!cur) return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      if (isPalmTouch(e)) return;
      if (e.pointerType === 'pen') lastPenAt = Date.now();
      e.preventDefault();
      // Safari／合成事件的 getCoalescedEvents() 可能回傳空陣列；不可因此
      // 丟棄整段 pointermove，否則筆跡只剩起點，看起來像完全寫不出來。
      let evs = [];
      try { evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; } catch (err) { evs = []; }
      if (!evs || !evs.length) evs = [e];
      if (cur.t === 'eraser') {
        const [x, y] = toLogical(e);
        const r = eraserSize * W / (rectCache ? rectCache.width : W);
        const res = eraseFromStrokes(data.strokes, x, y, r);
        if (res.changed) { data.strokes = res.list; invalidate(); redraw(); }
        return;
      }
      if (cur.t === 'pen' || cur.t === 'hl') {
        // L22 只增量畫新線段，不整幅重畫當前筆（redraw 會 clear＋疊 base＋重畫整筆）
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const ev of evs) {
          const [x, y] = toLogical(ev);
          const lx = cur.p[cur.p.length - 3], ly = cur.p[cur.p.length - 2];
          if (Math.hypot(x - lx, y - ly) < 1.2) continue;
          const pr = Math.round((ev.pressure || 0.5) * 100) / 100;
          cur.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, pr);
          drawStroke(ctx, { ...cur, p: [lx, ly, pr, x, y, pr] });
        }
        return;
      }
      const [x, y] = toLogical(e);
      cur.p[3] = x; cur.p[4] = y;
      redraw();
    };
    const onUp = (e) => {
      if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
      if (e && e.pointerType === 'pen') lastPenAt = Date.now();
      activePointerId = null;
      activePointerType = null;
      lockInkScroll(false);
      rectCache = null;
      if (!cur) { if (fitPending) { fitPending = false; scheduleFit(); } return; }
      if (cur.t !== 'eraser') {
        pushUndo();
        data.strokes.push(cur);
      }
      cur = null;
      redraw();
      if (fitPending) { fitPending = false; scheduleFit(); } // L18 抬筆後補 fit
    };

    canvas.onpointerdown = onDown;
    canvas.onpointermove = onMove;
    canvas.onpointerup = onUp;
    canvas.onpointercancel = onUp;
    // 全螢幕編輯器沒有手指捲動需求（stage overflow:hidden、editor-open 鎖頁），
    // 用 none 防 Pencil 被當捲動取消落筆；條文 overlay 才用 pan-y 保手指捲動。
    canvas.style.touchAction = 'none';
    guardStylusTouch(canvas); // L18 選擇性攔截：只攔 stylus touch＋gesturestart

    if (modal._unbinds) modal._unbinds.forEach((f) => f()); // L24 解上一輪綁定
    const unbinds = modal._unbinds = [];
    const savePref = () => { if (['fountain', 'hl', 'eraser'].includes(tool)) savePenTool(tool, curColor(), width, eraserSize, { penColor, hlColor, hlWidth }); };
    unbinds.push(bindTap(modal.querySelector('#drawTools'), (e) => {
      const b = e.target.closest('[data-tool]'); if (!b) return;
      commitText(); tool = b.dataset.tool; renderColors(); syncUI(); savePref();
    }));
    unbinds.push(bindTap(modal.querySelector('#drawColors'), (e) => {
      const b = e.target.closest('[data-ink]'); if (!b) return;
      if (tool === 'hl') hlColor = b.dataset.ink; else penColor = b.dataset.ink;
      syncUI(); savePref();
    }));
    unbinds.push(bindTap(modal.querySelector('#drawWidths'), (e) => {
      const b = e.target.closest('[data-width]'); if (!b) return;
      if (tool === 'hl') hlWidth = Number(b.dataset.width); else width = Number(b.dataset.width); syncUI(); savePref();
    }));
    unbinds.push(bindTap(modal.querySelector('#drawErasers'), (e) => {
      const b = e.target.closest('[data-eraser-size]'); if (!b) return;
      eraserSize = Number(b.dataset.eraserSize); syncUI(); savePref();
    }));
    const undo = () => { if (!undoStack.length) return; redoStack.push(JSON.stringify(data.strokes)); data.strokes = JSON.parse(undoStack.pop()); invalidate(); redraw(); };
    const redo = () => { if (!redoStack.length) return; undoStack.push(JSON.stringify(data.strokes)); data.strokes = JSON.parse(redoStack.pop()); invalidate(); redraw(); };
    unbinds.push(bindTap(modal.querySelector('#drawUndo'), undo));
    unbinds.push(bindTap(modal.querySelector('#drawRedo'), redo));
    unbinds.push(bindTap(modal.querySelector('#drawClear'), () => { if (!data.strokes.length) return; if (!confirm('確定清除整張圖？')) return; pushUndo(); data.strokes = []; redraw(); }));

    const keyHandler = (e) => {
      if (document.activeElement === textInp || document.activeElement === modal.querySelector('#drawTitle')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    document.addEventListener('keydown', keyHandler);

    const close = () => {
      lockInkScroll(false); // 安全解鎖，避免異常關閉後閱讀區被鎖死
      modal.classList.remove('open');
      document.removeEventListener('keydown', keyHandler);
      document.documentElement.classList.remove('editor-open');
      { cancelAnimationFrame(fitRaf);
        if (stageObserver) stageObserver.disconnect();
        window.removeEventListener('resize', onViewportResize);
        window.removeEventListener('orientationchange', onViewportResize);
        if (window.visualViewport) window.visualViewport.removeEventListener('resize', onViewportResize);
      }
    };
    unbinds.push(bindTap(modal.querySelector('#drawCancel'), () => { saveDraft(); close(); })); // 草稿暫存，下次開啟回復
    unbinds.push(bindTap(modal.querySelector('#drawSave'), () => {
      commitText();
      clearDraft();
      close();
      opts.onSave && opts.onSave({ w: W, h: H, bg: data.bg, bgText: data.bgText || '', img: data.img || undefined, strokes: data.strokes }, modal.querySelector('#drawTitle').value.trim());
    }));
    unbinds.push(bindTap(modal.querySelector('#drawDelete'), () => {
      if (!confirm('確定刪除這張手繪圖？')) return;
      clearDraft();
      close();
      opts.onDelete && opts.onDelete();
    }));

    syncUI();
    redraw();
    preload(data).then(() => { baseDirty = true; redraw(); });
    modal.classList.add('open');
    document.documentElement.classList.add('editor-open');
    fitCanvas();
    scheduleFit();
  }


  // ===== 條文透明手寫層：直接在條文原文上圈劃／寫旁註 =====
  // 筆劃座標正規化（x:0-1 寬、y:0-1 高），版面改變仍大致對位。
  function inkStrokeScaled(ctx, s, w, h) {
    const q = JSON.parse(JSON.stringify(s));
    if (q.p) for (let i = 0; i < q.p.length; i += 3) { q.p[i] *= w; q.p[i + 1] *= h; }
    if (q.t === 'text') { q.x *= w; q.y *= h; }
    q.w = (s.w || 3) * Math.max(0.7, w / 700);
    if (s.t === 'hl') q.w = (s.w || 16) * Math.max(0.7, w / 700);
    drawStroke(ctx, q);
  }
  function renderOverlay(canvas, strokes) {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // L18：尺寸未變不重設 backing store（重設會清空畫面，書寫中每幀閃爍像版面跳）
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const s of (strokes || [])) inkStrokeScaled(ctx, s, w, h);
  }
  function inkToPNG(strokes) {
    const c = document.createElement('canvas'); c.width = 1400; c.height = 900;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1400, 900);
    for (const s of (strokes || [])) inkStrokeScaled(ctx, s, 1400, 900);
    return c.toDataURL('image/png');
  }
  function mountOverlay(body, opts) {
    const strokes = JSON.parse(JSON.stringify(opts.strokes || []));
    const pref0 = loadPenTool(); // L24：沿用偏好（舊版固定 width=3 且不在檔位內，無 active 標示）
    let tool = pref0.tool, penColor = pref0.penColor, hlColor = pref0.hlColor, width = pref0.width, hlWidth = pref0.hlWidth, eraserSize = pref0.eraserSize, cur = null;
    const curWidth = () => tool === 'hl' ? hlWidth : width;
    const curColor = () => tool === 'hl' ? hlColor : penColor;
    let activeId = null, activeType = null, lastPenAt = 0;
    const undoStack = []; let redoStack = [];
    body.classList.add('ink-editing');
    // L18：ink-open 供 app.js resize 錨點還原避讓，CSS 亦據此隱藏常駐 penink-bar
    // （overlay 編輯期只留 ink-toolbar 一條工具列，不重複）；ink-lock 只在落筆期。
    const rootEl = document.documentElement;
    rootEl.dataset.inkOpen = String((Number(rootEl.dataset.inkOpen) || 0) + 1);
    rootEl.classList.add('ink-open');
    const bar = document.createElement('div');
    bar.className = 'ink-toolbar';
    // L21：完成／復原／重做／筆擦放最前並加文字標籤，不被工具列橫向捲動擠出畫面
    bar.innerHTML =
      '<button class="tb-btn ink-done" data-iact="done">完成</button>'
      + '<button class="tb-btn" data-iact="undo" title="復原上一筆">↶<span class="tb-lbl">復原</span></button>'
      + '<button class="tb-btn" data-iact="redo" title="重做">↷<span class="tb-lbl">重做</span></button>'
      + '<button class="tb-btn" data-itool="eraser" title="筆擦：局部擦除，可選大小">🧽<span class="tb-lbl">筆擦</span></button>'
      + '<span class="ink-sep"></span>'
      + TOOLS.filter(([id]) => id !== 'text' && id !== 'eraser').map(([id, ic, nm]) =>
        `<button class="tb-btn" data-itool="${id}" title="${nm}">${ic}<span class="tb-lbl">${nm}</span></button>`).join('')
      + '<span class="ink-sep"></span>'
      + '<span class="ink-colors" style="display:contents">' + colorDots('data-icolor', 'ink-dot', tool) + '</span>'
      + '<span class="ink-sep"></span>'
      + '<span class="ink-widths" style="display:contents">' + widthButtons('data-iwidth', 'tb-btn', tool) + '</span>'
      + '<span class="ink-erasers" style="display:none">' + eraserButtons('data-ieraser', 'tb-btn') + '</span>'
      + '<span class="ink-sep"></span>'
      + '<button class="tb-btn" data-iact="clear" title="清除全部">🗑</button>';
    // L18：工具列掛 body＋CSS fixed 底部浮動，不插入版面流推擠條文
    // （article-card 有 content-visibility，fixed 掛卡內會以卡片為基準跑位）
    document.body.appendChild(bar);
    const canvas = document.createElement('canvas');
    canvas.className = 'ink-canvas ink-canvas-edit';
    body.appendChild(canvas);
    const sync = () => {
      bar.querySelectorAll('[data-itool]').forEach((b) => b.classList.toggle('active', b.dataset.itool === tool));
      bar.querySelectorAll('[data-icolor]').forEach((b) => b.classList.toggle('active', b.dataset.icolor === curColor()));
      bar.querySelectorAll('[data-iwidth]').forEach((b) => b.classList.toggle('active', Number(b.dataset.iwidth) === curWidth()));
      bar.querySelectorAll('[data-ieraser]').forEach((b) => b.classList.toggle('active', Number(b.dataset.ieraser) === eraserSize));
      const eg = bar.querySelector('.ink-erasers'); if (eg) eg.style.display = tool === 'eraser' ? 'contents' : 'none';
      bar.querySelectorAll('[data-iwidth]').forEach((b) => { b.style.display = tool === 'eraser' ? 'none' : ''; });
    };
    const redraw = () => {
      renderOverlay(canvas, strokes);
      if (cur) {
        const r = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        inkStrokeScaled(ctx, cur, r.width, r.height);
      }
    };
    const emit = () => opts.onChange && opts.onChange(JSON.parse(JSON.stringify(strokes)));
    const pushUndo = () => { undoStack.push(JSON.stringify(strokes)); if (undoStack.length > 80) undoStack.shift(); redoStack = []; };
    bindTap(bar, (e) => {
      const saveP = () => savePenTool(tool, curColor(), width, eraserSize, { penColor, hlColor, hlWidth });
      const tb = e.target.closest('[data-itool]'); if (tb) { tool = tb.dataset.itool; bar.querySelector('.ink-colors').innerHTML = colorDots('data-icolor', 'ink-dot', tool); bar.querySelector('.ink-widths').innerHTML = widthButtons('data-iwidth', 'tb-btn', tool); sync(); saveP(); return; }
      const eb = e.target.closest('[data-ieraser]'); if (eb) { eraserSize = Number(eb.dataset.ieraser); tool = 'eraser'; sync(); saveP(); return; }
      const cb = e.target.closest('[data-icolor]'); if (cb) { if (tool === 'hl') hlColor = cb.dataset.icolor; else penColor = cb.dataset.icolor; sync(); saveP(); return; }
      const wb = e.target.closest('[data-iwidth]'); if (wb) { if (tool === 'hl') hlWidth = Number(wb.dataset.iwidth); else width = Number(wb.dataset.iwidth); sync(); saveP(); return; }
      const ab = e.target.closest('[data-iact]'); if (!ab) return;
      const a = ab.dataset.iact;
      if (a === 'undo' && undoStack.length) { redoStack.push(JSON.stringify(strokes)); strokes.splice(0, strokes.length, ...JSON.parse(undoStack.pop())); redraw(); emit(); }
      else if (a === 'redo' && redoStack.length) { undoStack.push(JSON.stringify(strokes)); strokes.splice(0, strokes.length, ...JSON.parse(redoStack.pop())); redraw(); emit(); }
      else if (a === 'clear' && strokes.length && confirm('清除本條全部手寫？')) { pushUndo(); strokes.length = 0; redraw(); emit(); }
      else if (a === 'done') { emit(); opts.onClose && opts.onClose(); }
    });
    // L21 筆不飄：落筆時快取畫布矩形（捲動已鎖定），書寫中不逐事件量測版面；
    // 移動時只增量畫新線段，不整幅 clear 重畫全部筆劃，墨跡跟得上筆尖。
    let rectCache = null;
    const pos = (e) => { const r = rectCache || canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
    const drawSeg = (x0, y0, x1, y1, pr) => {
      const r = rectCache || canvas.getBoundingClientRect();
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const seg = { ...cur, p: [x0, y0, pr, x1, y1, pr] };
      inkStrokeScaled(ctx, seg, r.width, r.height);
    };
    const palm = (e) => e.pointerType === 'touch' && (activeType === 'pen' || Date.now() - lastPenAt < 700);
    canvas.onpointerdown = (e) => {
      if (e.pointerType === 'touch') return; // 手指只捲動，不畫線
      if (e.pointerType === 'pen') lastPenAt = Date.now();
      if (palm(e) || (activeId !== null && e.pointerId !== activeId)) return;
      e.preventDefault(); activeId = e.pointerId; activeType = e.pointerType || 'mouse'; lockInkScroll(true); rectCache = canvas.getBoundingClientRect();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      const [x, y, r] = pos(e); const pr = e.pressure || 0.5;
      if (tool === 'eraser') {
        pushUndo(); cur = { t: 'eraser' };
        const res = eraseFromStrokes(strokes, x * r.width, y * r.height, eraserSize, r.width, r.height);
        strokes.splice(0, strokes.length, ...res.list);
        if (!res.changed) undoStack.pop();
        redraw(); return;
      }
      const isPen = PEN_TYPES.includes(tool);
      const t = isPen ? 'pen' : tool;
      const w = t === 'hl' ? hlWidth : width;
      const c = curColor();
      cur = { t, pen: isPen ? tool : undefined, c, w, p: t === 'pen' || t === 'hl' ? [x, y, pr] : [x, y, 0, x, y, 0] };
      redraw();
    };
    canvas.onpointermove = (e) => {
      if (!cur || (activeId !== null && e.pointerId !== activeId) || palm(e)) return;
      if (e.pointerType === 'pen') lastPenAt = Date.now();
      e.preventDefault();
      let evs = []; try { evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; } catch (_) {}
      if (!evs || !evs.length) evs = [e];
      if (cur.t === 'eraser') {
        const [x, y, r] = pos(e);
        const res = eraseFromStrokes(strokes, x * r.width, y * r.height, eraserSize, r.width, r.height);
        if (res.changed) { strokes.splice(0, strokes.length, ...res.list); redraw(); }
        return;
      }
      if (cur.t === 'pen' || cur.t === 'hl') {
        for (const ev of evs) {
          const [x, y] = pos(ev);
          const lx = cur.p[cur.p.length - 3], ly = cur.p[cur.p.length - 2];
          const r = rectCache || canvas.getBoundingClientRect();
          if (Math.hypot((x - lx) * r.width, (y - ly) * r.height) < 0.8) continue;
          const pr = Math.round((ev.pressure || 0.5) * 100) / 100;
          cur.p.push(Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000, pr);
          drawSeg(lx, ly, x, y, pr);
        }
        return;
      }
      const [x, y] = pos(e); cur.p[3] = x; cur.p[4] = y;
      redraw();
    };
    const up = (e) => {
      if (e && activeId !== null && e.pointerId !== activeId) return;
      if (e && e.pointerType === 'pen') lastPenAt = Date.now();
      activeId = null; activeType = null; lockInkScroll(false); rectCache = null;
      if (!cur) return;
      if (cur.t !== 'eraser') { pushUndo(); strokes.push(cur); }
      cur = null; redraw(); emit();
    };
    canvas.onpointerup = up; canvas.onpointercancel = up;
    canvas.style.touchAction = 'pan-y'; // 手指捲動，Pencil 寫字（不可改 none，否則手指捲不動條文）
    guardStylusTouch(canvas); // 只攔 stylus touch＋gesturestart，手指 touch 不攔截
    const ro = window.ResizeObserver ? new ResizeObserver(() => redraw()) : null;
    if (ro) ro.observe(body);
    sync(); requestAnimationFrame(redraw);
    return {
      getStrokes: () => JSON.parse(JSON.stringify(strokes)),
      destroy() {
        if (ro) ro.disconnect(); bar.remove(); canvas.remove(); body.classList.remove('ink-editing');
        lockInkScroll(false);
        const n = (Number(rootEl.dataset.inkOpen) || 1) - 1;
        if (n <= 0) { delete rootEl.dataset.inkOpen; rootEl.classList.remove('ink-open'); }
        else rootEl.dataset.inkOpen = String(n);
      }
    };
  }


  // ===== 全域 Pencil 直接手寫：所有顯示文字皆可寫，手指只捲動 =====
  // 只有 pointerType==='pen' 會落筆；touch 完全不攔截，維持原生上下捲動。
  // 筆跡錨定在條文／判解條目／面板區塊上（x 正規化、y 為距區塊頂 px），
  // 存 localStorage，重開／重繪後由掃描重新掛回同一區塊。
  const PENINK_KEY = 'sixlaws_penink_v1';
  const PENTOOL_KEY = 'sixlaws_pentool_v1';
  // L28 舊色遷移：粉紅→螢光桃紅、淺綠→螢光青綠、黃→螢光黃（馬克筆盤）；
  // 綠→深綠、黃／粉紅系→土黃、淺綠系→深綠（鋼筆盤），各自記住選色。
  // L29 舊色遷移：黑灰→正黑、綠青藍系→正藍、暖色系→正紅；螢光舊色遷五色最近者
  const migratePen = (c) => INKS.includes(c) ? c
    : ['#1f2328', '#000', '#333333', '#666666', '#999999'].includes(c) ? '#000000'
    : ['#2e7d32', '#7be495', '#00d99a', '#1e4fd8', '#6ec6ff', '#2374ab'].includes(c) ? '#0000ff' : '#ff0000';
  const migrateHl = (c) => HL_INKS.includes(c) ? c
    : c === '#ff8fb2' ? '#ff2ea6' : ['#7be495', '#2e7d32'].includes(c) ? '#00d99a'
    : ['#ffba76', '#e65100', '#f0b84a'].includes(c) ? '#ff7a00'
    : ['#c9a7ff', '#7e57c2'].includes(c) ? '#a100ff' : '#ffd400';
  function loadPenTool() {
    const dflt = { tool: 'fountain', color: '#000000', penColor: '#000000', hlColor: HL_INKS[0], width: DEFAULT_PEN_WIDTH, hlWidth: DEFAULT_HL_WIDTH, eraserSize: DEFAULT_ERASER_SIZE };
    try {
      const raw = JSON.parse(localStorage.getItem(PENTOOL_KEY) || '{}');
      const t = Object.assign({}, dflt, raw);
      if (['ball','marker','pencil'].includes(t.tool)) t.tool = 'fountain';
      if (!raw.wv && raw.width === 3) t.width = DEFAULT_PEN_WIDTH;
      t.width = PEN_WIDTHS.reduce((a, b) => Math.abs(b - t.width) < Math.abs(a - t.width) ? b : a, PEN_WIDTHS[0]);
      t.hlWidth = HL_WIDTHS.reduce((a, b) => Math.abs(b - (t.hlWidth || DEFAULT_HL_WIDTH)) < Math.abs(a - (t.hlWidth || DEFAULT_HL_WIDTH)) ? b : a, HL_WIDTHS[0]);
      t.eraserSize = ERASER_SIZES.reduce((a, b) => Math.abs(b - t.eraserSize) < Math.abs(a - t.eraserSize) ? b : a, ERASER_SIZES[0]);
      t.penColor = migratePen(raw.penColor || (raw.color && !HL_INKS.includes(raw.color) && raw.color !== '#ff8fb2' && raw.color !== '#7be495' ? raw.color : '#000000'));
      t.hlColor = migrateHl(raw.hlColor || (raw.color && (HL_INKS.includes(raw.color) || ['#ff8fb2','#7be495','#ffd400'].includes(raw.color)) ? raw.color : HL_INKS[0]));
      if (raw.color && !raw.penColor && !raw.hlColor) { // 舊單色偏好：兩盤各遷最近色
        t.penColor = migratePen(raw.color); t.hlColor = migrateHl(raw.color);
      }
      t.color = t.tool === 'hl' ? t.hlColor : t.penColor;
      return t;
    } catch (_) { return dflt; }
  }
  function savePenTool(tool, color, width, eraserSize, colors) {
    try {
      const prev = loadPenTool();
      if (eraserSize == null) eraserSize = prev.eraserSize;
      const penColor = colors && colors.penColor ? migratePen(colors.penColor)
        : (tool !== 'hl' && color ? migratePen(color) : prev.penColor);
      const hlColor = colors && colors.hlColor ? migrateHl(colors.hlColor)
        : (tool === 'hl' && color ? migrateHl(color) : prev.hlColor);
      const hlWidth = colors && colors.hlWidth ? HL_WIDTHS.reduce((a, b) => Math.abs(b - colors.hlWidth) < Math.abs(a - colors.hlWidth) ? b : a, HL_WIDTHS[0]) : prev.hlWidth;
      localStorage.setItem(PENTOOL_KEY, JSON.stringify({ tool, color: tool === 'hl' ? hlColor : penColor, penColor, hlColor, width, hlWidth, eraserSize, wv: 2 }));
    } catch (_) {}
  }
  function loadPenInk() {
    try { return JSON.parse(localStorage.getItem(PENINK_KEY) || '{}') || {}; } catch (_) { return {}; }
  }
  function savePenInk(store) {
    try { localStorage.setItem(PENINK_KEY, JSON.stringify(store)); } catch (_) {}
  }
  function penHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function penSig(el) {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    return el.tagName.toLowerCase() + '.' + (typeof el.className === 'string' ? el.className.split(/\s+/).filter((c) => c && c !== 'penink-anchor' && c !== 'has-ink' && c !== 'ink-editing').slice(0, 3).join('.') : '') + ':' + penHash(txt);
  }
  function penKeyForAnchor(el) {
    if (el.classList && el.classList.contains('article-body') && el.dataset.artKey) return 'art:' + el.dataset.artKey;
    const card = el.closest ? el.closest('.article-card[data-art-key]') : null;
    if (card) return 'card:' + card.dataset.artKey + ':' + penSig(el);
    const zone = el.closest ? el.closest('#drawerBody,#sidebarBody,#readingContainer') : null;
    return (zone ? zone.id : 'page') + ':' + penSig(el);
  }
  function penAnchorFor(target) {
    if (!target || target.nodeType !== 1) return null;
    const body = target.closest('.article-body[data-art-key]');
    if (body) return body;
    const block = target.closest('section,article,li,blockquote,td,.chip-panel,[class*="panel"],[class*="item"],[class*="card"],[class*="entry"]');
    if (block && block.closest('#readingContainer,#drawerBody,#sidebarBody')) return block;
    const para = target.closest('p,div');
    if (para && para.closest('#readingContainer,#drawerBody,#sidebarBody,main')) return para;
    return null;
  }
  function penRenderInto(anchor, strokes) {
    let cv = anchor.querySelector(':scope > canvas.penink-canvas');
    if (!strokes || !strokes.length) { if (cv) cv.remove(); return; }
    anchor.classList.add('penink-anchor');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.className = 'penink-canvas';
      anchor.appendChild(cv);
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
          if (!cv.isConnected) { ro.disconnect(); return; }
          const st = loadPenInk()[cv.dataset.peninkKey];
          penDrawCanvas(cv, st ? st.s : []);
        });
        ro.observe(anchor);
      }
    }
    cv.dataset.peninkKey = penKeyForAnchor(anchor);
    penDrawCanvas(cv, strokes);
  }
  function penDrawCanvas(cv, strokes) {
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const s of (strokes || [])) {
      const q = JSON.parse(JSON.stringify(s));
      if (q.p) for (let i = 0; i < q.p.length; i += 3) q.p[i] *= w; // x 正規化、y 為 px
      q.w = (s.w || 3) * Math.max(0.7, w / 700);
      if (s.t === 'hl') q.w = (s.w || 16) * Math.max(0.7, w / 700);
      drawStroke(ctx, q);
    }
  }
  let penScanTimer = null;
  function penScan() {
    const store = loadPenInk();
    if (!Object.keys(store).length) return;
    const cands = document.querySelectorAll(
      '.article-body[data-art-key], #readingContainer section, #readingContainer li, ' +
      '#drawerBody section, #drawerBody li, #drawerBody [class*="item"], ' +
      '#sidebarBody li, #sidebarBody [class*="item"]');
    cands.forEach((el) => {
      const key = penKeyForAnchor(el);
      if (store[key] && !el.querySelector(':scope > canvas.penink-canvas')) penRenderInto(el, store[key].s);
    });
  }
  function penScanSoon() {
    clearTimeout(penScanTimer);
    penScanTimer = setTimeout(penScan, 600);
  }
  function initPenInk() {
    if (window.__penInkInit) return;
    window.__penInkInit = true;
    // iOS：Pencil 另發 touch 事件（touchType==='stylus'）；只攔截筆，手指照常捲動
    const stylusGuard = (e) => {
      if (isInteractiveTarget(e.target)) return; // L23 按鈕上的筆點按不攔，click 要能產生
      for (const t of e.changedTouches || []) {
        if (t.touchType === 'stylus') { e.preventDefault(); return; }
      }
    };
    document.addEventListener('touchstart', stylusGuard, { passive: false, capture: true });
    document.addEventListener('touchmove', stylusGuard, { passive: false, capture: true });
    // 備援：若 Safari 未發 pointerType=pen，改用 stylus touch 落筆（pointer 已落筆時不重複）
    document.addEventListener('touchstart', (e) => {
      const t = [...(e.changedTouches||[])].find((x)=>x.touchType==='stylus');
      if (!t || window.__penCur || isInteractiveTarget(e.target)) return;
      const el = document.elementFromPoint(t.clientX, t.clientY);
      if (el) document.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'pen',pointerId:99001,clientX:t.clientX,clientY:t.clientY,pressure:t.force||0.5,bubbles:true,cancelable:true}));
    }, { passive:false, capture:true });

    // 常駐小工具列：直接手寫時改顏色／橡皮擦／鋼筆・螢光筆
    const penBar = document.createElement('div');
    penBar.className = 'penink-bar';
    penBar.setAttribute('aria-label', '手寫工具');
    penBar.innerHTML =
      '<button type="button" data-ptool="fountain" title="鋼筆" aria-label="鋼筆">🖋</button>' +
      '<button type="button" data-ptool="hl" title="螢光筆" aria-label="螢光筆">🖍</button>' +
       '<button type="button" data-ptool="eraser" title="橡皮擦" aria-label="橡皮擦">🧽</button>' +
      '<button type="button" data-pswap title="筆／筆擦互換（或條文上快速雙點）" aria-label="筆與筆擦互換">⇄</button>' +
      '<span class="penink-sep"></span>' +
      '<span class="penink-colors" style="display:contents"></span>' +
      '<span class="penink-sep"></span>' +
      '<span class="penink-widths" style="display:contents"></span>' + // L29 寬度檔位依工具換：鋼筆三檔／螢光兩檔
      '<span class="penink-erasers" style="display:none">' + eraserButtons('data-peraser', 'penink-width') + '</span>' +
      '<button type="button" data-pcollapse title="收起工具列" aria-label="收起工具列">▾</button>';
    try { if (localStorage.getItem('sixlaws.penBarCollapsed') !== '0') penBar.classList.add('collapsed'); } catch(_){ penBar.classList.add('collapsed'); } // L35 預設收小不蓋條文
    document.body.appendChild(penBar);
    const syncPenBar = () => {
      const pref = loadPenTool();
      penBar.querySelector('.penink-colors').innerHTML = colorDots('data-pcolor', 'penink-dot', pref.tool);
      penBar.querySelector('.penink-widths').innerHTML = widthButtons('data-pwidth', 'penink-width', pref.tool);
      penBar.querySelectorAll('[data-ptool]').forEach((b) => b.classList.toggle('active', b.dataset.ptool === pref.tool));
      penBar.querySelectorAll('[data-pcolor]').forEach((b) => b.classList.toggle('active', b.dataset.pcolor === (pref.tool === 'hl' ? pref.hlColor : pref.penColor) && pref.tool !== 'eraser'));
      penBar.querySelectorAll('[data-pwidth]').forEach((b) => b.classList.toggle('active', Number(b.dataset.pwidth) === (pref.tool === 'hl' ? pref.hlWidth : pref.width)));
      penBar.querySelectorAll('[data-peraser]').forEach((b) => b.classList.toggle('active', Number(b.dataset.peraser) === pref.eraserSize));
      const eg = penBar.querySelector('.penink-erasers'); if (eg) eg.style.display = pref.tool === 'eraser' ? 'contents' : 'none';
      penBar.querySelectorAll('[data-pwidth]').forEach((b) => { b.style.display = pref.tool === 'eraser' ? 'none' : ''; });
    };
    const penStatus = document.createElement('span');
    penStatus.className = 'penink-status'; penStatus.setAttribute('aria-live', 'polite');
    penBar.appendChild(penStatus);
    let penStatusTimer = null;
    const showPenStatus = (txt) => {
      penStatus.textContent = txt; penStatus.classList.add('show');
      clearTimeout(penStatusTimer);
      penStatusTimer = setTimeout(() => penStatus.classList.remove('show'), 1400);
    };
    bindTap(penBar, (e) => {
      const pref = loadPenTool();
      const collapse = e.target.closest('[data-pcollapse]');
      if (collapse) {
        const collapsed = penBar.classList.toggle('collapsed');
        collapse.textContent = collapsed ? '✒️' : '▾';
        collapse.title = collapsed ? '展開手寫工具' : '收起工具列'; try { localStorage.setItem('sixlaws.penBarCollapsed', collapsed ? '1' : '0'); } catch(_){}
        return;
      }
      const swapBtn = e.target.closest('[data-pswap]');
      if (swapBtn) {
        if (pref.tool === 'eraser') { let nx = localStorage.getItem('sixlaws.penPrevTool') || 'fountain'; if (!['fountain','hl'].includes(nx)) nx='fountain'; pref.tool = nx; }
        else { try { localStorage.setItem('sixlaws.penPrevTool', pref.tool); } catch(_){} pref.tool = 'eraser'; }
        savePenTool(pref.tool, pref.tool === 'hl' ? pref.hlColor : pref.penColor, pref.width, pref.eraserSize, pref); syncPenBar();
        showPenStatus(pref.tool === 'eraser' ? '互換：筆擦' : pref.tool === 'hl' ? '互換：螢光筆' : '互換：鋼筆'); return;
      }
      const toolBtn = e.target.closest('[data-ptool]');
      if (toolBtn) {
        pref.tool = toolBtn.dataset.ptool; // 色盤跟著工具換，各自記住選色
        savePenTool(pref.tool, pref.tool === 'hl' ? pref.hlColor : pref.penColor, pref.width, pref.eraserSize, pref); syncPenBar(); return;
      }
      const colorBtn = e.target.closest('[data-pcolor]');
      if (colorBtn) {
        if (pref.tool === 'hl') pref.hlColor = colorBtn.dataset.pcolor;
        else { pref.penColor = colorBtn.dataset.pcolor; if (pref.tool === 'eraser') pref.tool = 'fountain'; }
        savePenTool(pref.tool, colorBtn.dataset.pcolor, pref.width, pref.eraserSize, pref); syncPenBar(); return;
      }
      const eraserBtn = e.target.closest('[data-peraser]');
      if (eraserBtn) {
        pref.eraserSize = Number(eraserBtn.dataset.peraser);
        pref.tool = 'eraser';
        savePenTool(pref.tool, pref.tool === 'hl' ? pref.hlColor : pref.penColor, pref.width, pref.eraserSize, pref); syncPenBar(); return;
      }
      const widthBtn = e.target.closest('[data-pwidth]');
      if (widthBtn) {
        if (pref.tool === 'hl') pref.hlWidth = Number(widthBtn.dataset.pwidth);
        else { pref.width = Number(widthBtn.dataset.pwidth); if (pref.tool === 'eraser') pref.tool = 'fountain'; } // 選粗細即切回筆，立即試寫
        savePenTool(pref.tool, pref.tool === 'hl' ? pref.hlColor : pref.penColor, pref.width, pref.eraserSize, pref); syncPenBar();
      }
    });
    syncPenBar();

    let cur = null; // {anchor,key,ox,oy,cw,stroke,erase,ctx,store}
    // L22 筆往上飄根因：live 筆跡曾畫在 position:fixed 全螢幕 canvas 上，
    // 以 client 座標落墨；fixed canvas 定位在 layout viewport，iOS Safari
    // 網址列收合／visualViewport offsetTop 使其相對 visual viewport 上移，
    // 墨跡整體比筆尖高（且 CSS 100vh 與 backing innerHeight 不一致再拉伸）。
    // 改：live 筆跡直接增量畫在 anchor 的 penink-canvas（absolute inset:0，
    // 與存檔重繪同一座標系），不經任何 viewport 換算，落點即存檔位置。
    // 同時不再每個 pointermove 全螢幕 clear＋整筆重畫（長筆劃 O(n²) 跟不上）。
    const liveCtx = () => {
      const rec = loadPenInk()[cur.key];
      penRenderInto(cur.anchor, rec ? rec.s : []); // 建 canvas 並依現尺寸定 backing
      let cv = cur.anchor.querySelector(':scope > canvas.penink-canvas');
      if (!cv) { // 無既有筆跡時 penRenderInto 不建 canvas，手動建
        cur.anchor.classList.add('penink-anchor');
        cv = document.createElement('canvas');
        cv.className = 'penink-canvas';
        cur.anchor.appendChild(cv);
        cv.dataset.peninkKey = cur.key;
        penDrawCanvas(cv, []);
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return ctx;
    };
    // 儲存座標（x 正規化於 anchor padding-box 寬、y 為距 padding-box 頂 px）
    // 直接畫在 anchor canvas 上，線寬縮放與 penDrawCanvas 一致
    const drawLiveSeg = (x0, y0, x1, y1, pr) => {
      const seg = { ...cur.stroke, p: [x0 * cur.cw, y0, pr, x1 * cur.cw, y1, pr] };
      seg.w = (cur.stroke.w || 3) * Math.max(0.7, cur.cw / 700);
      drawStroke(cur.ctx, seg);
    };
    const drawLiveShape = () => { // 形狀工具：重繪既有筆跡＋當前形狀（點數少）
      const rec = loadPenInk()[cur.key];
      penDrawCanvas(cur.anchor.querySelector(':scope > canvas.penink-canvas'), rec ? rec.s : []);
      const q = JSON.parse(JSON.stringify(cur.stroke));
      if (q.p) for (let i = 0; i < q.p.length; i += 3) q.p[i] *= cur.cw;
      q.w = (cur.stroke.w || 3) * Math.max(0.7, cur.cw / 700);
      drawStroke(cur.ctx, q);
    };
    const eraseAt = (x, y) => {
      const store = cur.store || (cur.store = loadPenInk());
      const rec = store[cur.key];
      if (!rec) return;
      const before = rec.s.length;
      const res = eraseFromStrokes(rec.s, x, y, cur.eraserSize || DEFAULT_ERASER_SIZE, cur.cw, 1);
      rec.s = res.list;
      if (res.changed) {
        if (rec.s.length) store[cur.key] = rec; else delete store[cur.key];
        savePenInk(store);
        penRenderInto(cur.anchor, rec.s);
      }
    };
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'pen' || cur) return; // 手指／滑鼠不落筆：手指捲動、滑鼠選字
      let t = e.target;
      if (!t || t.nodeType !== 1 || t === document || t === document.body) t = document.elementFromPoint(e.clientX, e.clientY);
      if (!t || t.nodeType !== 1) return;
      if (t.closest('button,a,input,select,textarea,[contenteditable="true"],.ink-toolbar,.penink-bar,.ink-canvas-edit,#drawCanvas,.modal,header,nav,.sidebar-tabs')) return;
      const anchor = penAnchorFor(t);
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();
      lockInkScroll(true); // L18：pen 落筆期間鎖閱讀區捲動；L22 先鎖再量 rect，鎖捲造成的版面變化不進座標
      const rect = anchor.getBoundingClientRect();
      // L22：座標以 padding-box 為原點（penink-canvas inset:0 所在座標系），
      // 不再以 border-box 計，存檔墨跡與 live 墨跡同位（舊法偏 border 寬）
      const ox = rect.left + (anchor.clientLeft || 0), oy = rect.top + (anchor.clientTop || 0);
      const cw = anchor.clientWidth || rect.width;
      const pref = loadPenTool();
      const erase = pref.tool === 'eraser' || e.button === 5 || (e.buttons & 32);
      const isPen = PEN_TYPES.includes(pref.tool);
      const tt = erase ? 'eraser' : (isPen ? 'pen' : pref.tool);
      const w = tt === 'hl' ? pref.hlWidth : pref.width;
      const c = tt === 'hl' ? pref.hlColor : pref.penColor;
      const x = (e.clientX - ox) / cw, y = e.clientY - oy;
      cur = {
        anchor, key: penKeyForAnchor(anchor), ox, oy, cw, erase, eraserSize: pref.eraserSize, id: e.pointerId,
        downAt: Date.now(), downX: e.clientX, downY: e.clientY, tool: pref.tool,
        stroke: { t: tt, pen: isPen ? pref.tool : undefined, c, w, p: [x, y, e.pressure || 0.5] }
      };
      window.__penCur = cur;
      if (erase) eraseAt(x * cw, y);
      else {
        cur.ctx = liveCtx();
        if (['pen', 'hl'].includes(tt)) drawLiveSeg(x, y, x, y, e.pressure || 0.5);
        else drawLiveShape();
      }
    }, { capture: true });
    document.addEventListener('pointermove', (e) => {
      if (!cur || e.pointerId !== cur.id || e.pointerType !== 'pen') return;
      e.preventDefault();
      let evs = [];
      try { evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; } catch (_) {}
      if (!evs || !evs.length) evs = [e];
      const isFree = ['pen', 'hl'].includes(cur.stroke.t);
      for (const ev of evs) {
        const x = (ev.clientX - cur.ox) / cur.cw, y = ev.clientY - cur.oy;
        if (cur.erase) { eraseAt(x * cur.cw, y); continue; }
        const p = cur.stroke.p;
        const lx = p[p.length - 3], ly = p[p.length - 2];
        if (Math.hypot((x - lx) * cur.cw, y - ly) < 1.2) continue;
        const pr = Math.round((ev.pressure || 0.5) * 100) / 100;
        p.push(Math.round(x * 10000) / 10000, Math.round(y * 10) / 10, pr);
        if (isFree) drawLiveSeg(lx, ly, x, y, pr); // L22 只畫新線段，不 clear 不重畫整筆
      }
      if (!cur.erase && !isFree) drawLiveShape();
    }, { capture: true });
    let lastPenTap = null; // L31 Pencil 雙點替代手勢
    const finish = (e) => {
      if (!cur || (e && e.pointerId !== cur.id)) return;
      const done = cur; cur = null; window.__penCur = null; lockInkScroll(false);
      // L31：Safari 網頁收不到 Apple Pencil 雙點／擠壓（系統層
      // UIPencilInteraction，未開放 DOM/PointerEvent），改以畫布上
      // Pencil 快速雙點替代：兩次短點（<300ms、位移<10px）間隔
      // <450ms 且同處 48px 內，切換鋼筆／馬克筆 ↔ 筆擦，
      // 兩下點跡不存檔（第一下已存者一併移除）。
      const isTap = e && e.clientX != null && Date.now() - (done.downAt || 0) < 450 &&
        Math.hypot(e.clientX - done.downX, e.clientY - done.downY) < 28;
      if (isTap && lastPenTap && Date.now() - lastPenTap.t < 700 &&
          Math.hypot(e.clientX - lastPenTap.x, e.clientY - lastPenTap.y) < 90) {
        lastPenTap = null;
        const store = loadPenInk(); const rec = store[done.key];
        if (rec && rec.s.length) { rec.s.pop(); if (rec.s.length) store[done.key] = rec; else delete store[done.key]; savePenInk(store); penRenderInto(done.anchor, rec.s); }
        const pref = loadPenTool();
        let next;
        if (pref.tool === 'eraser') {
          next = localStorage.getItem('sixlaws.penPrevTool') || 'fountain';
          if (!['fountain', 'hl'].includes(next)) next = 'fountain';
        } else {
          try { localStorage.setItem('sixlaws.penPrevTool', pref.tool); } catch (_) {}
          next = 'eraser';
        }
        pref.tool = next;
        savePenTool(next, next === 'hl' ? pref.hlColor : pref.penColor, pref.width, pref.eraserSize, pref);
        syncPenBar();
        showPenStatus(next === 'eraser' ? '雙點：筆擦' : next === 'hl' ? '雙點：螢光筆' : '雙點：鋼筆');
        return;
      }
      if (isTap) lastPenTap = { t: Date.now(), x: e.clientX, y: e.clientY, key: done.key };
      else lastPenTap = null;
      if (done.erase) return; // 筆擦已即時重繪 anchor canvas
      // 形狀工具（直線／箭頭／底線等）以起訖兩點存
      if (!['pen', 'hl'].includes(done.stroke.t) && done.stroke.p.length > 3) {
        const p = done.stroke.p;
        done.stroke.p = [p[0], p[1], 0, p[p.length - 3], p[p.length - 2], 0];
      }
      const store = loadPenInk();
      const rec = store[done.key] || { s: [] };
      rec.s.push(done.stroke);
      rec.t = Date.now();
      store[done.key] = rec;
      savePenInk(store);
      penRenderInto(done.anchor, rec.s);
    };
    document.addEventListener('touchmove', (e) => {
      const t = [...(e.changedTouches||[])].find((x)=>x.touchType==='stylus');
      if (t && cur && cur.id === 99001) document.dispatchEvent(new PointerEvent('pointermove',{pointerType:'pen',pointerId:99001,clientX:t.clientX,clientY:t.clientY,pressure:t.force||0.5,bubbles:true,cancelable:true}));
    }, { passive:false, capture:true });
    document.addEventListener('touchend', (e) => {
      const t = [...(e.changedTouches||[])].find((x)=>x.touchType==='stylus');
      if (t && cur && cur.id === 99001) finish({ pointerId: 99001, clientX: t.clientX, clientY: t.clientY });
    }, { passive:false, capture:true });
    document.addEventListener('pointerup', finish, { capture: true });
    document.addEventListener('pointercancel', finish, { capture: true });
    if (window.MutationObserver) {
      new MutationObserver(penScanSoon).observe(document.body, { childList: true, subtree: true });
    }
    penScanSoon();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPenInk);
  else initPenInk();

  global.SixLawsDraw = { open, render, toPNG, preload, W, H, esc, mountOverlay, renderOverlay, inkToPNG, penScan };
})(window);
