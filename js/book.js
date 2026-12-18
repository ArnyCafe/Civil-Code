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
    if (lawId === 'civil') {
      // 物權編判解（新學林分科六法）因 civil.json 過大無法推送，獨立小檔載入合併
      const w = { ...((await load('./data/book/civil_wuquan.json', '__BOOK__', 'civil_wuquan')) || {}), ...((await load('./data/book/civil_zongze.json', '__BOOK__', 'civil_zongze')) || {}), ...((await load('./data/book/civil_zhaibian.json', '__BOOK__', 'civil_zhaibian')) || {}), ...((await load('./data/book/civil_qinshu.json', '__BOOK__', 'civil_qinshu')) || {}), ...((await load('./data/book/civil_jicheng.json', '__BOOK__', 'civil_jicheng')) || {}) };
      for (const [aid, e] of Object.entries(w)) {
        const cur = d[aid] || (d[aid] = {});
        const fk = cur.fk || (cur.fk = []);
        const seen = new Set(fk.map((x) => x.k + '|' + x.no));
        for (const x of e.fk || []) if (!seen.has(x.k + '|' + x.no)) fk.push(x);
      }
    }
    if (lawId === 'civil' && !stars) stars = (await load('./data/book/stars.json', '__BOOK_STARS__')) || { cases: {}, arts: {} };
    cache.set(lawId, d);
    return d;
  }

  function entry(lawId, artId) {
    const d = cache.get(lawId);
    return d && d[artId];
  }

  // The two source books overlap heavily: identical ruling text often
  // appears in both ▲判解 and ◆分科六法 (830 cases), and sometimes twice
  // within ▲判解 (111 cases). Dedupe at render time, merging source
  // labels, so the underlying data and its provenance stay intact.
  const normText = (s) => String(s || '').replace(/[\s，。、；：（）()「」『』]/g, '');
  function deduped(e) {
    const seen = new Map();
    const notes = [];
    let merged = 0;
    for (const n of e.notes || []) {
      const k = normText(n.t);
      if (!k && !String(n.src || '').trim()) continue; // 空白判解（無字號無內文）不顯示、不計數
      if (k && seen.has(k)) {
        merged++;
        const first = seen.get(k);
        if (n.src && !(first.srcs || [first.src]).includes(n.src)) {
          first.srcs = [...(first.srcs || [first.src]), n.src];
        }
        if (n.ok) first.ok = 1;
        continue;
      }
      const copy = { ...n };
      if (k) seen.set(k, copy);
      notes.push(copy);
    }
    const fk = [];
    for (const x of e.fk || []) {
      const k = normText(x.t);
      if (!k && !String(x.no || '').trim()) continue; // 空白裁判（民法第130條，civil.json 過大無法刪資料，顯示層濾除）
      if (k && seen.has(k)) { merged++; continue; }
      if (k) seen.set(k, x);
      fk.push(x);
    }
    return { notes, fk, merged };
  }

  function countFor(lawId, artId) {
    const e = entry(lawId, artId);
    if (!e) return starRows(lawId, artId).length;
    const d = deduped(e);
    return (e.ref || []).length + d.notes.length + d.fk.length + starRows(lawId, artId).length;
  }

  // Keyword filter inside a (possibly 200+ item) panel.
  document.addEventListener('input', (ev) => {
    const inp = ev.target.closest && ev.target.closest('.bk-filter');
    if (!inp) return;
    const panel = inp.closest('.bk-panel');
    if (!panel) return;
    const q = inp.value.trim().toLowerCase();
    let shown = 0;
    panel.querySelectorAll('li[data-bk-text]').forEach((li) => {
      const hit = !q || li.dataset.bkText.includes(q);
      li.style.display = hit ? '' : 'none';
      if (hit) shown++;
    });
    const cnt = panel.querySelector('.bk-filter-count');
    if (cnt) cnt.textContent = q ? `符合 ${shown} 則` : '';
  });

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ── 判決字號正規化：中文數字→阿拉伯數字；台上字等最高法院字別不加「最高／法院」前綴 ──
  const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, Ｏ: 0, O: 0 };
  function cnNum(s) {
    s = String(s || '').trim();
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (/[十百千]/.test(s)) {
      let total = 0, cur = 0;
      for (const ch of s) {
        if (ch in CN_DIGIT) cur = CN_DIGIT[ch];
        else if (ch === '十') { total += (cur || 1) * 10; cur = 0; }
        else if (ch === '百') { total += (cur || 1) * 100; cur = 0; }
        else if (ch === '千') { total += (cur || 1) * 1000; cur = 0; }
        else return NaN;
      }
      return total + cur;
    }
    let out = '';
    for (const ch of s) { if (/^\d$/.test(ch)) out += ch; else if (ch in CN_DIGIT) out += CN_DIGIT[ch]; else return NaN; }
    return out ? parseInt(out, 10) : NaN;
  }
  const NUM_CH = '[0-9零〇一二三四五六七八九十百千ＯO]';
  const COMPACT_WORDS = ['台上大', '臺上大', '台抗大', '臺抗大', '台簡上', '臺簡上', '台簡抗', '臺簡抗', '勞上易', '勞簡上', '勞上更', '重勞上', '勞上', '勞訴', '勞簡', '台上', '臺上', '台抗', '臺抗', '台再', '臺再', '台聲', '臺聲', '台非', '臺非', '台簡', '上易', '簡上', '簡抗', '重上', '渝上', '滬上', '永上', '鄂上', '上', '抗', '再', '聲', '訴', '判', '裁'];
  // 解析字號 → {court, year, word, num, display}；無法解析回 null
  function parseCase(no) {
    let s = String(no || '').replace(/\s+/g, '').replace(/[㈠㈡㈢]/g, (c) => ({ '㈠': '一', '㈡': '二', '㈢': '三' }[c]));
    if (!s) return null;
    let m = s.match(new RegExp(`^(.*?)(${NUM_CH}+)年(?:度)?([^\\d字，。、；：]{1,10}?)字第(${NUM_CH}+)號`));
    if (!m) {
      // 緊湊格式：最高九四台上一八二／台南高分院九一勞上易九／高院九七勞上更一六
      const cm = s.match(new RegExp(`^(.*?)(${NUM_CH}{2,3})(${COMPACT_WORDS.join('|')})([一二三]?${NUM_CH}+)$`));
      if (cm) m = [cm[0], cm[1], cm[2], cm[3] + (/^[一二三]/.test(cm[4]) && cm[3].endsWith('更') ? cm[4][0] : ''), cm[3].endsWith('更') && /^[一二三]/.test(cm[4]) ? cm[4].slice(1) : cm[4]];
    }
    if (!m) {
      const em = s.match(new RegExp(`^(釋字|院解字|院字)第(${NUM_CH}+)號`));
      if (em) { const n = cnNum(em[2]); return isNaN(n) ? null : { court: '', year: null, word: em[1], num: n, display: `${em[1]}第${n}號`, interp: true }; }
      return null;
    }
    const year = cnNum(m[2]), num = cnNum(m[4]);
    if (isNaN(year) || isNaN(num) || year > 200) return null;
    let court = (m[1] || '').replace(/^[廢（(]/, '');
    const word = m[3].replace(/臺/g, '台');
    // 台上／台抗等為最高法院專用字別，不標法院名稱
    if (/^台(上|抗|再|聲|非|簡)/.test(word)) court = '';
    else if (court === '最高') court = '最高法院';
    else if (court === '最高行政') court = '最高行政法院';
    return { court, year, word, num, display: `${court}${year}年度${word}字第${num}號` };
  }
  // 司法院裁判書查詢：全文直連需裁判日期（data.aspx?id=法院代碼,年度,字別,號,日期）；
  // 無日期時以簡易案號（如 106台上993）直開查詢結果頁，點結果列進全文，不必再貼上檢索。
  // 台上／台抗等最高法院字別加 jud_court=TPS 縮小結果；sys：民事 V、刑事 M。
  function caseLink(lawId, no, text) {
    const p = parseCase(no);
    if (!p || p.interp) return esc(text || no);
    const dm = String(no).match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
    const simple = `${p.court}${p.year}${p.word}${p.num}`;
    const kw = `${p.year}${p.word}${p.num}`;
    let href = `https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/qryresult.aspx?judtype=JUDBOOK&kw=${encodeURIComponent(kw)}&sys=${/crim|penal/.test(lawId || '') ? 'M' : 'V'}${/^台(上|抗|再|聲|非|簡)/.test(p.word) ? '&jud_court=TPS' : ''}`;
    let direct = false;
    if (dm && /^台/.test(p.word)) {
      const code = /crim|penal/.test(lawId || '') ? 'TPSM' : 'TPSV';
      href = `https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=${code},${p.year},${encodeURIComponent(p.word)},${p.num},${dm[1]}${dm[2].padStart(2, '0')}${dm[3].padStart(2, '0')},1`;
      direct = true;
    }
    return `<a class="bk-case-link" href="${href}" target="_blank" rel="noopener" data-case-copy="${esc(simple)}" title="${direct ? '司法院裁判書系統・判決全文' : `司法院裁判書系統・${esc(simple)} 查詢結果，點該案號看全文`}">${esc(p.display)}</a>`;
  }
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[data-case-copy]');
    if (a && navigator.clipboard) navigator.clipboard.writeText(a.dataset.caseCopy).catch(() => {});
  });
  // 裁判再分：判決／裁定／裁判（其他）。先看內文自稱，再看字別。
  function fkGroup(x) {
    if (x.k === '解釋') return '解釋（大法官）';
    if (x.k === '判例') return '判例';
    if (x.k === '決議') return '決議';
    const head = String(x.t || '').slice(0, 120);
    if (/裁定如下|本院裁定|裁定如左/.test(head)) return '裁定';
    if (/判決如下|本院判決|判決如主文/.test(head)) return '判決';
    const p = parseCase(x.no);
    const w = p ? p.word : String(x.no || '');
    if (/(抗|聲|裁)$/.test(w) || /抗告|台抗|臺抗|抗字/.test(w)) return '裁定';
    if (/(上|訴|判|再|非|易)$/.test(w) || /上|訴/.test(w)) return '判決';
    return '裁判（其他）';
  }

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
        `<li><span class="bk-star">${'★'.repeat(r.st)}${'☆'.repeat(5 - r.st)}</span> <span class="bk-src">${r.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">💡 ${esc(r.q)}</div></li>`).join('') + '</ul>';
      // 優先對讀：本條星等裁判出現在對讀組時列出
      const mine = new Set(sr.flatMap((r) => r.c.map(caseKey)));
      const rd = (stars.reads || []).filter((x) => x.k.some((k) => mine.has(k)));
      if (rd.length) h += '<ul class="bk-stars bk-reads">' + rd.map((x) =>
        `<li><span class="bk-read">對讀・${esc(x.t)}</span> <span class="bk-src">${x.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">📖 ${esc(x.n)}</div></li>`).join('') + '</ul>';
    }
    if (!e) return h + '<div class="bk-foot">星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。</div></div>';
    const dd = deduped(e);
    const totalItems = dd.notes.length + dd.fk.length;
    if (totalItems > 12) {
      h += `<div class="bk-toolbar"><input type="search" class="bk-filter" placeholder="🔎 在本條 ${totalItems} 則判解中篩選關鍵字或字號" aria-label="篩選本條判解"><span class="bk-filter-count"></span></div>`;
    }
    if (dd.merged) h += `<div class="bk-merged">已合併兩書重複收錄的 ${dd.merged} 則（文字相同者只顯示一次，字號保留）</div>`;
    if (e.ref && e.ref.length) {
      h += '<div class="bk-sec">＊ 參照</div><ul class="bk-ref">' + e.ref.map((r) => `<li>${esc(r.replace('工作物所有人之責任）民19；','工作物所有人之責任）民191；'))}</li>`).join('') + '</ul>';
    }
    if (dd.notes.length) {
      h += '<div class="bk-sec">▲ 判解</div><ol class="bk-notes">' + dd.notes.map((n) => {
        const srcLabel = (n.srcs || (n.src ? [n.src] : [])).join('、');
        const src = srcLabel ? `<span class="bk-src">（${(n.srcs || [n.src]).map((s) => caseLink(lawId, s)).join('、')}${n.ab ? '・不再援用' : ''}）</span>${starBadge(lawId, n.src)}` : '';
        const warn = n.ok ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
        const st = n.st ? `<span class="bk-star" title="重要性（編者評定）">${'★'.repeat(n.st)}${'☆'.repeat(5 - n.st)}</span> ` : '';
        const q = n.q ? `<div class="bk-q">💡 ${esc(n.q)}</div>` : '';
        return `<li data-bk-text="${esc((n.t + ' ' + srcLabel).toLowerCase())}">${st}${esc(n.t)}${src}${warn}${q}</li>`;
      }).join('') + '</ol>';
    }
    if (dd.fk.length) {
      // 新學林分科六法：解釋／判例／裁判／決議（ab=1 不再援用，ab=2 廢止），粗體依原書標示（bd = [[起, 迄], …] 字元位置）
      const bold = (t, bd) => {
        if (!bd || !bd.length) return esc(t).replace(/\n/g, '<br>');
        let o = '', last = 0;
        for (const [a, b] of bd) { o += esc(t.slice(last, a)) + '<b class="fk-b">' + esc(t.slice(a, b)) + '</b>'; last = b; }
        return (o + esc(t.slice(last))).replace(/\n/g, '<br>');
      };
      h += '<div class="bk-sec">◆ 分科六法（新學林）</div>';
      for (const kind of ['解釋（大法官）', '判例', '判決', '裁定', '決議', '裁判（其他）']) {
        const xs = dd.fk.filter((x) => fkGroup(x) === kind);
        if (!xs.length) continue;
        h += `<div class="fk-kind">【${kind}】（${xs.length}）</div><ol class="bk-notes fk-list">` + xs.map((x) => {
          const head = `<span class="bk-src fk-no">${caseLink(lawId, x.no)}${x.ab === 3 ? '・本條已刪除' : x.ab === 2 ? '・廢止' : x.ab ? '・不再援用' : ''}</span>${starBadge(lawId, x.no)}`;
          const warn = (x.ok || !x.t) ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
          const body = x.t ? bold(x.t, x.bd) : '<span class="fk-none">（原書僅列字號）</span>';
          return `<li data-bk-text="${esc(((x.t || '') + ' ' + x.no).toLowerCase())}">${head}${warn}<div class="fk-t">${body}</div></li>`;
        }).join('') + '</ol>';
      }
    }
    const ed = (index && index.edition) || '';
    const rated = dd.notes.some((n) => n.st);
    h += `<div class="bk-foot">來源：${esc(ed)}（使用者提供之掃描頁）。判解文字已盡量比對司法院官方全文校正；標「OCR」者為辨識原文。${rated ? '★ 星等與 💡 問題意識為編者依考試及實務重要性評定，僅供閱讀排序參考，不代表裁判拘束力。' : ''}${dd.fk.length ? (sr.length ? '★ 星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。' : '') + '「分科六法」區塊取自陳忠五主編《新學林分科六法・民法》（2018），粗體依原書標示，文字僅修正辨識錯字、保留原書用字。' : ''}</div></div>`;
    return h;
  }

  window.SixLawsBook = { loadIndex, loadLaw, countFor, panelHTML, parseCase, fkGroup };
})();
