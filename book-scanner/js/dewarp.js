// 書頁彎曲校正（純 JS）：以文字行為基準估計垂直位移場，再重新取樣把彎曲的文字行拉直。
//
// 原理：把頁面切成多條直欄，每欄做橫向投影（每列墨跡量）。相鄰直欄的投影做互相關，
// 得到「這一欄的文字行比左邊那欄高／低多少」，累加後就是文字行的彎曲曲線。
// 上半頁與下半頁分開估計（書頁像圓柱面彎曲時，上緣往上翹、下緣往下彎，位移和高度成線性關係）。
//
// 單頁與雙頁的模型不同：
//  - single（單頁拍）：不知道書溝在哪一側，用一般三次多項式擬合整條曲線。
//  - spread（雙頁併拍切出的頁）：已知書溝在哪一側，用「以書溝為原點」的基底，
//    額外加入只在書溝附近急遽變化的指數項，抓得住靠近書溝的捲曲。

import { createImage, downscale, toGray, estimateBackground } from './imaging.js';

/** 解加權最小平方 (A^T W A) x = A^T W b */
function lstsq(rows, b, w) {
  const n = rows[0].length;
  const M = Array.from({ length: n }, () => new Float64Array(n + 1));
  rows.forEach((r, k) => {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) M[i][j] += w[k] * r[i] * r[j];
      M[i][n] += w[k] * r[i] * b[k];
    }
  });
  for (let i = 0; i < n; i++) M[i][i] += 1e-6; // 正則化，避免奇異
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !M[c][c]) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}

function basis(u, model, gutterSide) {
  if (model === 'spread' && gutterSide) {
    const g = gutterSide === 'right' ? 1 - u : u; // g = 0 在書溝
    return [1, g, g * g, Math.exp(-g / 0.12)];
  }
  return [1, u, u * u, u * u * u];
}

/** 互相關：b 相對 a 的位移（列），範圍 ±maxShift，回傳 { shift, score } */
function bestShift(a, b, maxShift) {
  let best = 0, bestScore = -Infinity;
  const n = a.length;
  for (let s = -maxShift; s <= maxShift; s++) {
    let sum = 0, cnt = 0;
    for (let y = Math.max(0, -s); y < Math.min(n, n - s); y++) { sum += a[y] * b[y + s]; cnt++; }
    const score = cnt ? sum / cnt : -Infinity;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  // 拋物線內插求次像素位移
  const at = (s) => {
    let sum = 0, cnt = 0;
    for (let y = Math.max(0, -s); y < Math.min(n, n - s); y++) { sum += a[y] * b[y + s]; cnt++; }
    return cnt ? sum / cnt : 0;
  };
  const l = at(best - 1), c = bestScore, r = at(best + 1);
  const den = l - 2 * c + r;
  const sub = den < 0 ? 0.5 * (l - r) / den : 0;
  return { shift: best + Math.max(-0.5, Math.min(0.5, sub)), score: bestScore };
}

/**
 * 估計位移場。回傳 { top: fn(u), bottom: fn(u), yTop, yBottom, strength }（座標為原圖像素）
 */
export function estimateCurl(img, { model = 'single', gutterSide = null, strips = 24 } = {}) {
  const small = downscale(img, 900);
  const { width: w, height: h } = small;
  const s = img.height / h;
  const g = toGray(small);
  const bg = estimateBackground(g, w, h);
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) ink[i] = g[i] < bg[i] * 0.72 ? 1 : 0;

  // 文字區範圍（避免空白邊界）
  const rowInk = new Float64Array(h), colInk = new Float64Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { rowInk[y]++; colInk[x]++; }
  const span = (arr, frac) => {
    const total = arr.reduce((a, b) => a + b, 0);
    let a = 0, lo = 0, hi = arr.length - 1;
    while (lo < arr.length && (a += arr[lo]) < total * frac) lo++;
    a = 0;
    while (hi > 0 && (a += arr[hi]) < total * frac) hi--;
    return [lo, hi];
  };
  const [x0, x1] = span(colInk, 0.01);
  const [y0, y1] = span(rowInk, 0.01);
  if (x1 - x0 < w * 0.3 || y1 - y0 < h * 0.2) return null;
  const yMid = Math.round((y0 + y1) / 2);
  const halves = [[y0, yMid], [yMid, y1]];
  const sw = (x1 - x0) / strips;
  const maxShift = Math.max(4, Math.round(h * 0.03));

  const profiles = (ya, yb) => {
    const out = [];
    for (let k = 0; k < strips; k++) {
      const xa = Math.round(x0 + k * sw), xb = Math.round(x0 + (k + 1) * sw);
      const p = new Float64Array(yb - ya);
      let total = 0;
      for (let y = ya; y < yb; y++) {
        let c = 0;
        for (let x = xa; x < xb; x++) c += ink[y * w + x];
        p[y - ya] = c;
        total += c;
      }
      // 平滑並去平均，讓互相關對準行而非整體亮度
      const sm = p.map((_, i) => (p[Math.max(0, i - 1)] + p[i] * 2 + p[Math.min(p.length - 1, i + 1)]) / 4);
      const mean = total / Math.max(1, sm.length);
      out.push({ p: sm.map((v) => v - mean), weight: total / Math.max(1, (xb - xa) * (yb - ya)), u: ((xa + xb) / 2) / w });
    }
    return out;
  };

  const fits = [];
  let strength = 0;
  for (const [ya, yb] of halves) {
    const prof = profiles(ya, yb);
    // 從墨跡最多的欄出發，向左右累加相鄰欄的位移
    let ref = 0;
    prof.forEach((p, i) => { if (p.weight > prof[ref].weight) ref = i; });
    const off = new Float64Array(strips);
    const conf = new Float64Array(strips);
    conf[ref] = 1;
    for (let dir of [1, -1]) {
      for (let k = ref + dir; k >= 0 && k < strips; k += dir) {
        const prev = k - dir;
        if (prof[k].weight < 0.004) { off[k] = off[prev]; conf[k] = 0; continue; }
        const r = bestShift(prof[prev].p, prof[k].p, Math.max(2, Math.round(maxShift / 3)));
        off[k] = off[prev] + r.shift;
        conf[k] = Math.min(1, prof[k].weight * 20);
      }
    }
    const rows = prof.map((p) => basis(p.u, model, gutterSide));
    const coef = lstsq(rows, [...off], [...conf].map((c) => c + 1e-3));
    const fn = (u) => basis(u, model, gutterSide).reduce((a, b, i) => a + b * coef[i], 0) * s;
    // 以文字區平均為 0（只拉直、不整體平移）
    let mean = 0;
    for (let k = 0; k < strips; k++) mean += fn(prof[k].u);
    mean /= strips;
    const centered = (u) => fn(u) - mean;
    for (let k = 0; k < strips; k++) strength = Math.max(strength, Math.abs(centered(prof[k].u)));
    fits.push(centered);
  }
  return {
    top: fits[0], bottom: fits[1],
    yTop: ((y0 + yMid) / 2) * s, yBottom: ((yMid + y1) / 2) * s,
    strength, // 最大位移（原圖像素）
  };
}

/** 依位移場重新取樣（只做垂直位移） */
export function applyCurl(img, curl) {
  const { width: w, height: h, data: s } = img;
  const out = createImage(w, h);
  const d = out.data;
  const top = new Float64Array(w), bot = new Float64Array(w);
  for (let x = 0; x < w; x++) { const u = (x + 0.5) / w; top[x] = curl.top(u); bot[x] = curl.bottom(u); }
  const dy = curl.yBottom - curl.yTop || 1;
  for (let y = 0; y < h; y++) {
    const t = (y - curl.yTop) / dy;
    for (let x = 0; x < w; x++) {
      let sy = y + top[x] + (bot[x] - top[x]) * t;
      sy = Math.max(0, Math.min(h - 1, sy));
      const ya = Math.floor(sy), yb = Math.min(h - 1, ya + 1), f = sy - ya;
      const pa = (ya * w + x) * 4, pb = (yb * w + x) * 4, q = (y * w + x) * 4;
      d[q] = s[pa] + (s[pb] - s[pa]) * f;
      d[q + 1] = s[pa + 1] + (s[pb + 1] - s[pa + 1]) * f;
      d[q + 2] = s[pa + 2] + (s[pb + 2] - s[pa + 2]) * f;
      d[q + 3] = 255;
    }
  }
  return out;
}

/** 彎曲校正；彎曲小於 minStrength 像素時不處理。回傳 { image, strength } */
export function dewarp(img, opts = {}) {
  const curl = estimateCurl(img, opts);
  if (!curl || curl.strength < (opts.minStrength ?? 1.5)) return { image: img, strength: curl ? curl.strength : 0 };
  return { image: applyCurl(img, curl), strength: curl.strength };
}

/** 測量文字行的彎曲程度（各行在不同直欄的高度標準差平均，像素），供測試與顯示 */
export function lineCurvature(img, strips = 12) {
  const { width: w, height: h } = img;
  const g = toGray(img);
  // 用中間直欄找出各行位置，再在每欄找最近的墨跡質心
  const colCenters = [];
  for (let k = 0; k < strips; k++) colCenters.push(Math.round((k + 0.5) * w / strips));
  const rowsIn = (xa, xb) => {
    const p = new Float64Array(h);
    for (let y = 0; y < h; y++) for (let x = xa; x < xb; x++) if (g[y * w + x] < 128) p[y]++;
    return p;
  };
  const bands = [];
  const mid = rowsIn(Math.round(w * 0.45), Math.round(w * 0.55));
  let inLine = false, start = 0;
  for (let y = 0; y < h; y++) {
    if (mid[y] > 0 && !inLine) { inLine = true; start = y; }
    if ((mid[y] === 0 || y === h - 1) && inLine) { inLine = false; bands.push((start + y) / 2); }
  }
  if (!bands.length) return 0;
  const half = Math.max(3, Math.round(h / bands.length / 2));
  let total = 0, n = 0;
  for (const by of bands) {
    const ys = [];
    for (const cx of colCenters) {
      const xa = Math.max(0, cx - Math.round(w / strips / 2)), xb = Math.min(w, cx + Math.round(w / strips / 2));
      let sum = 0, cnt = 0;
      for (let y = Math.max(0, Math.round(by - half * 1.6)); y < Math.min(h, Math.round(by + half * 1.6)); y++) {
        for (let x = xa; x < xb; x++) if (g[y * w + x] < 128) { sum += y; cnt++; }
      }
      if (cnt > 3) ys.push(sum / cnt);
    }
    if (ys.length < strips / 2) continue;
    const m = ys.reduce((a, b) => a + b, 0) / ys.length;
    total += Math.sqrt(ys.reduce((a, b) => a + (b - m) ** 2, 0) / ys.length);
    n++;
  }
  return n ? total / n : 0;
}
