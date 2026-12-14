/* 三民六法全書之「參照條文」（*）與「判解」（▲）——由使用者提供之紙本掃描 OCR 後整理。
 * 資料：data/book/index.json（{ laws: {lawId: 條數}, edition, note }）與 data/book/<lawId>.json
 *   { "<條號>": { ref: ["（國體）刑100～102。"], notes: [{ t: "…", src: "釋字第499號", n: 499, ok: 1 }] } }
 *   ok=1 表示已與官方全文比對校正；否則為 OCR 原文（可能有錯字）。ab=1：全國法規資料庫標示為不再援用之判例。
 * 同時提供 fetch JSON 與 <script> 後援（Android 版只打包 .json）。 */
(function () {
  const cache = new Map();
  let index = null;
  let stars = null; // 使用者「民法裁判重要性總表」：{ cases: {key: {st}}, arts: {artId: [{st, q, c: [字號]}]} }
  const starRows = (lawId, artId) => (lawId === 'civil' && stars && stars.arts[artId]) || [];
  const caseKey = (s) => { s = String(s || '').replace(/臺/g, '台').replace(/^廢/, '').replace(/渝/, ''); let m = s.match(/(\d+)年度?([^\d字]+?)字第(\d+)號/); if (m) return m[1] + m[2] + m[3]; m = s.match(/^(\d+)([台渝滬]?[上抗再聲簡非大]+)(\d+)/); return m ? m[1] + m[2] + m[3] : ''; };
  const starBadge = (lawId, no) => { if (lawId !== 'civil' || !stars) return ''; const c = stars.cases[caseKey(no)]; return c ? `<span class="bk-star" title="閱讀優先序（使用者總表）">${'★'.repeat(c.st)}</span>` : ''; };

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
    if (lawId === 'civil' && !stars) stars = (await load('./data/book/stars.json', '__BOOK_STARS__')) || { cases: {}, arts: {} };
    cache.set(lawId, d);
    return d;
  }

  function entry(lawId, artId) {
    const d = cache.get(lawId);
    return d && d[artId];
  }

  function countFor(lawId, artId) {
    const e = entry(lawId, artId);
    return (e ? (e.ref || []).length + (e.notes || []).length + (e.fk || []).length : 0) + starRows(lawId, artId).length;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function panelHTML(lawId, artId) {
    const e = entry(lawId, artId);
    const sr = starRows(lawId, artId);
    if (!e && !sr.length) return '<div class="empty-hint" style="padding:10px;">本條無參照或判解。</div>';
    let h = '<div class="bk-panel">';
    if (sr.length) {
      // 本條所屬分段（每 20 條）之主題與核心問題
      const n = parseInt(artId, 10), lo = Math.floor((n - 1) / 20) * 20 + 1;
      const seg = stars.segs && stars.segs[`${lo}-${lo + 19}`];
      h += '<div class="bk-sec">★ 裁判重要性</div>';
      if (seg) h += `<div class="bk-seg">第 ${lo}–${lo + 19} 條・${esc(seg.th)}：${esc(seg.q)}</div>`;
      h += '<ul class="bk-stars">' + sr.map((r) =>
        `<li><span class="bk-star">${'★'.repeat(r.st)}${'☆'.repeat(5 - r.st)}</span> <span class="bk-src">${r.c.map(esc).join('、')}</span><div class="bk-q">💡 ${esc(r.q)}</div></li>`).join('') + '</ul>';
      // 優先對讀：本條星等裁判出現在對讀組時列出
      const mine = new Set(sr.flatMap((r) => r.c.map(caseKey)));
      const rd = (stars.reads || []).filter((x) => x.k.some((k) => mine.has(k)));
      if (rd.length) h += '<ul class="bk-stars bk-reads">' + rd.map((x) =>
        `<li><span class="bk-read">對讀・${esc(x.t)}</span> <span class="bk-src">${x.c.map(esc).join('、')}</span><div class="bk-q">📖 ${esc(x.n)}</div></li>`).join('') + '</ul>';
    }
    if (!e) return h + '<div class="bk-foot">星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。</div></div>';
    if (e.ref && e.ref.length) {
      h += '<div class="bk-sec">＊ 參照</div><ul class="bk-ref">' + e.ref.map((r) => `<li>${esc(r)}</li>`).join('') + '</ul>';
    }
    if (e.notes && e.notes.length) {
      h += '<div class="bk-sec">▲ 判解</div><ol class="bk-notes">' + e.notes.map((n) => {
        const src = n.src ? `<span class="bk-src">（${esc(n.src)}${n.ab ? '・不再援用' : ''}）</span>${starBadge(lawId, n.src)}` : '';
        const warn = n.ok ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
        const st = n.st ? `<span class="bk-star" title="重要性（編者評定）">${'★'.repeat(n.st)}${'☆'.repeat(5 - n.st)}</span> ` : '';
        const q = n.q ? `<div class="bk-q">💡 ${esc(n.q)}</div>` : '';
        return `<li>${st}${esc(n.t)}${src}${warn}${q}</li>`;
      }).join('') + '</ol>';
    }
    if (e.fk && e.fk.length) {
      // 新學林分科六法：解釋／判例／裁判／決議（ab=1 不再援用，ab=2 廢止），粗體依原書標示（bd = [[起, 迄], …] 字元位置）
      const bold = (t, bd) => {
        if (!bd || !bd.length) return esc(t).replace(/\n/g, '<br>');
        let o = '', last = 0;
        for (const [a, b] of bd) { o += esc(t.slice(last, a)) + '<b class="fk-b">' + esc(t.slice(a, b)) + '</b>'; last = b; }
        return (o + esc(t.slice(last))).replace(/\n/g, '<br>');
      };
      h += '<div class="bk-sec">◆ 分科六法（新學林）</div>';
      for (const kind of ['解釋', '判例', '裁判', '決議']) {
        const xs = e.fk.filter((x) => x.k === kind);
        if (!xs.length) continue;
        h += `<div class="fk-kind">【${kind}】</div><ol class="bk-notes fk-list">` + xs.map((x) => {
          const head = `<span class="bk-src fk-no">${esc(x.no)}${x.ab === 3 ? '・本條已刪除' : x.ab === 2 ? '・廢止' : x.ab ? '・不再援用' : ''}</span>${starBadge(lawId, x.no)}`;
          const warn = (x.ok || !x.t) ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
          const body = x.t ? bold(x.t, x.bd) : '<span class="fk-none">（原書僅列字號）</span>';
          return `<li>${head}${warn}<div class="fk-t">${body}</div></li>`;
        }).join('') + '</ol>';
      }
    }
    const ed = (index && index.edition) || '';
    const rated = (e.notes || []).some((n) => n.st);
    h += `<div class="bk-foot">來源：${esc(ed)}（使用者提供之掃描頁）。判解文字已盡量比對司法院官方全文校正；標「OCR」者為辨識原文。${rated ? '★ 星等與 💡 問題意識為編者依考試及實務重要性評定，僅供閱讀排序參考，不代表裁判拘束力。' : ''}${e.fk && e.fk.length ? (sr.length ? '★ 星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。' : '') + '「分科六法」區塊取自陳忠五主編《新學林分科六法・民法》（2018），粗體依原書標示，文字僅修正辨識錯字、保留原書用字。' : ''}</div></div>`;
    return h;
  }

  window.SixLawsBook = { loadIndex, loadLaw, countFor, panelHTML };
})();
