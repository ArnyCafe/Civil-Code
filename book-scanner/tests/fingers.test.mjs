import test from 'node:test';
import assert from 'node:assert/strict';
import { createImage, removeFingers, detectFingers, detectPageQuad, processCapture } from '../js/imaging.js';

const SKIN = [[224, 172, 140], [141, 85, 36], [198, 134, 103]];
const PAPER = [245, 238, 215]; // 略泛黃的紙

function page(w, h, fn) {
  const img = createImage(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y); const p = (y * w + x) * 4;
    img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
  }
  return img;
}
const text = (x, y) => x > 80 && x < 520 && y > 60 && y < 740 && Math.floor(y / 14) % 2 === 0;
// 手指：從左邊緣伸入的圓角長條（含指甲反光）
const finger = (x, y, cy = 400) => {
  const dx = x - 0, dy = Math.abs(y - cy);
  return dx < 110 && dy < 28 - Math.max(0, dx - 90) * 1.2;
};

for (const skin of SKIN) {
  test(`去除從頁緣伸入的手指 rgb(${skin})`, () => {
    const img = page(600, 800, (x, y) => (finger(x, y) ? skin : text(x, y) ? [40, 40, 40] : PAPER));
    const { image, count } = removeFingers(img);
    assert.equal(count, 1);
    const px = (x, y) => [...image.data.slice((y * 600 + x) * 4, (y * 600 + x) * 4 + 3)];
    const [r, g, b] = px(40, 400);
    assert.ok(Math.abs(r - PAPER[0]) < 12 && Math.abs(g - PAPER[1]) < 12 && Math.abs(b - PAPER[2]) < 12, `filled ${[r, g, b]}`);
    // 文字不受影響
    assert.deepEqual(px(300, 61), [40, 40, 40]);
    assert.deepEqual(px(300, 215), PAPER);
  });
}

test('泛黃紙、紅色印刷字、頁中間的膚色插圖都不會被當成手指', () => {
  const img = page(600, 800, (x, y) => {
    if (x > 250 && x < 350 && y > 300 && y < 400) return SKIN[0]; // 頁中央人物照片，未碰到邊緣
    if (text(x, y)) return y < 200 ? [200, 30, 30] : [40, 40, 40]; // 紅色標題字
    return [240, 225, 190];
  });
  const { count } = detectFingers(img);
  assert.equal(count, 0);
  assert.equal(removeFingers(img).image, img);
});

test('偵測書頁四角時忽略壓在頁緣的手指', () => {
  const W = 900, H = 900;
  const P = { x0: 150, y0: 100, x1: 750, y1: 800 };
  const img = page(W, H, (x, y) => {
    // 手指從畫面左側桌面伸到書頁上
    if (x > 60 && x < 260 && Math.abs(y - 450) < 30) return SKIN[0];
    if (x >= P.x0 && x < P.x1 && y >= P.y0 && y < P.y1) return text(x - P.x0, y - P.y0) ? [40, 40, 40] : PAPER;
    return [60, 55, 50];
  });
  const { quad } = detectPageQuad(img);
  const exp = [[P.x0, P.y0], [P.x1, P.y0], [P.x1, P.y1], [P.x0, P.y1]];
  quad.forEach((q, i) => assert.ok(Math.hypot(q.x - exp[i][0], q.y - exp[i][1]) < 20, `corner ${i}: ${q.x},${q.y}`));
  const [out] = processCapture(img, { mode: 'none' });
  // 校正後左緣中段（原本手指位置）應是紙色
  const p = (Math.round(out.height * 350 / 700) * out.width + 30) * 4;
  assert.ok(out.data[p] > 200 && out.data[p + 2] > 180, `pixel ${out.data.slice(p, p + 3)}`);
});
