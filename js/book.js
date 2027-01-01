/* 三民六法全書之「參照條文」（*）與「判解」（▲）——由使用者提供之紙本掃描 OCR 後整理。
 * 資料：data/book/index.json（{ laws: {lawId: 條數}, edition, note }）與 data/book/<lawId>.json
 *   { "<條號>": { ref: ["（國體）刑100～102。"], notes: [{ t: "…", src: "釋字第499號", n: 499, ok: 1 }] } }
 *   ok=1 表示已與官方全文比對校正；否則為 OCR 原文（可能有錯字）。ab=1：全國法規資料庫標示為不再援用之判例。
 * 同時提供 fetch JSON 與 <script> 後援（Android 版只打包 .json）。 */
(function () {
  const cache = new Map();
  let index = null;
  let caseDates = null; // 案號→裁判日期映射（司法院批次查詢）：{ "sys|court|year|word|num": "CODE,date[,suffix]" }
  let stars = null;
  let refCases = null;
  let caseGists = null; // 裁判要旨補齊：{caseKey:{g:要旨,u:直連}}，星等列與原書僅列字號者顯示 // 最高法院具有參考價值裁判《值得參考》：{lawId:{artId:[{no,date,cause,t,sys,src}]}}
  const refFor = (lawId, artId) => (refCases && refCases[lawId] && refCases[lawId][artId]) || []; // 使用者「民法裁判重要性總表」：{ cases: {key: {st}}, arts: {artId: [{st, q, c: [字號]}]} }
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

  async function loadCaseDates() {
    if (caseDates) return caseDates;
    caseDates = (await load('./data/book/case-dates.json', '__CASE_DATES__')) || {};
    return caseDates;
  }

  async function loadLaw(lawId) {
    await loadIndex();
    await loadCaseDates();
    if (!refCases) refCases = (await load('./data/book/ref-cases.json', '__REF_CASES__')) || {};
    if (!caseGists) caseGists = (await load('./data/book/case-gists.json', '__CASE_GISTS__')) || {};
    if (!index.laws[lawId]) { if (!cache.has(lawId)) cache.set(lawId, {}); return cache.get(lawId); }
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
    // v271 不存在條號鍵併入正確條（共用）
    for (const [bad, good] of [['1211','12'],['487-11','487-1']]) {
      if (d[bad]) { const cur = d[good] || (d[good] = {}); cur.fk = (cur.fk || []).concat(d[bad].fk || []); cur.notes = (cur.notes || []).concat(d[bad].notes || []); delete d[bad]; }
    }
    if (lawId === 'civil') {
      // 民法總則判決無爭議批 curated override（2027-01-01 掛載檢查確定項）：
      // civil.json 過大無法推送，沿壞鍵併入／CASE_FIX／空殼濾除之既有模式於載入層修正；
      // 資料層同一清單在 tools/curated_book_fixes.py，資料重產時先跑該腳本防復活。
      // 疑似誤掛／過掛／無連結／無字號等爭議項不在此列、不動。冪等：目標不存在即無動作。
      const dropNotes = (aid, pred) => { const e = d[aid]; if (e && e.notes) e.notes = e.notes.filter((n) => !pred(n)); };
      dropNotes('70', (n) => n.src === '院字第1543號'); // 誤掛孳息條；同則已正確掛§1049，只刪不重複移§71
      dropNotes('152', (n) => !n.src && /統一解釋|民事訴訟法第一百九十九條/.test(n.t || '')); // OCR 串頁
      dropNotes('27', (n) => !n.src && String(n.t || '').includes('疹見頁拐')); // 空殼亂碼
      const e127 = d['127']; // 31年上字第1205號同字號同全文重複，保留第一則
      if (e127 && e127.notes) { let kept = false; e127.notes = e127.notes.filter((n) => { if (n.src !== '31年上字第1205號') return true; if (kept) return false; kept = true; return true; }); }
      const e130 = d['130']; // 空殼 fk（deduped 已濾除，載入層亦刪使資料與計數一致）
      if (e130 && e130.fk) e130.fk = e130.fk.filter((x) => String(x.no || '').trim() || String(x.t || '').trim());
      const e145 = d['145']; // zongze 字號誤植 53台上391→1391（scoped：391 本身為真案，不做全域 CASE_FIX）；
      // civil_zongze.json 資料檔已同步更正，此處防舊快取／重產復活；更正後與 civil 同 k|no 去重（保留乾淨文本）
      if (e145 && e145.fk) { const seen = new Set(); e145.fk = e145.fk.filter((x) => { if (x.no === '53年台上字第391號') x.no = '53年台上字第1391號'; const k = x.k + '|' + x.no; if (seen.has(k)) return false; seen.add(k); return true; }); }
    }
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
      if (k && seen.has(k)) { merged++; if (x.k === '判例') seen.get(k)._prec = 1; continue; }
      if (k) seen.set(k, x);
      fk.push(x);
    }
    return { notes, fk, merged };
  }

  function countFor(lawId, artId) {
    const e = entry(lawId, artId);
    const rc = refFor(lawId, artId).length;
    if (!e) return starRows(lawId, artId).length + rc;
    const d = deduped(e);
    return (e.ref || []).length + d.notes.length + d.fk.length + starRows(lawId, artId).length + rc;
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
  const CN_DIGIT = { 零: 0, 〇: 0, '○': 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, Ｏ: 0, O: 0, o: 0 };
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
  const NUM_CH = '[0-9零〇○一二三四五六七八九十百千ＯOo]';
  const COMPACT_WORDS = ['台上大', '臺上大', '台抗大', '臺抗大', '台簡上', '臺簡上', '台簡抗', '臺簡抗', '勞上易', '勞簡上', '勞上更', '重勞上更', '重勞上', '重勞訴', '基勞簡', '勞上', '勞訴', '勞簡', '勞裁', '台上', '臺上', '台抗', '臺抗', '台再', '臺再', '台聲', '臺聲', '台非', '臺非', '台簡', '上易', '簡上', '簡抗', '重上', '渝上', '滬上', '永上', '鄂上', '上', '抗', '再', '聲', '訴', '判', '裁', '簡'];
  // 已逐則查證之字號誤植更正（2026-12-18，司法院裁判書系統／全國法規資料庫／司法院公報核對內文）：
  // 資料檔已同步更正，civil.json 過大無法推送，故顯示層亦對照，確保線上舊資料顯示正確字號並直連全文。
  const CASE_FIX = {
    '117年台抗字第145號': '27年渝抗字第145號',
    '104年度台抗字第2429號': '104年度台上字第2429號',
    '44年台上字第7002號': '44年台上字第702號',
    '58年台上字第107197號': '58年台上字第1071號',
    '63年台上字第965013號': '63年台上字第965號',
    '68年台上字第268695號': '68年台上字第2686號',
    '94年度台上字第0號': '94年度台上字第652號',
    '97年度台上字第17433號': '97年度台上字第2593號',
    '台中高分院九三勞簡上四': '台中地院93年度勞簡上字第4號',
    '台北地院九三勞上三一': '高院93年度勞上字第31號',
  };
  // 解析字號 → {court, year, word, num, display}；無法解析回 null
  function parseCase(no) {
    let s = String(no || '').replace(/\s+/g, '');
    if (CASE_FIX[s]) s = CASE_FIX[s];
    s = s.replace(/[㈠㈡㈢]/g, (c) => ({ '㈠': '一', '㈡': '二', '㈢': '三' }[c]));
    // OCR 把「一」誤植為長橫線（如最高行政一O—判七一一＝101判711、一O—勞裁、釋字第—一四號）：
    // 僅在數字／第之後、且後接數字、字別或結尾時，長橫線才作「一」解；數字間的連字號同理（四○-七＝4017）。
    s = s.replace(/(?<=[0-9零〇○一二三四五六七八九ＯOo第])[—–―](?=[0-9零〇○一二三四五六七八九ＯOo]|$|[台臺勞重基簡訴判裁抗聲上])/g, '一');
    s = s.replace(/(?<=[0-9零〇○一二三四五六七八九ＯOo])-(?=[0-9零〇○一二三四五六七八九ＯOo號])/g, '一');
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
    const dc = court.replace(/^高院$/,'臺灣高等法院').replace(/^(台中|臺中)高分院$/,'臺灣高等法院臺中分院').replace(/^(台南|臺南)高分院$/,'臺灣高等法院臺南分院').replace(/^(高雄)高分院$/,'臺灣高等法院高雄分院').replace(/^(花蓮)高分院$/,'臺灣高等法院花蓮分院').replace(/^(台北|臺北)高等行政$/,'臺北高等行政法院').replace(/^(台中|臺中)高等行政$/,'臺中高等行政法院').replace(/^(高雄)高等行政$/,'高雄高等行政法院').replace(/地院$/,'地方法院').replace(/^台北/,'臺北').replace(/^台中/,'臺中').replace(/^台南/,'臺南').replace(/^台東/,'臺東');
    return { court, year, word, num, display: `${dc}${year}年度${word}字第${num}號` }; // L35 字號格式統一（僅顯示，court鍵不變）
  }
  // 司法院裁判書全文直連需裁判日期（data.aspx?id=法院代碼,年度,字別,號,日期[,序]）；
  // 日期由批次查詢司法院系統補齊存於 data/book/case-dates.json，查不到者保留查詢結果連結。
  // sys：民事 V、刑事 M、行政 A（判／裁字為最高行政法院）。
  function caseLink(lawId, no, text) {
    const p = parseCase(no);
    if (!p || p.interp) return esc(text || no);
    const sys = /crim|penal/.test(lawId || '') ? 'M'
      : (p.word === '判' || p.word === '裁' || /行政/.test(p.court)) ? 'A' : 'V';
    const courtKey = (p.word === '判' || p.word === '裁') ? '最高行政法院' : p.court;
    const simple = `${p.court}${p.year}${p.word}${p.num}`;
    const kw = `${p.year}${p.word}${p.num}`;
    let href = `https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/qryresult.aspx?judtype=JUDBOOK&kw=${encodeURIComponent(kw)}&sys=${sys}${/^台(上|抗|再|聲|非|簡)/.test(p.word) ? '&jud_court=TPS' : ''}`;
    let direct = false;
    const mapped = caseDates && caseDates[`${sys}|${courtKey}|${p.year}|${p.word}|${p.num}`];
    if (mapped) {
      const [code, date, suffix] = mapped.split(',');
      const idWord = p.word.replace(/更一$/, '更(一)').replace(/更二$/, '更(二)');
      href = `https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/data.aspx?ty=JD&id=${code},${p.year},${encodeURIComponent(idWord)},${p.num},${date}${suffix ? ',' + suffix : ''}`;
      direct = true;
    } else {
      const dm = String(no).match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
      if (dm && /^台/.test(p.word)) {
        const code = sys === 'M' ? 'TPSM' : 'TPSV';
        href = `https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/data.aspx?ty=JD&id=${code},${p.year},${encodeURIComponent(p.word)},${p.num},${dm[1]}${dm[2].padStart(2, '0')}${dm[3].padStart(2, '0')}`;
        direct = true;
      }
    }
    return `<a class="bk-case-link" href="${href}" target="_blank" rel="noopener" data-case-copy="${esc(simple)}" title="${direct ? '司法院裁判書系統・判決全文' : `司法院裁判書系統・${esc(simple)} 查詢結果，點該案號看全文`}">${esc(p.display)}</a>`;
  }
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[data-case-copy]');
    if (a && navigator.clipboard) navigator.clipboard.writeText(a.dataset.caseCopy).catch(() => {});
  });
  // 分類直接以性質為名：釋字／憲判／大法庭／判例／判決／裁定／決議，不用籠統名稱。
  function natureOf(no, text, k) {
    const s = String(no || '');
    if (k === '解釋' || /釋字|院解字|院字第/.test(s)) return '釋字';
    if (/憲判/.test(s)) return '憲判';
    if (/台上大|臺上大|台抗大|臺抗大|大法庭/.test(s)) return '大法庭';
    if (k === '判例') return '判例';
    if (k === '決議' || /會議決議|會議決定|庭推總會|民刑庭總會|庭長會議/.test(s)) return '決議';
    const head = String(text || '').slice(0, 120);
    if (/裁定如下|本院裁定|裁定如左/.test(head)) return '裁定';
    if (/判決如下|本院判決|判決如主文/.test(head)) return '判決';
    const p = parseCase(s);
    const w = p ? p.word : s;
    if (/(抗|聲|裁|搞)$/.test(w) || /抗告|台抗|臺抗|抗字|簡聲/.test(w)) return '裁定';
    return '判決'; // 上／訴／判／再／非／易等字別及行政法院裁判均為判決
  }
  function fkGroup(x) { return natureOf(x.no, x.t, x.k); }
  // 三民六法 ▲ 要旨：依出處字號判性質；舊上字要旨為判例，無出處者亦多判例要旨。
  function noteGroup(n) {
    const s = String(n.src || '');
    if (!s) {
      const t = String(n.t || '');
      if (/釋字|（釋[零〇一二三四五六七八九\d]/.test(t)) return '釋字';
      if (/[台臺]上/.test(t)) return '判決';
      return '判例';
    }
    const g = natureOf(s, n.t);
    if (g === '判決') {
      const p = parseCase(s);
      if (p && !/^台/.test(p.word) && p.word !== '判') return '判例';
    }
    return g;
  }
  // 判例併入判決分類（原判例身分以標示保留）；排序：層次為先、日期為次
  // （法院層次最高→高等→地院→其他，同層次日期新→舊，再按地點北→南）；釋字以號碼排序。
  const GROUP_ORDER = ['釋字', '憲判', '大法庭', '判決', '裁定', '決議'];
  const PLACE_ORDER = ['台北', '新北', '士林', '基隆', '桃園', '新竹', '苗栗', '台中', '彰化', '南投', '雲林', '嘉義', '台南', '高雄', '橋頭', '屏東', '宜蘭', '花蓮', '台東', '澎湖', '金門', '連江', '馬祖'];
  function judgmentMeta(lawId, labels) {
    const label = (labels || []).find((s) => parseCase(s)) || (labels || [])[0] || '';
    const raw = String(label || '');
    const p = parseCase(raw);
    const court = p ? p.court : '';
    const word = p ? p.word : '';
    let level = 4;
    if (/最高|大理院/.test(raw + court) || /^台(上|再|非|簡)/.test(word) || word === '判' || /^(上|渝上|滬上|鄂上|永上)$/.test(word)) level = 1;
    else if (/高等|高分院|高院|智慧財產|商業法院|懲戒/.test(raw + court)) level = 2;
    else if (/地方法院|地院|簡易|少年|家事/.test(raw + court) || /訴$/.test(word)) level = 3;
    let date = 0;
    if (p && !p.interp) {
      const sys = /crim|penal/.test(lawId || '') ? 'M' : (word === '判' || word === '裁' || /行政/.test(court)) ? 'A' : 'V';
      const courtKey = (word === '判' || word === '裁') ? '最高行政法院' : court;
      const mapped = caseDates && caseDates[`${sys}|${courtKey}|${p.year}|${word}|${p.num}`];
      if (mapped) date = parseInt(mapped.split(',')[1], 10) || 0;
      if (!date) {
        const dm = raw.match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
        date = dm ? parseInt(dm[1] + dm[2].padStart(2, '0') + dm[3].padStart(2, '0'), 10)
          : (p.year ? (p.year + 1911) * 10000 : 0);
      }
    }
    if (!date) { const ym = raw.match(new RegExp(`(${NUM_CH}{2,3})`)); const y = ym ? cnNum(ym[1]) : NaN; if (!isNaN(y) && y >= 1 && y <= 200) date = (y + 1911) * 10000; }
    const placeText = (court + raw).replace(/臺/g, '台');
    let place = PLACE_ORDER.findIndex((x) => placeText.includes(x));
    if (place < 0) place = PLACE_ORDER.length;
    return { level, date, place, placeName: court || raw, num: p ? p.num : 0 };
  }

  function panelHTML(lawId, artId) {
    const e = entry(lawId, artId);
    const sr = starRows(lawId, artId);
    const rcs = refFor(lawId, artId);
    if (!e && !sr.length && !rcs.length) return '<div class="empty-hint" style="padding:10px;">本條無資料。</div>';
    let h = '<div class="bk-panel">';
    // 裁判要旨：問題意識之外，逐案摘選要旨（站內判解文字或判決原文摘選，點案號看全文）
    const gistHTML = (cases) => (cases || []).map((c) => {
      const g = caseGists && caseGists[caseKey(c)];
      return g && g.g ? `<div class="bk-gist">【裁判要旨】${cases.length > 1 ? esc(c) + '：' : ''}${esc(g.g)}</div>` : `<div class="bk-gist fk-none">【裁判要旨】未能尋獲要旨，點案號看全文</div>`;
    }).join('');
    if (sr.length) {
      // 本條所屬分段（每 20 條）之主題與核心問題
      const n = parseInt(artId, 10), lo = Math.floor((n - 1) / 20) * 20 + 1;
      const seg = stars.segs && stars.segs[`${lo}-${lo + 19}`];
      h += '<div class="bk-sec">★ 裁判重要性</div>';
      if (seg) h += `<div class="bk-seg">第 ${lo}–${lo + 19} 條・${esc(seg.th)}：${esc(seg.q)}</div>`;
      h += '<ul class="bk-stars">' + sr.map((r) =>
        `<li><span class="bk-star">${'★'.repeat(r.st)}${'☆'.repeat(5 - r.st)}</span> <span class="bk-src">${r.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">💡 ${esc(r.q)}</div>${gistHTML(r.c)}</li>`).join('') + '</ul>';
      // 優先對讀：本條星等裁判出現在對讀組時列出
      const mine = new Set(sr.flatMap((r) => r.c.map(caseKey)));
      const rd = (stars.reads || []).filter((x) => x.k.some((k) => mine.has(k)));
      if (rd.length) h += '<ul class="bk-stars bk-reads">' + rd.map((x) =>
        `<li><span class="bk-read">對讀・${esc(x.t)}</span> <span class="bk-src">${x.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">📖 ${esc(x.n)}</div>${gistHTML(x.c)}</li>`).join('') + '</ul>';
    }
    if (!e && !rcs.length) return h + '<div class="bk-foot">星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。</div></div>';
    const dd = deduped(e || {});
    const totalItems = dd.notes.length + dd.fk.length;
    if (totalItems > 12) {
      h += `<div class="bk-toolbar"><input type="search" class="bk-filter" placeholder="🔎 在本條 ${totalItems} 則中篩選關鍵字或字號" aria-label="篩選本條資料"><span class="bk-filter-count"></span></div>`;
    }
    if (dd.merged) h += `<div class="bk-merged">已合併兩書重複收錄的 ${dd.merged} 則（文字相同者只顯示一次，字號保留）</div>`;
    // 兩書資料統一依性質分組；只有一類時不顯示分類名。
    const bold = (t, bd) => {
      if (!bd || !bd.length) return esc(t).replace(/\n/g, '<br>');
      let o = '', last = 0;
      for (const [a, b] of bd) { o += esc(t.slice(last, a)) + '<b class="fk-b">' + esc(t.slice(a, b)) + '</b>'; last = b; }
      return (o + esc(t.slice(last))).replace(/\n/g, '<br>');
    };
    
    // L35 摘要清洗：頁尾雜訊截斷＋完整人名遮蔽（呈現層；資料本體轉交蔥蔥）
    const SURN = '王李張劉陳楊黃周吳徐孫胡朱高林何郭馬羅梁宋鄭謝韓唐馮于董蕭程曹袁鄧許傅沈曾彭呂蘇盧蔣蔡賈丁魏薛葉閻余潘杜戴夏鍾汪田任姜范方石姚譚廖鄒熊金陸郝孔白崔康毛邱秦江史顧侯邵孟龍萬段雷錢湯尹黎易常武莫賀賴龔文';
    const cleanT = (s) => {
      let v = String(s || '');
      v = v.replace(/本裁判書非以純文字製作[\s\S]*$/, '（未能取得要旨，點案號看全文）');
      v = v.replace(/歷審裁判[\s\S]*$/, '').replace(/分享網址[\s\S]*$/, '')
           .replace(/相關法條：?/g, '').replace(/回上方司法院資訊處製作。?/g, '').replace(/司法院資訊處製作。?/g, '')
           .replace(/審判相關法規資料若與機關公布文字[\s\S]*$/, '').trim();
      const re = new RegExp('([' + SURN + '])[\u4e00-\u9fff]{2}(?=(?:等|主張|陳稱|死亡|請求|給付|賠償|、|，|。|；|：))', 'g');
      const STOP = /^(陳稱|任職|塗銷|費用|金錢|季節|林口|白血|高雄|台中|台北|台南|最高|勞動|工作|公司|事業|機關|政府|法院|判決|裁定|上訴|被上|原告|被告|證人|被害|給付|賠償|請求|主張|死亡)/;
      v = v.replace(new RegExp('((?:上訴人|被上訴人|原告|被告|證人|被害人|申請人|相對人|抗告人|聲請人|再審原告|再審被告))([' + SURN + '])[\u4e00-\u9fff]{2}', 'g'),
        (m, role, sur) => STOP.test(m.slice(role.length)) ? m : role + sur + '○○');
      v = v.replace(re, (m, sur) => STOP.test(m) ? m : sur + '○○');
      return v;
    };
    const precBadge = '<span class="bk-prec" title="原判例（併入判決分類）">判例</span>';
    const noteItem = (n, isPrec) => {
      const srcLabel = (n.srcs || (n.src ? [n.src] : [])).join('、');
      const src = srcLabel ? `<span class="bk-src">（${(n.srcs || [n.src]).map((s) => caseLink(lawId, s)).join('、')}${n.ab ? '・不再援用' : ''}）</span>${starBadge(lawId, n.src)}` : '';
      const warn = n.ok ? '' : '<span class="bk-ocr" title="尚未與官方全文比對">未比對</span>';
      const st = n.st ? `<span class="bk-star" title="重要性（編者評定）">${'★'.repeat(n.st)}${'☆'.repeat(5 - n.st)}</span> ` : '';
      const q = n.q ? `<div class="bk-q">💡 ${esc(n.q)}</div>` : '';
      return `<li data-bk-text="${esc((n.t + ' ' + srcLabel).toLowerCase())}">${st}${esc(cleanT(n.t))}${isPrec ? precBadge : ''}${src}${warn}${q}</li>`;
    };
    const fkItem = (x, isPrec) => {
      const head = `${isPrec ? precBadge : ''}<span class="bk-src fk-no">${caseLink(lawId, x.no)}${x.ab === 3 ? '・本條已刪除' : x.ab === 2 ? '・廢止' : x.ab ? '・不再援用' : ''}</span>${starBadge(lawId, x.no)}`;
      const warn = (x.ok || !x.t) ? '' : '<span class="bk-ocr" title="尚未與官方全文比對">未比對</span>';
      const body = x.t ? bold(cleanT(x.t), null) : ((caseGists && caseGists[caseKey(x.no)]) ? '【裁判要旨】' + esc(caseGists[caseKey(x.no)].g) : '<span class="fk-none">（原書僅列字號，未能尋獲要旨）</span>');
      return `<li data-bk-text="${esc(((x.t || '') + ' ' + x.no).toLowerCase())}">${head}${warn}<div class="fk-t">${body}</div></li>`;
    };
    const groups = new Map();
    let seq = 0;
    const addItem = (g, html, labels, precFlag) => {
      const isPrec = g === '判例' || (!!precFlag && (g === '判決' || g === '裁定'));
      const kind = isPrec ? '判決' : g;
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push({ html, isPrec, seq: seq++, meta: judgmentMeta(lawId, labels), labels });
    };
    for (const n of dd.notes) { const g = noteGroup(n); addItem(g, noteItem(n, g === '判例' || n._prec), n.srcs || (n.src ? [n.src] : []), n._prec); }
    for (const x of dd.fk) { const g = fkGroup(x); addItem(g, fkItem(x, g === '判例' || x._prec), [x.no], x._prec); }
    // 《值得參考》：最高法院具有參考價值裁判，去重（同案號已在判解者只加標籤不重複列）
    const seenCase = new Set([...dd.notes.map((n) => caseKey(n.src)), ...dd.fk.map((x) => caseKey(x.no))].filter(Boolean));
    for (const r of rcs) {
      const badge = r.court === '高等法院' ? '<span class="bk-refcase bk-refcase-hc" title="高等法院具參考價值裁判">《高院值得參考》</span>' : '<span class="bk-refcase" title="最高法院／最高行政法院具有參考價值之裁判">《值得參考》</span>';
      if (seenCase.has(caseKey(r.no))) continue;
      const kind = /抗字|聲字|偵抗|少抗|毒抗|侵聲|聲全|提字|台抗|台聲|台簡抗/.test(r.no) ? '裁定' : '判決';
      const noHtml = r.srcMissing ? `${esc(r.no)}<span class="bk-cause">（未能尋獲判決）</span>`
        : /^https?:/.test(r.src || '') ? `<a class="bk-case-link" href="${esc(r.src)}" target="_blank" rel="noopener" title="司法院裁判書系統・判決全文">${esc(r.no)}</a>`
        : caseLink(lawId, r.no + (r.date ? ' ' + r.date : ''));
      const html = `<li data-bk-text="${esc(((r.t || '') + ' ' + r.no + ' ' + (r.court === '高等法院' ? '高院值得參考' : '值得參考')).toLowerCase())}">${badge}<span class="bk-src fk-no">${noHtml}</span>${r.cause ? `<span class="bk-cause">${esc(r.cause)}</span>` : ''}${r.period ? `<span class="bk-cause">${esc(r.period)}</span>` : ''}<div class="fk-t">${esc(cleanT(r.t || ''))}</div></li>`;
      addItem(kind, html, [r.no], false);
    }
    const byLevelDate = (a, b) => (a.meta.level - b.meta.level) || (b.meta.date - a.meta.date)
      || (a.meta.place - b.meta.place) || a.meta.placeName.localeCompare(b.meta.placeName, 'zh-Hant')
      || (b.meta.num - a.meta.num) || (a.seq - b.seq);
    for (const kind of ['判決', '裁定', '大法庭', '決議']) { const xs = groups.get(kind); if (xs) xs.sort(byLevelDate); }
    const interpNo = (x) => { const m = String((x.labels || []).join(' ')).match(/(?:釋字|院解字|院字)第([零〇一二三四五六七八九十百千\d]+)號/); return m ? cnNum(m[1]) : 0; };
    const shizi = groups.get('釋字'); if (shizi) shizi.sort((a, b) => (interpNo(a) - interpNo(b)) || (a.seq - b.seq));
    const xianpan = groups.get('憲判');
    if (xianpan) xianpan.sort((a, b) => { const k = (x) => { const m = String((x.labels || []).join(' ')).match(/([零〇一二三四五六七八九\d]+)年憲判字第([零〇一二三四五六七八九\d]+)號/); return m ? cnNum(m[1]) * 1000 + cnNum(m[2]) : 0; }; return k(a) - k(b) || a.seq - b.seq; });
    const hasRef = !!(e && e.ref && e.ref.length);
    const showNames = groups.size + (hasRef ? 1 : 0) > 1;
    if (hasRef) {
      if (showNames) h += '<div class="fk-kind">【參照條文】</div>';
      h += '<ul class="bk-ref">' + e.ref.map((r) => `<li>${esc(r.replace('工作物所有人之責任）民19；','工作物所有人之責任）民191；'))}</li>`).join('') + '</ul>';
    }
    for (const kind of GROUP_ORDER) {
      const xs = groups.get(kind);
      if (!xs || !xs.length) continue;
      if (showNames) h += `<div class="fk-kind">【${kind}】（${xs.length}）</div>`;
      h += '<ol class="bk-notes fk-list">' + xs.map((x) => x.html).join('') + '</ol>';
    }
    h += `<div class="bk-foot">來源：三民書局《六法全書》2022年9月版・《分科六法・民法》2018年版（粗體依原書）（掃描）；《值得參考》為最高法院具有參考價值之裁判要旨（民事／刑事專區），點案號看司法院全文。已盡量比對司法院官方全文校正文字，僅修正辨識錯字、保留原書用字。</div></div>`;
    return h;
  }

  window.SixLawsBook = { loadIndex, loadLaw, loadCaseDates, countFor, panelHTML, parseCase, fkGroup, caseLink };
})();
