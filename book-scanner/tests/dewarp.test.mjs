import test from 'node:test';
import assert from 'node:assert/strict';
import { createImage } from '../js/imaging.js';
import { dewarp, lineCurvature, estimateCurl } from '../js/dewarp.js';

const W = 800, H = 1100;
// 平整頁面：文字行（一段段「字」），行高 14、行距 34
function flat(x, y) {
  const line = y > 80 && y < 1020 && (y - 80) % 34 < 14;
  const word = x > 60 && x < 740 && (x % 23) < 17;
  return line && word ? 30 : 235;
}
// 彎曲：位移只靠近書溝那側變大，上半頁往上翹、下半頁往下彎
function curled(offFn) {
  const img = createImage(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = flat(x, y - offFn(x / W, y / H));
    const p = (y * W + x) * 4;
    img.data[p] = img.data[p + 1] = img.data[p + 2] = v; img.data[p + 3] = 255;
  }
  return img;
}
// 書溝在右側的單頁：越靠右越彎
const gutterRight = (u, t) => 26 * u ** 3 * (t - 0.5) * 2 + 10 * u ** 2;
// 雙頁切出的左頁：書溝（右緣）附近急遽捲曲
const sharpCurl = (u, t) => (34 * Math.exp(-(1 - u) / 0.1) + 6 * u) * ((t - 0.5) * 2.2 + 0.3);

test('單頁模型：把彎曲的文字行拉直', () => {
  const img = curled(gutterRight);
  const before = lineCurvature(img);
  const { image, strength } = dewarp(img, { model: 'single' });
  const after = lineCurvature(image);
  assert.ok(strength > 3, `strength ${strength}`);
  assert.ok(before > 3, `before ${before}`);
  assert.ok(after < before * 0.4, `before ${before.toFixed(2)} after ${after.toFixed(2)}`);
});

test('雙頁模型：書溝附近急遽捲曲時比單頁模型更直', () => {
  const img = curled(sharpCurl);
  const before = lineCurvature(img);
  const spread = lineCurvature(dewarp(img, { model: 'spread', gutterSide: 'right' }).image);
  const single = lineCurvature(dewarp(img, { model: 'single' }).image);
  assert.ok(spread < before * 0.45, `before ${before.toFixed(2)} spread ${spread.toFixed(2)}`);
  assert.ok(spread <= single + 0.05, `spread ${spread.toFixed(2)} single ${single.toFixed(2)}`);
});

test('平整頁面幾乎不變', () => {
  const img = curled(() => 0);
  const curl = estimateCurl(img);
  assert.ok(curl.strength < 1.5, `strength ${curl.strength}`);
  assert.equal(dewarp(img).image, img);
});
