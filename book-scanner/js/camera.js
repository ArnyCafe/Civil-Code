// 即時相機：預覽中自動抓書頁邊界，支援「自動拍攝」（畫面穩定且偵測到書頁時自動按快門）與手動快門。
// 自動拍攝的節奏：拍完一張後要等畫面有明顯變化（翻頁）再穩定下來，才會拍下一張，避免重複拍同一頁。
import { detectPageQuad, toGray } from './imaging.js';

export const cameraSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

const STABLE_MS = 900; // 畫面穩定多久就自動拍
const STILL = 3.5; // 平均灰階差小於此值視為靜止
const MOVING = 9; // 大於此值視為翻頁／移動，重新「上膛」
const CHANGED = 0.008; // 與上一張拍下的畫面相比，明顯改變的像素比例超過此值也視為已翻頁

function el(tag, attrs = {}, html = '') {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  e.innerHTML = html;
  return e;
}

/**
 * 開啟相機。opts: { layout: 'spread'|'single', auto: boolean, title }
 * 回傳 Promise<Array<{ image: ImageData, quad, layout }>>（使用者按「完成」時）；取消回傳 []
 */
export function openCamera(opts = {}) {
  return new Promise(async (resolve, reject) => {
    let layout = opts.layout || 'spread';
    let auto = opts.auto !== false;
    const shots = [];
    const ui = el('div', { class: 'cam' }, `
      <video playsinline muted autoplay></video>
      <canvas class="cam-overlay"></canvas>
      <div class="cam-flash"></div>
      <div class="cam-top">
        <button class="cam-btn" data-act="cancel" aria-label="取消">✕</button>
        <span class="cam-hint">對準書頁</span>
        <span class="spacer"></span>
      </div>
      <div class="cam-bottom">
        <div class="cam-seg" data-opt="layout"><button data-v="single">單頁</button><button data-v="spread">雙頁</button></div>
        <div class="cam-row">
          <div class="cam-seg" data-opt="auto"><button data-v="auto">自動</button><button data-v="manual">手動</button></div>
          <button class="cam-shutter" data-act="shoot" aria-label="拍照"></button>
          <button class="cam-done" data-act="done">完成 <b>0</b></button>
        </div>
      </div>`);
    document.body.appendChild(ui);
    const video = ui.querySelector('video');
    const overlay = ui.querySelector('.cam-overlay');
    const hint = ui.querySelector('.cam-hint');
    const syncSeg = () => {
      ui.querySelectorAll('[data-opt="layout"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === layout));
      ui.querySelectorAll('[data-opt="auto"] button').forEach((b) => b.classList.toggle('on', (b.dataset.v === 'auto') === auto));
    };
    syncSeg();

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        audio: false,
      });
    } catch (e) {
      ui.remove();
      reject(new Error(`無法開啟相機：${e.message || e.name}（需要 HTTPS 並允許相機權限）`));
      return;
    }
    video.srcObject = stream;
    await video.play().catch(() => {});

    const small = document.createElement('canvas');
    const sctx = small.getContext('2d', { willReadFrequently: true });
    let prevGray = null, shotGray = null, stillSince = 0, armed = true, lastQuad = null, lastConf = 0, timer = null, busy = false;

    const finish = (result) => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      ui.remove();
      resolve(result);
    };

    function drawOverlay(quad, conf, scaleX, scaleY) {
      const r = video.getBoundingClientRect();
      overlay.width = r.width; overlay.height = r.height;
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      if (!quad || conf < 0.35) return;
      // 影片以 object-fit: contain 顯示，換算到畫面座標
      const vw = video.videoWidth, vh = video.videoHeight;
      const s = Math.min(r.width / vw, r.height / vh);
      const ox = (r.width - vw * s) / 2, oy = (r.height - vh * s) / 2;
      const pts = quad.map((p) => ({ x: ox + p.x * scaleX * s, y: oy + p.y * scaleY * s }));
      ctx.fillStyle = 'rgba(63,169,255,0.18)';
      ctx.strokeStyle = conf > 0.55 ? '#3fdc7a' : '#3fa9ff';
      ctx.lineWidth = 3;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fill(); ctx.stroke();
      if (layout === 'spread') {
        const mt = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const mb = { x: (pts[3].x + pts[2].x) / 2, y: (pts[3].y + pts[2].y) / 2 };
        ctx.setLineDash([8, 6]); ctx.strokeStyle = '#ffb02e';
        ctx.beginPath(); ctx.moveTo(mt.x, mt.y); ctx.lineTo(mb.x, mb.y); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    function shoot(reason) {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || busy) return;
      busy = true;
      const c = document.createElement('canvas');
      c.width = vw; c.height = vh;
      const ctx = c.getContext('2d');
      ctx.drawImage(video, 0, 0, vw, vh);
      const image = ctx.getImageData(0, 0, vw, vh);
      const sx = vw / small.width, sy = vh / small.height;
      const quad = lastQuad && lastConf >= 0.35 ? lastQuad.map((p) => ({ x: Math.round(p.x * sx), y: Math.round(p.y * sy) })) : null;
      shots.push({ image, quad, layout, reason });
      ui.querySelector('.cam-done b').textContent = shots.length;
      const flash = ui.querySelector('.cam-flash');
      flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
      hint.textContent = auto ? `已拍 ${shots.length} 張・翻到下一頁` : `已拍 ${shots.length} 張`;
      armed = false;
      shotGray = prevGray;
      busy = false;
      if (opts.onShot) opts.onShot(shots.length);
    }

    function tick() {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw) return;
      const s = Math.min(1, 480 / Math.max(vw, vh));
      small.width = Math.round(vw * s); small.height = Math.round(vh * s);
      sctx.drawImage(video, 0, 0, small.width, small.height);
      const frame = sctx.getImageData(0, 0, small.width, small.height);
      const g = toGray(frame);
      let diff = 0;
      if (prevGray && prevGray.length === g.length) {
        for (let i = 0; i < g.length; i += 4) diff += Math.abs(g[i] - prevGray[i]);
        diff /= g.length / 4;
      } else diff = 99;
      prevGray = g;
      const det = detectPageQuad(frame, { maxDim: 320 });
      lastQuad = det.quad; lastConf = det.confidence;
      drawOverlay(det.quad, det.confidence, vw / small.width, vh / small.height);
      const now = performance.now();
      if (diff > MOVING) armed = true;
      else if (!armed && shotGray && shotGray.length === g.length) {
        // 翻頁後版面相似時平均差異很小，改看「有多少像素明顯變了」
        let changed = 0, n = 0;
        for (let i = 0; i < g.length; i += 4, n++) if (Math.abs(g[i] - shotGray[i]) > 40) changed++;
        if (changed / n > CHANGED) armed = true;
      }
      if (diff < STILL) { if (!stillSince) stillSince = now; } else stillSince = 0;
      if (!auto) { hint.textContent = det.confidence > 0.35 ? '已找到書頁，按快門' : '對準書頁'; return; }
      if (!armed) return;
      if (det.confidence < 0.45) { hint.textContent = '對準書頁'; return; }
      const held = stillSince ? now - stillSince : 0;
      hint.textContent = held > 200 ? '保持不動…' : '已找到書頁';
      if (held >= STABLE_MS) shoot('auto');
    }
    timer = setInterval(tick, 180);

    ui.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const seg = b.closest('.cam-seg');
      if (seg) {
        if (seg.dataset.opt === 'layout') layout = b.dataset.v;
        else { auto = b.dataset.v === 'auto'; armed = true; }
        syncSeg();
        return;
      }
      if (b.dataset.act === 'shoot') shoot('manual');
      if (b.dataset.act === 'done') finish(shots);
      if (b.dataset.act === 'cancel') finish([]);
    });
  });
}
