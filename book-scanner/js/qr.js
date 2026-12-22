// QR 碼辨識（jsQR，Apache-2.0，內建於 vendor/jsqr）
/* global jsQR */
import { downscale } from './imaging.js';

const src = new URL('../vendor/jsqr/jsQR.js', import.meta.url).href;
let loading = null;
function load() {
  if (globalThis.jsQR) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('無法載入 QR 碼解碼器'));
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** 由 ImageData 解碼；找不到回傳 null */
export async function decodeQR(img) {
  await load();
  for (const max of [1000, 1600, 600]) {
    const im = downscale(img, max);
    const r = jsQR(im.data, im.width, im.height, { inversionAttempts: 'attemptBoth' });
    if (r && r.data) return { text: r.data, location: r.location };
  }
  return null;
}
