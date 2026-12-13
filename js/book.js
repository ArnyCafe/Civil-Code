/* 三民六法全書之「參照條文」（*）與「判解」（▲）——由使用者提供之紙本掃描 OCR 後整理。
 * 資料：data/book/index.json（{ laws: {lawId: 條數}, edition, note }）與 data/book/<lawId>.json
 *   { "<條號>": { ref: ["（國體）刑100～102。"], notes: [{ t: "…", src: "釋字第499號", n: 499, ok: 1 }] } }
 *   ok=1 表示已與官方全文比對校正；否則為 OCR 原文（可能有錯字）。ab=1：全國法規資料庫標示為不再援用之判例。
 * 同時提供 fetch JSON 與 <script> 後援（Android 版只打包 .json）。 */
(function () {
  const cache = new Map();
  let index = null;

  function load(url, global, key) {
    return fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(() => new Promise((res) => {
        const s = document.createElement('script');
        s.src = url.replace(/\.json$/, '.js');
        s.onload = () => res(key ? (window[global] || {})[key] : window[global]);
        s.onerror = () => res(null);
        document.head.appendChild(s);
      }));
  }

  async function loadIndex() {
    if (index) return index;
    index = (await load('./data/book/index.json', '__BOOK_INDEX__')) || { laws: {} };
    return index;
  }

  async function loadLaw(lawId) {
    await loadIndex();
    if (!index.laws[lawId]) return null;
    if (cache.has(lawId)) return cache.get(lawId);
    const d = (await load(`./data/book/${lawId}.json`, '__BOOK__', lawId)) || {};
    cache.set(lawId, d);
    return d;
  }

  function entry(lawId, artId) {
    const d = cache.get(lawId);
    return d && d[artId];
  }

  function countFor(lawId, artId) {
    const e = entry(lawId, artId);
    return e ? (e.ref || []).length + (e.notes || []).length : 0;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function panelHTML(lawId, artId) {
    const e = entry(lawId, artId);
    if (!e) return '<div class="empty-hint" style="padding:10px;">本條無參照或判解。</div>';
    let h = '<div class="bk-panel">';
    if (e.ref && e.ref.length) {
      h += '<div class="bk-sec">＊ 參照</div><ul class="bk-ref">' + e.ref.map((r) => `<li>${esc(r)}</li>`).join('') + '</ul>';
    }
    if (e.notes && e.notes.length) {
      h += '<div class="bk-sec">▲ 判解</div><ol class="bk-notes">' + e.notes.map((n) => {
        const src = n.src ? `<span class="bk-src">（${esc(n.src)}${n.ab ? '・不再援用' : ''}）</span>` : '';
        const warn = n.ok ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
        return `<li>${esc(n.t)}${src}${warn}</li>`;
      }).join('') + '</ol>';
    }
    const ed = (index && index.edition) || '';
    h += `<div class="bk-foot">來源：${esc(ed)}（使用者提供之掃描頁）。判解文字已盡量比對司法院官方全文校正；標「OCR」者為辨識原文。</div></div>`;
    return h;
  }

  window.SixLawsBook = { loadIndex, loadLaw, countFor, panelHTML };
})();
