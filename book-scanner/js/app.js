// 書籍掃描器：介面與流程
import * as store from './store.js';
import { detectPageQuad, warpPerspective, findGutter, splitSpread, enhance, rotate90, removeSpecks, removeFingers } from './imaging.js';
import { buildPdf } from './pdf.js';
import { makeZip } from './zip.js';
import {
  printedLabels, pdfPageLabels, outlineFromToc, parseTocText, bookPlainText, safeFileName, mergePageLists,
} from './book.js';
import {
  fileToImageData, imageDataToCanvas, canvasToBlob, blobToImageData, thumbnail,
  renderCoverPage, renderTocPages, shareOrDownload,
} from './render.js';
import * as ocr from './ocr.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const state = { book: null, pages: [], merging: null, busy: false };

// ---------- 共用 ----------
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

function setProgress(frac, label) {
  const p = $('#progress');
  if (frac == null) { p.hidden = true; return; }
  p.hidden = false;
  $('.bar', p).style.width = `${Math.round(frac * 100)}%`;
  $('.label', p).textContent = label || '';
}

async function busy(fn) {
  if (state.busy) { toast('正在處理中，請稍候'); return; }
  state.busy = true;
  document.body.classList.add('busy');
  try { return await fn(); } catch (e) {
    console.error(e);
    toast(`發生錯誤：${e.message || e}`, 5000);
  } finally {
    state.busy = false;
    document.body.classList.remove('busy');
    setProgress(null);
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtDate = (t) => new Date(t).toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// ---------- 書庫 ----------
async function showLibrary() {
  state.book = null;
  $('#libraryView').hidden = false;
  $('#bookView').hidden = true;
  $('#backBtn').hidden = true;
  $('#viewTitle').textContent = '書籍掃描器';
  const books = await store.listBooks();
  const counts = await Promise.all(books.map((b) => store.listPages(b.id).then((p) => p.length)));
  const merging = state.merging;
  $('#bookList').innerHTML = books.map((b, i) => `
    <li data-id="${b.id}">
      ${merging ? `<input type="checkbox" class="merge-check" data-id="${b.id}" ${merging.includes(b.id) ? 'checked' : ''}>` : ''}
      <div class="book-meta">
        <strong>${esc(b.title || '未命名書籍')}</strong>
        <span class="muted small">${esc([b.author, b.edition].filter(Boolean).join('・'))}</span>
        <span class="muted small">${counts[i]} 頁・${(b.sessions || []).length} 次拍攝・${fmtDate(b.updatedAt)}</span>
      </div>
      ${merging ? `<span class="merge-order">${merging.includes(b.id) ? merging.indexOf(b.id) + 1 : ''}</span>` : '<span class="chev">›</span>'}
    </li>`).join('');
  $('#emptyLibrary').hidden = books.length > 0;
  $('#mergeBar').hidden = !merging;
  const u = await store.usage();
  $('#storageInfo').textContent = u ? `本機已使用 ${(u.usage / 1048576).toFixed(1)} MB` : '';
}

$('#bookList').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  if (state.merging) {
    const id = li.dataset.id;
    const i = state.merging.indexOf(id);
    if (i >= 0) state.merging.splice(i, 1); else state.merging.push(id);
    showLibrary();
    return;
  }
  openBook(li.dataset.id);
});

$('#newBookBtn').addEventListener('click', async () => {
  const b = await store.newBook();
  await openBook(b.id);
  $('[data-field="title"]').focus();
});

$('#mergeModeBtn').addEventListener('click', () => { state.merging = []; showLibrary(); });
$('#mergeCancelBtn').addEventListener('click', () => { state.merging = null; showLibrary(); });
$('#mergeDoBtn').addEventListener('click', () => busy(async () => {
  const ids = state.merging;
  if (!ids || ids.length < 2) { toast('請至少勾選兩本'); return; }
  const target = await store.getBook(ids[0]);
  let pages = await store.listPages(target.id);
  for (const id of ids.slice(1)) {
    const other = await store.getBook(id);
    const more = await store.listPages(id);
    pages = mergePageLists(pages, more, target.id);
    target.sessions = [...(target.sessions || []), ...(other.sessions || [])];
    if (!target.toc.length && other.toc && other.toc.length) target.toc = other.toc;
  }
  await store.savePages(pages);
  await store.saveBook(target);
  for (const id of ids.slice(1)) {
    const b = await store.getBook(id);
    if (b) await store.deleteBook(id); // 頁面已移走，只刪書本紀錄
  }
  state.merging = null;
  toast(`已合併成「${target.title || '未命名書籍'}」，共 ${pages.length} 頁`);
  await openBook(target.id);
}));

$('#backBtn').addEventListener('click', () => showLibrary());

// ---------- 單本書 ----------
async function openBook(id) {
  state.book = await store.getBook(id);
  state.pages = await store.listPages(id);
  $('#libraryView').hidden = true;
  $('#bookView').hidden = false;
  $('#backBtn').hidden = false;
  renderBook();
  window.scrollTo(0, 0);
}

function renderBook() {
  const b = state.book;
  $('#viewTitle').textContent = b.title || '未命名書籍';
  $$('[data-field]').forEach((el) => { el.value = b[el.dataset.field] ?? ''; });
  $$('.seg[data-opt]').forEach((seg) => {
    $$('button', seg).forEach((btn) => btn.classList.toggle('on', btn.dataset.v === b[seg.dataset.opt]));
  });
  $('#bodyStart').value = b.numbering.bodyStart;
  $('#startNumber').value = b.numbering.startNumber;
  $('#frontStyle').value = b.numbering.frontStyle;
  $('#addCover').checked = !!b.addCover;
  $('#removeFingers').checked = b.removeFingers !== false;
  $('#addTocPage').checked = !!b.addTocPage;
  $('#sessionList').innerHTML = (b.sessions || []).map((s, i) => `<li>第 ${i + 1} 次拍攝：${fmtDate(s.at)}，${s.count} 頁</li>`).join('');
  renderPages();
  renderToc();
}

function renderPages() {
  const labels = printedLabels(state.pages.length, state.book.numbering);
  $('#pageCount').textContent = `共 ${state.pages.length} 頁，已辨識 ${state.pages.filter((p) => p.ocr).length} 頁`;
  $('#pageGrid').innerHTML = state.pages.map((p, i) => `
    <button class="page-thumb" data-i="${i}">
      <img src="${p.thumb}" alt="">
      <span class="num">${i + 1}${labels[i] ? `｜p.${esc(labels[i])}` : ''}</span>
      ${p.ocr ? '<span class="badge ok">文</span>' : ''}
    </button>`).join('');
  const sel = $('#insertAt');
  const prev = sel.value;
  sel.innerHTML = '<option value="end">最後面</option><option value="0">最前面</option>'
    + state.pages.map((_, i) => `<option value="${i + 1}">第 ${i + 1} 張之後</option>`).join('');
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

$('#pageGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.page-thumb');
  if (btn) openPageEditor(+btn.dataset.i);
});

$$('[data-field]').forEach((el) => el.addEventListener('change', async () => {
  const v = el.type === 'number' ? (el.value ? +el.value : '') : el.value.trim();
  state.book[el.dataset.field] = v;
  await store.saveBook(state.book);
  $('#viewTitle').textContent = state.book.title || '未命名書籍';
}));

$$('.seg[data-opt]').forEach((seg) => seg.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.book[seg.dataset.opt] = btn.dataset.v;
  if (seg.dataset.opt === 'script') state.book.rtl = btn.dataset.v === 'vertical';
  await store.saveBook(state.book);
  renderBook();
}));

for (const [id, key] of [['#bodyStart', 'bodyStart'], ['#startNumber', 'startNumber'], ['#frontStyle', 'frontStyle']]) {
  $(id).addEventListener('change', async () => {
    const v = $(id).value;
    state.book.numbering[key] = key === 'frontStyle' ? v : (parseInt(v, 10) || (key === 'bodyStart' ? 1 : 0));
    await store.saveBook(state.book);
    renderPages();
  });
}
$('#removeFingers').addEventListener('change', async () => { state.book.removeFingers = $('#removeFingers').checked; await store.saveBook(state.book); });
for (const id of ['addCover', 'addTocPage']) {
  $(`#${id}`).addEventListener('change', async () => { state.book[id] = $(`#${id}`).checked; await store.saveBook(state.book); });
}

$('#deleteBookBtn').addEventListener('click', async () => {
  if (!confirm(`確定刪除「${state.book.title || '未命名書籍'}」與全部 ${state.pages.length} 頁？`)) return;
  await store.deleteBook(state.book.id);
  showLibrary();
});

// ---------- 拍攝與影像處理 ----------
/** 由原始照片與參數產生頁面影像 */
function runPipeline(src, cap, rtl) {
  const img = rotate90(src, cap.rotation || 0);
  const quad = cap.quad || detectPageQuad(img).quad;
  let flat = warpPerspective(img, quad);
  let fingers = 0;
  if (cap.fingers !== false) { const r = removeFingers(flat); flat = r.image; fingers = r.count; }
  let outs = [flat];
  let gutter = cap.gutter;
  if (cap.layout === 'spread') {
    if (gutter == null) gutter = findGutter(flat).x / flat.width;
    outs = splitSpread(flat, Math.round(gutter * flat.width));
    if (rtl) outs.reverse();
  }
  return { quad, gutter, fingers, images: outs.map((o) => (cap.mode === 'none' ? o : enhance(o, cap.mode))) };
}

async function storePageImage(img, page) {
  const canvas = imageDataToCanvas(img);
  const blob = await canvasToBlob(canvas, 'image/jpeg', page.capture.mode === 'bw' ? 0.75 : 0.85);
  page.imageKey = page.imageKey || `img:${store.uid()}`;
  await store.putBlob(page.imageKey, blob);
  page.width = img.width;
  page.height = img.height;
  page.thumb = thumbnail(canvas);
  page.ocr = null;
}

function renumber() { state.pages.forEach((p, i) => { p.order = i; }); }

async function importFiles(files) {
  if (!files.length) return;
  await busy(async () => {
    const b = state.book;
    const session = { id: store.uid(), at: Date.now(), count: 0 };
    const where = $('#insertAt').value;
    let insertIndex = where === 'end' ? state.pages.length : +where;
    const added = [];
    let fingerShots = 0;
    for (let fi = 0; fi < files.length; fi++) {
      setProgress(fi / files.length, `處理第 ${fi + 1}／${files.length} 張照片…`);
      await new Promise((r) => setTimeout(r, 30)); // 讓進度列先畫出來
      const src = await fileToImageData(files[fi]);
      const sourceKey = `src:${store.uid()}`;
      await store.putBlob(sourceKey, await canvasToBlob(imageDataToCanvas(src), 'image/jpeg', 0.9));
      const cap = { layout: b.layout, mode: b.mode, rotation: 0, quad: null, gutter: null, fingers: b.removeFingers !== false };
      const res = runPipeline(src, cap, b.rtl);
      cap.quad = res.quad; cap.gutter = res.gutter;
      if (res.fingers) fingerShots++;
      const captureId = store.uid();
      for (let h = 0; h < res.images.length; h++) {
        const page = { id: store.uid(), bookId: b.id, sessionId: session.id, captureId, half: h, sourceKey, capture: { ...cap }, ocr: null };
        await storePageImage(res.images[h], page);
        state.pages.splice(insertIndex++, 0, page);
        added.push(page);
      }
    }
    session.count = added.length;
    b.sessions = [...(b.sessions || []), session];
    renumber();
    await store.savePages(state.pages);
    await store.saveBook(b);
    renderBook();
    toast(`新增 ${added.length} 頁${fingerShots ? `（${fingerShots} 張照片已去除手指）` : ''}`);
  });
}

for (const id of ['#cameraInput', '#albumInput']) {
  $(id).addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    await importFiles(files);
  });
}

// ---------- 頁面編輯 ----------
const ed = { index: -1, src: null, cap: null, scale: 1, drag: null, canvas: null };

async function openPageEditor(i) {
  const page = state.pages[i];
  ed.index = i;
  ed.page = page;
  ed.cap = JSON.parse(JSON.stringify(page.capture));
  ed.src = await blobToImageData(await store.getBlob(page.sourceKey));
  ed.rotated = rotate90(ed.src, ed.cap.rotation || 0);
  const labels = printedLabels(state.pages.length, state.book.numbering);
  $('#pdTitle').textContent = `第 ${i + 1} 張${labels[i] ? `（p.${labels[i]}）` : ''}`;
  $('#pdMode').value = ed.cap.mode;
  $('#pdFingers').checked = ed.cap.fingers !== false;
  $$('#pdLayout button').forEach((b) => b.classList.toggle('on', b.dataset.v === ed.cap.layout));
  $('#pdOcrText').value = page.ocr ? page.ocr.text : '';
  $('#pdOcrInfo').textContent = page.ocr ? `信心度 ${page.ocr.confidence}%` : '';
  $('#pdResult').innerHTML = `<img src="${page.thumb}" alt="">`;
  switchTab('crop');
  $('#pageDialog').showModal();
  drawEditor();
}

function drawEditor() {
  const c = $('#pdCanvas');
  const img = ed.rotated;
  const maxW = Math.min(window.innerWidth - 40, 900), maxH = window.innerHeight * 0.55;
  ed.scale = Math.min(maxW / img.width, maxH / img.height, 1);
  c.width = Math.round(img.width * ed.scale);
  c.height = Math.round(img.height * ed.scale);
  const ctx = c.getContext('2d');
  if (!ed.bg || ed.bg.src !== img) {
    ed.bg = { src: img, canvas: imageDataToCanvas(img) };
  }
  ctx.drawImage(ed.bg.canvas, 0, 0, c.width, c.height);
  const q = ed.cap.quad.map((p) => ({ x: p.x * ed.scale, y: p.y * ed.scale }));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.rect(0, 0, c.width, c.height);
  ctx.moveTo(q[0].x, q[0].y); q.slice(1).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath();
  ctx.fill('evenodd');
  ctx.strokeStyle = '#3fa9ff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); q.slice(1).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
  if (ed.cap.layout === 'spread') {
    const g = ed.cap.gutter ?? 0.5;
    const top = lerp(q[0], q[1], g), bot = lerp(q[3], q[2], g);
    ctx.setLineDash([8, 6]); ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke(); ctx.setLineDash([]);
    const mid = lerp(top, bot, 0.5);
    handle(ctx, mid, '#ffb02e');
  }
  q.forEach((p) => handle(ctx, p, '#3fa9ff'));
}

const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
function handle(ctx, p, color) {
  ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function pointerPos(e) {
  const r = $('#pdCanvas').getBoundingClientRect();
  const sx = $('#pdCanvas').width / r.width;
  return { x: (e.clientX - r.left) * sx / ed.scale, y: (e.clientY - r.top) * sx / ed.scale };
}

$('#pdCanvas').addEventListener('pointerdown', (e) => {
  const p = pointerPos(e);
  const tol = 30 / ed.scale;
  let best = null, bestD = tol;
  ed.cap.quad.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bestD) { bestD = d; best = i; } });
  if (ed.cap.layout === 'spread') {
    const q = ed.cap.quad, g = ed.cap.gutter ?? 0.5;
    const mid = lerp(lerp(q[0], q[1], g), lerp(q[3], q[2], g), 0.5);
    if (Math.hypot(mid.x - p.x, mid.y - p.y) < bestD) best = 'gutter';
  }
  if (best === null) return;
  ed.drag = best;
  $('#pdCanvas').setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('#pdCanvas').addEventListener('pointermove', (e) => {
  if (ed.drag === null) return;
  const p = pointerPos(e);
  const img = ed.rotated;
  if (ed.drag === 'gutter') {
    const q = ed.cap.quad;
    const l = lerp(q[0], q[3], 0.5), r = lerp(q[1], q[2], 0.5);
    const t = ((p.x - l.x) * (r.x - l.x) + (p.y - l.y) * (r.y - l.y)) / ((r.x - l.x) ** 2 + (r.y - l.y) ** 2);
    ed.cap.gutter = Math.max(0.2, Math.min(0.8, t));
  } else {
    ed.cap.quad[ed.drag] = { x: Math.max(0, Math.min(img.width, p.x)), y: Math.max(0, Math.min(img.height, p.y)) };
  }
  drawEditor();
});
const endDrag = () => { ed.drag = null; };
$('#pdCanvas').addEventListener('pointerup', endDrag);
$('#pdCanvas').addEventListener('pointercancel', endDrag);

$('#pdLayout').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  ed.cap.layout = b.dataset.v;
  if (ed.cap.layout === 'spread' && ed.cap.gutter == null) ed.cap.gutter = 0.5;
  $$('#pdLayout button').forEach((x) => x.classList.toggle('on', x === b));
  drawEditor();
});
$('#pdRotate').addEventListener('click', () => {
  ed.cap.rotation = ((ed.cap.rotation || 0) + 1) % 4;
  ed.rotated = rotate90(ed.src, ed.cap.rotation);
  ed.cap.quad = detectPageQuad(ed.rotated).quad;
  drawEditor();
});
$('#pdDetect').addEventListener('click', () => {
  const r = detectPageQuad(ed.rotated);
  ed.cap.quad = r.quad;
  if (ed.cap.layout === 'spread') {
    const flat = warpPerspective(ed.rotated, r.quad);
    ed.cap.gutter = findGutter(flat).x / flat.width;
  }
  toast(r.confidence ? `已偵測（可信度 ${Math.round(r.confidence * 100)}%）` : '偵測不到頁緣，已改為整張');
  drawEditor();
});
$('#pdFull').addEventListener('click', () => {
  const { width: w, height: h } = ed.rotated;
  ed.cap.quad = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  drawEditor();
});
$('#pdMode').addEventListener('change', () => { ed.cap.mode = $('#pdMode').value; });
$('#pdFingers').addEventListener('change', () => { ed.cap.fingers = $('#pdFingers').checked; });

$('#pdApply').addEventListener('click', () => busy(async () => {
  const res = runPipeline(ed.src, ed.cap, state.book.rtl);
  ed.cap.gutter = res.gutter;
  const siblings = state.pages.filter((p) => p.captureId === ed.page.captureId).sort((a, b) => a.half - b.half);
  const firstIndex = state.pages.indexOf(siblings[0]);
  // 多的刪掉、少的補上
  for (const extra of siblings.slice(res.images.length)) {
    state.pages.splice(state.pages.indexOf(extra), 1);
    await store.deletePage(extra);
  }
  for (let h = 0; h < res.images.length; h++) {
    let page = siblings[h];
    if (!page) {
      page = { ...siblings[0], id: store.uid(), half: h, imageKey: null };
      state.pages.splice(firstIndex + h, 0, page);
    }
    page.capture = { ...ed.cap };
    await storePageImage(res.images[h], page);
  }
  renumber();
  await store.savePages(state.pages);
  $('#pdResult').innerHTML = state.pages.filter((p) => p.captureId === ed.page.captureId).map((p) => `<img src="${p.thumb}" alt="">`).join('');
  renderPages();
  toast(`已套用${res.fingers ? `，去除 ${res.fingers} 處手指` : ''}（此照片的頁面需重新 OCR）`);
}));

function switchTab(tab) {
  $$('.pd-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#pdCrop').hidden = tab !== 'crop';
  $('#pdText').hidden = tab !== 'text';
}
$('.pd-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) switchTab(b.dataset.tab); });

$('#pdOcr').addEventListener('click', () => busy(async () => {
  const page = state.pages[ed.index];
  await ocrPage(page, (m) => { $('#pdOcrInfo').textContent = ocrStatus(m); });
  await store.savePage(page);
  $('#pdOcrText').value = page.ocr.text;
  $('#pdOcrInfo').textContent = `信心度 ${page.ocr.confidence}%`;
  renderPages();
}));
$('#pdSaveText').addEventListener('click', async () => {
  const page = state.pages[ed.index];
  const text = $('#pdOcrText').value;
  page.ocr = { ...(page.ocr || { lines: [], width: page.width, height: page.height, confidence: 100 }), text, edited: true };
  await store.savePage(page);
  renderPages();
  toast('已儲存文字（TXT 輸出會使用修改後的文字）');
});

async function movePage(delta) {
  const i = ed.index, j = i + delta;
  if (j < 0 || j >= state.pages.length) return;
  [state.pages[i], state.pages[j]] = [state.pages[j], state.pages[i]];
  renumber();
  await store.savePages(state.pages);
  ed.index = j;
  $('#pdTitle').textContent = `第 ${j + 1} 張`;
  renderPages();
}
$('#pdPrev').addEventListener('click', () => movePage(-1));
$('#pdNext').addEventListener('click', () => movePage(1));
$('#pdDelete').addEventListener('click', async () => {
  if (!confirm('刪除此頁？')) return;
  const [page] = state.pages.splice(ed.index, 1);
  await store.deletePage(page);
  renumber();
  await store.savePages(state.pages);
  $('#pageDialog').close();
  renderPages();
});

// ---------- OCR ----------
function ocrStatus(m) {
  const names = { 'loading tesseract core': '載入 OCR 引擎', 'initializing tesseract': '初始化', 'loading language traineddata': '載入中文模型', 'initializing api': '準備中', 'recognizing text': '辨識文字' };
  return `${names[m.status] || m.status} ${m.progress ? Math.round(m.progress * 100) + '%' : ''}`;
}

async function ocrPage(page, onProgress) {
  const blob = await store.getBlob(page.imageKey);
  page.ocr = await ocr.recognize(blob, { script: state.book.script, width: page.width, height: page.height, onProgress });
}

async function ocrMissing() {
  const todo = state.pages.filter((p) => !p.ocr);
  for (let k = 0; k < todo.length; k++) {
    const label = `辨識第 ${state.pages.indexOf(todo[k]) + 1} 張（${k + 1}／${todo.length}）`;
    setProgress(k / todo.length, label);
    await ocrPage(todo[k], (m) => setProgress((k + (m.status === 'recognizing text' ? m.progress : 0)) / todo.length, `${label}：${ocrStatus(m)}`));
    await store.savePage(todo[k]);
    renderPages();
  }
  return todo.length;
}

$('#ocrAllBtn').addEventListener('click', () => busy(async () => {
  const n = await ocrMissing();
  toast(n ? `已辨識 ${n} 頁` : '所有頁面都已辨識');
}));

// ---------- 目錄 ----------
function renderToc() {
  const toc = state.book.toc || [];
  $('#tocBody').innerHTML = toc.map((e, i) => `
    <tr data-i="${i}">
      <td><input data-k="title" value="${esc(e.title)}"></td>
      <td><input data-k="page" value="${esc(e.page)}" class="narrow"></td>
      <td><select data-k="level">${[1, 2, 3].map((l) => `<option ${+e.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><button class="icon-btn" data-del aria-label="刪除">✕</button></td>
    </tr>`).join('') || '<tr><td colspan="4" class="muted small">尚無目錄。可手動新增，或拍下書的目錄頁、OCR 後匯入。</td></tr>';
}
$('#tocBody').addEventListener('change', async (e) => {
  const tr = e.target.closest('tr');
  const k = e.target.dataset.k;
  if (!tr || !k) return;
  const entry = state.book.toc[+tr.dataset.i];
  entry[k] = k === 'level' ? +e.target.value : e.target.value.trim();
  await store.saveBook(state.book);
});
$('#tocBody').addEventListener('click', async (e) => {
  if (!e.target.closest('[data-del]')) return;
  state.book.toc.splice(+e.target.closest('tr').dataset.i, 1);
  await store.saveBook(state.book);
  renderToc();
});
$('#tocAddBtn').addEventListener('click', async () => {
  state.book.toc.push({ title: '', page: '', level: 1 });
  await store.saveBook(state.book);
  renderToc();
  const inputs = $$('#tocBody input[data-k="title"]');
  inputs[inputs.length - 1].focus();
});
$('#tocImportBtn').addEventListener('click', () => busy(async () => {
  const i = (parseInt($('#tocFromPage').value, 10) || 1) - 1;
  const page = state.pages[i];
  if (!page) { toast('沒有這一頁'); return; }
  // 目錄頁另外辨識：先去掉「……」引導點，再以單一文字區塊模式 OCR（不覆蓋該頁原本的文字）
  setProgress(0, '辨識目錄頁…');
  const clean = removeSpecks(await blobToImageData(await store.getBlob(page.imageKey)));
  const res = await ocr.recognize(imageDataToCanvas(clean), { script: state.book.script, psm: state.book.script === 'vertical' ? undefined : '6', onProgress: (m) => setProgress(m.progress || 0, ocrStatus(m)) });
  const entries = parseTocText(res.text);
  if (!entries.length) { toast('這頁沒有找到「標題……頁碼」格式的目錄'); return; }
  state.book.toc.push(...entries);
  await store.saveBook(state.book);
  renderToc();
  toast(`匯入 ${entries.length} 筆目錄，請檢查並修正`);
}));

// ---------- 輸出 ----------
const baseName = () => safeFileName([state.book.title, state.book.edition].filter(Boolean).join('_'), '掃描書籍');

async function ensureOcr() {
  const missing = state.pages.filter((p) => !p.ocr).length;
  if (missing && confirm(`還有 ${missing} 頁尚未 OCR。要先辨識嗎？（取消則該頁不含文字層）`)) await ocrMissing();
}

$('#exportPdfBtn').addEventListener('click', () => busy(async () => {
  const b = state.book;
  if (!state.pages.length) { toast('還沒有頁面'); return; }
  await ensureOcr();
  const n = state.pages.length;
  const heightMm = +b.pageHeightMm || 210;
  const dpiOf = (h) => Math.max(72, Math.min(600, h / (heightMm / 25.4)));
  const front = [];
  const frontNames = [];
  const ref = state.pages[0];
  const fw = Math.round(ref.width), fh = Math.round(ref.height);
  if (b.addCover) {
    const r = await renderCoverPage(b, fw, fh);
    front.push(r); frontNames.push('書名頁');
  }
  const tocEntries = (b.toc || []).filter((e) => e.title);
  let tocPageIndex = -1;
  if (b.addTocPage && tocEntries.length) {
    tocPageIndex = front.length;
    const pagesOut = await renderTocPages(tocEntries.map((e) => ({ ...e, label: e.page })), fw, fh);
    pagesOut.forEach((r, i) => { front.push(r); frontNames.push(i ? `目錄${i + 1}` : '目錄'); });
  }
  const pdfPages = [];
  for (const r of front) {
    const jpeg = new Uint8Array(await (await canvasToBlob(r.canvas, 'image/jpeg', 0.85)).arrayBuffer());
    pdfPages.push({ jpeg, dpi: dpiOf(r.canvas.height), lines: r.lines });
  }
  for (let i = 0; i < n; i++) {
    setProgress(i / n, `組合 PDF：第 ${i + 1}／${n} 頁`);
    const p = state.pages[i];
    const jpeg = new Uint8Array(await (await store.getBlob(p.imageKey)).arrayBuffer());
    pdfPages.push({ jpeg, dpi: dpiOf(p.height), lines: p.ocr ? p.ocr.lines : [], ocrWidth: p.ocr ? p.ocr.width || p.width : p.width });
  }
  const outline = [];
  if (tocPageIndex >= 0) outline.push({ title: '目錄', pageIndex: tocPageIndex, level: 1 });
  outline.push(...outlineFromToc(tocEntries, n, b.numbering, front.length));
  if (!outline.length && front.length) outline.push({ title: '正文', pageIndex: front.length, level: 1 });
  const bytes = await buildPdf({
    pages: pdfPages,
    info: { title: b.title, author: b.author, edition: b.edition, publisher: b.publisher, subject: b.year ? `出版年：${b.year}` : '', lang: 'zh-TW' },
    outline,
    pageLabels: pdfPageLabels(n, b.numbering, frontNames),
  });
  await shareOrDownload(new Blob([bytes], { type: 'application/pdf' }), `${baseName()}.pdf`);
  toast(`PDF 完成（${(bytes.length / 1048576).toFixed(1)} MB）`);
}));

$('#exportTxtBtn').addEventListener('click', () => busy(async () => {
  await ensureOcr();
  const text = bookPlainText(state.book, state.pages);
  await shareOrDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${baseName()}.txt`);
}));

$('#exportZipBtn').addEventListener('click', () => busy(async () => {
  await ensureOcr();
  const labels = printedLabels(state.pages.length, state.book.numbering);
  const files = state.pages.map((p, i) => ({
    name: `${baseName()}/頁面/${String(i + 1).padStart(4, '0')}${labels[i] ? `_p${labels[i]}` : ''}.txt`,
    data: (p.ocr && p.ocr.text) || '',
  }));
  files.push({ name: `${baseName()}/全書.txt`, data: bookPlainText(state.book, state.pages) });
  const { title, author, edition, publisher, year, toc, numbering } = state.book;
  files.push({ name: `${baseName()}/書目.json`, data: JSON.stringify({ title, author, edition, publisher, year, numbering, toc, pages: labels }, null, 2) });
  await shareOrDownload(new Blob([makeZip(files)], { type: 'application/zip' }), `${baseName()}_文字.zip`);
}));

// ---------- 啟動 ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
store.persist().catch(() => {});
showLibrary();
// 測試用
window.__scanner = { state, store, openBook, importFiles, ocrMissing };
