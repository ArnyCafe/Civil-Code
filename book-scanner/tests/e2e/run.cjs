// 端到端測試（Playwright + Chromium）
// 用法：在專案根目錄執行 python3 server.py（或任何靜態伺服器），再執行 node book-scanner/tests/e2e/run.cjs
// 可用 SCANNER_URL 指定網址。測試照片在瀏覽器內合成，不需要外部檔案。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const { execFileSync } = require('child_process');

const URL = process.env.SCANNER_URL || 'http://127.0.0.1:8640/book-scanner/';
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-e2e-'));
const FONT = '"PingFang TC", "Noto Sans TC", "WenQuanYi Zen Hei", sans-serif';

/** 在頁面中合成「手機拍書」照片：深色桌面、書本略旋轉、可加手指與書頁彎曲 */
async function makePhoto(page, kind, opts = {}) {
  return page.evaluate(async ({ kind, FONT, opts }) => {
    const pageCanvas = (lines, pno, size = 40) => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1300;
      const x = c.getContext('2d'); x.fillStyle = '#f7f3ea'; x.fillRect(0, 0, 900, 1300);
      x.fillStyle = '#1a1a1a'; x.font = `${size}px ${FONT}`;
      lines.forEach((l, i) => x.fillText(l, 80, 150 + i * 72));
      if (pno) { x.font = `30px ${FONT}`; x.fillText(String(pno), 430, 1240); }
      return c;
    };
    const TEXT = {
      L: ['第一章　總則', '民法第一條：民事，法律所', '未規定者，依習慣；無習慣', '者，依法理。', '第二條：民事所適用之習慣，', '以不背於公共秩序或善良風', '俗者為限。'],
      R: ['第二章　債', '契約之成立：當事人互相表', '示意思一致者，無論其為明', '示或默示，契約即為成立。', '損害賠償之債，除法律另有', '規定或契約另有訂定外，應', '回復他方損害發生前之原狀。'],
      L2: ['第三章　物權', '物權除依法律或習慣外，不', '得創設。不動產物權，依法', '律行為而取得、設定者，非', '經登記，不生效力。'],
      R2: ['第四章　親屬', '稱血親者，謂己身所從出，', '或從己身所出之血親。'],
      EN: ['Chapter One', 'The law of contracts governs', 'agreements between parties.', 'A contract is formed when', 'an offer is accepted.'],
    };
    let content;
    if (kind.startsWith('spread')) {
      const two = kind === 'spread2';
      const L = pageCanvas(two ? TEXT.L2 : TEXT.L, two ? 3 : 1);
      const R = pageCanvas(two ? TEXT.R2 : TEXT.R, two ? 4 : 2);
      content = document.createElement('canvas'); content.width = 1800; content.height = 1300;
      const x = content.getContext('2d');
      if (opts.curl) {
        // 書頁彎曲：靠近書溝的文字行往上翹（逐欄垂直位移）
        const tmp = document.createElement('canvas'); tmp.width = 1800; tmp.height = 1300;
        const t = tmp.getContext('2d'); t.drawImage(L, 0, 0); t.drawImage(R, 900, 0);
        x.fillStyle = '#f7f3ea'; x.fillRect(0, 0, 1800, 1300);
        for (let col = 0; col < 1800; col += 2) {
          const d = Math.abs(col - 900) / 900; // 0 在書溝
          const off = 40 * Math.exp(-d / 0.12);
          x.drawImage(tmp, col, 0, 2, 1300, col, -off, 2, 1300);
        }
      } else { x.drawImage(L, 0, 0); x.drawImage(R, 900, 0); }
      const g = x.createLinearGradient(860, 0, 940, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(860, 0, 80, 1300);
    } else if (kind === 'toc') {
      content = pageCanvas(['目　錄', '第一章　總則 ………… 1', '第二章　債 ………… 2'], 'iii');
    } else if (kind === 'english') {
      content = pageCanvas(TEXT.EN, 0, 44);
    }
    const W = Math.round(content.width * 1.3), H = Math.round(content.height * 1.3);
    const photo = document.createElement('canvas'); photo.width = W; photo.height = H;
    const x = photo.getContext('2d');
    x.fillStyle = '#3b3530'; x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2); x.rotate(0.05); x.drawImage(content, -content.width / 2, -content.height / 2);
    if (opts.finger) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      const fy = H * 0.55, fx0 = W * 0.02, fx1 = (W - content.width) / 2 + 70;
      const g = x.createLinearGradient(0, fy - 45, 0, fy + 45);
      g.addColorStop(0, '#b77b5c'); g.addColorStop(0.4, '#e2b195'); g.addColorStop(1, '#a86c4f');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(fx0, fy - 45); x.lineTo(fx1, fy - 40); x.arc(fx1, fy, 40, -Math.PI / 2, Math.PI / 2); x.lineTo(fx0, fy + 45); x.closePath(); x.fill();
    }
    return photo.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, { kind, FONT, opts });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, acceptDownloads: true });
  // 假相機：getUserMedia 回傳 canvas 串流，畫面由測試切換（模擬翻頁）
  await ctx.addInitScript(() => {
    const cam = document.createElement('canvas');
    cam.width = 1600; cam.height = 1200;
    window.__cam = { canvas: cam, show: async (b64) => {
      const img = new Image();
      await new Promise((r) => { img.onload = r; img.src = `data:image/jpeg;base64,${b64}`; });
      const x = cam.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, cam.width, cam.height);
      const s = Math.min(cam.width / img.width, cam.height / img.height);
      x.drawImage(img, (cam.width - img.width * s) / 2, (cam.height - img.height * s) / 2, img.width * s, img.height * s);
    } };
    const tick = () => { const x = cam.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.002)'; x.fillRect(0, 0, 1, 1); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => cam.captureStream(15);
  });
  // 假 Claude API：回傳固定譯文
  let claudeCalls = 0;
  await ctx.route('https://api.anthropic.com/v1/messages', async (route) => {
    claudeCalls++;
    const body = JSON.parse(route.request().postData());
    const h = route.request().headers();
    assert.equal(body.model, 'claude-opus-5-5');
    assert.equal(h['x-api-key'], 'test-key');
    await route.fulfill({
      status: 200, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: '第一章\n契約法規範當事人之間的協議。' }] }),
    });
  });

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const answers = [];
  page.on('dialog', (d) => d.accept(answers.shift()));
  await page.goto(URL);
  const shot = (name) => page.screenshot({ path: path.join(OUT, name) });
  const idle = () => page.waitForFunction(() => !window.__scanner.state.busy, null, { timeout: 300000 });
  const photos = {};
  for (const [k, kind, opts] of [['spread', 'spread', { finger: true }], ['toc', 'toc'], ['curl', 'spread', { curl: true }], ['spread2', 'spread2'], ['english', 'english']]) {
    photos[k] = await makePhoto(page, kind, opts);
    fs.writeFileSync(path.join(OUT, `${k}.jpg`), Buffer.from(photos[k], 'base64'));
  }
  await shot('01-library-empty.png');

  // 1. 從相簿匯入跨頁（含手指）→ 自動建立文件、切頁、去手指、自動辨識主題
  await page.setInputFiles('#quickAlbum', path.join(OUT, 'spread.jpg'));
  await page.waitForFunction(() => window.__scanner.state.pages.length === 2 && window.__scanner.state.book.topic, null, { timeout: 120000 });
  await idle();
  const b1 = await page.evaluate(() => ({ code: window.__scanner.state.book.code, topic: window.__scanner.state.book.topic }));
  console.log('文件編號與主題', b1);
  assert.match(b1.code, /^\d{8}-\d{6}$/);
  assert.equal(b1.topic, "第一章 總則");

  // 2. 第 2 次拍攝：目錄頁（單頁）插在最前面
  await page.click('.seg[data-opt="layout"] button[data-v="single"]');
  await page.selectOption('#insertAt', '0');
  await page.setInputFiles('#albumInput', path.join(OUT, 'toc.jpg'));
  await page.waitForFunction(() => window.__scanner.state.pages.length === 3);
  await idle();

  // 3. 第 3 次：相機自動拍攝兩個跨頁（第二個畫面模擬翻頁）
  await page.click('.seg[data-opt="layout"] button[data-v="spread"]');
  await page.selectOption('#insertAt', 'end');
  await page.evaluate((b) => window.__cam.show(b), photos.curl);
  await page.click('#cameraBtn');
  await page.waitForSelector('.cam');
  try {
    await page.waitForFunction(() => document.querySelector('.cam-done b').textContent === '1', null, { timeout: 20000 });
  } catch (e) {
    console.log('相機狀態', await page.evaluate(() => { const v = document.querySelector('.cam video'); return [v.videoWidth, v.readyState, document.querySelector('.cam-hint').textContent]; }));
    await shot('cam-fail.png');
    throw e;
  }
  await shot('02-camera-auto.png');
  await page.evaluate((b) => window.__cam.show(b), photos.spread2);
  await page.waitForFunction(() => document.querySelector('.cam-done b').textContent === '2', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const camCount = await page.$eval('.cam-done b', (e) => e.textContent);
  assert.equal(camCount, '2', '同一頁不應重複自動拍攝');
  await page.click('.cam-done');
  await page.waitForFunction(() => window.__scanner.state.pages.length === 7, null, { timeout: 60000 });
  await idle();
  await shot('03-book.png');

  // 4. 頁碼、辨識、匯入目錄
  await page.click('summary:has-text("頁碼")');
  await page.fill('#bodyStart', '2'); await page.dispatchEvent('#bodyStart', 'change');
  await page.click('#ocrAllBtn');
  await page.waitForFunction(() => window.__scanner.state.pages.every((p) => p.ocr), null, { timeout: 300000 });
  await idle();
  const texts = await page.evaluate(() => window.__scanner.state.pages.map((p) => p.ocr.text));
  texts.forEach((t, i) => console.log(`--- 第 ${i + 1} 張\n${t}`));
  assert.ok(texts[1].includes('依習慣') && texts[2].includes('契約'), 'OCR 應辨識出左右頁內容');
  assert.ok(texts.slice(3).join('').includes('物權'), '相機拍攝的頁面也應辨識');
  await page.click('summary:has-text("目錄")');
  await page.fill('#tocFromPage', '1');
  await page.click('#tocImportBtn');
  await idle();
  const toc = await page.evaluate(() => window.__scanner.state.book.toc);
  console.log('目錄', JSON.stringify(toc));
  assert.equal(toc.length, 2, '應從目錄頁匯入 2 筆');
  await page.check('#addCover'); await page.check('#addTocPage');

  const save = async (btn, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click(btn)]);
    await dl.saveAs(path.join(OUT, name));
    console.log('下載', dl.suggestedFilename());
  };
  await save('#exportPdfBtn', 'book.pdf');
  await save('#exportEpubBtn', 'book.epub');
  await save('#exportTxtBtn', 'book.txt');
  await save('#exportZipBtn', 'book.zip');

  // 頁面編輯畫面
  await page.click('.page-thumb[data-i="1"]');
  await page.waitForTimeout(400);
  await shot('04-editor.png');
  await page.click('#pageDialog button[value="close"]');

  // 5. 回文件庫：表格、格狀、資料夾、多選、刪除與復原
  await page.click('#backBtn');
  await page.waitForSelector('#docTable tbody tr');
  await shot('05-library-table.png');
  const rowText = await page.$eval('#docTable tbody tr', (e) => e.textContent);
  assert.match(rowText, /\d{8}-\d{6}/);
  await page.click('#menuBtn'); await shot('06-menu.png');
  await page.click('[data-menu="view:grid"]');
  await page.waitForSelector('#docGrid:not([hidden]) .doc-card');
  await shot('07-library-grid.png');
  await page.click('#menuBtn'); await page.click('[data-menu="view:list"]');
  answers.push('法律');
  await page.click('#menuBtn'); await page.click('[data-menu="newFolder"]');
  await page.waitForSelector('.folder-row');

  // 6. 文字工具：相機手動快門 → 英文辨識 → 翻譯（Claude，模擬回應）→ 存成文件
  await page.click('#settingsBtn');
  await page.selectOption('[data-set="translateProvider"]', 'claude');
  await page.fill('[data-set="claudeKey"]', 'test-key'); await page.dispatchEvent('[data-set="claudeKey"]', 'change');
  await page.selectOption('#setLang', 'eng');
  await shot('08-settings.png');
  await page.click('#settingsSheet [data-close]');
  await page.click('#toolsBtn'); await shot('09-tools.png');
  await page.evaluate((b) => window.__cam.show(b), photos.english);
  await page.click('[data-tool="text"]');
  await page.waitForSelector('.cam');
  await page.click('.cam-seg[data-opt="auto"] button[data-v="manual"]');
  await page.waitForTimeout(600);
  await page.click('.cam-shutter');
  await page.click('.cam-done');
  await page.waitForFunction(() => /contract/i.test(document.querySelector('#textOut').value), null, { timeout: 120000 });
  await idle();
  console.log('文字工具：', await page.inputValue('#textOut'));
  await page.click('#textTranslate');
  await page.waitForFunction(() => /契約法/.test(document.querySelector('#textTrans').value), null, { timeout: 30000 });
  await shot('10-text-tool.png');
  await page.click('#textSave');
  await page.waitForSelector('#bookView:not([hidden])');
  await idle();
  // 英文文件 → 翻譯全部 → EPUB（譯文）
  await page.click('#translateAllBtn');
  await idle();
  await page.selectOption('#textContent', 'both');
  await save('#exportEpubBtn', 'english.epub');
  assert.ok(claudeCalls >= 1, '應呼叫翻譯 API');

  // 7. QR 碼
  await page.click('#backBtn');
  await page.click('#toolsBtn'); await page.click('[data-tool="qr"]');
  await page.setInputFiles('#qrFile', '/tmp/e2e/qr_photo.jpg');
  await page.waitForFunction(() => /example\.com/.test(document.querySelector('#qrResult').textContent), null, { timeout: 20000 });
  await shot('11-qr.png');
  await page.click('#qrSheet [data-close]');

  // 8. 多選 → 刪除 → 最近刪除 → 復原
  await page.click('#menuBtn'); await page.click('[data-menu="select"]');
  await page.click('#docTable tbody tr');
  await page.click('[data-sel="delete"]');
  await page.waitForFunction(() => document.querySelectorAll('#docTable tbody tr').length === 1);
  await page.click('#menuBtn'); await page.click('[data-menu="trash"]');
  await page.waitForSelector('#trashList [data-trash="restore"]');
  await shot('12-trash.png');
  await page.click('#trashList [data-trash="restore"]');
  await page.click('#trashSheet [data-close]');
  await page.waitForFunction(() => document.querySelectorAll('#docTable tbody tr').length === 2);

  const real = errors.filter((e) => !/^Warning: Parameter not found|^Estimating resolution|^Error in (boxClipToRectangle|pixScanForForeground)|^Detected \d+ diacritics/.test(e));
  console.log('錯誤', JSON.stringify(real));
  assert.deepEqual(real, []);
  await browser.close();

  // 檢查輸出檔
  const txt = execFileSync('pdftotext', [path.join(OUT, 'book.pdf'), '-']).toString();
  assert.ok(txt.includes('依習慣') && txt.includes('物權'), 'PDF 應可搜尋');
  const epub = execFileSync('python3', ['-c', `
import zipfile, sys, json, xml.dom.minidom as m
z = zipfile.ZipFile(sys.argv[1]); n = z.namelist()
for f in n:
    if f.endswith(('.xhtml', '.opf', '.xml')): m.parseString(z.read(f))
print(json.dumps({"names": n, "text": "".join(z.read(f).decode() for f in n if f.endswith('.xhtml'))}, ensure_ascii=False))
`, path.join(OUT, 'book.epub')]).toString();
  const ep = JSON.parse(epub);
  assert.equal(ep.names[0], 'mimetype');
  assert.ok(ep.text.includes('第一章') && ep.text.includes('依習慣'), 'EPUB 應含內文與目錄章節');
  const ep2 = execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print("".join(z.read(f).decode() for f in z.namelist() if f.endswith(".xhtml")))', path.join(OUT, 'english.epub')]).toString();
  assert.ok(ep2.includes('契約法') && /contract/i.test(ep2), '英文 EPUB 應含原文與譯文');
  console.log('✅ e2e 通過，輸出在', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
