/* 查詢（函釋／判決／憲釋／大法庭／裁決／考題）：年份（民國或西元）＋關鍵字，索引 data/ir-search-*.json（分片，開啟查詢時才載入）
 * entry: [type 0函釋/1判決/2解釋/3大法庭/4裁決/5考題, yearCE, date, no, title, lawIdx, art, panel, text]
 * 考題（v136）索引 data/exam-search.json，選「考題」類型時才載入，不併入「全部」，既有類型筆數不變。 */
(function () {
  const CHUNKS = 11;
  const DB = window.__DATA_BASE__ || './data/'; // 手機版 m/ 設為 '../data/'
  let cache = null;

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
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  async function loadChunk(i) {
    try {
      const r = await fetch(`${DB}ir-search-${i}.json`);
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    } catch (_) {
      await loadScript(`${DB}ir-search-${i}.js`);
      return (window.__IR_SEARCH__ || {})[i] || { e: [] };
    }
  }
  let examCache = null;
  function loadExams() {
    if (!examCache) examCache = (async () => {
      try {
        const r = await fetch(`${DB}exam-search.json`);
        if (!r.ok) throw new Error(String(r.status));
        return await r.json();
      } catch (_) {
        await loadScript(`${DB}exam-search.js`);
        return window.__EXAM_SEARCH__ || { laws: [], e: [] };
      }
    })();
    return examCache;
  }
  function load() {
    if (!cache) cache = Promise.all(Array.from({ length: CHUNKS }, (_, i) => loadChunk(i)))
      .then((parts) => { const laws=cleanDeep(parts.reduce((a,p)=>((p.laws||[]).length>a.length?p.laws:a),[])); const e=parts.flatMap((p) => p.e || []); for(const x of e){ x[3]=cleanText(x[3]); x[4]=cleanText(x[4]); x[8]=cleanText(x[8]); if(x[9]) x[9]=cleanText(x[9]); } return { laws, e }; })
      .then(addUflb);
    return cache;
  }
  // v133 不當勞動行為裁決：由 data/uflb.json 轉為 type 4 條目（每則一筆，掛第一實體法；e[9] 為完整檢索文字）
  async function addUflb(data) {
    if (!window.SixLawsUflb) return data;
    const lst = await window.SixLawsUflb.load();
    const laws = data.laws.slice();
    const idx = (lid) => {
      let i = laws.findIndex((l) => l[0] === lid);
      if (i < 0) {
        const c = ((window.SixLawsApp && window.SixLawsApp.catalog && window.SixLawsApp.catalog()) || []).find((l) => l.id === lid);
        laws.push([lid, c ? c.name : lid]); i = laws.length - 1;
      }
      return i;
    };
    const add = lst.map((u) => {
      const [lid, art] = String((u.arts || [])[0] || '').split(':');
      const head = [u.app, u.resp].filter(Boolean).join(' ／ ') + (u.type ? '｜' + u.type : '') + (u.res ? '｜' + u.res : '');
      const body = u.gist || u.main || '';
      return [4, (u.y || 0) + 1911, u.date || '', u.no, head, idx(lid), art || '', 'uflb', (head + '　' + body).slice(0, 200), head + ' ' + body + ' ' + (u.main || '')];
    });
    return { laws, e: data.e.concat(add) };
  }
  // 年份輸入：115 → 2026；2026 → 2026；空 → null
  function parseYear(v) {
    const n = parseInt(String(v || '').replace(/\D/g, ''), 10);
    if (!n) return null;
    return n < 500 ? n + 1911 : n;
  }
  // v127 掛載收斂（v128 補收主體法後補掛 8 則）：釋字/憲判/大法庭只掛第一實體法＋主要程序法，搜尋結果同步過濾
  const FIRST_KEEP = {"c":{"1":["const:75"],"2":["const:78"],"3":["const:71"],"4":["const:75"],"5":["crim:10"],"6":["civil_service:15"],"7":["crim:10"],"8":["crim:10"],"9":["const:172"],"10":["const:107"],"11":["civil_service:15"],"12":["civil:983"],"13":["judges:89"],"14":["const:97"],"15":["const:103"],"16":["admin_exec:4"],"17":["const:103"],"18":["civil:1052"],"19":["const:103"],"20":["const:103"],"21":["const:29"],"22":["const:62"],"23":["trademark:3"],"24":["civil_service:2"],"25":["civil_service:2"],"26":["civil:949"],"27":["civil_service:15"],"28":["civil:1077","crim_proc:233"],"29":["const:30"],"30":["const:62"],"31":["const:65"],"32":["civil:983"],"33":["const:98"],"34":["civil:983"],"35":["admin_exec:4"],"36":["crim:211"],"37":["comp_exec:17"],"38":["const:80"],"39":["civil:125"],"40":["admin_lit:1"],"41":["law_j0120001:3"],"42":["const:18"],"43":["crim_proc:441"],"44":["civil:421"],"45":["crim:74"],"46":["law_u0010001:2"],"47":["crim_proc:8"],"48":["crim_proc:234"],"49":["stamp_tax:23"],"50":["law_f0120001:6"],"51":["law_f0040001:20"],"52":["judges:89"],"53":["crim_proc:231"],"54":["estate_tax:8"],"55":["civil:893","comp_exec:4"],"56":["crim:83"],"57":["civil:1140"],"58":["civil:983"],"59":["company:16"],"60":["crim:61","crim_proc:368"],"61":["law_f0120001:41"],"62":["lawyer:28"],"63":["crim:195"],"64":["crsl:13"],"65":["temple_supervise:3"],"66":["crim:83"],"67":["law_g0400067:5"],"68":["crim:2"],"69":["civil_service:15"],"70":["civil:1077"],"71":["civil_service:15"],"72":["trademark:10"],"73":["crim:10"],"74":["const:28"],"75":["const:28"],"76":["const:25"],"77":["budget:79"],"78":["law_d0060008:17"],"79":["law_g0400067:5"],"80":["law_f0070002:8"],"81":["const:103"],"82":["crim:218"],"83":["lodgment:12"],"84":["crim:83"],"85":["const:30"],"86":["const:77"],"87":["civil:1073"],"88":["civil:725"],"89":["const:16"],"90":["crim_proc:88"],"91":["civil:983"],"92":["civil_service:2"],"93":["civil:66"],"94":["crim:36"],"95":["civil_appoint:28"],"96":["crim:31"],"97":["const:16"],"98":["crim:50"],"99":["crim:195"],"100":["company:174"],"101":["civil_service:2"],"102":["crim:14"],"103":["crim:2"],"104":["trademark:30"],"105":["const:23"],"106":["const:15"],"107":["civil:125"],"108":["crim_proc:237"],"109":["crim:28"],"110":["land:233"],"111":["const:15"],"112":["admin_exec:32"],"113":["civil_service:2"],"114":["discipline:14"],"115":["const:15"],"116":["income_tax:88"],"117":["const:34"],"118":["crim_proc:441"],"119":["civil:866"],"120":["const:103"],"121":["crim:42"],"122":["const:11"],"123":["crim:85"],"124":["law_d0060008:15"],"125":["law_d0060008:17"],"126":["commodity_tax:13"],"127":["civil_appoint:28"],"128":["law_d0060008:19"],"129":["crim:18"],"130":["const:8"],"131":["civil_service:15"],"132":["civil:125"],"133":["crim:47"],"134":["crim_proc:303"],"135":["civ_proc:496"],"136":["comp_exec:28"],"137":["const:80"],"138":["crim:83"],"139":["civil:867"],"140":["crim_proc:258"],"141":["civil:819"],"142":["tax_coll:21"],"143":["crim:339"],"144":["crim:41"],"145":["crim:231"],"146":["crim_proc:441"],"147":["civil:1001"],"148":["const:16"],"149":["civ_proc:91"],"150":["const:26"],"151":["const:19"],"152":["crim:56"],"153":["civ_proc:121"],"154":["admin_lit:273"],"155":["const:18"],"156":["admin_lit:4"],"157":["civil_service:15"],"158":["crim:122"],"159":["crim_proc:220"],"160":["civ_proc:466"],"161":["crsl:13"],"162":["const:77"],"163":["equal_land:77"],"164":["civil:125"],"165":["const:11"],"166":["const:8"],"167":["company:106"],"168":["crim_proc:303"],"169":["const:172"],"170":["admin_lit:107"],"171":["civil:1090"],"172":["law_d0030006:22"],"173":["land_tax:5"],"174":["corruption:6"],"175":["const:77"],"176":["crim:5"],"177":["civ_proc:496"],"178":["crim_proc:17"],"179":["civ_proc_enf:9"],"180":["equal_land:47"],"181":["crim_proc:441"],"182":["comp_exec:18"],"183":["const:78"],"184":["law_u0010001:36"],"185":["const:78"],"186":["civ_proc:564"],"187":["const:16"],"188":["const:78"],"189":["const:15"],"190":["equal_land:48"],"191":["const:15"],"192":["const:16"],"193":["civ_proc:496"],"194":["const:23"],"195":["income_tax:15"],"196":["land_tax:49"],"197":["admin_lit:276"],"198":["income_tax:7"],"199":["const:25"],"200":["temple_supervise:11"],"201":["const:16"],"202":["crim:33"],"203":["const:15"],"204":["bill:141"],"205":["const:18"],"206":["const:15"],"207":["law_h0020001:41"],"208":["equal_land:11","civ_proc:496"],"209":["civ_proc:496"],"210":["const:19"],"211":["const:16"],"212":["law_d0070060:2"],"213":["admin_lit:273"],"214":["banking:26"],"215":["land:215"],"216":["const:15"],"217":["income_tax:14"],"218":["income_tax:14"],"219":["const:19"],"220":["const:16"],"221":["estate_tax:17"],"222":["securities:37"],"223":["traffic_safety:93"],"224":["tax_coll:35"],"225":["civ_proc:83"],"226":["labor_std:2"],"227":["chattel_sec:38"],"228":["state_comp:13"],"229":["civ_proc:107"],"230":["admin_app:3"],"231":["budget:83"],"232":["equal_land:58"],"233":["crim_proc:108"],"234":["fiscal_div:12"],"235":["law_u0010001:5"],"236":["land:219"],"237":["gui_rules:17"],"238":["crim_proc:380"],"239":["const:172"],"240":["civ_proc:162"],"241":["equal_land:42"],"242":["civil:985"],"243":["const:16"],"244":["civ_proc:496"],"245":["crim:41","crim_proc:309"],"246":["const:15"],"247":["income_tax:80"],"248":["vat:23"],"249":["crim_proc:178"],"250":["const:140"],"251":["const:8"],"252":["tax_coll:44"],"253":["comp_exec:92"],"254":["const:25"],"255":["const:15"],"256":["civ_proc:32"],"257":["const:19"],"258":["const:118"],"259":["const:118"],"260":["const:113"],"261":["const:28"],"262":["const:97"],"263":["crim:59"],"264":["const:70"],"265":["const:10"],"266":["const:16"],"267":["house_tax:15"],"268":["const:18"],"269":["admin_lit:24"],"270":["civil_appoint:33"],"271":["crim_proc:441"],"272":["const:9"],"273":["urban_plan_pile:8"],"274":["const:23"],"275":["admin_pen:7"],"276":["law_d0050112:55"],"277":["fiscal_div:7"],"278":["law_h0150017:21"],"279":["labor_ins:15"],"280":["const:15"],"281":["customs:58"],"282":["const_add:5"],"283":["const:40"],"284":["traffic:62"],"285":["const:15"],"286":["equal_land:35"],"287":["const:19"],"288":["commodity_tax:28"],"289":["const:19"],"290":["election:32"],"291":["civil:769"],"292":["law_b0010006:99"],"293":["banking:48"],"294":["const:23"],"295":["admin_lit:4"],"296":["income_tax:14"],"297":["crim_proc:319"],"298":["discipline:9"],"299":["const_add:5"],"300":["law_b0010006:71"],"301":["law_h0150017:31"],"302":["crim_proc:377"],"303":["company:387"],"304":["civil:866"],"305":["const:16"],"306":["crim_proc:367"],"307":["const:108"],"308":["civil_service:2"],"309":["income_tax:83-1"],"310":["labor_ins:33"],"311":["estate_tax:10"],"312":["admin_lit:8"],"313":["const:23"],"314":["const:174"],"315":["company:241"],"316":["const:155"],"317":["income_tax:89"],"318":["income_tax:15"],"319":["law_r0020001:31"],"320":["const:15"],"321":["customs:45"],"322":["land:217"],"323":["const:18"],"324":["const:23"],"325":["const:63"],"326":["urban_plan:3"],"327":["income_tax:114"],"328":["const:4"],"329":["const:38"],"330":["estate_tax:10"],"331":["const:133"],"332":["const:15"],"333":["const:7"],"334":["const:19"],"335":["civil:330"],"336":["urban_plan:50"],"337":["tax_coll:44"],"338":["const:16"],"339":["const:23"],"340":["election:32"],"341":["const:18"],"342":["const:62"],"343":["estate_tax:30"],"344":["land:241"],"345":["tax_coll:24"],"346":["const:19"],"347":["land:30"],"348":["const:23"],"349":["civil:823"],"350":["civil:769"],"351":["soe_privatize:8"],"352":["land:37-1"],"353":["admin_app:93"],"354":["const:7"],"355":["civ_proc:496"],"356":["vat:49"],"357":["const:105"],"358":["civil:799"],"359":["land_tax:55-2"],"360":["land:37-1"],"361":["income_tax:9"],"362":["civil:988"],"363":["urban_plan:53"],"364":["const:11"],"365":["civil:1089"],"366":["crim:41"],"367":["vat:2"],"368":["admin_lit:4"],"369":["house_tax:5"],"370":["trademark:57"],"371":["const:78"],"372":["civil:1052"],"373":["labor_union:4"],"374":["land:46-1"],"375":["estate_tax:17"],"376":["drug:2"],"377":["income_tax:14"],"378":["lawyer:73"],"379":["land:30"],"380":["university:1"],"381":["const:174"],"382":["admin_app:3"],"383":["law_j0020001:34"],"384":["const:8"],"385":["const:19"],"386":["civil:725"],"387":["const:57"],"388":["const:52"],"389":["labor_ins:51"],"390":["crsl:5"],"391":["const:63"],"392":["habeas:1","crim_proc:101"],"393":["civ_proc:496"],"394":["building:15"],"395":["discipline:85"],"396":["discipline:75"],"397":["vat:15"],"398":["law_m0090001:18"],"399":["const:22"],"400":["land:208"],"401":["election:69"],"402":["insurance:177"],"403":["comp_exec:4"],"404":["medical:41"],"405":["law_h0150017:21"],"406":["urban_plan:15"],"407":["crim:235"],"408":["civil:769"],"409":["land:208"],"410":["civil_fam_enf:1"],"411":["const:15"],"412":["const:7"],"413":["const:19"],"414":["pharm:66"],"415":["income_tax:17"],"416":["civ_proc:469"],"417":["traffic:78"],"418":["traffic:87"],"419":["const:49"],"420":["income_tax:4"],"421":["const_add:1"],"422":["law_d0060008:19"],"423":["admin_app:3"],"424":["estate_tax:20"],"425":["land:233"],"426":["law_o0020001:16"],"427":["income_tax:39"],"428":["law_k0050001:29"],"429":["const:18"],"430":["admin_lit:4"],"431":["const:15"],"432":["law_g0400067:47"],"433":["discipline:2"],"434":["const:15"],"435":["const:73"],"436":["const:9"],"437":["civil:1146"],"438":["const:15"],"439":["const:16"],"440":["const:15"],"441":["const:19"],"442":["election:109"],"443":["const:10"],"444":["const:15"],"445":["assembly:11"],"446":["const:16"],"447":["const:15"],"448":["const:16"],"449":["urban_plan:53"],"450":["university:1"],"451":["civil:769"],"452":["civil:1001"],"453":["biz_acct:5"],"454":["cross_strait:10"],"455":["const:7"],"456":["labor_ins:6"],"457":["const:7"],"458":["const:19"],"459":["const:16"],"460":["land_tax:9"],"461":["const:63"],"462":["university:20"],"463":["budget:79"],"464":["const:15"],"465":["law_m0120001:4"],"466":["const:16"],"467":["const_add:9"],"468":["const:17"],"469":["state_comp:2"],"470":["const_add:4"],"471":["crim:90"],"472":["nhi:30"],"473":["nhi:18"],"474":["civil_ins:38"],"475":["cross_strait:63"],"476":["drug:4"],"477":["const:7"],"478":["land_tax:35"],"479":["law_d0050091:5"],"480":["tax_coll:21"],"481":["const:7"],"482":["civ_proc:121"],"483":["civil_appoint:18"],"484":["const:15"],"485":["const:7"],"486":["trademark:30"],"487":["crim_comp:1"],"488":["banking:62"],"489":["banking:62"],"490":["const:13"],"491":["civil_merit:12"],"492":["company:25"],"493":["income_tax:4-1"],"494":["labor_std:24"],"495":["const:23"],"496":["const:19"],"497":["cross_strait:10"],"498":["const:67"],"499":["const:174"],"500":["vat:3"],"501":["civil_appoint:16"],"502":["civil:1073"],"503":["tax_coll:44"],"504":["crsl:5","comp_exec:51"],"505":["const:23"],"506":["income_tax:8"],"507":["const:23"],"508":["income_tax:2"],"509":["crim:311"],"510":["const:15"],"511":["traffic:9"],"512":["crim_proc:377"],"513":["urban_plan:48"],"514":["const:15"],"515":["const:23"],"516":["land:233"],"517":["const:10"],"518":["const:15"],"519":["vat:2"],"520":["legis_power:17"],"521":["law_g0350029:37"],"522":["securities:177"],"523":["crim_proc:101-1"],"524":["nhi:41"],"525":["admin_proc:119"],"526":["const:15"],"527":["local_gov:28"],"528":["crim:90"],"529":["const:20"],"530":["court_org:63"],"531":["traffic:62"],"532":["regional_plan:15"],"533":["nhi:6","admin_lit:2"],"534":["land:219"],"535":["police_power:6"],"536":["estate_tax:10"],"537":["house_tax:7"],"538":["building:15"],"539":["court_org:15"],"540":["const:16"],"541":["const_add:4"],"542":["const:10"],"543":["legis_power:15"],"544":["drug:10"],"545":["physician:25"],"546":["admin_lit:4"],"547":["physician:3"],"548":["fair_trade:45","admin_proc:159"],"549":["labor_ins:27"],"550":["nhi:27"],"551":["const:8"],"552":["civil:985"],"553":["local_gov:83","admin_app:79"],"554":["crim:245"],"555":["const:7"],"556":["crim:154"],"557":["civil_appoint:33"],"558":["const:10"],"559":["dom_violence:20","admin_exec:4"],"560":["labor_ins:62"],"561":["civil:440"],"562":["land:34-1"],"563":["university:1"],"564":["traffic:82"],"565":["const:19"],"566":["estate_tax:17"],"567":["const:11"],"568":["labor_ins:11"],"569":["crim_proc:321"],"570":["const:23"],"571":["const:23"],"572":["const_proc:5"],"573":["temple_supervise:8"],"574":["civ_proc_enf:8"],"575":["const:18"],"576":["insurance:36"],"577":["const:11"],"578":["labor_std:55"],"579":["equal_land:42"],"580":["law_d0060008:5"],"581":["land:30"],"582":["const:16"],"583":["civil_merit:12"],"584":["traffic:37"],"585":["crim:165"],"586":["securities:43-1"],"587":["civil:1063"],"588":["admin_exec:17"],"589":["const:93"],"590":["const:8"],"591":["arbitration:40"],"592":["const:16"],"593":["const:15"],"594":["trademark:95"],"595":["labor_std:28"],"596":["labor_std:58"],"597":["income_tax:4"],"598":["land:69"],"599":["const_proc:43"],"600":["civil:799"],"601":["const:80"],"602":["law_j0150017:18"],"603":["law_d0030006:57"],"604":["traffic:56"],"605":["const:15"],"606":["const:23"],"607":["income_tax:3"],"608":["income_tax:4"],"609":["labor_ins:19"],"610":["const:16"],"611":["const:18"],"612":["waste:20"],"613":["const:11"],"614":["const:18"],"615":["income_tax:17"],"616":["income_tax:71"],"617":["crim:235"],"618":["cross_strait:21"],"619":["land_tax:41"],"620":["civil:1030-1"],"621":["admin_exec:15"],"622":["estate_tax:15"],"623":["child_sex:40"],"624":["crim_comp:1"],"625":["tax_coll:28"],"626":["const:7"],"627":["law_i0060003:2","civ_proc:304"],"628":["const:15"],"629":["admin_lit:229"],"630":["crim:329"],"631":["comm_surv:5"],"632":["const_add:7"],"633":["const:63"],"634":["securities:18"],"635":["land_tax:39-2"],"636":["const:23"],"637":["civil_service:16"],"638":["securities:26"],"639":["crim_proc:416"],"640":["income_tax:80"],"641":["const:23"],"642":["tax_coll:44"],"643":["const:15"],"644":["const:11"],"645":["referendum:15"],"646":["const:8"],"647":["estate_tax:20"],"648":["vat:51"],"649":["disability:46"],"650":["income_tax:24"],"651":["const:19"],"652":["land:233"],"653":["detention:85"],"654":["detention:65"],"655":["const:86"],"656":["civil:195"],"657":["const:19"],"658":["civil_retirement_old:17"],"659":["law_h0020001:25"],"660":["vat_enf:52"],"661":["vat:3"],"662":["crim:41"],"663":["tax_coll:19"],"664":["juvenile:26"],"665":["crim_proc:101"],"666":["social_order:80"],"667":["admin_app:47"],"668":["civil_succ_enf:8"],"669":["gun:8"],"670":["crim_comp:3"],"671":["civil:868"],"672":["fx_control:11"],"673":["income_tax:89"],"674":["const:19"],"675":["const:7"],"676":["law_l0060002:46"],"677":["law_i0040001:138"],"678":["law_k0060001:48"],"679":["crim:41"],"680":["law_c0000006:2"],"681":["crim_proc:484"],"682":["const:23"],"683":["labor_ins_rules:49"],"684":["const:16"],"685":["vat:3"],"686":["const:78"],"687":["tax_coll:47"],"688":["vat:32"],"689":["social_order:89"],"690":["infect:48"],"691":["const:16"],"692":["income_tax:17"],"693":["income_tax:4-1"],"694":["income_tax:17"],"695":["const:16"],"696":["income_tax:15"],"697":["commodity_tax:8"],"698":["commodity_tax:11"],"699":["traffic:35"],"700":["vat:51"],"701":["income_tax:17"],"702":["teacher:14"],"703":["const:19"],"704":["const:16"],"705":["const:19"],"706":["vat_enf:38"],"707":["const:23"],"708":["law_d0080132:38"],"709":["law_d0070008:7"],"710":["cross_strait:18"],"711":["law_l0030066:11"],"712":["cross_strait:65"],"713":["const:23"],"714":["law_o0110001:48"],"715":["const:23"],"716":["conflict_int:14"],"717":["const:15"],"718":["assembly:8"],"719":["law_d0130006:12"],"720":["detention:85","crim_proc:416"],"721":["election:67"],"722":["const:7"],"723":["const:15"],"724":["const:23"],"725":["admin_lit:273"],"726":["labor_std:84-1"],"727":["old_village:22"],"728":["law_d0020063:4"],"729":["const:57"],"730":["teacher_retire:16"],"731":["law_d0060058:40"],"732":["land:208"],"733":["law_d0050091:17"],"734":["waste:27"],"735":["ly_org:6"],"736":["teacher:42"],"737":["crim_proc:33"],"738":["const:23"],"739":["law_d0060012:8"],"740":["labor_std:2"],"741":["const:78"],"742":["const:16"],"743":["law_k0120001:6"],"744":["law_l0030013:10"],"745":["income_tax:14"],"746":["tax_coll:20"],"747":["law_d0060058:3"],"748":["civil:972"],"749":["traffic:37"],"750":["law_l0020002:12"],"751":["admin_pen:26","crim_proc:253-2"],"752":["crim_proc:376"],"753":["nhi:66"],"754":["law_g0350029:37"],"755":["law_i0040001:93"],"756":["law_i0040001:74"],"757":["vat:33"],"758":["civil:767"],"759":["const:16"],"760":["const:18"],"761":["ip_case:5"],"762":["crim_proc:33"],"763":["land:219"],"764":["soe_privatize:8"],"765":["law_d0060058:44"],"766":["const:15"],"767":["const:22"],"768":["civil_appoint:28"],"769":["local_gov:44"],"770":["ma:4"],"771":["civil:767"],"772":["law_g0370001:52-2"],"773":["land:73-1"],"774":["const:16"],"775":["crim:47"],"776":["building:73"],"777":["crim:41"],"778":["pharm:102"],"779":["land_tax:39"],"780":["traffic:54"],"781":["const:18"],"782":["const:18"],"783":["const:7"],"784":["const:21"],"785":["civil_protect:77"],"786":["admin_pen:18"],"787":["const:16"],"788":["waste:16"],"789":["sex_assault:17"],"790":["drug:12"],"791":["crim:239","crim_proc:239"],"792":["drug:10"],"793":["law_a0030286:2"],"794":["law_l0070021:9"],"795":["admin_app:14"],"796":["crim:78"],"797":["admin_proc:74"],"798":["const:15"],"799":["crim:91-1","crim_proc:481"],"800":["admin_lit:273"],"801":["crim:37-2"],"802":["admin_pen:18"],"803":["gun:20"],"804":["copyright:91"],"805":["juvenile:36"],"806":["const:11"],"807":["labor_std:49"],"808":["social_order:38"],"809":["law_d0060076:9"],"810":["const:15"],"811":["const:15"],"812":["crim:98"],"813":["civil:767"]},"cj":{"111年憲判字第1號":["traffic:35"],"111年憲判字第2號":["civil:195"],"111年憲判字第3號":["crim_proc:403"],"111年憲判字第4號":["law_d0130001:4"],"111年憲判字第5號":["income_tax:39"],"111年憲判字第6號":["food_safety:15"],"111年憲判字第7號":["crim_proc:245"],"111年憲判字第8號":["family:85"],"111年憲判字第9號":["civil_merit:6"],"111年憲判字第10號":["law_s0020005:31"],"111年憲判字第11號":["const:11"],"111年憲判字第12號":["const:15"],"111年憲判字第13號":["pdpa:6"],"111年憲判字第14號":["const:14"],"111年憲判字第15號":["const:15"],"111年憲判字第16號":["crim_proc:205-2"],"111年憲判字第17號":["law_d0130001:2"],"111年憲判字第18號":["crim:2"],"111年憲判字第19號":["law_l0060002:37"],"111年憲判字第20號":["admin_lit:4"],"111年憲裁字第57號":["theft_security:3"],"111年憲暫裁字第1號":["family:85"],"112年憲判字第1號":["law_d0020063:4"],"112年憲判字第2號":["crim_proc:420"],"112年憲判字第3號":["assoc_seniority_act:2"],"112年憲判字第4號":["civil:1052"],"112年憲判字第5號":["securities:175"],"112年憲判字第6號":["law_f0120008:181"],"112年憲判字第7號":["union_rules:2"],"112年憲判字第8號":["crim:310"],"112年憲判字第9號":["crim_proc:122"],"112年憲判字第10號":["income_tax:114-2"],"112年憲判字第11號":["crim:146"],"112年憲判字第12號":["crim_proc:159-3"],"112年憲判字第13號":["drug:4"],"112年憲判字第14號":["crim_proc:17"],"112年憲判字第15號":["civil_protect:21"],"112年憲判字第16號":["labor_std:56"],"112年憲判字第17號":["medical:84"],"112年憲判字第18號":["election:69"],"112年憲判字第19號":["law_g0340098:9"],"112年憲判字第20號":["civil:125"],"112年憲暫裁字第1號":["election:57","const_proc:43"],"113年憲判字第1號":["drug:19"],"113年憲判字第2號":["crim:79-1"],"113年憲判字第3號":["crim:309"],"113年憲判字第4號":["crim:309"],"113年憲判字第5號":["crim:140"],"113年憲判字第6號":["const:7"],"113年憲判字第7號":["teacher:35"],"113年憲判字第8號":["crim:271","crim_proc:388"],"113年憲判字第9號":["legis_power:15-1"],"113年憲判字第10號":["medical:21"],"113年憲判字第11號":["estate_tax:15"],"113年憲暫裁字第1號":["legis_power:15-4","const_proc:43"],"114年憲判字第1號":["const_proc:4"],"115年憲判字第1號":["crim_proc:416"],"115年憲判字第2號":["nhi:85"],"115年憲判字第3號":["juvenile:15"],"115年憲判字第4號":["crim_proc:348"],"115年憲判字第5號":["crim_enf:8-2"],"115年憲判字第6號":["crim:80"],"115年憲判字第7號":["law_d0080132:56"],"115年憲判字第8號":["child_welfare:16"]},"g":{"最高行政法院115年度大字第2號行政大法庭裁定":["traffic:62"],"最高法院113年度台上大字第2057號民事大法庭裁定":["company:27"],"最高行政法院115年度大字第1號行政大法庭裁定":["emp_serv:44"],"最高法院111年度台上大字第932號民事大法庭裁定":["civil:179"],"最高法院114年度台上大字第1405號刑事大法庭裁定":["child_sex:36"],"最高法院113年度台簡抗大字第246號民事大法庭裁定":["civil:1055"],"最高法院112年度台上大字第544號民事大法庭裁定":["civil:195"],"最高行政法院114年度大字第1號行政大法庭裁定":["tax_coll:23"],"最高法院111年度台上大字第1958號民事大法庭裁定":["law_d0060012:13"],"最高法院113年度台上大字第4096號刑事大法庭裁定":["fraud:47"],"最高法院112年度台上大字第840號民事大法庭裁定":["investor_prot:10-1"],"最高法院112年度台上大字第1305號民事大法庭裁定":["company:23"],"最高行政法院112年度大字第2號行政大法庭裁定":["admin_proc:98"],"最高法院112年度台抗大字第630號民事大法庭裁定":["civ_proc:83"],"最高法院112年度台上大字第991號刑事大法庭裁定":["crim_proc:348"],"最高法院111年度台上大字第1706號民事大法庭裁定":["state_comp:2"],"最高法院110年度台上大字第279號民事大法庭裁定":["civ_proc:466"],"最高行政法院112年度大字第1號行政大法庭裁定":["traffic:7-2"],"最高行政法院111年度大字第1號行政大法庭裁定":["trademark:30"],"最高法院110年度台上大字第5217號刑事大法庭裁定":["corruption:5"],"最高法院110年度台上大字第3017號民事大法庭裁定":["land:68"],"最高法院110年度台上大字第1353號民事大法庭裁定":["civil:252"],"最高行政法院111年度大字第2號行政大法庭裁定":["admin_lit:51"],"最高法院111年度台上大字第1924號刑事大法庭裁定":["crim_proc:17"],"最高法院108年度台抗大字第897號民事大法庭裁定":["comp_exec:115"],"最高法院110年度台簡抗大字第33號民事大法庭裁定":["civil:1081","family:3"],"最高法院111年度台非大字第15號刑事大法庭裁定":["crim_proc:455-10"],"最高法院110年度台抗大字第1069號民事大法庭裁定":["civil:873","comp_exec:12"],"最高法院111年度台非大字第34號刑事大法庭裁定":["crim:49"],"最高法院110年度台上大字第5765號刑事大法庭裁定":["comm_surv:18-1"],"最高法院111年度台非大字第43號刑事大法庭裁定":["crim:50"],"最高法院110年度台上大字第3997號刑事大法庭裁定":["corruption:12"],"最高法院110年度台上大字第446號刑事大法庭裁定":["drug:12"],"最高法院110年度台上大字第2943號刑事大法庭裁定":["comm_surv:5","crim_proc:158-4"],"最高法院110年度台上大字第5557號刑事大法庭裁定":["crim:5","crim_proc:303"],"最高法院110年度台上大字第5660號刑事大法庭裁定":["crim:47"],"最高法院108年度台上大字第1652號民事大法庭裁定":["civil:244"],"最高法院110年度台上大字第5375號刑事大法庭裁定":["crim_proc_enf:7-13","crim_proc:348"],"最高法院110年度台上大字第1153號民事大法庭裁定":["civil:767"],"最高法院110年度台上大字第5954號刑事大法庭裁定":["crim:80"],"最高法院110年度台抗大字第427號刑事大法庭裁定":["crim_proc:376"],"最高法院110年度台抗大字第1493號刑事大法庭裁定":["crim_proc:376"],"最高法院110年度台上大字第1797號刑事大法庭裁定":["aml:14"],"最高法院110年度台抗大字第1314號刑事大法庭裁定":["crim_proc:484"],"最高行政法院110年度大字第2號行政大法庭裁定":["traffic:8"],"最高行政法院110年度大字第1號行政大法庭裁定":["assoc_seniority_act:5"],"最高法院108年度台上大字第1636號民事大法庭裁定":["civil:71"],"最高法院110年度台抗大字第489號刑事大法庭裁定":["crim:51","crim_proc:477"],"最高法院109年度台抗大字第1196號民事大法庭裁定":["company:213"],"最高法院109年度台上大字第3214號刑事大法庭裁定":["corruption:6"],"最高法院110年度台非大字第13號刑事大法庭裁定":["crim:239","crim_proc:302"],"最高法院109年度台上大字第4243號刑事大法庭裁定":["pharm:83"],"最高法院109年度台上大字第908號民事大法庭裁定":["civil:95"],"最高法院109年度台上大字第2169號民事大法庭裁定":["land:34-1"],"最高法院108年度台上大字第4349號刑事大法庭裁定":["securities:171"],"最高法院109年度台抗大字第94號民事大法庭裁定":["comp_exec:39"],"最高行政法院109年度大字第5號行政大法庭裁定":["law_h0080067:30"],"最高法院109年度台上大字第4861號刑事大法庭裁定":["drug:5"],"最高法院108年度台上大字第2470號民事大法庭裁定":["civil:767"],"最高法院109年度台抗大字第1221號刑事大法庭裁定":["crim_proc:420"],"最高法院108年度台聲大字第1525號民事大法庭裁定":["civ_proc:90"],"最高法院109年度台上大字第495號民事大法庭裁定":["gov_proc:59"],"最高法院109年度台抗大字第1771號刑事大法庭裁定":["drug:35-1","crim_proc:303"],"最高法院108年度台上大字第2680號民事大法庭裁定":["consumer:7"],"最高法院109年度台上大字第3426號刑事大法庭裁定":["crim_proc:348"],"最高法院109年度台上大字第1089號刑事大法庭裁定":["pharm:83"],"最高法院109年度台上大字第3338號刑事大法庭裁定":["waste:46"],"最高法院108年度台上大字第3101號刑事大法庭裁定":["aml:2"],"最高法院109年度台上大字第1869號刑事大法庭裁定":["pdpa:41"],"最高行政法院109年度大字第4號行政大法庭裁定":["tax_coll:28","admin_proc:131"],"最高法院109年度台抗大字第724號刑事大法庭裁定":["crim:78"],"最高法院109年度台上大字第3826號刑事大法庭裁定":["drug:20"],"最高法院108年度台上大字第2261號刑事大法庭裁定":["securities:171"],"最高行政法院109年度大字第2號行政大法庭裁定":["law_k0040001:37"],"最高法院108年度台抗大字第953號民事大法庭裁定":["crim_proc:487"],"最高法院108年度台上大字第1719號民事大法庭裁定":["civil:1079"],"最高行政法院109年度大字第3號行政大法庭裁定":["estate_tax:30"],"最高法院108年度台上大字第980號民事大法庭裁定":["maritime:77"],"最高行政法院109年度大字第1號行政大法庭裁定":["law_d0060058:22","admin_lit:5"],"最高行政法院108年度大字第3號行政大法庭裁定":["amt:12"],"最高法院108年度台上大字第3594號刑事大法庭裁定":["crim_proc:455-12"],"最高法院108年度台上大字第3563號刑事大法庭裁定":["crim:62"],"最高行政法院108年度大字第2號行政大法庭裁定":["estate_tax:10"],"最高法院108年度台上大字第2306號刑事大法庭裁定":["org_crime:3"],"最高行政法院108年度大字第1號行政大法庭裁定":["estate_tax:23"]}};
  function firstKeepOk(data,e){ if(e[0]!==2&&e[0]!==3) return true; const law=(data.laws[e[5]]||[''])[0]; const key=law+':'+e[6]; const nn=String(e[3]||'').replace(/\s/g,''); if(e[0]===3) return !(FIRST_KEEP.g[nn]&&!FIRST_KEEP.g[nn].includes(key)); const m=nn.match(/釋字第(\d+)號/); if(m) return !(FIRST_KEEP.c[m[1]]&&!FIRST_KEEP.c[m[1]].includes(key)); return !(FIRST_KEEP.cj[nn]&&!FIRST_KEEP.cj[nn].includes(key)); }
  // 科別：依法規所屬類別（同法典分類）篩選
  function lawCat(lid) {
    const cat = (window.SixLawsApp && window.SixLawsApp.catalog && window.SixLawsApp.catalog()) || [];
    if (!lawCat.map || lawCat.n !== cat.length) { lawCat.map = new Map(cat.map((l) => [l.id, l.category || ''])); lawCat.n = cat.length; }
    return lawCat.map.get(lid) || '';
  }
  // 勞動六法（/labor/）：查詢範圍限勞動法規（js/labor-laws.js 共用選擇）；
  // 考題以相關條文含勞動法規者計，裁決本即勞動全收。
  const IS_LABOR = window.__EDITION__ === 'labor';
  function inLaborScope(data, e) {
    if (!IS_LABOR) return true;
    const L = window.SixLawsLabor;
    if (!L) return true;
    const law = data.laws[e[5]] || ['', ''];
    if (L.isLaborId(law[0], lawCat(law[0]))) return true;
    if (e[0] === 5 && e[12]) return e[12].split(',').some((r) => {
      const lid = r.split(':')[0];
      return L.isLaborId(lid, lawCat(lid));
    });
    return false;
  }
  function search(data, { kw, y1, y2, type, cat }) {
    const words = String(kw || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const seen = new Set();
    let unknownYear = 0;
    const out = data.e.filter((e) => {
      if (!firstKeepOk(data, e)) return false;
      if (!inLaborScope(data, e)) return false;
      if (type !== 'all' && e[0] !== Number(type)) return false;
      if ((y1 || y2) && !e[1]) { // 無日期資料不列入年份篩選，但計數提示（報告2）
        const law0 = data.laws[e[5]] || ['', ''];
        if ((!cat || lawCat(law0[0]) === cat) && (!words.length ||
          words.every((w) => (e[3] + ' ' + e[4] + ' ' + e[8] + ' ' + (e[9] || '') + ' ' + law0[1]).toLowerCase().includes(w))))
          unknownYear++;
        return false;
      }
      if (y1 && e[1] < y1) return false;
      if (y2 && e[1] > y2) return false;
      const law = data.laws[e[5]] || ['', ''];
      if (cat && lawCat(law[0]) !== cat) return false;
      if (words.length) {
        const hay = (e[3] + ' ' + e[4] + ' ' + e[8] + ' ' + (e[9] || '') + ' ' + (e[12] || '') + ' ' + law[1]).toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    }).filter((e) => { // 同案號同條分段重複命中只留一筆（與條文面板筆數一致）
      if (e[0] === 5) return true;
      // L5：同一函釋／裁決掛多部法只列一則（報告17）
      const dk = (e[0] === 0 || e[0] === 4)
        ? e[0] + '|' + String(e[3] || '').replace(/\s/g, '') + '|' + (e[2] || '')
        : e[0] + '|' + String(e[3] || '').replace(/\s/g, '') + '|' + e[5] + '|' + e[6];
      if (seen.has(dk)) return false;
      seen.add(dk); return true;
    });
    // L5：依日期新到舊（無日期殿後）
    out.sort((a, b) => String(b[2] || '').localeCompare(String(a[2] || '')) || (b[1] || 0) - (a[1] || 0));
    out.unknownYear = unknownYear;
    return out;
  }
  const fixNo = (no) => (({ '117年台抗字第145號': '27年渝抗字第145號', '104年度台抗字第2429號': '104年度台上字第2429號', '44年台上字第7002號': '44年台上字第702號', '58年台上字第107197號': '58年台上字第1071號', '63年台上字第965013號': '63年台上字第965號', '68年台上字第268695號': '68年台上字第2686號', '94年度台上字第0號': '94年度台上字第652號', '97年度台上字第17433號': '97年度台上字第2593號', '台中高分院九三勞簡上四': '台中地院93年度勞簡上字第4號', '台北地院九三勞上三一': '高院93年度勞上字第31號' })[String(no || '').replace(/\s+/g, '')] || String(no || '')).replace(/^最高法院?(?=\d+年(?:度)?台)/, '').replace(/^最高(?=[零〇一二三四五六七八九\d]+台)/, '');
  // 全文：索引只存前 200 字，展開時自原始資料（判解 rulings／函釋 interp／書載判解 book）載入完整內容
  const nn = (x) => String(x || '').replace(/\s+/g, '');
  async function fullText(e, law) {
    const no = nn(e[3]);
    if (e[0] === 5) return e[9] || null;
    try {
      if (e[7] === 'uflb' && window.SixLawsUflb) {
        await window.SixLawsUflb.load();
        const u = window.SixLawsUflb.find(no);
        if (u) {
          const t = await window.SixLawsUflb.fullText(u);
          if (t) return t;
          return (u.gist ? '【裁決要旨】' + u.gist + '\n' : '') + '【主文】' + (u.main || '');
        }
      } else if (e[7] === 'interp' && window.SixLawsInterp) {
        const d = await window.SixLawsInterp.load(law);
        const doc = Object.values((d && d.docs) || {}).find((x) => nn(x.no) === no) ||
          Object.values((d && d.docs) || {}).find((x) => nn(x.subject).startsWith(nn(e[4]).slice(0, 20)));
        if (doc) { const J = window.SixLawsInterp.joinPara || ((x) => x); return [doc.unit, doc.no, doc.date].filter(Boolean).join('　') + '\n' + (doc.subject ? '【主旨】' + J(doc.subject) + '\n' : '') + J(doc.body || ''); }
      } else if (e[7] === 'book' && window.SixLawsBook) {
        const d = await window.SixLawsBook.loadLaw(law);
        const fk = ((d && d[e[6]]) || {}).fk || [];
        const head = nn(e[4]).slice(0, 20);
        const x = fk.find((f) => nn(f.no) === no) || fk.find((f) => nn(f.t).startsWith(head));
        if (x) return x.t;
      } else if (window.SixLawsStudy) {
        const d = await window.SixLawsStudy.loadRulings(law);
        const lst = Object.values(d || {}).flat();
        const r = lst.find((x) => nn(x.no) === no && (!e[6] || true));
        if (r) return r.ty === 'G' ? (r.issue ? '【法律問題】' + r.issue + '\n' : '') + '【主文】' + (r.main || '')
          : (r.parts || []).map((p) => (r.parts.length > 1 ? '【' + p[0] + '】' : '') + p[1]).join('\n');
        if (e[0] === 3 && window.SixLawsStudy.loadGrand) {
          const g = (await window.SixLawsStudy.loadGrand()).find((x) => nn(x.no) === no);
          if (g) return (g.issue ? '【法律問題】' + g.issue + '\n' : '') + '【主文】' + (g.main || '');
        }
      }
    } catch (_) { /* 離線未下載等：退回索引摘要 */ }
    return null;
  }
  function init(onOpen) {
    const modal = document.getElementById('irSearchModal');
    if (!modal) return;
    const $ = (id) => document.getElementById(id);
    const PAGE = 100;
    let last = null, shown = 0;
    const fillCats = (data) => {
      const sel = $('irCat');
      if (!sel) return;
      const cats = [...sel.options].map((o) => o.value).filter(Boolean);
      for (const l of data.laws) { const c = lawCat(l[0]); if (c && !cats.includes(c) && (!IS_LABOR || (window.SixLawsLabor && window.SixLawsLabor.CATEGORIES.includes(c)))) cats.push(c); }
      const order = ((window.SixLawsApp && window.SixLawsApp.catalog && window.SixLawsApp.catalog()) || []).map((l) => l.category);
      cats.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const cur = sel.value;
      sel.innerHTML = '<option value="">全部科別</option>' + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      sel.value = cur;
    };
    const lawNameOf = (lid) => {
      const c = ((window.SixLawsApp && window.SixLawsApp.catalog && window.SixLawsApp.catalog()) || []).find((l) => l.id === lid);
      return c ? (c.shorts && c.shorts.find((x) => x.length >= 2)) || c.name : lid;
    };
    const hitHTML = (e, i) => {
      const law = last.data.laws[e[5]] || ['', ''];
      const isExam = e[0] === 5;
      const rel = isExam && e[12] ? `<div class="ir-law">相關條文：${e[12].split(',').slice(0, 8).map((r) => {
        const [lid, art, f] = r.split(':');
        return esc(lawNameOf(lid)) + ' §' + esc(art) + (f === 'i' ? '（推定）' : f === 'c' ? '（校訂）' : '');
      }).join('、')}</div>` : '';
      const summary = isExam ? (e[4] + '　' + String(e[9] || '').replace(/\n/g, ' ')).slice(0, 200)
        : (e[8] && e[8].length > e[4].length ? e[8] : e[4]);
      return `<div class="ir-hit" data-ir-i="${i}">
            <div class="ir-hit-head" data-ir-law="${esc(law[0])}" data-ir-art="${esc(e[6])}" data-ir-panel="${esc(e[7])}" title="${isExam && !e[7] ? '跳到相關條文' : '跳到所屬條文並開啟面板'}">
            <span class="ir-tag">${['📩 函釋','📕 判決','⚖️ 憲釋','🔨 大法庭','⚖ 裁決','🎯 考題'][e[0]] || '判決'}</span>
            <span class="ir-date">${esc(e[2] || (e[1] ? (e[1] - 1911) + '年' : ''))}</span>
            <span class="ir-no">${esc(isExam ? e[4] + ' ' + e[3] : fixNo(e[3]))}</span>
            <span class="ir-law">${esc(law[1])}${e[6] ? ' 第' + esc(e[6]) + '條' : ''}${lawCat(law[0]) ? '・' + esc(lawCat(law[0])) : ''}</span></div>${rel}
            <div class="ir-title" data-ir-full="${i}">${esc(summary)} <button class="ir-more" data-ir-more="${i}">全文 ▾</button></div></div>`;
    };
    const renderMore = () => {
      const box = $('irResults');
      const next = last.res.slice(shown, shown + PAGE);
      box.querySelector('.ir-pager') && box.querySelector('.ir-pager').remove();
      box.insertAdjacentHTML('beforeend', next.map((e, k) => hitHTML(e, shown + k)).join(''));
      shown += next.length;
      if (shown < last.res.length) box.insertAdjacentHTML('beforeend', `<div class="ir-pager"><button class="toggle-pill" data-ir-page="1">再顯示 ${Math.min(PAGE, last.res.length - shown)} 筆（已顯示 ${shown}／${last.res.length}）</button></div>`);
    };
    const expand = async (i) => {
      const el = $('irResults').querySelector(`[data-ir-full="${i}"]`);
      if (!el || el.dataset.loaded) return;
      const e = last.res[i]; const law = (last.data.laws[e[5]] || [''])[0];
      el.insertAdjacentHTML('beforeend', ' <span class="ir-loading">載入中…</span>');
      const t = await fullText(e, law);
      el.dataset.loaded = '1';
      el.innerHTML = t ? `<div class="ir-fulltext">${esc(t)}</div>` : esc(e[8] || e[4]) + ' <span class="ir-loading">（無法載入全文，顯示摘要）</span>';
    };
    const run = async () => {
      const box = $('irResults');
      box.innerHTML = '<div class="empty-hint" style="padding:12px;">載入索引中…</div>';
      const isExam = $('irType').value === '5';
      const data = isExam ? await loadExams() : await load();
      fillCats(data);
      const y1 = parseYear($('irYearFrom').value), y2 = parseYear($('irYearTo').value) || y1;
      const res = search(data, { kw: $('irKw').value, y1, y2, type: $('irType').value, cat: ($('irCat') || {}).value || '' });
      last = { data, res }; shown = 0;
      box.innerHTML = `<div class="ip-note">共 ${res.length} 筆${res.unknownYear ? `（另有 ${res.unknownYear} 筆無日期資料未列入年份篩選）` : ''}。點標題列跳到所屬條文並開啟面板；點「全文」展開完整內容${res.length ? '，或 <button class="ir-more" data-ir-all="1">本頁全部展開</button>' : ''}。</div>`;
      renderMore();
    };
    window.__irFillCats = async () => fillCats(await load());
    $('btnIrSearchGo').addEventListener('click', run);
    ['irKw', 'irYearFrom', 'irYearTo'].forEach((id) =>
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }));
    $('irResults').addEventListener('click', async (e) => {
      const more = e.target.closest('[data-ir-more]');
      if (more) { e.stopPropagation(); expand(Number(more.dataset.irMore)); return; }
      if (e.target.closest('[data-ir-all]')) {
        const ids = [...$('irResults').querySelectorAll('[data-ir-full]')].map((x) => Number(x.dataset.irFull));
        for (let k = 0; k < ids.length; k += 8) await Promise.all(ids.slice(k, k + 8).map(expand));
        return;
      }
      if (e.target.closest('[data-ir-page]')) { renderMore(); return; }
      const hit = e.target.closest('[data-ir-law]');
      if (!hit) return;
      modal.classList.remove('open');
      onOpen(hit.dataset.irLaw, hit.dataset.irArt, hit.dataset.irPanel);
    });
    ['irType', 'irCat'].forEach((id) => $(id) && $(id).addEventListener('change', () => { if (last) run(); }));
    window.__irSearchRun = run;
  }
  window.SixLawsIrSearch = { init, load, loadExams, search, parseYear, fullText, lawCat, fixNo };
})();
