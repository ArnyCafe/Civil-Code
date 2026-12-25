/* 三民六法全書之「參照條文」（*）與「判解」（▲）——由使用者提供之紙本掃描 OCR 後整理。
 * 資料：data/book/index.json（{ laws: {lawId: 條數}, edition, note }）與 data/book/<lawId>.json
 *   { "<條號>": { ref: ["（國體）刑100～102。"], notes: [{ t: "…", src: "釋字第499號", n: 499, ok: 1 }] } }
 *   ok=1 表示已與官方全文比對校正；否則為 OCR 原文（可能有錯字）。ab=1：全國法規資料庫標示為不再援用之判例。
 * 同時提供 fetch JSON 與 <script> 後援（Android 版只打包 .json）。 */
(function () {
  const cache = new Map();

  // v255-v256 錯字/OCR雜字整批清洗（報告06第6-8項）：資料檔79MB全推需數十批核准，改共用載入層清洗，
  // JSON與.js備用同一路徑皆生效；本機已清洗資料檔為債，待批次推送時同步。bd粗體區間於文字變更時刪除避免錯位。
  const __PHRASES=[["新學gl分料六法・勞勤法", ""], ["新學QI分料六法・勞勤法", ""], ["新學gl分科六法", ""], ["分料六法", "分科六法"], ["勞勤法", "勞動法"], ["坂金", "獎金"], ["圾金", "獎金"], ["必頇", "必須"], ["帄時", "平時"], ["尌", "就"], ["就]影像", "就影像"], ["九十六年]檢查", "九十六年檢查"], ["厘见影像", "影像"], ["102年2月21H", "102年2月21日"], ["暸解", "瞭解"], ["証據", "證據"], ["徴收", "徵收"], ["徴信", "徵信"], ["内政", "內政"], ["内容", "內容"], ["期内", "期內"], ["年内", "年內"], ["国内", "國內"], ["境内", "境內"], ["以内", "以內"], ["以内", "以內"], ["开事", "刑事"], ["驳回", "駁回"], ["时始", "始"], ["予以驳", "予以駁"], ["叙部", "銓敘部"], ["無邮", "撫卹"], ["撕邮", "撫卹"], ["万任", "薦任"], ["毫灣", "臺灣"], ["食污", "貪污"], ["鄉镇", "鄉鎮"], ["代谢", "代謝"], ["韩事", "幹事"], ["韩部", "幹部"], ["資遗", "資遣"], ["士地", "土地"], ["撒銷", "撤銷"], ["涂銷", "塗銷"], ["党事人", "當事人"], ["聲講", "聲請"], ["管回", "管轄"], ["辮論", "辯論"], ["共周訴訟", "共同訴訟"], ["係爭", "系爭"], ["僱佣", "僱傭"], ["擔押權", "抵押權"], ["欣押權", "抵押權"], ["抗辨", "抗辯"], ["上訴入", "上訴人"], ["租貸", "租賃"], ["發票曰", "發票日"], ["資遺", "資遣"], ["承兒", "承兌"], ["善音", "善意"], ["侬照", "依照"], ["偏未", "惟未"], ["兔責", "免責"], ["票橡", "票據"], ["务失", "喪失"], ["爱由", "爰由"], ["事宝", "事實"], ["宝则", "然則"], ["債备", "債務"], ["事敌", "事故"], ["敌述", "敘述"], ["考镇金", "考績金"], ["推万", "推薦"], ["訴訟丰屬", "訴訟繫屬"], ["伙請公決", "提請公決"], ["後遺証", "後遺症"], ["存証信函", "存證信函"], ["陳么男", "陳某男"], ["支X票", "支票"], ["背X書", "背書"], ["删除", "刪除"], ["么務人員", "公務人員"]];
  const __CHARMAP={"项": "項", "领": "領", "叙": "敘", "蕃": "審", "参": "參", "残": "殘", "邮": "郵", "满": "滿", "视": "視", "缓": "緩", "须": "須", "争": "爭", "倔": "僱", "将": "將", "费": "費", "遗": "遺", "张": "張", "给": "給", "预": "預", "责": "責", "号": "號", "贿": "賄", "谓": "謂", "险": "險", "携": "攜", "顺": "順", "辅": "輔", "讨": "討", "暂": "暫", "届": "屆", "状": "狀", "驶": "駛", "户": "戶", "随": "隨", "税": "稅", "资": "資", "贼": "賊", "综": "綜", "强": "強", "践": "踐", "华": "華", "检": "檢", "监": "監", "没": "沒", "换": "換", "径": "徑", "带": "帶", "堕": "墮", "储": "儲", "赋": "賦", "学": "學", "约": "約", "丧": "喪", "确": "確", "组": "組", "医": "醫", "竞": "競", "订": "訂", "数": "數", "岁": "歲", "营": "營", "辑": "輯", "镇": "鎮", "删": "刪", "滞": "滯", "髙": "高", "这": "這", "国": "國", "时": "時", "为": "為", "来": "來", "对": "對", "说": "說", "过": "過", "还": "還", "进": "進", "远": "遠", "运": "運", "达": "達", "选": "選", "连": "連", "边": "邊", "债": "債", "务": "務", "权": "權", "产": "產", "业": "業", "劳": "勞", "动": "動", "应": "應", "当": "當", "从": "從", "个": "個", "们": "們", "无": "無", "与": "與", "见": "見", "现": "現", "发": "發", "经": "經", "济": "濟", "会": "會", "员": "員", "条": "條", "规": "規", "则": "則", "总": "總", "结": "結", "论": "論", "证": "證", "诉": "訴", "讼": "訟", "审": "審", "书": "書", "记": "記", "载": "載", "关": "關", "联": "聯", "续": "續", "断": "斷", "长": "長", "门": "門", "问": "問", "题": "題", "类": "類", "别": "別", "实": "實", "际": "際", "标": "標", "备": "備", "杂": "雜", "单": "單", "双": "雙", "历": "歷", "万": "萬", "亿": "億", "厂": "廠", "广": "廣", "庆": "慶", "该": "該", "让": "讓", "认": "認", "识": "識", "语": "語", "话": "話", "谁": "誰", "谢": "謝", "请": "請", "读": "讀", "课": "課", "调": "調", "谈": "談", "谋": "謀", "谨": "謹", "变": "變", "输": "輸", "转": "轉", "轻": "輕", "较": "較", "违": "違", "迟": "遲", "适": "適", "逻": "邏", "邻": "鄰", "郑": "鄭", "释": "釋", "涨": "漲", "导": "導", "凯": "凱", "试": "試", "伤": "傷", "响": "響", "灿": "燦", "烟": "煙", "曱": "甲", "荨": "等", "内": "內", "徴": "徵", "﹑": "、", "﹐": "，", "﹒": "。", "﹖": "？", "﹕": "：", "﹁": "「", "﹂": "」", "︰": "：", "︵": "（", "︶": "）", "︹": "〔", "︺": "〕", "︻": "【", "︼": "】", "︽": "《", "︾": "》", "︿": "〈", "﹀": "〉", "﹃": "『", "﹄": "』", "︳": "│", "︴": "┄", "㈠": "（一）", "㈡": "（二）", "㈢": "（三）", "㈣": "（四）", "㈤": "（五）", "㈥": "（六）", "㈦": "（七）", "㈧": "（八）", "㈨": "（九）", "㈩": "（十）", "⑴": "（1）", "⑵": "（2）", "⑶": "（3）", "⑷": "（4）", "⑸": "（5）", "⑹": "（6）", "⑺": "（7）", "⑻": "（8）", "⑼": "（9）", "⑽": "（10）", "㊀": "一", "①": "（一）", "②": "（二）", "③": "（三）", "④": "（四）", "⑤": "（五）", "⑥": "（六）", "⑦": "（七）", "⑧": "（八）", "⑨": "（九）", "⑩": "（十）"};
  const __CHARRE=new RegExp('['+Object.keys(__CHARMAP).join('')+']','g');
  function cleanText(s){
    if(typeof s!=='string'||!s) return s;
    for(const [a,b] of __PHRASES) if(s.includes(a)) s=s.split(a).join(b);
    s=s.replace(/\ue400/g,'煙').replace(/[\uf8f8\u0080]/g,'')
      .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
      .replace(__CHARRE,c=>__CHARMAP[c])
      .replace(/(?<=[\u4e00-\u9fff，。；：、？！）」』])[\^\|~`\\]+(?=[\u4e00-\u9fff，。；：、？！（「『])/g,'')
      .replace(/^[\^\|~`\\]+(?=[\u4e00-\u9fff])/,'')
      .replace(/(?<=[\u4e00-\u9fff，。])[\^\|~`]+$/,'')
      .replace(/\|\|/g,'')
      .replace(/\[(裁判|決議|判例|解釋|函釋|要旨)/g,'【$1')
      .replace(/(?<=[\u4e00-\u9fff])\](?=[\u4e00-\u9fff，。])/g,'')
      .replace(/(?<=[，。；：])\[(?=[\u4e00-\u9fff])/g,'')
      .replace(/(?<=[\u4e00-\u9fff]),(?=[\u4e00-\u9fff])/g,'，')
      .replace(/(?<=[\u4e00-\u9fff]);(?=[\u4e00-\u9fff])/g,'；')
      .replace(/(?<=[\u4e00-\u9fff]):(?=[\u4e00-\u9fff])/g,'：')
      .replace(/(?<=[\u4e00-\u9fff])\?(?=[\u4e00-\u9fff])/g,'？')
      .replace(/(?<=[\u4e00-\u9fff])\((?=[\u4e00-\u9fff一二三四五六七八九十])/g,'（')
      .replace(/(?<=[\u4e00-\u9fff])\)(?=[\u4e00-\u9fff，。；：])/g,'）')
      .replace(/，{2,}/g,'，').replace(/。{2,}/g,'。').replace(/、{2,}/g,'、').replace(/；{2,}/g,'；')
      .replace(/，。/g,'。').replace(/。，/g,'。')
      .replace(/(?<=[\u4e00-\u9fff]) (?=[\u4e00-\u9fff，。；：、？！）」』])/g,'')
      .replace(/ +(?=[，。；：、？！）」』])/g,'')
      .replace(/(?<=[（「『]) +/g,'')
      .replace(/(?<=[\u4e00-\u9fff])[XIVl](?=[\u4e00-\u9fff])/g,'')
      .replace(/[０-９Ａ-Ｚａ-ｚ]+/g,m=>m.replace(/[０-９Ａ-Ｚａ-ｚ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)))
      .replace(/(?<=[一二三四五六七八九十百千])O(?=[一二三四五六七八九十號年月日條])/g,'○')
      .replace(/(?<=[第])O(?=[一二三四五六七八九十])/g,'○')
      .replace(/(?<=[\u4e00-\u9fff])■+(?=[\u4e00-\u9fff，。])/g,'')
      .replace(/(?<=[〕）」])么(?=[\u4e00-\u9fff])/g,'')
      .replace(/(?<=[，。；])么(?=[此乃查按原侵])/g,'')
      .replace(/“\(/g,'（')
      .replace(/(?<=[一-鿿，。；：])'(?=[一-鿿，。；：])/g,'')
      .replace(/[‘ˋ]/g,'')
      .replace(/(?<=[一-鿿])·(?=[一-鿿])/g,'，')
      .replace(/^[人公入信作A]+(?=院字第|院解字第)/,'司法院')
      .replace(/^[人公入A](?=按|民事|刑事|民國|訴訟|法院|法官)/,'')
      .replace(/^[\|\[,/']+/,'')
      .replace(/12345678910\d+/g,'')
      .replace(/~[A-Z]\d(?=[審法])/g,'');
    return s;
  }
  function cleanDeep(o){
    if(typeof o==='string') return cleanText(o);
    if(Array.isArray(o)){ for(let i=0;i<o.length;i++) o[i]=cleanDeep(o[i]); return o; }
    if(o&&typeof o==='object'){ const t0=o.t; for(const k of Object.keys(o)) if(k!=='bd') o[k]=cleanDeep(o[k]); if(t0&&o.t!==t0) delete o.bd; return o; }
    return o;
  }
  let index = null;
  let caseDates = null; // 案號→裁判日期映射（司法院批次查詢）：{ "sys|court|year|word|num": "CODE,date[,suffix]" }
  let stars = null;
  let refCases = null; // 最高法院具有參考價值裁判《值得參考》：{lawId:{artId:[{no,date,cause,t,sys,src}]}}
  const refFor = (lawId, artId) => (refCases && refCases[lawId] && refCases[lawId][artId]) || []; // 使用者「民法裁判重要性總表」：{ cases: {key: {st}}, arts: {artId: [{st, q, c: [字號]}]} }
  const starRows = (lawId, artId) => (lawId === 'civil' && stars && stars.arts[artId]) || [];
  const caseKey = (s) => { s = String(s || '').replace(/\s+/g, '').replace(/臺/g, '台').replace(/^廢/, '').replace(/渝/, ''); let m = s.match(/(\d+)年度?([^\d字]+?)字第(\d+)號/); if (m) return m[1] + m[2] + m[3]; m = s.match(/^(\d+)([台渝滬]?[上抗再聲簡非大]+)(\d+)/); return m ? m[1] + m[2] + m[3] : ''; };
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


  // v253 民法第184條判解清洗（civil.json 過大無法推送，顯示層修正；資料檔同步修正版在工作目錄）：
  // 106台上993 段落混入 106台上1148 全文，拆成兩則並更正雜字；106台上505 亂碼更正，藥名查無官方原文標待核。
  function fixCivil184(d) {
    const fk = d && d['184'] && d['184'].fk;
    if (!fk) return;
    const e993 = fk.find((x) => x.no === '106年度台上字第993號');
    if (e993 && e993.t && e993.t.includes('0〇6台上1148〕') && !fk.some((x) => x.no === '106年度台上字第1148號')) {
      const marker = '0〇6台上1148〕';
      const idx = e993.t.indexOf(marker);
      let t993 = e993.t.slice(0, idx);
      let t1148 = e993.t.slice(idx + marker.length);
      t993 = t993.replace('从^招牌', '系爭招牌').replace('（通知〉', '（通知）')
        .replace('〔或固定、或隔離，至少應設置警告標示〉', '（或固定、或隔離，至少應設置警告標示）');
      t1148 = t1148.replace(/眨低|贬低/g, '貶低').replace(/贬損|眨損/g, '貶損').replace('（賠償〉', '（賠償）');
      const bd = e993.bd || [];
      e993.bd = bd.filter((x) => x[1] <= idx);
      const bd1148 = bd.filter((x) => x[0] >= idx + marker.length).map((x) => [x[0] - idx - marker.length, x[1] - idx - marker.length]);
      e993.t = t993;
      fk.splice(fk.indexOf(e993) + 1, 0, { k: e993.k || '裁判', no: '106年度台上字第1148號', t: t1148, bd: bd1148 });
    }
    const e505 = fk.find((x) => x.no === '106年度台上字第505號');
    if (e505 && e505.t && e505.t.includes('^1161101')) {
      e505.t = e505.t
        .replace('系爭藥劑及^1161101^1*1^^均屬', '系爭藥劑及〔另一藥物，藥名待核〕均屬')
        .replace('施用系爭藥劑及心1藥物', '施用系爭藥劑及〔另一藥物，藥名待核〕')
        .replace('表示同意〈包括明示同意、默示同意、推定同意）', '表示同意（包括明示同意、默示同意、推定同意）')
        .replace('「告知後同意法則〈0)0(^116时0「巾6(100115611丨〉」', '「告知後同意法則（informed consent）」')
        .replace('保障病人之自主決定權〔人格權〉', '保障病人之自主決定權（人格權）')
        .replace('修正前醫療法第58條〔現行醫療法第81條）', '修正前醫療法第58條（現行醫療法第81條）');
      delete e505.bd;
    }
  }

  async function loadLaw(lawId) {
    await loadIndex();
    await loadCaseDates();
    if (!refCases) refCases = cleanDeep((await load('./data/book/ref-cases.json', '__REF_CASES__')) || {});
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
    if (lawId === 'civil') fixCivil184(d);
    cleanDeep(d);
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
    return { court, year, word, num, display: `${court}${year}年度${word}字第${num}號` };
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
    if (/院解字|院字第/.test(s)) return '院字';
    if (k === '解釋' || /釋字/.test(s)) return '釋字';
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
  const GROUP_ORDER = ['釋字', '院字', '憲判', '大法庭', '判決', '裁定', '決議'];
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
    if (sr.length) {
      // 本條所屬分段（每 20 條）之主題與核心問題
      const n = parseInt(artId, 10), lo = Math.floor((n - 1) / 20) * 20 + 1;
      const seg = stars.segs && stars.segs[`${lo}-${lo + 19}`];
      h += '<div class="bk-sec">★ 裁判重要性</div>';
      if (seg) h += `<div class="bk-seg">第 ${lo}–${lo + 19} 條・${esc(seg.th)}：${esc(seg.q)}</div>`;
      h += '<ul class="bk-stars">' + sr.filter((r,ix)=>sr.findIndex(x=>x.q===r.q&&x.st===r.st)===ix).map((r) =>
        `<li><span class="bk-star">${'★'.repeat(r.st)}${'☆'.repeat(5 - r.st)}</span> <span class="bk-src">${r.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">💡 ${esc(r.q)}</div></li>`).join('') + '</ul>';
      // 優先對讀：本條星等裁判出現在對讀組時列出
      const mine = new Set(sr.flatMap((r) => r.c.map(caseKey)));
      const rd = (stars.reads || []).filter((x) => x.k.some((k) => mine.has(k)));
      if (rd.length) h += '<ul class="bk-stars bk-reads">' + rd.map((x) =>
        `<li><span class="bk-read">對讀・${esc(x.t)}</span> <span class="bk-src">${x.c.map((c) => caseLink(lawId, c)).join('、')}</span><div class="bk-q">📖 ${esc(x.n)}</div></li>`).join('') + '</ul>';
    }
    if (!e && !rcs.length) return h + '<div class="bk-foot">星等為使用者整理之「民法裁判重要性總表」所定閱讀優先序，不代表裁判拘束力。</div></div>';
    const dd = deduped(e || {});
    const totalItems = dd.notes.length + dd.fk.length;
    if (totalItems > 12) {
      h += `<div class="bk-toolbar"><input type="search" class="bk-filter" placeholder="🔎 在本條書載判解 ${totalItems} 則中篩選（晶片數另含其他判決）" aria-label="篩選本條資料"><span class="bk-filter-count"></span></div>`;
    }
    if (dd.merged) h += `<div class="bk-merged">已合併兩書重複收錄的 ${dd.merged} 則（文字相同者只顯示一次，字號保留）</div>`;
    // 兩書資料統一依性質分組；只有一類時不顯示分類名。
    const bold = (t, bd) => {
      if (!bd || !bd.length) return esc(t).replace(/\n/g, '<br>');
      let o = '', last = 0;
      for (const [a, b] of bd) { o += esc(t.slice(last, a)) + '<b class="fk-b">' + esc(t.slice(a, b)) + '</b>'; last = b; }
      return (o + esc(t.slice(last))).replace(/\n/g, '<br>');
    };
    const precBadge = '<span class="bk-prec" title="原判例（併入判決分類）">判例</span>';
    const noteItem = (n, isPrec) => {
      const srcLabel = (n.srcs || (n.src ? [n.src] : [])).join('、');
      const src = srcLabel ? `<span class="bk-src">（${(n.srcs || [n.src]).map((s) => caseLink(lawId, s)).join('、')}${n.ab ? '・不再援用' : ''}）</span>${starBadge(lawId, n.src)}` : '';
      const warn = n.ok ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
      const st = n.st ? `<span class="bk-star" title="重要性（編者評定）">${'★'.repeat(n.st)}${'☆'.repeat(5 - n.st)}</span> ` : '';
      const q = n.q ? `<div class="bk-q">💡 ${esc(n.q)}</div>` : '';
      return `<li data-bk-text="${esc((n.t + ' ' + srcLabel).toLowerCase())}">${st}${esc(n.t)}${isPrec ? precBadge : ''}${src}${warn}${q}</li>`;
    };
    const fkItem = (x, isPrec) => {
      const head = `${isPrec ? precBadge : ''}<span class="bk-src fk-no">${caseLink(lawId, x.no)}${x.ab === 3 ? '・本條已刪除' : x.ab === 2 ? '・廢止' : x.ab ? '・不再援用' : ''}</span>${starBadge(lawId, x.no)}`;
      const warn = (x.ok || !x.t) ? '' : '<span class="bk-ocr" title="未能與官方全文比對，為掃描辨識文字，可能有錯字">OCR</span>';
      const body = x.t ? bold(x.t, x.bd) : '<span class="fk-none">（原書僅列字號）</span>';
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
      const html = `<li data-bk-text="${esc(((r.t || '') + ' ' + r.no + ' ' + (r.court === '高等法院' ? '高院值得參考' : '值得參考')).toLowerCase())}">${badge}<span class="bk-src fk-no">${noHtml}</span>${r.cause ? `<span class="bk-cause">${esc(r.cause)}</span>` : ''}${r.period ? `<span class="bk-cause">${esc(String(r.period).replace(/(\d{2,3})-(\d{2})-(\d{2})/g, '$1.$2.$3'))}</span>` : ''}<div class="fk-t">${esc(r.t || '')}</div></li>`;
      addItem(kind, html, [r.no], false);
    }
    const byLevelDate = (a, b) => (a.meta.level - b.meta.level) || (b.meta.date - a.meta.date)
      || (a.meta.place - b.meta.place) || a.meta.placeName.localeCompare(b.meta.placeName, 'zh-Hant')
      || (b.meta.num - a.meta.num) || (a.seq - b.seq);
    for (const kind of ['判決', '裁定', '大法庭', '決議']) { const xs = groups.get(kind); if (xs) xs.sort(byLevelDate); }
    const interpNo = (x) => { const m = String((x.labels || []).join(' ')).match(/(?:釋字|院解字|院字)第([零〇一二三四五六七八九十百千\d]+)號/); return m ? cnNum(m[1]) : 0; };
    for (const gname of ['釋字', '院字']) { const xs = groups.get(gname); if (xs) xs.sort((a, b) => (interpNo(a) - interpNo(b)) || (a.seq - b.seq)); }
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
    const BOOK_NAME = { crim: '刑法', civ_proc: '民事訴訟法', crim_proc: '刑事訴訟法', const: '憲法', admin_lit: '行政訴訟法', company: '公司法', labor_std: '勞動法' };
    const srcBook = lawId === 'civil'
      ? '三民書局《六法全書》2022年9月版・《分科六法・民法》2018年版（粗體依原書）（掃描）'
      : `三民書局《六法全書》2022年9月版${BOOK_NAME[lawId] ? `・《分科六法・${BOOK_NAME[lawId]}》` : ''}（掃描）`;
    h += `<div class="bk-foot">來源：${srcBook}；《值得參考》為最高法院具有參考價值之裁判要旨（民事／刑事專區），點案號看司法院全文。已盡量比對司法院官方全文校正文字，僅修正辨識錯字、保留原書用字。</div></div>`;
    return h;
  }

  function caseKeysFor(lawId, artId) {
    const e = entry(lawId, artId);
    const keys = new Set();
    if (e) {
      for (const n of e.notes || []) { const k = caseKey(n.src); if (k) keys.add(k); }
      for (const x of e.fk || []) { const k = caseKey(x.no); if (k) keys.add(k); }
    }
    for (const r of refFor(lawId, artId)) { const k = caseKey(r.no); if (k) keys.add(k); }
    return keys;
  }
  window.SixLawsBook = { loadIndex, loadLaw, loadCaseDates, countFor, panelHTML, parseCase, fkGroup, caseLink, caseKey, caseKeysFor };
})();
