// 介面共用小工具
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const state = { book: null, pages: [], busy: false, folderId: null, selecting: false, selected: [] };

export function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

export function setProgress(frac, label) {
  const p = $('#progress');
  if (!p) return;
  if (frac == null) { p.hidden = true; return; }
  p.hidden = false;
  $('.bar', p).style.width = `${Math.round(frac * 100)}%`;
  $('.label', p).textContent = label || '';
}

export async function busy(fn) {
  if (state.busy) { toast('正在處理中，請稍候'); return undefined; }
  state.busy = true;
  document.body.classList.add('busy');
  try { return await fn(); } catch (e) {
    console.error(e);
    toast(`發生錯誤：${e.message || e}`, 5000);
    return undefined;
  } finally {
    state.busy = false;
    document.body.classList.remove('busy');
    setProgress(null);
  }
}

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const fmtDate = (t) => (t ? new Date(t).toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/** 開啟底部面板（dialog），點背景關閉 */
export function openSheet(id) {
  const d = $(id);
  if (!d.dataset.bound) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.dataset.bound = '1';
  }
  d.showModal();
  return d;
}

export function ocrStatus(m) {
  const names = { 'loading tesseract core': '載入 OCR 引擎', 'initializing tesseract': '初始化', 'loading language traineddata': '載入語言模型', 'initializing api': '準備中', 'recognizing text': '辨識文字' };
  return `${names[m.status] || m.status} ${m.progress ? Math.round(m.progress * 100) + '%' : ''}`;
}
