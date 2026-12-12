const { chromium } = require('playwright');
const fs = require('fs');
const { execFileSync } = require('child_process');
const path = require('path');
const os = require('os');
const assert = require('assert');
// 用法：先在專案根目錄執行 python3 server.py（或任何靜態伺服器），再執行 node book-scanner/tests/e2e/run.cjs
const URL = process.env.SCANNER_URL || 'http://127.0.0.1:8640/book-scanner/';
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-e2e-'));
const FONT = '"PingFang TC", "Noto Sans TC", "WenQuanYi Zen Hei", sans-serif';

async function makePhoto(page, kind) {
  return page.evaluate(async ({ kind, FONT }) => {
    const pageCanvas = (lines, pno) => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1300;
      const x = c.getContext('2d'); x.fillStyle = '#f7f3ea'; x.fillRect(0, 0, 900, 1300);
      x.fillStyle = '#1a1a1a'; x.font = `40px ${FONT}`;
      lines.forEach((l, i) => x.fillText(l, 80, 150 + i * 72));
      if (pno) { x.font = `30px ${FONT}`; x.fillText(String(pno), 430, 1240); }
      return c;
    };
    let content;
    if (kind === 'spread') {
      const L = pageCanvas(['第一章　總則', '民法第一條：民事，法律所', '未規定者，依習慣；無習慣', '者，依法理。', '第二條：民事所適用之習慣，', '以不背於公共秩序或善良風', '俗者為限。'], 1);
      const R = pageCanvas(['第二章　債', '契約之成立：當事人互相表', '示意思一致者，無論其為明', '示或默示，契約即為成立。', '損害賠償之債，除法律另有', '規定或契約另有訂定外，應', '回復他方損害發生前之原狀。'], 2);
      content = document.createElement('canvas'); content.width = 1800; content.height = 1300;
      const x = content.getContext('2d'); x.drawImage(L, 0, 0); x.drawImage(R, 900, 0);
      const g = x.createLinearGradient(860, 0, 940, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(860, 0, 80, 1300);
    } else {
      content = pageCanvas(['目　錄', '第一章　總則 ………… 1', '第二章　債 ………… 2'], 'iii');
    }
    // 拍照：深色桌面、書本略旋轉
    const W = Math.round(content.width * 1.3), H = Math.round(content.height * 1.3);
    const photo = document.createElement('canvas'); photo.width = W; photo.height = H;
    const x = photo.getContext('2d');
    x.fillStyle = '#3b3530'; x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2); x.rotate(0.05); x.drawImage(content, -content.width / 2, -content.height / 2);
    if (kind === 'spread') {
      // 壓書的手指：從左側桌面伸到左頁頁緣（膚色漸層＋指甲）
      x.setTransform(1, 0, 0, 1, 0, 0);
      const fy = H * 0.55, fx0 = W * 0.02, fx1 = (W - content.width) / 2 + 70;
      const g = x.createLinearGradient(0, fy - 45, 0, fy + 45);
      g.addColorStop(0, '#b77b5c'); g.addColorStop(0.4, '#e2b195'); g.addColorStop(1, '#a86c4f');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(fx0, fy - 45); x.lineTo(fx1, fy - 40); x.arc(fx1, fy, 40, -Math.PI / 2, Math.PI / 2); x.lineTo(fx0, fy + 45); x.closePath(); x.fill();
      x.fillStyle = '#f0cdbd'; x.beginPath(); x.ellipse(fx1 + 8, fy, 24, 28, 0, 0, Math.PI * 2); x.fill();
    }
    return photo.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, { kind, FONT });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(URL);
  fs.writeFileSync(OUT + '/spread.jpg', Buffer.from(await makePhoto(page, 'spread'), 'base64'));
  fs.writeFileSync(OUT + '/toc.jpg', Buffer.from(await makePhoto(page, 'toc'), 'base64'));

  await page.click('#newBookBtn');
  await page.fill('[data-field="title"]', '民法測試本');
  await page.dispatchEvent('[data-field="title"]', 'change');
  await page.fill('[data-field="author"]', '測試作者');
  await page.dispatchEvent('[data-field="author"]', 'change');
  await page.fill('[data-field="edition"]', '第三版');
  await page.dispatchEvent('[data-field="edition"]', 'change');

  // 第 1 次拍攝：跨頁（彩色模式，才能檢查手指是否去除乾淨）
  await page.click('.seg[data-opt="mode"] button[data-v="color"]');
  await page.setInputFiles('#albumInput', OUT + '/spread.jpg');
  await page.waitForFunction(() => window.__scanner.state.pages.length === 2 && !window.__scanner.state.busy);
  // 第 2 次拍攝：目錄頁（單頁），插在最前面
  await page.click('.seg[data-opt="layout"] button[data-v="single"]');
  await page.selectOption('#insertAt', '0');
  await page.setInputFiles('#albumInput', OUT + '/toc.jpg');
  await page.waitForFunction(() => window.__scanner.state.pages.length === 3 && !window.__scanner.state.busy);
  const skinLeft = await page.evaluate(async () => {
    const im = await import('./js/imaging.js');
    const rd = await import('./js/render.js');
    const { state, store } = window.__scanner;
    const out = [];
    for (const p of state.pages) {
      const img = await rd.blobToImageData(await store.getBlob(p.imageKey));
      out.push(im.skinMask(img).reduce((a, b) => a + b, 0));
    }
    return out;
  });
  console.log('skin pixels per page', JSON.stringify(skinLeft));
  assert.ok(skinLeft.every((n) => n < 50), '處理後頁面不應留下手指');
  const dims = await page.evaluate(() => window.__scanner.state.pages.map((p) => [p.width, p.height, p.half, p.sessionId.slice(0, 4)]));
  console.log('pages', JSON.stringify(dims));
  await page.screenshot({ path: OUT + '/book.png', fullPage: true });

  // 頁碼：正文從第 2 張開始，頁碼 1
  await page.click('summary:has-text("頁碼")');
  await page.fill('#bodyStart', '2'); await page.dispatchEvent('#bodyStart', 'change');

  // 全部 OCR
  const t0 = Date.now();
  await page.click('#ocrAllBtn');
  await page.waitForFunction(() => !window.__scanner.state.busy && window.__scanner.state.pages.every((p) => p.ocr), null, { timeout: 300000 });
  console.log('OCR 秒數', (Date.now() - t0) / 1000);
  const texts = await page.evaluate(() => window.__scanner.state.pages.map((p) => p.ocr.text));
  texts.forEach((t, i) => console.log(`--- page ${i + 1}\n${t}`));

  // 從第 1 張匯入目錄
  await page.click('summary:has-text("目錄")');
  await page.fill('#tocFromPage', '1');
  await page.click('#tocImportBtn');
  await page.waitForFunction(() => !window.__scanner.state.busy);
  const toc = await page.evaluate(() => window.__scanner.state.book.toc);
  console.log('toc', JSON.stringify(toc));
  assert.ok(texts[1].includes('依習慣') && texts[2].includes('契約'), 'OCR 應辨識出左右頁內容');
  assert.equal(toc.length, 2, '應從目錄頁匯入 2 筆');
  await page.check('#addCover'); await page.check('#addTocPage');

  const save = async (btn, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click(btn)]);
    await dl.saveAs(`${OUT}/${name}`);
    console.log('download', dl.suggestedFilename());
  };
  await save('#exportPdfBtn', 'book.pdf');
  await save('#exportTxtBtn', 'book.txt');
  await save('#exportZipBtn', 'book.zip');

  // 頁面編輯器截圖
  await page.click('.page-thumb[data-i="1"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + '/editor.png' });
  await page.click('#pageDialog button[value="close"]');
  await page.click('#backBtn');
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/library.png' });
  const real = errors.filter((e) => !/^Warning: Parameter not found|^Estimating resolution|^Error in (boxClipToRectangle|pixScanForForeground)/.test(e));
  console.log('errors', JSON.stringify(real));
  assert.deepEqual(real, []);
  await browser.close();
  console.log(execFileSync('pdfinfo', [OUT + '/book.pdf']).toString());
  const txt = execFileSync('pdftotext', [OUT + '/book.pdf', '-']).toString();
  console.log(txt);
  assert.ok(txt.includes('依習慣') && txt.includes('民法測試本'), 'PDF 應可搜尋');
  console.log('✅ e2e 通過，輸出在', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
