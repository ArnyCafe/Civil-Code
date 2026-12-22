import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createImage, detectPageQuad, warpPerspective, findGutter, splitSpread, homography,
  applyHomography, rotate90, enhance, processCapture,
} from '../js/imaging.js';

function fill(img, fn) {
  const { width: w, height: h, data } = img;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = fn(x, y); const p = (y * w + x) * 4;
    data[p] = data[p + 1] = data[p + 2] = v; data[p + 3] = 255;
  }
  return img;
}

function inQuad(q, x, y) {
  // 凸四邊形內點測試
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c === 0) continue;
    if (!sign) sign = Math.sign(c); else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

// 深色桌面上一張略為傾斜、透視變形的書頁，頁面上有「文字列」
const PAGE = [{ x: 210, y: 90 }, { x: 760, y: 130 }, { x: 720, y: 860 }, { x: 160, y: 820 }];
function photo() {
  const img = createImage(960, 960);
  const H = homography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], PAGE);
  const Hinv = homography(PAGE, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
  void H;
  return fill(img, (x, y) => {
    if (!inQuad(PAGE, x, y)) return 50 + ((x * 7 + y * 3) % 20);
    const u = applyHomography(Hinv, x, y);
    const line = u.y > 0.1 && u.y < 0.9 && u.x > 0.1 && u.x < 0.9 && Math.floor(u.y * 40) % 2 === 0;
    return line ? 60 : 225;
  });
}

test('homography 對應四點', () => {
  const src = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const H = homography(src, PAGE);
  PAGE.forEach((p, i) => {
    const r = applyHomography(H, src[i].x, src[i].y);
    assert.ok(Math.abs(r.x - p.x) < 1e-6 && Math.abs(r.y - p.y) < 1e-6);
  });
});

test('自動偵測書頁四角（誤差 < 2%）', () => {
  const { quad, confidence } = detectPageQuad(photo());
  assert.ok(confidence > 0.5, `confidence ${confidence}`);
  quad.forEach((p, i) => {
    const d = Math.hypot(p.x - PAGE[i].x, p.y - PAGE[i].y);
    assert.ok(d < 960 * 0.02, `corner ${i}: ${JSON.stringify(p)} vs ${JSON.stringify(PAGE[i])}`);
  });
});

test('偵測失敗時回傳整張影像', () => {
  const flat = fill(createImage(200, 100), () => 128);
  const { quad, confidence } = detectPageQuad(flat);
  assert.equal(confidence, 0);
  assert.deepEqual(quad[2], { x: 200, y: 100 });
});

test('透視校正後成為矩形頁面', () => {
  const img = photo();
  const out = warpPerspective(img, detectPageQuad(img).quad);
  assert.ok(out.width > 500 && out.height > 650);
  // 四個角落應該是紙張（亮），不是背景（暗）
  const px = (x, y) => out.data[(y * out.width + x) * 4];
  for (const [x, y] of [[8, 8], [out.width - 9, 8], [8, out.height - 9], [out.width - 9, out.height - 9]]) {
    assert.ok(px(x, y) > 180, `corner (${x},${y}) = ${px(x, y)}`);
  }
});

test('跨頁找書溝並切成左右兩頁', () => {
  const w = 1000, h = 700, gx = 470;
  const spread = fill(createImage(w, h), (x, y) => {
    const shadow = Math.max(0, 60 - Math.abs(x - gx) * 3);
    const text = y > 80 && y < 620 && ((x > 60 && x < 420) || (x > 540 && x < 940)) && Math.floor(y / 12) % 2 === 0;
    return (text ? 70 : 230) - shadow;
  });
  const g = findGutter(spread);
  assert.ok(Math.abs(g.x - gx) < w * 0.02, `gutter ${g.x}`);
  const [l, r] = splitSpread(spread, g.x);
  assert.ok(Math.abs(l.width - gx) < 30 && Math.abs(r.width - (w - gx)) < 30);
  assert.equal(l.height, h);
});

test('旋轉 90 度', () => {
  const img = fill(createImage(3, 2), (x, y) => x * 10 + y);
  const r = rotate90(img, 1);
  assert.equal(r.width, 2); assert.equal(r.height, 3);
  // 原左下 (0,1) 旋轉後在左上
  assert.equal(r.data[0], 1);
});

test('黑白加強會消除光線不均', () => {
  const img = fill(createImage(300, 300), (x, y) => {
    const light = 120 + x * 0.4; // 左暗右亮
    return Math.floor(y / 10) % 3 === 0 && x > 30 && x < 270 ? light * 0.3 : light;
  });
  const out = enhance(img, 'bw');
  const v = (x, y) => out.data[(y * 300 + x) * 4];
  assert.equal(v(10, 5), 255); // 左側暗背景 → 白
  assert.equal(v(290, 5), 255);
  assert.equal(v(100, 0), 0); // 文字 → 黑
});

test('processCapture 跨頁輸出兩頁；直排書右頁在前', () => {
  const img = photo();
  const pages = processCapture(img, { layout: 'spread', gutter: 0.5, mode: 'none' });
  assert.equal(pages.length, 2);
  const rtl = processCapture(img, { layout: 'spread', gutter: 0.3, mode: 'none', rtl: true });
  assert.ok(rtl[0].width > rtl[1].width);
});

test('去除目錄引導點但保留文字筆畫', async () => {
  const { removeSpecks } = await import('../js/imaging.js');
  const img = fill(createImage(400, 100), (x, y) => {
    if (x >= 20 && x < 60 && y >= 30 && y < 70) return (x - 20) % 10 < 4 ? 0 : 255; // 「字」：粗直線
    if (y >= 60 && y < 64 && x >= 80 && x < 300 && (x - 80) % 12 < 4) return 0; // 引導點
    if (x >= 320 && x < 330 && y >= 30 && y < 70) return 0; // 頁碼「1」
    return 255;
  });
  const out = removeSpecks(img);
  const v = (x, y) => out.data[(y * 400 + x) * 4];
  assert.equal(v(81, 61), 255);
  assert.equal(v(21, 40), 0);
  assert.equal(v(325, 50), 0);
});
