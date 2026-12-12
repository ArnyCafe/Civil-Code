// 文件庫（表格／格狀、排序、資料夾、多選、最近刪除）、工具面板、設定、文字與 QR 碼工具
import * as store from './store.js';
import { $, $$, state, toast, busy, esc, fmtDate, openSheet, ocrStatus } from './ui.js';
import { getSettings, setSettings, LANGS, TRANSLATABLE } from './settings.js';
import { mergePageLists } from './book.js';
import { fileToImageData, imageDataToCanvas, canvasToBlob, thumbnail } from './render.js';
import { detectPageQuad, warpPerspective, enhance } from './imaging.js';
import * as ocr from './ocr.js';
import { translate } from './translate.js';
import { decodeQR } from './qr.js';
import { openCamera, cameraSupported } from './camera.js';

let deps = {}; // { openBook, newDocFromImages, showBookView }

const langOptions = (sel) => LANGS.map((l) => `<option value="${l.code}" ${l.code === sel ? 'selected' : ''}>${l.label}${TRANSLATABLE[l.code] ? `（可${TRANSLATABLE[l.code]}）` : ''}</option>`).join('');

// ---------- 文件庫 ----------
export async function showLibrary() {
  state.book = null;
  $('#libraryView').hidden = false;
  $('#bookView').hidden = true;
  $('#backBtn').hidden = state.folderId == null;
  $('#settingsBtn').hidden = state.folderId != null;
  $('#menuBtn').hidden = false;
  $('#dock').hidden = false;
  const folders = await store.listFolders();
  const folder = folders.find((f) => f.id === state.folderId);
  $('#viewTitle').textContent = folder ? folder.name : '文件庫';
  $('#backBtn').textContent = '‹ 文件庫';
  $('#crumbs').innerHTML = folder ? `<a data-folder="">文件庫</a> › ${esc(folder.name)}` : '';

  const st = getSettings();
  const q = $('#searchBox').value.trim().toLowerCase();
  let books = (await store.listBooks()).filter((b) => (b.folderId || null) === state.folderId);
  const pagesOf = new Map();
  await Promise.all(books.map(async (b) => pagesOf.set(b.id, await store.listPages(b.id))));
  if (q) {
    books = books.filter((b) => [store.displayName(b), b.author, b.code, b.topic].join(' ').toLowerCase().includes(q)
      || pagesOf.get(b.id).some((p) => p.ocr && p.ocr.text.toLowerCase().includes(q)));
  }
  const sorters = {
    updatedAt: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    createdAt: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    name: (a, b) => store.displayName(a).localeCompare(store.displayName(b), 'zh-Hant'),
  };
  books.sort(sorters[st.sort] || sorters.updatedAt);

  $('#folderList').innerHTML = state.folderId == null && !q
    ? folders.map((f) => `<button class="folder-row" data-folder="${f.id}">🗂 ${esc(f.name)}<span class="muted small">${(f.count ?? '')}</span><span class="chev">›</span></button>`).join('')
    : '';
  const sel = state.selecting;
  const kindIcon = { book: '📖', document: '📄', text: '🔤' };
  $('#docTable').hidden = st.view !== 'list' || !books.length;
  $('#docGrid').hidden = st.view !== 'grid';
  $('#docTable tbody').innerHTML = books.map((b) => {
    const pages = pagesOf.get(b.id);
    return `<tr data-id="${b.id}" class="${state.selected.includes(b.id) ? 'sel' : ''}">
      <td class="c-sel">${sel ? `<input type="checkbox" ${state.selected.includes(b.id) ? 'checked' : ''} tabindex="-1">` : ''}</td>
      <td class="c-thumb">${pages[0] ? `<img src="${pages[0].thumb}" alt="">` : `<span class="ph">${kindIcon[b.kind] || '📄'}</span>`}</td>
      <td><div class="doc-name">${esc(b.title || b.code || '')}</div><div class="muted small">${esc(b.title ? [b.code, b.topic].filter(Boolean).join(' ') : b.topic || '（尚未辨識主題）')}</div></td>
      <td class="c-n">${pages.length}</td>
      <td class="c-date muted small">${fmtDate(st.sort === 'createdAt' ? b.createdAt : b.updatedAt)}</td>
    </tr>`;
  }).join('');
  $('#docGrid').innerHTML = books.map((b) => {
    const pages = pagesOf.get(b.id);
    return `<button class="doc-card ${state.selected.includes(b.id) ? 'sel' : ''}" data-id="${b.id}">
      ${pages[0] ? `<img src="${pages[0].thumb}" alt="">` : `<span class="ph">${kindIcon[b.kind] || '📄'}</span>`}
      <span class="doc-name">${esc(store.displayName(b))}</span>
      <span class="muted small">${pages.length} 頁</span>
    </button>`;
  }).join('');
  $('#emptyLibrary').hidden = books.length > 0 || folders.length > 0;
  $('#selectBar').hidden = !sel;
  $('#selCount').textContent = `已選 ${state.selected.length}`;
  const u = await store.usage();
  $('#storageInfo').textContent = u ? `本機已使用 ${(u.usage / 1048576).toFixed(1)} MB` : '';
}

function onDocClick(e) {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const id = row.dataset.id;
  if (state.selecting) {
    const i = state.selected.indexOf(id);
    if (i >= 0) state.selected.splice(i, 1); else state.selected.push(id);
    showLibrary();
    return;
  }
  deps.openBook(id);
}
$('#docTable').addEventListener('click', onDocClick);
$('#docGrid').addEventListener('click', onDocClick);
$('#libraryView').addEventListener('click', (e) => {
  const f = e.target.closest('[data-folder]');
  if (!f) return;
  state.folderId = f.dataset.folder || null;
  showLibrary();
});
$('#searchBox').addEventListener('input', () => { clearTimeout(showLibrary.t); showLibrary.t = setTimeout(showLibrary, 250); });

// ---------- 選單 ----------
$('#menuBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const m = $('#libMenu');
  m.hidden = !m.hidden;
  const st = getSettings();
  $$('button', m).forEach((b) => b.classList.toggle('on', b.dataset.menu === `view:${st.view}` || b.dataset.menu === `sort:${st.sort}`));
});
document.addEventListener('click', (e) => { if (!e.target.closest('#libMenu')) $('#libMenu').hidden = true; });
$('#libMenu').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $('#libMenu').hidden = true;
  const [act, val] = b.dataset.menu.split(':');
  if (act === 'view') setSettings({ view: val });
  if (act === 'sort') setSettings({ sort: val });
  if (act === 'select') { state.selecting = true; state.selected = []; }
  if (act === 'newFolder') await newFolder();
  if (act === 'import') { $('#importInput').click(); return; }
  if (act === 'trash') { await showTrash(); return; }
  if (!state.book) showLibrary();
});
$('#importInput').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) await deps.newDocFromFiles(files, { kind: 'document' });
});

async function newFolder() {
  const name = (prompt('資料夾名稱') || '').trim();
  if (!name) return null;
  const f = { id: store.uid(), name, createdAt: Date.now() };
  await store.saveFolder(f);
  toast(`已建立資料夾「${name}」`);
  return f;
}

// ---------- 多選動作 ----------
$('#selectBar').addEventListener('click', (e) => busy(async () => {
  const b = e.target.closest('[data-sel]');
  if (!b) return;
  const ids = [...state.selected];
  const act = b.dataset.sel;
  if (act === 'cancel') { state.selecting = false; state.selected = []; }
  if (act === 'delete' && ids.length) {
    for (const id of ids) await store.trashBook(id);
    toast(`已移到最近刪除（${ids.length} 份）`);
    state.selecting = false; state.selected = [];
  }
  if (act === 'move' && ids.length) {
    const folders = await store.listFolders();
    const names = ['（文件庫根目錄）', ...folders.map((f) => f.name), '＋ 新資料夾'];
    const pick = prompt(`移到哪裡？輸入編號：\n${names.map((n, i) => `${i}. ${n}`).join('\n')}`, '0');
    if (pick === null) return;
    const i = parseInt(pick, 10);
    let target = null;
    if (i === names.length - 1) target = (await newFolder())?.id ?? null;
    else if (i > 0 && folders[i - 1]) target = folders[i - 1].id;
    for (const id of ids) { const bk = await store.getBook(id); bk.folderId = target; await store.saveBook(bk); }
    state.selecting = false; state.selected = [];
  }
  if (act === 'merge') {
    if (ids.length < 2) { toast('請至少選兩份'); return; }
    const target = await store.getBook(ids[0]);
    let pages = await store.listPages(target.id);
    for (const id of ids.slice(1)) {
      const other = await store.getBook(id);
      pages = mergePageLists(pages, await store.listPages(id), target.id);
      target.sessions = [...(target.sessions || []), ...(other.sessions || [])];
      if (!(target.toc || []).length && (other.toc || []).length) target.toc = other.toc;
    }
    await store.savePages(pages);
    await store.saveBook(target);
    for (const id of ids.slice(1)) await store.deleteBook(id); // 頁面已移走，只刪紀錄
    state.selecting = false; state.selected = [];
    toast(`已合併成「${store.displayName(target)}」，共 ${pages.length} 頁`);
  }
  await showLibrary();
}));

// ---------- 最近刪除 ----------
async function showTrash() {
  const items = (await store.listBooks({ includeDeleted: true })).filter((b) => b.deletedAt);
  $('#trashList').innerHTML = items.map((b) => `<li data-id="${b.id}"><span class="grow">${esc(store.displayName(b))}<br><span class="muted small">刪除於 ${fmtDate(b.deletedAt)}</span></span>
    <button data-trash="restore">復原</button><button data-trash="purge" class="danger">永久刪除</button></li>`).join('') || '<li class="muted">沒有最近刪除的文件</li>';
  if (!$('#trashSheet').open) openSheet('#trashSheet');
}
$('#trashList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-trash]');
  if (!b) return;
  const id = b.closest('li').dataset.id;
  if (b.dataset.trash === 'restore') await store.restoreBook(id);
  else if (confirm('永久刪除後無法復原，確定？')) await store.deleteBook(id);
  await showTrash();
  showLibrary();
});
$('#openTrash').addEventListener('click', () => { $('#settingsSheet').close(); showTrash(); });

// ---------- 設定 ----------
function renderSettings() {
  const st = getSettings();
  $('#setLang').innerHTML = langOptions(st.lang);
  $$('[data-set]').forEach((el) => {
    const v = st[el.dataset.set];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
  });
  $$('[data-show]').forEach((el) => { el.hidden = el.dataset.show !== st.translateProvider; });
}
$('#settingsBtn').addEventListener('click', () => { renderSettings(); openSheet('#settingsSheet'); });
$('#settingsSheet').addEventListener('change', (e) => {
  const el = e.target.closest('[data-set]');
  if (!el) return;
  setSettings({ [el.dataset.set]: el.type === 'checkbox' ? el.checked : el.value });
  renderSettings();
  if (['view', 'sort'].includes(el.dataset.set)) showLibrary();
});
$$('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

// ---------- 工具 ----------
$('#toolsBtn').addEventListener('click', () => openSheet('#toolsSheet'));
$('#toolsSheet').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-tool]');
  if (!b) return;
  $('#toolsSheet').close();
  const tool = b.dataset.tool;
  if (tool === 'book') return deps.captureNew({ kind: 'book' });
  if (tool === 'document') return deps.captureNew({ kind: 'document', layout: 'single' });
  if (tool === 'text') return textTool();
  if (tool === 'qr') { $('#qrResult').textContent = '尚未辨識'; openSheet('#qrSheet'); return undefined; }
  if (tool === 'folder') { await newFolder(); return showLibrary(); }
  if (tool === 'translate') { textState.image = null; textState.flat = null; textState.ocr = null; return openTextSheet('', { title: '翻譯', lang: 'eng' }); }
  return undefined;
});

// ---------- 文字工具：拍一張或選一張照片 → 辨識 → 複製／翻譯／存成文件 ----------
const textState = { image: null, file: null };
async function textTool() {
  if (cameraSupported()) {
    const shots = await openCamera({ layout: 'single', auto: false }).catch((e) => { toast(e.message, 4000); return null; });
    if (shots === null) { $('#toolInput').click(); return; }
    if (!shots.length) return;
    textState.image = shots[0].image; textState.quad = shots[0].quad;
  } else {
    $('#toolInput').click();
    return;
  }
  await runTextOcr();
}
$('#toolInput').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  textState.image = await fileToImageData(f);
  textState.quad = null;
  await runTextOcr();
});

function openTextSheet(text, { title = '文字', lang = getSettings().lang } = {}) {
  $('#textTitle').textContent = title;
  $('#textLang').innerHTML = langOptions(lang);
  $('#textOut').value = text;
  $('#textTrans').value = '';
  $('#textTransWrap').hidden = true;
  $('#textOcrAgain').hidden = !textState.image;
  $('#textSave').hidden = !textState.image;
  if (!$('#textSheet').open) openSheet('#textSheet');
}

async function runTextOcr() {
  openTextSheet('辨識中…', { title: '文字辨識' });
  await busy(async () => {
    const img = textState.image;
    const quad = textState.quad || detectPageQuad(img).quad;
    const flat = enhance(warpPerspective(img, quad), 'gray');
    textState.flat = flat;
    const lang = $('#textLang').value;
    const res = await ocr.recognize(imageDataToCanvas(flat), {
      lang, vertical: getSettings().vertical, width: flat.width, height: flat.height,
      onProgress: (m) => { $('#textOut').value = `辨識中… ${ocrStatus(m)}`; },
    });
    textState.ocr = res;
    $('#textOut').value = res.text || '（沒有辨識到文字）';
  });
}
$('#textOcrAgain').addEventListener('click', () => { if (textState.image) runTextOcr(); });
$('#textCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#textOut').value); toast('已複製'); } catch { $('#textOut').select(); toast('請長按選取後複製'); }
});
$('#textTranslate').addEventListener('click', () => busy(async () => {
  $('#textTransWrap').hidden = false;
  $('#textTrans').value = '翻譯中…';
  $('#textTrans').value = await translate($('#textOut').value, $('#textLang').value);
}));
$('#textSave').addEventListener('click', () => busy(async () => {
  const text = $('#textOut').value;
  const book = await store.newBook({ kind: 'text', layout: 'single', lang: $('#textLang').value, folderId: state.folderId });
  if (textState.flat) {
    const canvas = imageDataToCanvas(textState.flat);
    const key = `img:${store.uid()}`;
    await store.putBlob(key, await canvasToBlob(canvas));
    const srcKey = `src:${store.uid()}`;
    await store.putBlob(srcKey, await canvasToBlob(imageDataToCanvas(textState.image), 'image/jpeg', 0.9));
    const ocrRes = { ...(textState.ocr || { lines: [], confidence: 100 }), text, edited: true, width: textState.flat.width, height: textState.flat.height };
    const page = {
      id: store.uid(), bookId: book.id, order: 0, sessionId: store.uid(), captureId: store.uid(), half: 0, sourceKey: srcKey,
      capture: { layout: 'single', mode: 'gray', rotation: 0, quad: textState.quad || detectPageQuad(textState.image).quad, gutter: null, fingers: false, dewarp: false },
      imageKey: key, width: textState.flat.width, height: textState.flat.height, thumb: thumbnail(canvas), ocr: ocrRes,
    };
    if ($('#textTrans').value && !$('#textTransWrap').hidden) page.translation = { text: $('#textTrans').value, at: Date.now() };
    await store.savePage(page);
  } else {
    // 純文字（翻譯工具貼上的文字）：存成沒有影像的文字文件
    book.note = text;
  }
  const { topicFromOcr } = await import('./book.js');
  book.topic = topicFromOcr(textState.ocr || { text });
  book.sessions = [{ id: store.uid(), at: Date.now(), count: textState.flat ? 1 : 0 }];
  await store.saveBook(book);
  textState.image = null; textState.flat = null; textState.ocr = null;
  $('#textSheet').close();
  toast(`已存成「${store.displayName(book)}」`);
  deps.openBook(book.id);
}));

// ---------- QR 碼 ----------
function showQR(res) {
  if (!res) { $('#qrResult').innerHTML = '<span class="muted">沒有找到 QR 碼</span>'; return; }
  const t = res.text;
  const isUrl = /^https?:\/\//i.test(t);
  $('#qrResult').innerHTML = `<div class="qr-text">${esc(t)}</div><div class="toolbar wrap">
    ${isUrl ? `<a class="btn primary" href="${esc(t)}" target="_blank" rel="noopener noreferrer">開啟連結</a>` : ''}
    <button id="qrCopy">複製</button></div>`;
  $('#qrCopy').onclick = async () => { try { await navigator.clipboard.writeText(t); toast('已複製'); } catch { toast('無法複製'); } };
}
$('#qrFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  $('#qrResult').textContent = '辨識中…';
  showQR(await decodeQR(await fileToImageData(f, 2000)));
});
$('#qrCamera').addEventListener('click', async () => {
  if (!cameraSupported()) { toast('這個瀏覽器無法開啟相機，請改用「從照片辨識」'); return; }
  const v = $('#qrVideo');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); } catch (err) { toast(`無法開啟相機：${err.message}`); return; }
  v.srcObject = stream; v.hidden = false; await v.play().catch(() => {});
  $('#qrResult').textContent = '對準 QR 碼…';
  const c = document.createElement('canvas');
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); v.hidden = true; };
  const started = Date.now();
  const loop = async () => {
    if (!$('#qrSheet').open) { stop(); return; }
    if (v.videoWidth) {
      c.width = v.videoWidth; c.height = v.videoHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(v, 0, 0);
      const res = await decodeQR(ctx.getImageData(0, 0, c.width, c.height));
      if (res) { stop(); showQR(res); return; }
    }
    if (Date.now() - started > 60000) { stop(); $('#qrResult').textContent = '逾時，請再試一次'; return; }
    setTimeout(loop, 250);
  };
  loop();
});

export function initLibrary(d) {
  deps = d;
  store.purgeTrash().catch(() => {});
}
export { newFolder, openTextSheet };
