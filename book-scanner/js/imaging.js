// 影像處理（純 JS，不依賴 DOM，可在瀏覽器與 Node 測試中共用）
// 影像格式與 ImageData 相同：{ width, height, data: Uint8ClampedArray(RGBA) }

export function createImage(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** RGBA → 灰階 Uint8Array */
export function toGray(img) {
  const { width, height, data } = img;
  const g = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    g[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  return g;
}

/** 以區域平均縮小（只縮不放），回傳新影像 */
export function downscale(img, maxDim) {
  const { width: w, height: h } = img;
  const s = Math.min(1, maxDim / Math.max(w, h));
  if (s >= 1) return img;
  const nw = Math.max(1, Math.round(w * s));
  const nh = Math.max(1, Math.round(h * s));
  const out = createImage(nw, nh);
  const src = img.data;
  const dst = out.data;
  for (let y = 0; y < nh; y++) {
    const y0 = Math.floor(y / s);
    const y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) / s)));
    for (let x = 0; x < nw; x++) {
      const x0 = Math.floor(x / s);
      const x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) / s)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let p = (yy * w + x0) * 4;
        for (let xx = x0; xx < x1; xx++, p += 4) {
          r += src[p]; g += src[p + 1]; b += src[p + 2]; n++;
        }
      }
      const q = (y * nw + x) * 4;
      dst[q] = r / n; dst[q + 1] = g / n; dst[q + 2] = b / n; dst[q + 3] = 255;
    }
  }
  return out;
}

/** 方框模糊（以積分影像實作，O(n)），輸入輸出皆為灰階陣列 */
export function boxBlur(gray, w, h, r) {
  const W = w + 1;
  const integral = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integral[(y + 1) * W + x + 1] = integral[y * W + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1);
      const sum = integral[yb * W + xb] - integral[ya * W + xb] - integral[yb * W + xa] + integral[ya * W + xa];
      out[y * w + x] = sum / ((yb - ya) * (xb - xa));
    }
  }
  return out;
}

/** Otsu 自動門檻 */
export function otsuThreshold(gray) {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[Math.max(0, Math.min(255, gray[i] | 0))]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

/** 找出遮罩中最大的 4 連通區塊，回傳 { mask, area } */
export function largestComponent(mask, w, h) {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let bestLabel = 0, bestArea = 0, label = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i]) continue;
    label++;
    let sp = 0, area = 0;
    stack[sp++] = i; labels[i] = label;
    while (sp) {
      const p = stack[--sp];
      area++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = label; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = label; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] && !labels[p - w]) { labels[p - w] = label; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] && !labels[p + w]) { labels[p + w] = label; stack[sp++] = p + w; }
    }
    if (area > bestArea) { bestArea = area; bestLabel = label; }
  }
  const out = new Uint8Array(w * h);
  if (bestLabel) for (let i = 0; i < out.length; i++) out[i] = labels[i] === bestLabel ? 1 : 0;
  return { mask: out, area: bestArea };
}

/** 由區塊遮罩取四角（左上、右上、右下、左下） */
export function quadFromMask(mask, w, h) {
  let tl = null, tr = null, br = null, bl = null;
  let minS = Infinity, maxS = -Infinity, minD = Infinity, maxD = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const s = x + y, d = x - y;
      if (s < minS) { minS = s; tl = { x, y }; }
      if (s > maxS) { maxS = s; br = { x: x + 1, y: y + 1 }; }
      if (d > maxD) { maxD = d; tr = { x: x + 1, y }; }
      if (d < minD) { minD = d; bl = { x, y: y + 1 }; }
    }
  }
  return tl ? [tl, tr, br, bl] : null;
}

function polygonArea(q) {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i], n = q[(i + 1) % q.length];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

/**
 * 自動偵測書頁（或攤開的整本書）的四角。
 * 假設紙張比背景亮；偵測不到時回傳整張影像四角，confidence = 0。
 * 膚色像素（壓書的手指）不算紙張，避免四角被手指拉出去。
 */
export function detectPageQuad(img, { maxDim = 480, ignoreSkin = true } = {}) {
  const small = downscale(img, maxDim);
  const { width: w, height: h } = small;
  const sx = img.width / w, sy = img.height / h;
  const full = [{ x: 0, y: 0 }, { x: img.width, y: 0 }, { x: img.width, y: img.height }, { x: 0, y: img.height }];
  const blurred = boxBlur(toGray(small), w, h, 2);
  const thr = otsuThreshold(blurred);
  const mask = new Uint8Array(w * h);
  let bright = 0;
  const skin = ignoreSkin ? skinMask(small) : null;
  for (let i = 0; i < mask.length; i++) if (blurred[i] > thr && !(skin && skin[i])) { mask[i] = 1; bright++; }
  const frac = bright / mask.length;
  if (frac < 0.1 || frac > 0.985) return { quad: full, confidence: 0 };
  const comp = largestComponent(mask, w, h);
  const compFrac = comp.area / (w * h);
  if (compFrac < 0.1) return { quad: full, confidence: 0 };
  const q = quadFromMask(comp.mask, w, h);
  if (!q) return { quad: full, confidence: 0 };
  const quadArea = polygonArea(q);
  // 區塊越接近四邊形（面積比接近 1）越可信
  const fill = Math.min(1, comp.area / Math.max(1, quadArea));
  const quad = q.map((p) => ({ x: Math.round(p.x * sx), y: Math.round(p.y * sy) }));
  return { quad, confidence: +(fill * Math.min(1, compFrac / 0.25)).toFixed(3) };
}

/** 解 8 元一次方程式求單應矩陣：把 src 四點映射到 dst 四點 */
export function homography(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    const d = A[c][c];
    if (Math.abs(d) < 1e-12) throw new Error('四角點共線，無法校正');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const hm = b.map((v, i) => v / A[i][i]);
  return [hm[0], hm[1], hm[2], hm[3], hm[4], hm[5], hm[6], hm[7], 1];
}

export function applyHomography(H, x, y) {
  const d = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** 依四角估計校正後的輸出尺寸 */
export function quadOutputSize(quad) {
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, Math.round(Math.max(dist(tl, tr), dist(bl, br)))),
    height: Math.max(1, Math.round(Math.max(dist(tl, bl), dist(tr, br)))),
  };
}

/** 透視校正：把 quad（左上、右上、右下、左下）拉成矩形 */
export function warpPerspective(img, quad, size = quadOutputSize(quad)) {
  const { width: ow, height: oh } = size;
  const dstQuad = [{ x: 0, y: 0 }, { x: ow, y: 0 }, { x: ow, y: oh }, { x: 0, y: oh }];
  const H = homography(dstQuad, quad); // 輸出座標 → 原圖座標
  const out = createImage(ow, oh);
  const { width: w, height: h, data: s } = img;
  const d = out.data;
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const cx = x + 0.5, cy = y + 0.5;
      const den = H[6] * cx + H[7] * cy + H[8];
      let sx = (H[0] * cx + H[1] * cy + H[2]) / den - 0.5;
      let sy = (H[3] * cx + H[4] * cy + H[5]) / den - 0.5;
      sx = Math.max(0, Math.min(w - 1, sx));
      sy = Math.max(0, Math.min(h - 1, sy));
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;
      const p00 = (y0 * w + x0) * 4, p10 = (y0 * w + x1) * 4, p01 = (y1 * w + x0) * 4, p11 = (y1 * w + x1) * 4;
      const q = (y * ow + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = s[p00 + c] + (s[p10 + c] - s[p00 + c]) * fx;
        const bot = s[p01 + c] + (s[p11 + c] - s[p01 + c]) * fx;
        d[q + c] = top + (bot - top) * fy;
      }
      d[q + 3] = 255;
    }
  }
  return out;
}

/**
 * 在攤平的跨頁影像中找書溝（左右頁分界）。
 * 書溝通常是中間附近最暗（陰影）或文字最少的直欄；在 35%–65% 寬度範圍內搜尋。
 */
export function findGutter(img) {
  const small = downscale(img, 800);
  const { width: w, height: h } = small;
  const g = toGray(small);
  const y0 = Math.floor(h * 0.1), y1 = Math.ceil(h * 0.9);
  const mean = new Float64Array(w);
  const ink = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    let s = 0, dark = 0;
    for (let y = y0; y < y1; y++) {
      const v = g[y * w + x];
      s += v;
      if (v < 110) dark++;
    }
    mean[x] = s / (y1 - y0);
    ink[x] = dark / (y1 - y0);
  }
  const r = Math.max(1, Math.round(w / 60));
  const smooth = (arr) => arr.map((_, i) => {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(w - 1, i + r); k++) { s += arr[k]; n++; }
    return s / n;
  });
  const m = smooth(mean);
  const ik = smooth(ink);
  const lo = Math.floor(w * 0.35), hi = Math.ceil(w * 0.65);
  let best = -Infinity, bestX = Math.round(w / 2);
  const center = w / 2;
  // 分數：越暗越好（陰影），但文字欄內的墨水會讓平均變暗，因此扣掉墨水比例；並略偏好中央
  for (let x = lo; x <= hi; x++) {
    const score = -m[x] - 200 * ik[x] - 20 * Math.abs(x - center) / w;
    if (score > best) { best = score; bestX = x; }
  }
  let side = 0;
  for (let x = lo; x <= hi; x++) side += m[x];
  side /= hi - lo + 1;
  const contrast = Math.max(0, side - m[bestX]);
  return { x: Math.round(bestX * img.width / w), confidence: +Math.min(1, contrast / 40).toFixed(3) };
}

/** 裁切矩形區域 */
export function crop(img, x, y, cw, ch) {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
  cw = Math.min(img.width - x, Math.round(cw)); ch = Math.min(img.height - y, Math.round(ch));
  const out = createImage(cw, ch);
  for (let row = 0; row < ch; row++) {
    const start = ((y + row) * img.width + x) * 4;
    out.data.set(img.data.subarray(start, start + cw * 4), row * cw * 4);
  }
  return out;
}

/** 依書溝切成左右兩頁（各自略保留 margin 比例避免切到字） */
export function splitSpread(img, gutterX = findGutter(img).x, margin = 0.005) {
  const m = Math.round(img.width * margin);
  return [
    crop(img, 0, 0, Math.min(img.width, gutterX + m), img.height),
    crop(img, Math.max(0, gutterX - m), 0, img.width - Math.max(0, gutterX - m), img.height),
  ];
}

/** 順時針旋轉 90° × k */
export function rotate90(img, k = 1) {
  k = ((k % 4) + 4) % 4;
  if (!k) return img;
  const { width: w, height: h, data: s } = img;
  const ow = k % 2 ? h : w, oh = k % 2 ? w : h;
  const out = createImage(ow, oh);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nx, ny;
      if (k === 1) { nx = h - 1 - y; ny = x; } else if (k === 2) { nx = w - 1 - x; ny = h - 1 - y; } else { nx = y; ny = w - 1 - x; }
      const p = (y * w + x) * 4, q = (ny * ow + nx) * 4;
      d[q] = s[p]; d[q + 1] = s[p + 1]; d[q + 2] = s[p + 2]; d[q + 3] = 255;
    }
  }
  return out;
}

/**
 * 影像加強：
 *  - color：各色版自動色階（去除偏色與灰霧）
 *  - gray：灰階＋背景平整化（消除手機拍攝的光線不均）
 *  - bw：黑白文件（背景平整化後二值化），OCR 最穩定、檔案最小
 */
export function enhance(img, mode = 'gray') {
  const { width: w, height: h, data: s } = img;
  const out = createImage(w, h);
  const d = out.data;
  if (mode === 'color') {
    for (let c = 0; c < 3; c++) {
      const hist = new Uint32Array(256);
      for (let p = c; p < s.length; p += 4) hist[s[p]]++;
      const n = w * h;
      let lo = 0, hi = 255, acc = 0;
      while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++;
      acc = 0;
      while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
      const span = Math.max(1, hi - lo);
      for (let p = c; p < s.length; p += 4) d[p] = ((s[p] - lo) * 255) / span;
    }
    for (let p = 3; p < d.length; p += 4) d[p] = 255;
    return out;
  }
  const g = toGray(img);
  const bg = estimateBackground(g, w, h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    let v = Math.min(255, (g[i] / Math.max(1, bg[i])) * 255);
    if (mode === 'bw') v = v < 185 ? 0 : 255;
    else v = Math.max(0, Math.min(255, (v - 60) * 255 / 185)); // 加強對比，紙張接近純白
    d[p] = d[p + 1] = d[p + 2] = v;
    d[p + 3] = 255;
  }
  return out;
}

/**
 * 估計紙張背景亮度：分塊取最大值（文字筆畫比區塊細，會被忽略）→ 小圖模糊 → 雙線性放大。
 * 比直接大半徑模糊好：不會在文字密集處把背景估得太暗而出現白框。
 */
export function estimateBackground(g, w, h) {
  const bs = Math.max(8, Math.round(Math.max(w, h) / 80));
  const sw = Math.ceil(w / bs), sh = Math.ceil(h / bs);
  const small = new Float32Array(sw * sh);
  for (let by = 0; by < sh; by++) {
    for (let bx = 0; bx < sw; bx++) {
      let m = 0;
      const y1 = Math.min(h, (by + 1) * bs), x1 = Math.min(w, (bx + 1) * bs);
      for (let y = by * bs; y < y1; y++) for (let x = bx * bs; x < x1; x++) if (g[y * w + x] > m) m = g[y * w + x];
      small[by * sw + bx] = m;
    }
  }
  const sm = boxBlur(small, sw, sh, 1);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(sh - 1, (y + 0.5) / bs - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(sw - 1, (x + 0.5) / bs - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const a = sm[y0 * sw + x0] + (sm[y0 * sw + x1] - sm[y0 * sw + x0]) * tx;
      const b = sm[y1 * sw + x0] + (sm[y1 * sw + x1] - sm[y1 * sw + x0]) * tx;
      out[y * w + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** 頁面處理流程：校正 → （跨頁）切頁 → 加強，回傳頁面影像陣列。gutter 為書溝位置（佔校正後寬度的比例） */
export function processCapture(img, { quad, layout = 'single', gutter = null, mode = 'gray', rtl = false, fingers = true } = {}) {
  const q = quad || detectPageQuad(img).quad;
  let flat = warpPerspective(img, q);
  if (fingers) flat = removeFingers(flat).image;
  let pages;
  if (layout === 'spread') {
    const gx = gutter != null ? Math.round(gutter * flat.width) : findGutter(flat).x;
    pages = splitSpread(flat, gx);
    if (rtl) pages.reverse(); // 直排書由右往左翻：右頁在前
  } else {
    pages = [flat];
  }
  return pages.map((p) => (mode === 'none' ? p : enhance(p, mode)));
}

/**
 * 去除小雜點（例如目錄的「……」引導點），避免 OCR 版面分析把整行當成圖片。
 * 以 Otsu 二值化後的 8 連通墨跡區塊計算，面積遠小於一般字元筆畫者塗白。
 */
export function removeSpecks(img, { ratio = 0.12 } = {}) {
  const { width: w, height: h } = img;
  const g = toGray(img);
  const thr = otsuThreshold(g);
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const comps = [];
  for (let i = 0; i < g.length; i++) {
    if (g[i] > thr || labels[i]) continue;
    const id = comps.length + 1;
    let sp = 0, area = 0, minX = w, maxX = 0, minY = h, maxY = 0;
    stack[sp++] = i; labels[i] = id;
    while (sp) {
      const p = stack[--sp];
      area++;
      const x = p % w, y = (p - x) / w;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (!labels[q] && g[q] <= thr) { labels[q] = id; stack[sp++] = q; }
        }
      }
    }
    comps.push({ area, size: Math.max(maxX - minX, maxY - minY) + 1 });
  }
  if (!comps.length) return img;
  // 以「面積加權中位數」估計字元筆畫尺寸：引導點數量多但面積小，不會拉低估計
  const bySize = [...comps].sort((a, b) => a.size - b.size);
  const totalArea = comps.reduce((t, c) => t + c.area, 0);
  let acc = 0, charSize = 1;
  for (const c of bySize) { acc += c.area; if (acc >= totalArea / 2) { charSize = c.size; break; } }
  const maxSpeck = Math.max(2, charSize * ratio * 2.2);
  const remove = comps.map((c) => c.size <= maxSpeck && c.area <= maxSpeck * maxSpeck);
  const out = createImage(w, h);
  out.data.set(img.data);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] && remove[labels[i] - 1]) {
      const p = i * 4;
      out.data[p] = out.data[p + 1] = out.data[p + 2] = 255;
    }
  }
  return out;
}

/**
 * 膚色遮罩（YCbCr）。紙張接近中性色（Cb、Cr ≈ 128，泛黃紙 Cr 也只略高），
 * 皮膚的 Cr 明顯偏高、Cb 偏低，因此用 Cr−Cb 差距判斷，避免把米黃紙當成手指。
 */
export function skinMask(img) {
  const { width: w, height: h, data: s } = img;
  const m = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    const r = s[p], g = s[p + 1], b = s[p + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (y > 40 && cr >= 138 && cr <= 180 && cb >= 77 && cb <= 127 && cr - cb >= 18 && r > g && r > b) m[i] = 1;
  }
  return m;
}

/** 二值遮罩膨脹／侵蝕（方形結構元素，以方框模糊近似） */
function morph(mask, w, h, r, dilate) {
  const b = boxBlur(mask, w, h, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = dilate ? (b[i] > 0.001 ? 1 : 0) : (b[i] > 0.999 ? 1 : 0);
  return out;
}

/**
 * 偵測壓書的手指：膚色、面積夠大、且從影像邊緣伸入（手指一定從書外伸進來）。
 * 回傳遮罩（已向外擴張，涵蓋指緣陰影）與找到的手指數。
 */
export function detectFingers(img, { minAreaRatio = 0.002, grow = 0.012 } = {}) {
  const small = downscale(img, 400);
  const { width: w, height: h } = small;
  let mask = skinMask(small);
  mask = morph(morph(mask, w, h, 2, true), w, h, 2, false); // 閉運算，補洞
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const keep = new Uint8Array(w * h);
  let count = 0, label = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i]) continue;
    label++;
    let sp = 0, area = 0, touches = false;
    const pix = [];
    stack[sp++] = i; labels[i] = label;
    while (sp) {
      const p = stack[--sp];
      area++; pix.push(p);
      const x = p % w, y = (p - x) / w;
      if (x <= 1 || y <= 1 || x >= w - 2 || y >= h - 2) touches = true;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = label; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = label; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] && !labels[p - w]) { labels[p - w] = label; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] && !labels[p + w]) { labels[p + w] = label; stack[sp++] = p + w; }
    }
    // 太大（>35% 畫面）多半是整張偏紅的照片或桌面，不當成手指
    if (touches && area >= w * h * minAreaRatio && area <= w * h * 0.35) {
      count++;
      for (const p of pix) keep[p] = 1;
    }
  }
  const grown = count ? morph(keep, w, h, Math.max(1, Math.round(Math.max(w, h) * grow)), true) : keep;
  // 放大回原尺寸
  const W = img.width, H = img.height;
  const out = new Uint8Array(W * H);
  if (count) {
    for (let y = 0; y < H; y++) {
      const sy = Math.min(h - 1, Math.floor(y * h / H));
      for (let x = 0; x < W; x++) out[y * W + x] = grown[sy * w + Math.min(w - 1, Math.floor(x * w / W))];
    }
  }
  return { mask: out, count };
}

/**
 * 去除手指：把手指區域填成附近的紙張顏色。
 * 紙色取每一列（橫向手指時）或每一欄中未被遮住像素的高亮度平均，接近真實紙張的光線變化。
 */
export function removeFingers(img, opts) {
  const { mask, count } = detectFingers(img, opts);
  if (!count) return { image: img, count: 0 };
  const { width: w, height: h, data: s } = img;
  const out = createImage(w, h);
  out.data.set(s);
  const d = out.data;
  // 全頁紙色：未遮罩像素中亮度前 30% 的平均
  const lum = [];
  for (let i = 0; i < w * h; i += 7) if (!mask[i]) lum.push(s[i * 4] + s[i * 4 + 1] + s[i * 4 + 2]);
  lum.sort((a, b) => a - b);
  const thr = lum.length ? lum[Math.floor(lum.length * 0.7)] : 600;
  const paperOf = (idxs) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const i of idxs) {
      if (mask[i]) continue;
      const p = i * 4;
      if (s[p] + s[p + 1] + s[p + 2] < thr) continue;
      r += s[p]; g += s[p + 1]; b += s[p + 2]; n++;
    }
    return n > 5 ? [r / n, g / n, b / n] : null;
  };
  const all = [];
  for (let i = 0; i < w * h; i += 13) all.push(i);
  const global = paperOf(all) || [245, 245, 245];
  // 每列紙色（以 32 列為一帶），處理光線上下漸層
  const band = 32;
  const rowPaper = [];
  for (let y0 = 0; y0 < h; y0 += band) {
    const idx = [];
    for (let y = y0; y < Math.min(h, y0 + band); y += 2) for (let x = 0; x < w; x += 3) idx.push(y * w + x);
    rowPaper.push(paperOf(idx) || global);
  }
  for (let y = 0; y < h; y++) {
    const c = rowPaper[Math.floor(y / band)];
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const p = i * 4;
      d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2];
    }
  }
  return { image: out, count };
}
