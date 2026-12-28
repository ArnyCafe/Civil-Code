/* ==========================================================================
   SixLawsApp - Main Interactive Controller (Mac & iPad)
   ========================================================================== */

(function () {
  const Storage = window.SixLawsStorage;
  const Engine = window.SixLawsEngine;

  const Palette = window.SixLawsPalette;
  const Study = window.SixLawsStudy;
  const Exams = window.SixLawsExams;
  const Attach = window.SixLawsAttach;
  const Draw = window.SixLawsDraw;
  const MindMap = window.SixLawsMindMap;
  // 勞動六法（/labor/）：同一程式、同一資料，勞動篩選呈現層（js/labor-laws.js）
  const IS_LABOR = window.__EDITION__ === 'labor';
  const ED = IS_LABOR ? 'labor' : 'full'; // L35 兩站狀態分開
  const RECENT_KEY = 'sixlaws_recentLaws_' + ED, PIN_KEY = 'sixlaws_pinnedLaws_' + ED;
  const LaborSel = window.SixLawsLabor || { isLaborLaw: () => false };
  const inScope = (law) => !IS_LABOR || LaborSel.isLaborLaw(law);

  // 十色螢光筆：名稱（代表意義）可於設定中自訂
  const COLOR_META = new Proxy({}, {
    get: (_, c) => (typeof c === 'string' && Palette.has(c))
      ? { name: Palette.label(c), hex: Palette.get(c).hex }
      : undefined
  });


  // L29 上排螢光選色：Pencil 點按三路徑任一啟動（pointerup／stylus touchend／click），
  // 以落筆序號去重不用時間窗；頂欄橫捲吞 click、pointercancel 時 touchend 備援仍啟動。
  const penTap = (el, fn) => {
    if (!el) return;
    let down=null, touchDown=null, seq=0, acted=-1, lastDownAt=0;
    const act=(e)=>{ if(acted===seq) return; acted=seq; fn(e); };
    el.addEventListener('pointerdown',(e)=>{ seq++; lastDownAt=Date.now(); if(e.pointerType==='pen'||e.pointerType==='mouse') down={x:e.clientX,y:e.clientY,id:e.pointerId}; });
    el.addEventListener('pointerup',(e)=>{ if(!down||e.pointerId!==down.id) return; const d=down; down=null; if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>12) return; act(e); });
    el.addEventListener('pointercancel',()=>{ down=null; });
    el.addEventListener('touchstart',(e)=>{ const x=[...(e.changedTouches||[])].find((y)=>y.touchType==='stylus'); if(!x) return; if(Date.now()-lastDownAt>200) seq++; touchDown={x:x.clientX,y:x.clientY,target:e.target}; },{passive:true});
    el.addEventListener('touchend',(e)=>{ const x=[...(e.changedTouches||[])].find((y)=>y.touchType==='stylus'); if(!x||!touchDown) return; const d=touchDown; touchDown=null; if(Math.hypot(x.clientX-d.x,x.clientY-d.y)>12) return; act({target:d.target,clientX:x.clientX,clientY:x.clientY,pointerType:'pen',preventDefault:()=>{}}); },{passive:true});
    el.addEventListener('click',act);
  };

  const CATEGORY_ORDER = [
    '憲法及基本法',
    '民法及商事法',
    '勞動法規',
    '刑法及特別刑法',
    '刑事訴訟及關係法規',
    '行政法及稅法',
    '民事訴訟及關係法規'
  ];

  // App Runtime State
    const HL_HEX_TO_PALETTE = { '#ffd400':'yellow', '#ff2ea6':'pink', '#00d99a':'cyan', '#ff7a00':'orange', '#a100ff':'purple' };
  function hlColorFromPenTool() {
    try { const p = JSON.parse(localStorage.getItem('sixlaws_pentool_v1') || '{}');
      return HL_HEX_TO_PALETTE[String(p.hlColor||'').toLowerCase()] || 'yellow'; } catch (_) { return 'yellow'; }
  }
  const app = {
    catalog: [],            // 56 law metadata objects
    lawMap: new Map(),      // lawId -> catalog meta
    titleMap: new Map(),    // "lawId:artId" -> default 條文主旨
    searchIndex: [],        // [ [lawId, artId, title], ... ]
    currentLaw: null,       // hydrated law object
    renderedCount: 0,
    sidebarTab: 'laws',     // 'laws'法典 | 'toc'目錄 | 'book'判決 | 'shizi'釋字 | 'grand'大法庭 | 'study'筆記 | 'exams'考題；勞動版另有 'judicial'司法 | 'admin'行政
    judicialView: 'book',   // 勞動版司法分頁小類：book判決 | shizi憲釋 | grand大法庭 | uflb裁決
    adminView: 'interp',    // 勞動版行政分頁小類：interp函釋 | regs命令
    indexView: 'grand',     // 左欄索引種類（與右欄 sideView 同步）
    indexLawId: null,       // 左欄索引所屬法規
    studyFilter: 'all',     // 'all' | 'yellow' | 'pink' | 'green' | 'blue' | 'orange' | 'notes' | 'bookmarks' | 'links'
    closedCats: new Set(),
    navOpen: new Map(),     // 六法分類樹：手動展開/收合狀態（key -> bool）
    openSubs: new Set(),    // 側欄「勞動法規命令」依母法二級分組：已展開的母法 id

    // Right Drawer State
    drawerOpen: false,
    drawerTab: 'article',   // 'article'（本條資料）| 'peek'（法條對照）| 'note' | 'links'
    sideKey: null,          // 本條資料目前顯示的條文 "lawId:artId"
    sideView: 'home',       // 'home' | 'history' | 'rulings' | 'exams' | 'foreign' | 'interp' | …
    sideCentralKey: null,   // 選定側欄資料時中央正在讀的條文（換條重開顯示新條）
    sideReturn: null,       // {key, view}：法條對照「返回本條資料」的落點
    activeInspectorKey: null, // "lawId:artId" for note/links tabs
    peekHistory: [],        // [ "lawId:artId", ... ]
    peekCursor: -1,

    // Article Filter & In-Law Search State
    articleFilter: 'all',   // 'all' | 'bookmarks' | 'highlights' | 'notes' | 'history' | 'links'
    inLawQuery: '',
    filteredItems: null,
    expandedHistory: new Set(),

    // Recitation / Cloze Mode State
    reciteMode: false,
    reciteStyle: 'smart',   // 'smart' | 'highlights' | 'full'
    reciteTyping: false,
    reciteRevealAll: false,
    reciteRevealedBlanks: new Set(),
    reciteRevealedArts: new Set(),

    // Export Scope
    exportScope: 'all',

    // Highlighter State
    hlMode: false,
    // L33 螢光只留一個選項：選色只在下排手寫馬克筆（五螢光色），
    // 上排只留開關；選字畫線用下排所選色映射到十色色票最近色。
    get hlPresetColor() { return hlColorFromPenTool(); },
    pendingSel: null,       // { lawId, artId, start, end, text }
    editingHl: null,        // { lawId, artId, hlId } for floating popover
    memoEditingHl: null,    // { lawId, artId, hlId } for #hlMemoModal
    editingTitleTarget: null,

    // Study panels (判解 / 問題意識 / 名詞)
    openStudy: new Map(),   // artKey -> 'rulings' | 'issues'
    rulingFilter: new Map(),
    hideAbolished: true,
    insertTarget: null,     // artKey for insert menu
    formHandler: null,
    imageEditing: null,

    // Local Server info
    serverInfo: null,
    isCoarsePointer: window.matchMedia && window.matchMedia('(pointer: coarse)').matches
  };

  // DOM References
  const $ = (id) => document.getElementById(id);
  const elSidebar = $('sidebar');
  const elSidebarBody = $('sidebarBody');
  const elSidebarFilterWrap = $('sidebarFilterWrap');
  const elSidebarLawFilter = $('sidebarLawFilter');
  const elReadingScroll = $('readingScroll');
  const elReadingContainer = $('readingContainer');
  const elRightDrawer = $('rightDrawer');
  const elDrawerBody = $('drawerBody');
  const elMobileBackdrop = $('mobileBackdrop');
  const elOmniSearch = $('omniSearch');
  const elSearchDropdown = $('searchDropdown');
  const elClearSearch = $('btnClearSearch');
  const elHlPopover = $('hlPopover');
  const elTouchHlBar = $('touchHlBar');
  const elHlEditPopover = $('hlEditPopover');
  const elXrefTooltip = $('xrefTooltip');
  const elToast = $('toast');

  let toastTimer = null;
  function showToast(msg) { window.__toast = showToast;
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2400);
  }

  // v252 備份提醒：筆記等只存本機瀏覽器，清除瀏覽器資料即全部刪除。
  const BACKUP_KEY = 'sixlaws.lastBackupAt';
  const BACKUP_STALE_DAYS = 30;
  function backupInfo() {
    let at = null;
    try { at = localStorage.getItem(BACKUP_KEY); } catch (_) {}
    const d = at ? new Date(at) : null;
    if (!d || isNaN(d)) return { at: null, days: null, stale: true, label: '從未備份' };
    const days = Math.floor((Date.now() - d.getTime()) / 86400000);
    const label = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    return { at: d, days, stale: days >= BACKUP_STALE_DAYS, label };
  }
  function hasLocalStudyData() {
    try {
      const s = Storage.state || {};
      const cnt = (o) => o ? Object.keys(o).length : 0;
      return !!(cnt(s.notes) || cnt(s.highlights) || cnt(s.bookmarks)
        || cnt(s.stickies) || cnt(s.userIssues) || cnt(s.attachments)
        || (s.customLinks && s.customLinks.length));
    } catch (_) { return false; }
  }
  function refreshBackupStatus() {
    const info = backupInfo();
    const warn = '筆記、畫線、★、便利貼、問題意識只存在這台裝置的瀏覽器；清除瀏覽器資料會全部刪除，請定期匯出 JSON 備份。';
    const last = info.at
      ? `上次備份：${info.label}${info.days > 0 ? `（${info.days} 天前）` : '（今天）'}${info.stale ? '⚠ 已超過 ' + BACKUP_STALE_DAYS + ' 天，建議現在備份。' : ''}`
      : '⚠ 從未備份：建議現在匯出 JSON 備份。';
    const el = $('backupStatus');
    if (el) el.textContent = `${last} ${warn}`;
    const el2 = $('backupLastInfo');
    if (el2) el2.textContent = last;
    const btn = $('btnSyncModal');
    if (btn) btn.textContent = info.stale && hasLocalStudyData() ? '💾 備份 ⚠' : '💾 備份';
    return info;
  }
  function maybeRemindBackup() {
    const info = refreshBackupStatus();
    if (!info.stale || !hasLocalStudyData()) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem('sixlaws.backupRemindDate') === today) return;
      localStorage.setItem('sixlaws.backupRemindDate', today);
    } catch (_) {}
    showToast(info.at
      ? `⚠ 筆記已 ${info.days} 天未備份（上次 ${info.label}）；清除瀏覽器資料會刪筆記，請到 Aa →「備份」匯出 JSON`
      : '⚠ 筆記從未備份；清除瀏覽器資料會刪筆記／畫線／★，請到 Aa →「備份」匯出 JSON');
  }

  function formatDate(yyyymmdd) {
    if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd || '';
    const y = Number(yyyymmdd.slice(0, 4));
    const m = Number(yyyymmdd.slice(4, 6));
    const d = Number(yyyymmdd.slice(6, 8));
    return `民國 ${y - 1911} 年 ${m} 月 ${d} 日修正`;
  }

  // 括號短日期：20180613 → 107.06.13（各法最後修正／公布日期）
  function shortDate(yyyymmdd) {
    if (!yyyymmdd || yyyymmdd.length !== 8) return '';
    return `${Number(yyyymmdd.slice(0, 4)) - 1911}.${yyyymmdd.slice(4, 6)}.${yyyymmdd.slice(6, 8)}`;
  }
  function dataCutoff() {
    return (document.querySelector('meta[name="data-cutoff"]') || {}).content || '';
  }
  function lawDateTag(law) {
    const s = shortDate(law && law.modifiedDate);
    return s ? `<span class="law-nav-date" title="最後修正／公布日期">（${s}）</span>` : '';
  }


  // 條號螢光筆（考生自訂重要性）
  const NO_HL_KEY = 'sixlaws_noHl';
  function noHlMap() { try { return JSON.parse(localStorage.getItem(NO_HL_KEY) || '{}'); } catch (_) { return {}; } }
  function noHlStyle(key) {
    const cid = noHlMap()[key];
    if (!cid || !window.SixLawsPalette || !SixLawsPalette.has(cid)) return '';
    const c = SixLawsPalette.get(cid);
    return ` style="background:${c.hex};"`;
  }
  function noHlClass(key) { return noHlMap()[key] ? ' no-hl' : ''; }

  function getDisplayTitle(lawId, artId, fallbackDefault = '') {
    const key = `${lawId}:${artId}`;
    const custom = Storage.getCustomTitle(key);
    if (custom) return custom;
    return app.titleMap.get(key) || fallbackDefault || '';
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  // L7：民法僱傭節錄（債編第八節 §482–489），只在勞動版呈現，指向民法資料不複製
  const LABOR_EMPLOYMENT = { id: 'civil_employment', count: 8, name: '民法僱傭', short: '僱傭', from: 482, to: 489 };
  const CIVIL_PARTS = [
    { id: 'civil_zongze', count: 154, name: '民法總則', short: '總則', from: 1, to: 152, modifiedDate: '20210113', note2: '110.01.13公布、112.01.01施行' },
    { id: 'civil_zhaibian', count: 672, name: '民法債編', short: '債編', from: 153, to: 756, modifiedDate: '20210120', note2: '110.01.20公布（§205）' },
    { id: 'civil_wuquan', count: 292, name: '民法物權', short: '物權', from: 757, to: 966, modifiedDate: '20120613', note2: '101.06.13公布' },
    { id: 'civil_qinshu', count: 226, name: '民法親屬', short: '親屬', from: 967, to: 1137, modifiedDate: '20210120', note2: '110.01.20公布（§1030-1）' },
    { id: 'civil_jicheng', count: 95, name: '民法繼承', short: '繼承', from: 1138, to: 1225, modifiedDate: '20260817', note2: '115.08.17公布、§1223於116.02.17施行' },
  ];

  async function init() {
    await Storage.init();
    Palette.setLabels(Storage.getSettings().colorLabels);
    Palette.injectStyles();
    renderColorDots();
    applySettingsToDOM();

    // Auto-collapse sidebar on narrow portrait screens at launch
    if (window.innerWidth <= 860) {
      elSidebar.classList.add('collapsed');
    }

    const [indexData, searchIdx] = await Promise.all([
      Engine.loadIndex(),
      Engine.loadSearchIndex(),
      Engine.loadTaxonomy()
    ]);

    try {
      await Promise.all([Study.loadStudyBase(), Study.loadGrand(), Study.loadShizi(), Study.loadRulingCounts(), Exams.loadRefs(), Exams.loadIndex(), window.SixLawsUflb ? SixLawsUflb.load() : null]);
    } catch (_) {}

    app.catalog = indexData.laws || [];
    // v271 勞基法子法狀態與最低工資法（共用資料，大/勞動版一致）
    for (const l of app.catalog) {
      if (/基本工資審議辦法|勞工退休基金監理委員會組織規程/.test(l.name || '') && !/已廢止/.test(l.note || '')) l.note = ((l.note || '') + ' 已廢止').trim();
      if (l.name === '最低工資法') { l.effectiveDate = l.effectiveDate || '20240101'; l.parent = l.parent || 'labor_std'; }
    }
    // 民法拆六套（虛擬法規，共用 civil 資料與筆記/判解）
    const civilMeta = app.catalog.find((l) => l.id === 'civil');
    if (civilMeta) {
      const parts = CIVIL_PARTS.map((pt) => ({ ...civilMeta, id: pt.id, name: pt.name,
        shorts: [pt.name, pt.short], modifiedDate: pt.modifiedDate || civilMeta.modifiedDate, note: `民法第${pt.from}–${pt.to}條${pt.note2 ? '・' + pt.note2 : ''}`, parent: 'civil', virtual: true, activeCount: pt.count, totalCount: pt.count }));
      // 各編施行法排在該編之後；釋字748施行法排在親屬編之後
      const enfAfter = { civil_zongze: 'civil_gen_enf', civil_zhaibian: 'civil_obl_enf',
        civil_wuquan: 'civil_prop_enf', civil_qinshu: 'civil_fam_enf', civil_jicheng: 'civil_succ_enf' };
      const ordered = [];
      for (const pt of parts) {
        ordered.push(pt);
        const enf = app.catalog.find((l) => l.id === enfAfter[pt.id]);
        if (enf) { enf.parent = 'civil'; ordered.push(enf); }
        if (pt.id === 'civil_qinshu') {
          const ssm = app.catalog.find((l) => l.id === 'same_sex_marriage');
          if (ssm) { ssm.parent = 'civil'; ordered.push(ssm); }
        }
      }
      app.catalog = app.catalog.filter((l) => !ordered.includes(l));
      app.catalog.splice(app.catalog.indexOf(civilMeta) + 1, 0, ...ordered);
    }
    if (!app.catalog.some((l) => l.id === 'admin_exec_enf')) {
      const ae = app.catalog.find((l) => l.id === 'admin_exec');
      const enf = { id: 'admin_exec_enf', name: '行政執行法施行細則', category: '行政法及稅法',
        shorts: ['行政執行法施行細則', '行執細則'], note: '', modifiedDate: '20100615',
        activeCount: 44, totalCount: 44, hasHistory: false, rulingCount: 0, parent: 'admin_exec' };
      if (ae) app.catalog.splice(app.catalog.indexOf(ae) + 1, 0, enf); else app.catalog.push(enf);
    }
    if (!app.catalog.some((l) => l.id === 'foreign_court')) {
      const par = app.catalog.find((l) => l.id === 'civ_proc');
      const nl = { id: 'foreign_court', name: '外國法院委託事件協助法', category: '民事訴訟及關係法規',
        shorts: ['外國法院委託事件協助法'], note: '', modifiedDate: '19630425',
        activeCount: 9, totalCount: 9, hasHistory: false, rulingCount: 0, parent: 'civ_proc' };
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    const cw = app.catalog.find((l) => l.id === 'child_welfare');
    if (cw) { cw.rulingCount = 6; cw.note = '第16條經115憲判8部分違憲失效'; }
    const da = app.catalog.find((l) => l.id === 'dispute_aid');
    if (da) { da.modifiedDate = '20261215'; da.note = '第6條資力門檻7萬元，116.01.01施行'; }
    // 補收：外國人勞動權益網相關法規＋發展署主管法規缺漏
    for (const nl of [{"id": "human_trafficking", "name": "人口販運防制法", "category": "勞動法規", "shorts": ["人口販運防制法"], "note": "", "modifiedDate": "20230614", "activeCount": 47, "totalCount": 47, "hasHistory": false, "rulingCount": 0, "parent": "emp_serv"}, {"id": "foreign_health", "name": "受聘僱外國人健康檢查管理辦法", "category": "勞動法規", "shorts": ["受聘僱外國人健康檢查管理辦法"], "note": "", "modifiedDate": "20251231", "activeCount": 18, "totalCount": 18, "hasHistory": false, "rulingCount": 0, "parent": "emp_serv"}, {"id": "foreign_stay", "name": "外國人停留居留及永久居留辦法", "category": "交通、警政及社會安全", "shorts": ["外國人停留居留及永久居留辦法"], "note": "", "modifiedDate": "20251230", "activeCount": 24, "totalCount": 24, "hasHistory": false, "rulingCount": 0, "parent": "law_d0080132"}, {"id": "special_family", "name": "特殊境遇家庭扶助條例", "category": "社會福利及醫療衛生", "shorts": ["特殊境遇家庭扶助條例"], "note": "", "modifiedDate": "20210120", "activeCount": 20, "totalCount": 20, "hasHistory": false, "rulingCount": 0, "parent": "social_aid"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：行政法規（國防/兩岸/財政）缺漏法規（全國法規資料庫現行條文）
    for (const nl of [{"id": "nat_security", "name": "國家安全法", "category": "交通、警政及社會安全", "shorts": ["國家安全法"], "note": "", "modifiedDate": "20220608", "activeCount": 20, "totalCount": 20, "hasHistory": false, "rulingCount": 0, "parent": "law_f0010030"}, {"id": "mil_comp", "name": "國軍軍事勤務致人民傷亡損害補償條例", "category": "交通、警政及社會安全", "shorts": ["國軍軍事勤務致人民傷亡損害補償條例"], "note": "", "modifiedDate": "20190619", "activeCount": 14, "totalCount": 14, "hasHistory": false, "rulingCount": 0, "parent": "law_f0010030"}, {"id": "mil_pension_enf", "name": "軍人撫卹條例施行細則", "category": "交通、警政及社會安全", "shorts": ["軍人撫卹條例施行細則"], "note": "", "modifiedDate": "20200116", "activeCount": 38, "totalCount": 38, "hasHistory": false, "rulingCount": 0, "parent": "law_f0050003"}, {"id": "exempt_defer", "name": "免役禁役緩徵緩召實施辦法", "category": "交通、警政及社會安全", "shorts": ["免役禁役緩徵緩召實施辦法"], "note": "", "modifiedDate": "20190726", "activeCount": 43, "totalCount": 43, "hasHistory": false, "rulingCount": 0, "parent": "law_f0040001"}, {"id": "old_village", "name": "國軍老舊眷村改建條例", "category": "交通、警政及社會安全", "shorts": ["國軍老舊眷村改建條例"], "note": "", "modifiedDate": "20200513", "activeCount": 32, "totalCount": 32, "hasHistory": false, "rulingCount": 0, "parent": "law_f0010030"}, {"id": "cross_trade", "name": "臺灣地區與大陸地區貿易許可辦法", "category": "民法及商事法", "shorts": ["臺灣地區與大陸地區貿易許可辦法"], "note": "", "modifiedDate": "20240219", "activeCount": 13, "totalCount": 13, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "cross_official", "name": "臺灣地區公務員及特定身分人員進入大陸地區許可辦法", "category": "民法及商事法", "shorts": ["臺灣地區公務員及特定身分人員進入大陸地區許可辦法"], "note": "", "modifiedDate": "20251230", "activeCount": 12, "totalCount": 12, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "mainland_entry", "name": "大陸地區人民進入臺灣地區許可辦法", "category": "民法及商事法", "shorts": ["大陸地區人民進入臺灣地區許可辦法"], "note": "", "modifiedDate": "20210727", "activeCount": 45, "totalCount": 45, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "mainland_reside", "name": "大陸地區人民在臺灣地區依親居留長期居留或定居許可辦法", "category": "民法及商事法", "shorts": ["大陸地區人民在臺灣地區依親居留長期居留或定居許可辦法"], "note": "", "modifiedDate": "20251029", "activeCount": 47, "totalCount": 47, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "mainland_deport", "name": "大陸地區人民及香港澳門居民強制出境處理辦法", "category": "民法及商事法", "shorts": ["大陸地區人民及香港澳門居民強制出境處理辦法"], "note": "", "modifiedDate": "20161114", "activeCount": 17, "totalCount": 17, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "mainland_tour", "name": "大陸地區人民來臺從事觀光活動許可辦法", "category": "民法及商事法", "shorts": ["大陸地區人民來臺從事觀光活動許可辦法"], "note": "", "modifiedDate": "20190409", "activeCount": 34, "totalCount": 34, "hasHistory": false, "rulingCount": 0, "parent": "cross_strait"}, {"id": "hk_macao_reside", "name": "香港澳門居民進入臺灣地區及居留定居許可辦法", "category": "民法及商事法", "shorts": ["香港澳門居民進入臺灣地區及居留定居許可辦法"], "note": "", "modifiedDate": "20220613", "activeCount": 39, "totalCount": 39, "hasHistory": false, "rulingCount": 0, "parent": "hk_macao"}, {"id": "fin_stabilize", "name": "國家金融安定基金設置及管理條例", "category": "商事、金融及智慧財產", "shorts": ["國家金融安定基金設置及管理條例"], "note": "", "modifiedDate": "20161109", "activeCount": 17, "totalCount": 17, "hasHistory": false, "rulingCount": 0, "parent": "banking"}, {"id": "central_bank", "name": "中央銀行法", "category": "商事、金融及智慧財產", "shorts": ["中央銀行法"], "note": "", "modifiedDate": "20140108", "activeCount": 48, "totalCount": 48, "hasHistory": false, "rulingCount": 0, "parent": "banking"}, {"id": "vat_enf", "name": "加值型及非加值型營業稅法施行細則", "category": "財稅及政府採購", "shorts": ["加值型及非加值型營業稅法施行細則"], "note": "", "modifiedDate": "20241217", "activeCount": 69, "totalCount": 69, "hasHistory": false, "rulingCount": 0, "parent": "vat"}, {"id": "estate_tax_enf", "name": "遺產及贈與稅法施行細則", "category": "財稅及政府採購", "shorts": ["遺產及贈與稅法施行細則"], "note": "", "modifiedDate": "20210426", "activeCount": 68, "totalCount": 68, "hasHistory": false, "rulingCount": 1, "parent": "estate_tax"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：刑法及關係法規缺漏法規（全國法規資料庫現行條文）
    for (const nl of [{"id": "theft_security", "name": "竊盜犯贓物犯保安處分條例", "category": "刑法及特別刑法", "shorts": ["竊盜犯贓物犯保安處分條例"], "note": "", "modifiedDate": "20230503", "activeCount": 8, "totalCount": 8, "hasHistory": false, "rulingCount": 0, "parent": "crim_enf"}, {"id": "gun_permit", "name": "槍砲彈藥刀械許可及管理辦法", "category": "刑法及特別刑法", "shorts": ["槍砲彈藥刀械許可及管理辦法"], "note": "", "modifiedDate": "20250313", "activeCount": 34, "totalCount": 34, "hasHistory": false, "rulingCount": 0, "parent": "gun"}, {"id": "sex_assault_enf", "name": "性侵害犯罪防治法施行細則", "category": "交通、警政及社會安全", "shorts": ["性侵害犯罪防治法施行細則"], "note": "", "modifiedDate": "20230816", "activeCount": 18, "totalCount": 18, "hasHistory": false, "rulingCount": 0, "parent": "sex_assault"}, {"id": "sex_harass_enf", "name": "性騷擾防治法施行細則", "category": "交通、警政及社會安全", "shorts": ["性騷擾防治法施行細則"], "note": "", "modifiedDate": "20240306", "activeCount": 26, "totalCount": 26, "hasHistory": false, "rulingCount": 0, "parent": "sex_harass"}, {"id": "stalking_enf", "name": "跟蹤騷擾防制法施行細則", "category": "交通、警政及社會安全", "shorts": ["跟蹤騷擾防制法施行細則"], "note": "", "modifiedDate": "20220318", "activeCount": 18, "totalCount": 18, "hasHistory": false, "rulingCount": 0, "parent": "stalking"}, {"id": "child_sex_enf", "name": "兒童及少年性剝削防制條例施行細則", "category": "刑法及特別刑法", "shorts": ["兒童及少年性剝削防制條例施行細則"], "note": "", "modifiedDate": "20230816", "activeCount": 26, "totalCount": 26, "hasHistory": false, "rulingCount": 0, "parent": "child_sex"}, {"id": "victim_enf", "name": "犯罪被害人權益保障法施行細則", "category": "刑事訴訟及關係法規", "shorts": ["犯罪被害人權益保障法施行細則"], "note": "", "modifiedDate": "20230630", "activeCount": 44, "totalCount": 44, "hasHistory": false, "rulingCount": 0, "parent": "victim"}, {"id": "extradition", "name": "引渡法", "category": "刑事訴訟及關係法規", "shorts": ["引渡法"], "note": "", "modifiedDate": "19800704", "activeCount": 26, "totalCount": 26, "hasHistory": false, "rulingCount": 0, "parent": "habeas"}, {"id": "progressive", "name": "行刑累進處遇條例", "category": "刑事訴訟及關係法規", "shorts": ["行刑累進處遇條例"], "note": "", "modifiedDate": "20060614", "activeCount": 81, "totalCount": 81, "hasHistory": false, "rulingCount": 0, "parent": "law_i0040001"}, {"id": "parole_med", "name": "受刑人保外醫治審核基準及管理辦法", "category": "刑事訴訟及關係法規", "shorts": ["受刑人保外醫治審核基準及管理辦法"], "note": "", "modifiedDate": "20251002", "activeCount": 16, "totalCount": 16, "hasHistory": false, "rulingCount": 0, "parent": "law_i0040001"}, {"id": "drug_enf", "name": "毒品危害防制條例施行細則", "category": "刑法及特別刑法", "shorts": ["毒品危害防制條例施行細則"], "note": "", "modifiedDate": "20230628", "activeCount": 31, "totalCount": 31, "hasHistory": false, "rulingCount": 0, "parent": "drug"}, {"id": "comm_surv_enf", "name": "通訊保障及監察法施行細則", "category": "刑事訴訟及關係法規", "shorts": ["通訊保障及監察法施行細則"], "note": "", "modifiedDate": "20250208", "activeCount": 41, "totalCount": 41, "hasHistory": false, "rulingCount": 0, "parent": "comm_surv"}, {"id": "juvenile_enf", "name": "少年事件處理法施行細則", "category": "刑事訴訟及關係法規", "shorts": ["少年事件處理法施行細則"], "note": "", "modifiedDate": "20240823", "activeCount": 21, "totalCount": 21, "hasHistory": false, "rulingCount": 0, "parent": "juvenile"}, {"id": "juvenile_hearing", "name": "少年保護事件審理細則", "category": "刑事訴訟及關係法規", "shorts": ["少年保護事件審理細則"], "note": "", "modifiedDate": "20210928", "activeCount": 64, "totalCount": 64, "hasHistory": false, "rulingCount": 0, "parent": "juvenile"}, {"id": "security_prog", "name": "保安處分累進處遇規程", "category": "刑事訴訟及關係法規", "shorts": ["保安處分累進處遇規程"], "note": "", "modifiedDate": "20061019", "activeCount": 21, "totalCount": 21, "hasHistory": false, "rulingCount": 0, "parent": "law_i0030002"}, {"id": "court_transit", "name": "法院訴訟當事人在途期間標準", "category": "刑事訴訟及關係法規", "shorts": ["法院訴訟當事人在途期間標準"], "note": "", "modifiedDate": "20230223", "activeCount": 4, "totalCount": 4, "hasHistory": false, "rulingCount": 0, "parent": "crim_proc_enf"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：行政法規經濟/人事/教育冊缺漏法規（全國法規資料庫現行條文）
    for (const nl of [{"id": "patent_efiling", "name": "專利電子申請及電子送達實施辦法", "category": "商事、金融及智慧財產", "shorts": ["專利電子申請及電子送達實施辦法"], "note": "", "modifiedDate": "20200609", "activeCount": 22, "totalCount": 22, "hasHistory": false, "rulingCount": 0, "parent": "patent"}, {"id": "music_compulsory", "name": "音樂著作強制授權申請許可及使用報酬辦法", "category": "商事、金融及智慧財產", "shorts": ["音樂著作強制授權申請許可及使用報酬辦法"], "note": "", "modifiedDate": "20200804", "activeCount": 19, "totalCount": 19, "hasHistory": false, "rulingCount": 0, "parent": "copyright"}, {"id": "copyright_collective", "name": "著作權集體管理團體條例", "category": "商事、金融及智慧財產", "shorts": ["著作權集體管理團體條例"], "note": "", "modifiedDate": "20220518", "activeCount": 55, "totalCount": 55, "hasHistory": false, "rulingCount": 0, "parent": "copyright"}, {"id": "ip_case_enf", "name": "智慧財產案件審理法施行細則", "category": "商事、金融及智慧財產", "shorts": ["智慧財產案件審理法施行細則"], "note": "", "modifiedDate": "20230905", "activeCount": 10, "totalCount": 10, "hasHistory": false, "rulingCount": 0, "parent": "ip_case"}, {"id": "ip_case_rules", "name": "智慧財產案件審理細則", "category": "商事、金融及智慧財產", "shorts": ["智慧財產案件審理細則"], "note": "", "modifiedDate": "20230818", "activeCount": 77, "totalCount": 77, "hasHistory": false, "rulingCount": 0, "parent": "ip_case"}, {"id": "ic_layout", "name": "積體電路電路布局保護法", "category": "商事、金融及智慧財產", "shorts": ["積體電路電路布局保護法"], "note": "", "modifiedDate": "20020612", "activeCount": 41, "totalCount": 41, "hasHistory": false, "rulingCount": 0, "parent": "patent"}, {"id": "pdpa_enf", "name": "個人資料保護法施行細則", "category": "行政法及稅法", "shorts": ["個人資料保護法施行細則"], "note": "", "modifiedDate": "20160302", "activeCount": 33, "totalCount": 33, "hasHistory": false, "rulingCount": 0, "parent": "pdpa"}, {"id": "soe_privatize", "name": "公營事業移轉民營條例", "category": "行政法及稅法", "shorts": ["公營事業移轉民營條例"], "note": "", "modifiedDate": "20030115", "activeCount": 19, "totalCount": 19, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "trade_act", "name": "貿易法", "category": "商事、金融及智慧財產", "shorts": ["貿易法"], "note": "", "modifiedDate": "20191225", "activeCount": 48, "totalCount": 48, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "trade_enf", "name": "貿易法施行細則", "category": "商事、金融及智慧財產", "shorts": ["貿易法施行細則"], "note": "", "modifiedDate": "20231106", "activeCount": 26, "totalCount": 26, "hasHistory": false, "rulingCount": 0, "parent": "trade_act"}, {"id": "industry_innovation", "name": "產業創新條例", "category": "商事、金融及智慧財產", "shorts": ["產業創新條例"], "note": "", "modifiedDate": "20260930", "activeCount": 87, "totalCount": 87, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "sme_act", "name": "中小企業發展條例", "category": "商事、金融及智慧財產", "shorts": ["中小企業發展條例"], "note": "", "modifiedDate": "20240807", "activeCount": 46, "totalCount": 46, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "agri_market", "name": "農產品市場交易法", "category": "行政法及稅法", "shorts": ["農產品市場交易法"], "note": "", "modifiedDate": "20260204", "activeCount": 43, "totalCount": 43, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "overseas_invest", "name": "華僑回國投資條例", "category": "商事、金融及智慧財產", "shorts": ["華僑回國投資條例"], "note": "", "modifiedDate": "19971119", "activeCount": 21, "totalCount": 21, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "foreign_invest", "name": "外國人投資條例", "category": "商事、金融及智慧財產", "shorts": ["外國人投資條例"], "note": "", "modifiedDate": "19971119", "activeCount": 20, "totalCount": 20, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "fx_control", "name": "管理外匯條例", "category": "商事、金融及智慧財產", "shorts": ["管理外匯條例"], "note": "", "modifiedDate": "20090429", "activeCount": 33, "totalCount": 33, "hasHistory": false, "rulingCount": 0, "parent": "banking"}, {"id": "weights_measures", "name": "度量衡法", "category": "行政法及稅法", "shorts": ["度量衡法"], "note": "", "modifiedDate": "20090121", "activeCount": 61, "totalCount": 61, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "asset_decl_enf", "name": "公職人員財產申報法施行細則", "category": "行政法及稅法", "shorts": ["公職人員財產申報法施行細則"], "note": "", "modifiedDate": "20080730", "activeCount": 25, "totalCount": 25, "hasHistory": false, "rulingCount": 0, "parent": "law_i0070005"}, {"id": "teacher_retire", "name": "公立學校教職員退休資遣撫卹條例", "category": "教育及公務人員", "shorts": ["公立學校教職員退休資遣撫卹條例"], "note": "", "modifiedDate": "20251226", "activeCount": 93, "totalCount": 93, "hasHistory": false, "rulingCount": 0, "parent": "teacher"}, {"id": "ex_president", "name": "卸任總統副總統禮遇條例", "category": "行政法及稅法", "shorts": ["卸任總統副總統禮遇條例"], "note": "", "modifiedDate": "20100901", "activeCount": 6, "totalCount": 6, "hasHistory": false, "rulingCount": 0, "parent": "pdpa"}, {"id": "indigenous_edu", "name": "原住民族教育法", "category": "教育及公務人員", "shorts": ["原住民族教育法"], "note": "", "modifiedDate": "20210120", "activeCount": 45, "totalCount": 45, "hasHistory": false, "rulingCount": 0, "parent": "teacher"}, {"id": "prof_exam", "name": "專門職業及技術人員考試法", "category": "教育及公務人員", "shorts": ["專門職業及技術人員考試法"], "note": "", "modifiedDate": "20231129", "activeCount": 23, "totalCount": 23, "hasHistory": false, "rulingCount": 0, "parent": "teacher"}, {"id": "foreign_lawyer_mgmt", "name": "外國法事務律師僱用中華民國律師或與中華民國律師合夥經營法律事務所許可及管理辦法", "category": "民事訴訟及關係法規", "shorts": ["外國法事務律師僱用中華民國律師或與中華民國律師合夥經營法律事務所許可及管理辦法"], "note": "", "modifiedDate": "20201030", "activeCount": 14, "totalCount": 14, "hasHistory": false, "rulingCount": 0, "parent": "lawyer"}, {"id": "engineer_act", "name": "技師法", "category": "行政法及稅法", "shorts": ["技師法"], "note": "", "modifiedDate": "20260105", "activeCount": 59, "totalCount": 59, "hasHistory": false, "rulingCount": 0, "parent": "company"}, {"id": "industry_innovation_enf", "name": "產業創新條例施行細則", "category": "商事、金融及智慧財產", "shorts": ["產業創新條例施行細則"], "note": "", "modifiedDate": "20200107", "activeCount": 28, "totalCount": 28, "hasHistory": false, "rulingCount": 0, "parent": "industry_innovation"}, {"id": "civil_promotion_exam", "name": "公務人員升官等考試法", "category": "教育及公務人員", "shorts": ["公務人員升官等考試法"], "note": "", "modifiedDate": "20150107", "activeCount": 13, "totalCount": 13, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "civil_retire", "name": "公務人員退休資遣撫卹法", "category": "教育及公務人員", "shorts": ["公務人員退休資遣撫卹法"], "note": "", "modifiedDate": "20251226", "activeCount": 88, "totalCount": 88, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "civil_litigation_aid", "name": "公務人員因公涉訟輔助辦法", "category": "教育及公務人員", "shorts": ["公務人員因公涉訟輔助辦法"], "note": "", "modifiedDate": "20171213", "activeCount": 22, "totalCount": 22, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "political_retire", "name": "政務人員退職撫卹條例", "category": "教育及公務人員", "shorts": ["政務人員退職撫卹條例"], "note": "", "modifiedDate": "20220119", "activeCount": 37, "totalCount": 37, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "bar_legal_aid", "name": "律師公會辦理平民法律扶助事項督導辦法", "category": "民事訴訟及關係法規", "shorts": ["律師公會辦理平民法律扶助事項督導辦法"], "note": "", "modifiedDate": "20180717", "activeCount": 6, "totalCount": 6, "hasHistory": false, "rulingCount": 0, "parent": "lawyer"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：公務員法典缺漏法規（全國法規資料庫現行條文，廢止舊法保留供判解研讀）
    for (const nl of [{"id": "exam_ministry_org", "name": "考選部組織法", "category": "教育及公務人員", "shorts": ["考選部組織法"], "note": "", "modifiedDate": "20230517", "activeCount": 8, "totalCount": 8, "hasHistory": false, "rulingCount": 0, "parent": "exam_yuan_org"}, {"id": "civil_service_ministry_org", "name": "銓敘部組織法", "category": "教育及公務人員", "shorts": ["銓敘部組織法"], "note": "", "modifiedDate": "20230426", "activeCount": 8, "totalCount": 8, "hasHistory": false, "rulingCount": 0, "parent": "exam_yuan_org"}, {"id": "csptc_org", "name": "公務人員保障暨培訓委員會組織法", "category": "教育及公務人員", "shorts": ["公務人員保障暨培訓委員會組織法"], "note": "", "modifiedDate": "20091118", "activeCount": 10, "totalCount": 10, "hasHistory": false, "rulingCount": 0, "parent": "exam_yuan_org"}, {"id": "civil_exam_enf", "name": "公務人員考試法施行細則", "category": "教育及公務人員", "shorts": ["公務人員考試法施行細則"], "note": "", "modifiedDate": "20211122", "activeCount": 22, "totalCount": 22, "hasHistory": false, "rulingCount": 0, "parent": "law_r0030001"}, {"id": "civil_promotion_exam_enf", "name": "公務人員升官等考試法施行細則", "category": "教育及公務人員", "shorts": ["公務人員升官等考試法施行細則"], "note": "", "modifiedDate": "20150615", "activeCount": 13, "totalCount": 13, "hasHistory": false, "rulingCount": 0, "parent": "civil_promotion_exam"}, {"id": "prof_exam_enf", "name": "專門職業及技術人員考試法施行細則", "category": "教育及公務人員", "shorts": ["專門職業及技術人員考試法施行細則"], "note": "", "modifiedDate": "20190920", "activeCount": 14, "totalCount": 14, "hasHistory": false, "rulingCount": 0, "parent": "prof_exam"}, {"id": "exam_officer_enf", "name": "典試法施行細則", "category": "教育及公務人員", "shorts": ["典試法施行細則"], "note": "", "modifiedDate": "20220725", "activeCount": 19, "totalCount": 19, "hasHistory": false, "rulingCount": 0, "parent": "law_r0020001"}, {"id": "exam_question_rules", "name": "命題規則", "category": "教育及公務人員", "shorts": ["命題規則"], "note": "", "modifiedDate": "20231228", "activeCount": 12, "totalCount": 12, "hasHistory": false, "rulingCount": 0, "parent": "law_r0020001"}, {"id": "exam_oral_rules", "name": "口試規則", "category": "教育及公務人員", "shorts": ["口試規則"], "note": "", "modifiedDate": "20190909", "activeCount": 13, "totalCount": 13, "hasHistory": false, "rulingCount": 0, "parent": "law_r0020001"}, {"id": "civil_training", "name": "公務人員訓練進修法", "category": "教育及公務人員", "shorts": ["公務人員訓練進修法"], "note": "", "modifiedDate": "20131211", "activeCount": 21, "totalCount": 21, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "civil_training_enf", "name": "公務人員訓練進修法施行細則", "category": "教育及公務人員", "shorts": ["公務人員訓練進修法施行細則"], "note": "", "modifiedDate": "20140520", "activeCount": 27, "totalCount": 27, "hasHistory": false, "rulingCount": 0, "parent": "civil_training"}, {"id": "civil_training_senior", "name": "薦任公務人員晉升簡任官等訓練辦法", "category": "教育及公務人員", "shorts": ["薦任公務人員晉升簡任官等訓練辦法"], "note": "", "modifiedDate": "20240226", "activeCount": 24, "totalCount": 24, "hasHistory": false, "rulingCount": 0, "parent": "civil_training"}, {"id": "civil_training_junior", "name": "委任公務人員晉升薦任官等訓練辦法", "category": "教育及公務人員", "shorts": ["委任公務人員晉升薦任官等訓練辦法"], "note": "", "modifiedDate": "20240226", "activeCount": 24, "totalCount": 24, "hasHistory": false, "rulingCount": 0, "parent": "civil_training"}, {"id": "oath_act", "name": "宣誓條例", "category": "教育及公務人員", "shorts": ["宣誓條例"], "note": "", "modifiedDate": "20200610", "activeCount": 10, "totalCount": 10, "hasHistory": false, "rulingCount": 0, "parent": "civil_service"}, {"id": "conflict_int_enf", "name": "公職人員利益衝突迴避法施行細則", "category": "行政法及稅法", "shorts": ["公職人員利益衝突迴避法施行細則"], "note": "", "modifiedDate": "20190801", "activeCount": 32, "totalCount": 32, "hasHistory": false, "rulingCount": 0, "parent": "conflict_int"}, {"id": "civil_leave_rules", "name": "公務人員請假規則", "category": "教育及公務人員", "shorts": ["公務人員請假規則"], "note": "", "modifiedDate": "20261127", "activeCount": 19, "totalCount": 19, "hasHistory": false, "rulingCount": 0, "parent": "civil_service"}, {"id": "civil_appoint_enf", "name": "公務人員任用法施行細則", "category": "教育及公務人員", "shorts": ["公務人員任用法施行細則"], "note": "", "modifiedDate": "20250925", "activeCount": 33, "totalCount": 33, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "civil_transfer", "name": "現職公務人員調任辦法", "category": "教育及公務人員", "shorts": ["現職公務人員調任辦法"], "note": "", "modifiedDate": "20160328", "activeCount": 11, "totalCount": 11, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "prof_transfer", "name": "專門職業及技術人員轉任公務人員條例", "category": "教育及公務人員", "shorts": ["專門職業及技術人員轉任公務人員條例"], "note": "", "modifiedDate": "20221228", "activeCount": 15, "totalCount": 15, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "prof_transfer_enf", "name": "專門職業及技術人員轉任公務人員條例施行細則", "category": "教育及公務人員", "shorts": ["專門職業及技術人員轉任公務人員條例施行細則"], "note": "", "modifiedDate": "20251224", "activeCount": 10, "totalCount": 10, "hasHistory": false, "rulingCount": 0, "parent": "prof_transfer"}, {"id": "personnel_mgmt", "name": "人事管理條例", "category": "教育及公務人員", "shorts": ["人事管理條例"], "note": "", "modifiedDate": "19830722", "activeCount": 11, "totalCount": 11, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "education_personnel_enf", "name": "教育人員任用條例施行細則", "category": "教育及公務人員", "shorts": ["教育人員任用條例施行細則"], "note": "", "modifiedDate": "20261012", "activeCount": 30, "totalCount": 30, "hasHistory": false, "rulingCount": 0, "parent": "law_h0150017"}, {"id": "seconded_personnel", "name": "派用人員派用條例", "category": "教育及公務人員", "shorts": ["派用人員派用條例"], "note": "已廢止，保留供研讀舊法參考。", "modifiedDate": "20150617", "activeCount": 12, "totalCount": 12, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "seconded_personnel_enf", "name": "派用人員派用條例施行細則", "category": "教育及公務人員", "shorts": ["派用人員派用條例施行細則"], "note": "已廢止，保留供研讀舊法參考。", "modifiedDate": "20150824", "activeCount": 13, "totalCount": 13, "hasHistory": false, "rulingCount": 0, "parent": "seconded_personnel"}, {"id": "contract_personnel_enf", "name": "聘用人員聘用條例施行細則", "category": "教育及公務人員", "shorts": ["聘用人員聘用條例施行細則"], "note": "", "modifiedDate": "20191001", "activeCount": 9, "totalCount": 9, "hasHistory": false, "rulingCount": 0, "parent": "law_s0020014"}, {"id": "medical_personnel", "name": "醫事人員人事條例", "category": "教育及公務人員", "shorts": ["醫事人員人事條例"], "note": "", "modifiedDate": "20060517", "activeCount": 20, "totalCount": 20, "hasHistory": false, "rulingCount": 0, "parent": "civil_appoint"}, {"id": "medical_personnel_enf", "name": "醫事人員人事條例施行細則", "category": "教育及公務人員", "shorts": ["醫事人員人事條例施行細則"], "note": "", "modifiedDate": "20180626", "activeCount": 10, "totalCount": 10, "hasHistory": false, "rulingCount": 0, "parent": "medical_personnel"}, {"id": "civil_merit_enf", "name": "公務人員考績法施行細則", "category": "教育及公務人員", "shorts": ["公務人員考績法施行細則"], "note": "", "modifiedDate": "20251218", "activeCount": 28, "totalCount": 28, "hasHistory": false, "rulingCount": 0, "parent": "civil_merit"}, {"id": "civil_reward_penalty", "name": "行政院及各級行政機關學校公務人員獎懲案件處理辦法", "category": "教育及公務人員", "shorts": ["行政院及各級行政機關學校公務人員獎懲案件處理辦法"], "note": "已廢止，保留供研讀舊法參考。", "modifiedDate": "20140505", "activeCount": 16, "totalCount": 16, "hasHistory": false, "rulingCount": 0, "parent": "discipline"}, {"id": "civil_pay_enf", "name": "公務人員俸給法施行細則", "category": "教育及公務人員", "shorts": ["公務人員俸給法施行細則"], "note": "", "modifiedDate": "20260826", "activeCount": 20, "totalCount": 20, "hasHistory": false, "rulingCount": 0, "parent": "law_s0030001"}, {"id": "civil_allowance", "name": "公務人員加給給與辦法", "category": "教育及公務人員", "shorts": ["公務人員加給給與辦法"], "note": "", "modifiedDate": "20240330", "activeCount": 16, "totalCount": 16, "hasHistory": false, "rulingCount": 0, "parent": "law_s0030001"}, {"id": "civil_ins_enf", "name": "公教人員保險法施行細則", "category": "教育及公務人員", "shorts": ["公教人員保險法施行細則"], "note": "", "modifiedDate": "20230809", "activeCount": 91, "totalCount": 91, "hasHistory": false, "rulingCount": 0, "parent": "civil_ins"}, {"id": "civil_promotion_enf", "name": "公務人員陞遷法施行細則", "category": "教育及公務人員", "shorts": ["公務人員陞遷法施行細則"], "note": "", "modifiedDate": "20250619", "activeCount": 17, "totalCount": 17, "hasHistory": false, "rulingCount": 0, "parent": "law_s0110033"}, {"id": "civil_retirement_old", "name": "公務人員退休法", "category": "教育及公務人員", "shorts": ["公務人員退休法"], "note": "已廢止（與公務人員撫卹法合併為公務人員退休資遣撫卹法），保留供研讀舊法判解參考。", "modifiedDate": "20181121", "activeCount": 38, "totalCount": 38, "hasHistory": false, "rulingCount": 0, "parent": "civil_retire"}, {"id": "civil_retirement_old_enf", "name": "公務人員退休法施行細則", "category": "教育及公務人員", "shorts": ["公務人員退休法施行細則"], "note": "已隨公務人員退休法廢止，保留供研讀舊法判解參考。", "modifiedDate": "20190319", "activeCount": 57, "totalCount": 57, "hasHistory": false, "rulingCount": 0, "parent": "civil_retirement_old"}, {"id": "civil_retire_compensation", "name": "公教人員退休金其他現金給與補償金發給辦法", "category": "教育及公務人員", "shorts": ["公教人員退休金其他現金給與補償金發給辦法"], "note": "", "modifiedDate": "20200831", "activeCount": 9, "totalCount": 9, "hasHistory": false, "rulingCount": 0, "parent": "civil_retire"}, {"id": "pension_fund_mgmt", "name": "公務人員退休撫卹基金管理條例", "category": "教育及公務人員", "shorts": ["公務人員退休撫卹基金管理條例"], "note": "", "modifiedDate": "20230510", "activeCount": 12, "totalCount": 12, "hasHistory": false, "rulingCount": 0, "parent": "civil_retire"}, {"id": "pension_fund_mgmt_enf", "name": "公務人員退休撫卹基金管理條例施行細則", "category": "教育及公務人員", "shorts": ["公務人員退休撫卹基金管理條例施行細則"], "note": "", "modifiedDate": "20240111", "activeCount": 23, "totalCount": 23, "hasHistory": false, "rulingCount": 0, "parent": "pension_fund_mgmt"}, {"id": "pension_fund_delegate", "name": "公務人員退休撫卹基金委託經營辦法", "category": "教育及公務人員", "shorts": ["公務人員退休撫卹基金委託經營辦法"], "note": "", "modifiedDate": "20231030", "activeCount": 22, "totalCount": 22, "hasHistory": false, "rulingCount": 0, "parent": "pension_fund_mgmt"}, {"id": "civil_pension_old", "name": "公務人員撫卹法", "category": "教育及公務人員", "shorts": ["公務人員撫卹法"], "note": "已廢止（與公務人員退休法合併為公務人員退休資遣撫卹法），保留供研讀舊法判解參考。", "modifiedDate": "20181121", "activeCount": 22, "totalCount": 22, "hasHistory": false, "rulingCount": 0, "parent": "civil_retire"}, {"id": "civil_pension_old_enf", "name": "公務人員撫卹法施行細則", "category": "教育及公務人員", "shorts": ["公務人員撫卹法施行細則"], "note": "已隨公務人員撫卹法廢止，保留供研讀舊法判解參考。", "modifiedDate": "20190319", "activeCount": 34, "totalCount": 34, "hasHistory": false, "rulingCount": 0, "parent": "civil_pension_old"}, {"id": "civil_condolence", "name": "公務人員執行職務意外傷亡慰問金發給辦法", "category": "教育及公務人員", "shorts": ["公務人員執行職務意外傷亡慰問金發給辦法"], "note": "", "modifiedDate": "20240112", "activeCount": 16, "totalCount": 16, "hasHistory": false, "rulingCount": 0, "parent": "civil_retire"}, {"id": "civil_safety_health", "name": "公務人員執行職務安全及衛生防護辦法", "category": "教育及公務人員", "shorts": ["公務人員執行職務安全及衛生防護辦法"], "note": "", "modifiedDate": "20250629", "activeCount": 50, "totalCount": 50, "hasHistory": false, "rulingCount": 0, "parent": "civil_protect"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：大法庭裁定涉及法規
    for (const nl of [{"id":"assoc_seniority_act","name":"公職人員年資併社團專職人員年資計發退離給與處理條例","category":"教育及公務人員","shorts":["社團年資處理條例"],"note":"","modifiedDate":"20170510","activeCount":9,"totalCount":9,"hasHistory":false,"rulingCount":1,"parent":"civil_retire"},{"id":"law_d0060012","name":"獎勵土地所有權人辦理市地重劃辦法","category":"不動產、建築及環境","shorts":["獎勵土地所有權人辦理市地重劃辦法"],"note":"","modifiedDate":"20190409","activeCount":60,"totalCount":63,"hasHistory":false,"rulingCount":1,"parent":"equal_land"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    // 補收：釋字793主體法（全國法規資料庫現行條文）
    for (const nl of [{"id":"law_a0030286","name":"政黨及其附隨組織不當取得財產處理條例","category":"憲法及基本法","shorts":["不當黨產條例","黨產條例"],"note":"","modifiedDate":"20160810","activeCount":34,"totalCount":34,"hasHistory":false,"rulingCount":4,"parent":"law_a0030296"}]) {
      if (app.catalog.some((l) => l.id === nl.id)) continue;
      const par = app.catalog.find((l) => l.id === nl.parent);
      if (par) app.catalog.splice(app.catalog.indexOf(par) + 1, 0, nl); else app.catalog.push(nl);
    }
    if (IS_LABOR && !app.catalog.some((l) => l.id === LABOR_EMPLOYMENT.id)) {
      const cm = app.catalog.find((l) => l.id === 'civil');
      if (cm) app.catalog.push({ ...cm, id: LABOR_EMPLOYMENT.id, name: '民法僱傭（債編第八節）',
        shorts: ['民法僱傭', '僱傭'], note: '民法第482–489條節錄（共用民法判解與筆記）',
        category: '個別勞動關係', parent: 'civil', virtual: true,
        activeCount: LABOR_EMPLOYMENT.count, totalCount: LABOR_EMPLOYMENT.count });
    }
    app.catalog.forEach((l) => app.lawMap.set(l.id, l));
    app.laborSet = new Set(app.catalog.filter((l) => LaborSel.isLaborLaw(l)).map((l) => l.id));
    try { app.navOpen = new Map(JSON.parse(localStorage.getItem('sixlaws_navOpen') || '[]')); } catch (_) {}
    app.searchIndex = searchIdx || [];
    for (const row of app.searchIndex) {
      app.titleMap.set(`${row[0]}:${row[1]}`, row[2]);
    }

    bindEvents();
    renderSidebar();
    registerServiceWorker();
    checkServer();

    // Back/forward buttons and pasted links: follow hash changes.
    window.addEventListener('hashchange', () => {
      const parsed = parseLocationHash();
      if (!parsed || !app.lawMap.has(parsed.lid)) return;
      const curHash = app.currentLaw
        ? `#${app.currentVirtualId || app.currentLaw.id}${app.currentArtId ? ':' + app.currentArtId : ''}` : '';
      if (location.hash === curHash) return;
      openLaw(parsed.lid, parsed.aid, null, { fromHash: true });
    });

    // Determine initial law/article from URL hash or last visited
    const parsed = parseLocationHash();
    if (parsed && app.lawMap.has(parsed.lid)) {
      await openLaw(parsed.lid, parsed.aid, null, { fromHash: true });
      setTimeout(maybeRemindBackup, 1600);
      return;
    }
    const settings = Storage.getSettings();
    const _sl = IS_LABOR ? settings.lastLawIdLabor : settings.lastLawId, _sa = IS_LABOR ? settings.lastArtIdLabor : settings.lastArtId;
    const startLaw = (app.lawMap.has(_sl) && (!IS_LABOR || app.laborSet.has(_sl) || _sl === LABOR_EMPLOYMENT.id)) ? _sl : (IS_LABOR ? 'labor_std' : app.catalog[0].id);
    await openLaw(startLaw, _sl === startLaw ? _sa : null); // L35 不帶另一站條號
    setTimeout(maybeRemindBackup, 1600);
  }

  function applySettingsToDOM() {
    const s = Storage.getSettings();
    const prevTheme = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', s.theme || 'paper');
    if (prevTheme && prevTheme !== (s.theme || 'paper') && (prevTheme === 'eink' || s.theme === 'eink')) {
      app.einkShowAll = false;
      ensureEinkLaws().then(() => { if (app.sidebarTab === 'laws') renderSidebar(); });
    }
    document.documentElement.setAttribute('data-font', s.font || 'sans');
    document.documentElement.setAttribute('data-kw-weight', s.kwWeight === 'heavier' ? 'heavier' : 'bold');
    document.documentElement.style.setProperty('--reading-size', `${s.fontSize || 17}px`);

    elReadingContainer.classList.toggle('hide-titles', !s.showTitles);
    elReadingContainer.classList.toggle('hide-para-nums', !s.showParaNums);
    elReadingContainer.classList.toggle('hide-deleted', !!s.hideDeleted);

    $('btnToggleTitles').classList.toggle('active', !!s.showTitles);
    $('btnToggleDeleted').classList.toggle('active', !s.hideDeleted);
    $('btnToggleStickies').classList.toggle('active', s.showStickies !== false);
    elReadingContainer.classList.toggle('hide-stickies', s.showStickies === false);
    // v240 判解類晶片各開關（舊 showStudyChips=false 遷移為憲釋關）
    const chipShow = Object.assign({}, s.chipShow || {});
    if (s.showStudyChips === false && chipShow.rulings === undefined) chipShow.rulings = false;
    // L37：顯示選單補勞動問題／考題開關（殼上缺者注入，兩邊殼同開關）
    [['issues','💡 勞動問題'],['exams','📝 考題']].forEach(([k,label])=>{
      if(document.querySelector(`[data-chip-toggle="${k}"]`))return;
      const anchor=document.querySelector('[data-chip-toggle="foreign"]')||document.querySelector('[data-chip-toggle]');
      if(!anchor)return;
      const b=document.createElement('button');b.className='toggle-pill active';b.dataset.chipToggle=k;
      b.title='顯示或隱藏條文下'+label+'入口';b.textContent=label;
      anchor.parentNode.insertBefore(b,anchor);
      b.addEventListener('click',()=>{const st=Storage.getSettings(),cs=Object.assign({},st.chipShow||{});
        cs[k]=cs[k]===false;Storage.updateSettings({chipShow:cs,showStudyChips:true});applySettingsToDOM();});
    });
    document.querySelectorAll('[data-chip-toggle]').forEach((b) => {
      const k = b.dataset.chipToggle, on = chipShow[k] !== false;
      b.classList.toggle('active', on);
    });
    // L14：全選／全不選涵蓋全部晶片類（含殼上無個別開關者）
    ['book', 'rulings', 'grand', 'interp', 'foreign', 'regs', 'penalty', 'issues', 'exams']
      .forEach((k) => document.documentElement.classList.toggle('hide-chip-' + k, chipShow[k] === false));
    document.documentElement.classList.toggle('hide-shizi', chipShow.rulings === false);
    elReadingContainer.classList.toggle('compact-cards', !!s.compactCards);
    $('btnToggleCompact').classList.toggle('active', !!s.compactCards);
    $('fontSizeSlider').value = s.fontSize || 17;
    $('fontSizeVal').textContent = s.fontSize || 17;
    const lh = s.lineHeight || 1.5;
    elReadingContainer.classList.remove('reading-vertical'); if (s.direction === 'vertical') Storage.updateSettings({ direction: 'horizontal' }); // L34 直排取消，偏好遷移橫排
    document.querySelectorAll('#directionGroup').forEach((g)=>g.closest('.setting-row')?.remove()); // L34 直排入口取消
    document.documentElement.style.setProperty('--reading-lh', lh);
    if ($('lineHeightSlider')) $('lineHeightSlider').value = lh;
    if ($('lineHeightVal')) $('lineHeightVal').textContent = Number(lh).toFixed(2);
    $('chkParaNums').checked = !!s.showParaNums;
    const dashCfg = Storage.getDashCfg ? Storage.getDashCfg() : {};
    if ($('chkDashDaily')) $('chkDashDaily').checked = dashCfg.dashDaily !== false;
    if ($('dashFormatSelect')) $('dashFormatSelect').value = dashCfg.dashFormat || 'grid';
    if ($('dashThemeSelect')) $('dashThemeSelect').value = dashCfg.dashTheme || 'follow';

    document.querySelectorAll('#segTheme .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (s.theme || 'paper'))
    );
    document.querySelectorAll('#segFont .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (s.font || 'sans'))
    );
    const kwCats = Array.isArray(s.kwCats) ? s.kwCats : ['logic', 'time'];
    if (Engine.setKeywordCats) Engine.setKeywordCats(kwCats);
    document.querySelectorAll('#kwCatGroup [data-kw]').forEach((b) => b.classList.toggle('active', kwCats.includes(b.dataset.kw)));
    document.querySelectorAll('#segKwWeight .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (s.kwWeight === 'heavier' ? 'heavier' : 'bold'))
    );
  }

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = $('btnInstallApp');
    if (btn) btn.style.display = '';
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const btn = $('btnInstallApp');
    if (btn) btn.style.display = 'none';
    showToast('✅ 已安裝，可從主畫面／桌面開啟');
  });

  async function refreshCacheStatus() {
    const el = $('cacheStatusDesc');
    if (!el) return;
    if (location.protocol === 'file:' || window.AndroidBridge) {
      el.textContent = '檔案／App 模式：法規已內建於本機';
      return;
    }
    if (!('caches' in window)) { el.textContent = '此瀏覽器不支援離線快取'; return; }
    try {
      const keys = await caches.keys();
      let files = 0;
      for (const k of keys) files += (await (await caches.open(k)).keys()).length;
      let size = '';
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (est && est.usage) size = `・約 ${(est.usage / 1048576).toFixed(1)} MB`;
        }
      } catch (_) {}
      const last = localStorage.getItem('sixlaws_cacheAllAt');
      el.textContent = files
        ? `目前離線快取：${files} 個檔案${size}${last ? `・全部快取完成於 ${last}` : ''}（清除快取不會刪除筆記與畫線）`
        : '目前尚無離線快取';
    } catch (_) { el.textContent = '離線快取狀態無法讀取（不影響閱讀與筆記）'; }
  }

  // Page build (e.g. "v110") vs service-worker shell version
  // ("six-laws-shell-v110"): HTML/JS are network-first, so after a reload
  // the page may already BE the new version while its SW is still
  // installing — showing "有新版本可用" then is a false alarm, and it
  // reappeared on every verification reload. Only offer the banner when
  // the incoming SW version actually differs from this page's build, and
  // remember a dismissal for that version for the rest of the session.
  function pageBuildVersion() {
    const c = (document.querySelector('meta[name="app-build"]') || {}).content || '';
    const m = c.match(/v\d+/);
    return m ? m[0] : '';
  }
  let pendingUpdateVersion = '';
  function maybeShowUpdateBanner(swVersion) {
    const banner = $('updateBanner');
    if (!banner) return;
    const swV = (String(swVersion || '').match(/v\d+/) || [])[0] || '';
    if (swV && swV === pageBuildVersion()) { banner.classList.remove('show'); return; }
    pendingUpdateVersion = swV || pendingUpdateVersion;
    try {
      if (pendingUpdateVersion && sessionStorage.getItem('sixlaws_updateDismissed') === pendingUpdateVersion) return;
    } catch (_) {}
    banner.classList.add('show');
  }
  function querySwVersion(worker) {
    return new Promise((resolve) => {
      if (!worker) return resolve('');
      try {
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(''), 1500);
        ch.port1.onmessage = (e) => { clearTimeout(timer); resolve((e.data && e.data.version) || ''); };
        worker.postMessage({ type: 'GET_SW_VERSION' }, [ch.port2]);
      } catch (_) { resolve(''); }
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.AndroidBridge) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        // New version downloaded in the background: offer a reload instead
        // of silently running the old shell until some later visit — but
        // only if it is newer than the page already on screen.
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', async () => {
            if ((nw.state === 'installed' || nw.state === 'activated') && navigator.serviceWorker.controller) {
              maybeShowUpdateBanner(await querySwVersion(nw));
            }
          });
        });
        reg.update().catch(() => {}); // L33 開頁即查新版
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
        setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      }).catch(() => {});
      navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data && (e.data.type === 'SW_ACTIVATED' || e.data.type === 'SW_VERSION')) {
          maybeShowUpdateBanner(e.data.version);
          return;
        }
        if (e.data && e.data.type === 'CACHE_PROGRESS') {
          const { done, total } = e.data;
          const desc = $('offlineCacheDesc');
          const bar = $('cacheProgress');
          const fill = $('cacheProgressBar');
          const btn = $('btnCacheAllOffline');
          if (bar) bar.classList.add('show');
          if (fill) fill.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
          if (done >= total) {
            desc.textContent = `已完成！全部法規、判解與立法理由（${total} 個檔案）均已離線快取，可單獨離線使用`;
            showToast(`✅ 全部 ${app.catalog.length} 部法規已離線快取完成`);
            if (btn) { btn.disabled = false; btn.textContent = '📥 全部快取'; }
            localStorage.setItem('sixlaws_cacheAllAt', new Date().toLocaleString('zh-TW'));
            refreshCacheStatus();
            setTimeout(() => bar && bar.classList.remove('show'), 4000);
          } else {
            desc.textContent = `正在快取法規... (${done} / ${total})`;
            if (btn) { btn.disabled = true; btn.textContent = `快取中 ${total ? Math.round((done / total) * 100) : 0}%`; }
          }
        }
      });
    }
  }

  async function checkServer() {
    const info = await Storage.checkLocalServer();
    if (!info) return;
    app.serverInfo = info;
    const box = $('localServerBox');
    box.style.display = 'block';
    const lanUrl = info.lanUrl || location.origin;
    $('localServerUrl').innerHTML = `iPad 同 Wi-Fi 連線網址：<strong style="user-select:all;">${Engine.escapeHTML(lanUrl)}</strong>`;
    if (info.qrSvg) {
      $('ipadQrWrap').innerHTML = `
        <div style="display:inline-block;padding:10px;background:#fff;border-radius:10px;border:1px solid var(--border);">
          ${info.qrSvg}
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">iPad 相機掃描此 QR Code 即可直接開啟</div>
      `;
    }
  }

  // =========================================================================
  // Sidebar: 56 Laws / TOC / Study Dashboard
  // =========================================================================
  function renderSidebar() {
    document.querySelectorAll('.sidebar-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.stab === app.sidebarTab)
    );
    elSidebarFilterWrap.style.display = app.sidebarTab === 'laws' ? 'block' : 'none';

    if (app.sidebarTab === 'laws') renderLawsList();
    else if (app.sidebarTab === 'toc') renderLawTOC();
    else if (app.sidebarTab === 'problems' && window.SixLawsLaborL1 && SixLawsLaborL1.renderProblemsSidebar) {
      SixLawsLaborL1.renderProblemsSidebar(elSidebarBody);
    }
    else if (app.sidebarTab === 'faq' && window.SixLawsLaborFaq && SixLawsLaborFaq.renderSidebar) {
      SixLawsLaborFaq.renderSidebar(elSidebarBody);
    }
    else if (app.sidebarTab === 'labor-exams' && window.SixLawsLaborExams && SixLawsLaborExams.renderSidebar) {
      SixLawsLaborExams.renderSidebar(elSidebarBody);
    }
    else if (IS_LABOR && app.sidebarTab === 'judicial') {
      app.indexView = app.judicialView;
      if (app.currentLaw) app.indexLawId = app.currentLaw.id;
      renderLawIndexSidebar();
    }
    else if (IS_LABOR && app.sidebarTab === 'admin') {
      renderLaborAdminSidebar();
    }
    else if (['book', 'shizi', 'xianfa', 'grand', 'exams'].includes(app.sidebarTab)) {
      app.indexView = app.sidebarTab;
      if (app.currentLaw) app.indexLawId = app.currentLaw.id;
      renderLawIndexSidebar();
    }
    else renderStudyDashboard();
  }

  // 側欄二級分組：命令依「最上層母法」歸類（分署組織準則 → 勞動力發展署組織法）
  const SUBGROUP_CATS = new Set(['勞動法規命令']);
  function groupByRootParent(list) {
    const rootOf = (law) => {
      let cur = law;
      for (let i = 0; i < 5 && cur.parent; i++) {
        const p = app.lawMap.get(cur.parent);
        if (!p) break;
        cur = p;
        if (!SUBGROUP_CATS.has(p.category)) break;
      }
      return cur === law ? '' : cur.id;
    };
    const groups = new Map();
    for (const law of list) {
      const r = rootOf(law);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push(law);
    }
    const order = new Map(app.catalog.map((l, i) => [l.id, i]));
    const rank = (id) => (id === '' ? 1e9 : order.get(id) + ((app.lawMap.get(id) || {}).category === '勞動法規' ? 0 : 1e6));
    return Array.from(groups.entries()).sort((a, b) => rank(a[0]) - rank(b[0]));
  }

  // ---- 六法分類樹（data/taxonomy.js，依三民六法全書編排，每層約 5～7 項） ----
  let TX = null;   // { tree, subs, path: Map(lawId -> [群組名...]), count: WeakMap(node -> 法規數) }
  function taxonomy() {
    if (TX !== null) return TX;
    const src = window.__TAXONOMY__;
    if (!src || !Array.isArray(src.tree) || !app.catalog.length) return null;
    const kids = new Map();
    for (const l of app.catalog) if (l.parent && app.lawMap.has(l.parent)) {
      if (!kids.has(l.parent)) kids.set(l.parent, []);
      kids.get(l.parent).push(l.id);
    }
    const path = new Map();
    const count = new WeakMap();
    // 先登記 @ 子法分組與一般子法的路徑，再算數量
    const place = (nodes, p) => {
      for (const n of nodes) {
        if (typeof n === 'string') { const a = p.slice(); path.set(n, a); placeKids(n, a); }
        else place(n.c, p.concat(n.n));
      }
    };
    const placeKids = (lid, p) => {
      const name = (app.lawMap.get(lid) || {}).name || lid;
      if (src.subs && src.subs[lid]) { place(src.subs[lid], p.concat(name)); return; }
      for (const k of kids.get(lid) || []) if (!path.has(k)) { path.set(k, p.concat(name)); placeKids(k, p.concat(name)); }
    };
    place(src.tree, []);
    const lawCount = (lid) => {
      let n = lid === 'civil' ? 0 : 1; // 完整民法已刪除，只算五編與施行法
      if (src.subs && src.subs[lid]) n += nodesCount(src.subs[lid]);
      else for (const k of kids.get(lid) || []) n += lawCount(k);
      return n;
    };
    // 民法各編/施行法已計入民法子法，分類清單計數不重複計（與顯示一致）
    const nodesCount = (nodes) => nodes.reduce((n, x) => n + (typeof x === 'string'
      ? (app.lawMap.has(x) && app.lawMap.get(x).parent !== 'civil' ? lawCount(x) : 0)
      : groupCount(x)), 0);
    const groupCount = (g) => { const c = nodesCount(g.c); count.set(g, c); return c; };
    nodesCount(src.tree);
    TX = { tree: src.tree, subs: src.subs || {}, kids, path, count, lawCount };
    return TX;
  }

  function navList(key) { try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a.filter((id) => id !== 'civil' && app.lawMap.has(id)) : []; } catch (_) { return []; } }
  function navListPush(key, id, max) {
    const a = navList(key).filter((x) => x !== id); a.unshift(id);
    try { localStorage.setItem(key, JSON.stringify(a.slice(0, max))); } catch (_) {}
  }
  function togglePinnedLaw(id) {
    const a = navList(PIN_KEY);
    const i = a.indexOf(id);
    if (i >= 0) a.splice(i, 1); else a.push(id);
    try { localStorage.setItem(PIN_KEY, JSON.stringify(a)); } catch (_) {}
  }
  function quickSectionsHTML() {
    const pinned = navList(PIN_KEY).filter((id) => !IS_LABOR || app.laborSet.has(id) || id === LABOR_EMPLOYMENT.id);
    const recent = navList(RECENT_KEY).filter((id) => !pinned.includes(id) && (!IS_LABOR || app.laborSet.has(id) || id === LABOR_EMPLOYMENT.id)).slice(0, 5);
    if (!pinned.length && !recent.length) return '';
    const sec = (key, name, ids) => {
      if (!ids.length) return '';
      const open = app.navOpen.has(key) ? app.navOpen.get(key) : true;
      return `<div class="tx-group tx-quick${open ? '' : ' closed'}"><button class="tx-head" style="--d:0" data-tx-toggle="${key}"><span class="cat-chevron">▼</span><span class="tx-name">${name}</span><span class="tx-count">${ids.length}</span></button><div class="tx-list">${ids.map((id) => lawNavButton(app.lawMap.get(id), 0)).join('')}</div></div>`;
    };
    return sec('q:pin', '📍 釘選', pinned) + sec('q:recent', '🕘 最近開啟', recent);
  }

  let _pinCache = null;
  function pinnedSet() { return _pinCache || (_pinCache = new Set(navList(PIN_KEY))); }
  // L11 勞動版法規狀態標籤：廢止／停用／未施行一致標示（左欄、最近開啟、命令清單共用）
  function laborLawStatus(law) {
    if (!law) return '';
    if (law.id === 'labor_contract') return '未施行';
    if (law.stale) return '停用';
    if (/^abol_/.test(law.id) || /已廢止|廢止法規/.test(law.note || '')) return '廢止';
    return '';
  }
  // 附表條號（工作規則審核要點表1–表14）不套「第N條」
  function artLabelText(aid, lawId) {
    const m = String(aid).match(/^表(\d+)$/);
    if (m) return `附表訂立事項${m[1]}`;
    // L13：行政規則以「點」為單位（工作規則審核要點第9點，不寫第9條）
    const meta = lawId && app.lawMap.get(lawId);
    if (IS_LABOR && meta && /(要點|須知|指導原則|注意事項|作業規定|處理原則)$/.test(meta.name)) return `第 ${aid} 點`;
    return `第 ${aid} 條`;
  }
  // L13 勞動版引用連結修正（呈現層，不改全站資料；大六法維持原 refs）：
  // 1) 子法第1條法規名稱裸連母法第1條 → 改連授權條文（整類 131 處）
  // 2) 細則「本法第X條」自連細則 → 改連母法；未建連結者補上
  // 3) 「前條」連到尚未施行增訂條 → 改連現行前條
  // 4) 連到已刪除條文（如細則第3條已刪除）→ 移除連結
  const CN_DIGIT = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 百: 100 };
  function cnToNum(s) {
    if (/^\d+$/.test(s)) return Number(s);
    let v = 0, cur = 0;
    for (const ch of s) {
      const n = CN_DIGIT[ch];
      if (n === 100) { cur = (cur || 1) * 100; v += cur; cur = 0; }
      else if (n === 10) { cur = (cur || 1) * 10; v += cur; cur = 0; }
      else cur = n;
    }
    return v + cur;
  }
  function laborParentId(lawId, lawObj) {
    const meta = app.lawMap.get(lawId);
    if (meta && meta.parent) return meta.parent;
    if (lawObj && lawObj.parent) return lawObj.parent;
    // 勞動事件法施行細則目錄未標 parent：由第1條裸連目標推母法
    const a1 = lawObj && lawObj._artMap && lawObj._artMap.get('1');
    const bare = a1 && (a1.r || []).find((r) => r[4] === 1 && r[2] !== lawId);
    return bare ? bare[2] : null;
  }
  function laborRefs(lawId, art, lawObj) {
    const refs = (art.r || []).map((r) => r.slice());
    if (!IS_LABOR) return refs;
    const c = art.c || '';
    const parentId = laborParentId(lawId, lawObj);
    const artMap = lawObj && lawObj._artMap;
    const out = [];
    for (const r of refs) {
      const txt = c.slice(r[0], r[1]);
      const after = c.slice(r[1], r[1] + 30);
      const before = c.slice(Math.max(0, r[0] - 18), r[0]);
      // L35 勞動事件法施行細則§2：第三條指細則已刪除§3（不連），第六/七條指母法
      if (lawId === 'labor_inc_rules' && art.id === '2') {
        if (txt === '第三條') continue;
        if (txt === '第六條' || txt === '第七條') r[2] = 'labor_inc';
      }
      // 4) 已刪除條文不連
      if (r[2] === lawId && artMap && artMap.get(r[3]) && artMap.get(r[3]).d) continue;
      // 1) 裸法規名稱 → 授權條
      if (r[4] === 1 && r[3] === '1') {
        const m = after.match(/^（以下簡稱本法）第([零一二三四五六七八九十百\d]+)條(?:之([零一二三四五六七八九十\d]+))?/)
          || after.match(/^第([零一二三四五六七八九十百\d]+)條(?:之([零一二三四五六七八九十\d]+))?[^。]{0,8}訂定/);
        if (m) r[3] = String(cnToNum(m[1])) + (m[2] ? '-' + cnToNum(m[2]) : '');
      }
      // 2) 細則本法自連 → 母法
      if (parentId && r[2] === lawId
        && (txt.startsWith('本法第') || /本法第[零一二三四五六七八九十百\d]+條[^。；]{0,12}[、，]$/.test(before))) {
        r[2] = parentId;
      }
      // 3) 前條指未施行增訂條 → 現行前條
      if (txt === '前條' && r[2] === lawId && artMap && lawObj._artList) {
        const tgt = artMap.get(r[3]);
        if (tgt && /尚未施行/.test((tgt.c || '').slice(0, 60))) {
          const list = lawObj._artList;
          let i = list.findIndex((a) => a.id === r[3]);
          while (i > 0 && (/尚未施行/.test((list[i - 1].c || '').slice(0, 60)) || list[i - 1].d)) i--;
          if (i > 0) r[3] = list[i - 1].id;
        }
      }
      out.push(r);
    }
    // 2b) 細則「本法第X條」未建連結者補上（勞動事件法施行細則第16條兩處）
    if (parentId && parentId !== lawId) {
      const re = /本法第([零一二三四五六七八九十百\d]+)條(?:之([零一二三四五六七八九十\d]+))?/g;
      let m;
      while ((m = re.exec(c))) {
        if (out.some((r) => r[0] <= m.index && m.index < r[1])) continue;
        out.push([m.index, m.index + m[0].length, parentId,
          String(cnToNum(m[1])) + (m[2] ? '-' + cnToNum(m[2]) : '')]);
      }
      out.sort((a, b) => a[0] - b[0]);
    }
    return out;
  }
  // 🔗 數字與清單一致：主動引用去重後計數（同條引兩次只算一筆，與清單同口徑）
  function laborLinkCount(lawId, art, lawObj, customCount) {
    const out = new Set(laborRefs(lawId, art, lawObj).map((r) => `${r[2]}:${r[3]}`));
    const back = new Set(art.b || []);
    return out.size + back.size + (customCount || 0);
  }
  function laborLawStatusTag(law) {
    const s = laborLawStatus(law);
    if (!s || (!IS_LABOR && s !== '停用')) return '';
    return `<span class="stale-tag" title="${s === '停用' ? '111.05.01 起不再適用' : s}">${s}</span>`;
  }
  function lawNavButton(law, depth, extra) {
    const active = app.currentLaw && app.currentLaw.id === law.id ? ' active' : '';
    const sc = Storage.getLawStudyCount(law.id);
    const badge = sc > 0 ? `<span class="study-dot" title="已畫線/註解/書籤條數">${sc}</span>` : '';
    return `
      <button class="law-nav-item tx-law${active}" style="--d:${depth}" data-open-law="${law.id}">
        <span class="law-nav-name" title="${Engine.escapeHTML(law.name)}">${Engine.escapeHTML(law.name)}${lawDateTag(law)}</span>
        <span class="law-nav-meta">${laborLawStatusTag(law)}${IS_LABOR && /(要點|須知|指導原則|注意事項|作業規定|處理原則)$/.test(law.name) ? '<span class="labor-l2-tag">行政規則</span>' : ''}${badge}${extra || ''}<span class="tx-pin${pinnedSet().has(law.id) ? ' on' : ''}" role="button" data-tx-pin="${law.id}" title="${pinnedSet().has(law.id) ? '取消釘選' : '釘選到側欄最上方'}">📍</span><span>${law.activeCount}${IS_LABOR && /(要點|須知|指導原則|注意事項|作業規定|處理原則)$/.test(law.name) ? '點' : '條'}</span></span>
      </button>`;
  }

  function renderTaxonomyTree(tx) {
    const cur = app.currentLaw && app.currentLaw.id;
    const curPath = cur && tx.path.get(cur) ? tx.path.get(cur) : [];
    const parts = [];
    const isOpen = (key, depth, onPath) => {
      if (app.navOpen.has(key)) return app.navOpen.get(key);
      return depth === 0 || onPath;
    };
    const emitNodes = (nodes, depth, prefix) => {
      for (const n of nodes) {
        if (typeof n === 'string') emitLaw(n, depth, prefix);
        else emitGroup(n, depth, prefix);
      }
    };
    const emitGroup = (g, depth, prefix) => {
      const p = prefix.concat(g.n);
      const key = 'g:' + p.join('/');
      const onPath = p.every((x, i) => curPath[i] === x);
      const open = isOpen(key, depth, onPath);
      parts.push(`<div class="tx-group${open ? '' : ' closed'}${depth === 0 ? ' tx-top' : ''}">
        <button class="tx-head" style="--d:${depth}" data-tx-toggle="${Engine.escapeHTML(key)}">
          <span class="cat-chevron">▼</span><span class="tx-name">${Engine.escapeHTML(g.n)}</span><span class="tx-count">${tx.count.get(g) || ''}</span>
        </button><div class="tx-list">`);
      emitNodes(g.c, depth + 1, p);
      parts.push('</div></div>');
    };
    const emitLaw = (lid, depth, prefix, viaKids) => {
      const law = app.lawMap.get(lid);
      if (!law) return;
      // 子法只在母法展開區出現，分類清單不重複列（民法各編/施行法、強制執行要點、行執細則）
      if (!viaKids && ['civil', 'comp_exec', 'admin_exec'].includes(law.parent)) return;
      // 完整民法刪除：只列五編與施行法
      if (lid === 'civil') {
        for (const k of tx.kids.get('civil') || []) emitLaw(k, depth, prefix, true);
        return;
      }
      const sub = tx.subs[lid];
      const kids = sub ? null : (tx.kids.get(lid) || []).filter((k) => app.lawMap.has(k));
      if (!sub && !kids.length) { parts.push(lawNavButton(law, depth)); return; }
      const p = prefix.concat(law.name);
      const key = 'l:' + lid;
      const onPath = cur === lid || p.every((x, i) => curPath[i] === x);
      const open = isOpen(key, 99, onPath && cur !== lid) || (cur === lid && !app.navOpen.has(key));
      const n = tx.lawCount(lid) - 1;
      parts.push(`<div class="tx-group tx-parent${open ? '' : ' closed'}">
        <div class="tx-lawrow">${lawNavButton(law, depth)}<button class="tx-kids" data-tx-toggle="${key}" title="${open ? '收合' : '展開'}子法（${n} 部）"><span class="cat-chevron">▼</span>${n}</button></div>
        <div class="tx-list">`);
      if (sub) emitNodes(sub, depth + 1, p);
      else for (const k of kids) emitLaw(k, depth + 1, p, true);
      parts.push('</div></div>');
    };
    emitNodes(tx.tree, 0, []);
    return parts.join('');
  }

  // ---- 墨水屏簡化版：只列國家考試命題涉及的法律＋六法核心法典 ----
  const INTERP_LAWS = new Set((window.SixLawsShared || {}).INTERP_LAWS || []);
  const EINK_CORE = (window.SixLawsShared || {}).EINK_CORE || []; // 共用定義見 js/core-laws.js，小六法同讀一份
  function isEink() { return (Storage.getSettings().theme || 'paper') === 'eink'; }
  async function ensureEinkLaws() {
    if (app.einkSet && app.einkSet.size) return app.einkSet;
    let refs = {};
    try { refs = (Exams && Exams.loadRefs) ? await Exams.loadRefs() : {}; } catch (e) { refs = {}; }
    const cnt = new Map();
    Object.entries(refs || {}).forEach(([k, v]) => {
      const lid = k.split(':')[0];
      cnt.set(lid, (cnt.get(lid) || 0) + (Array.isArray(v) ? v.length : 1));
    });
    EINK_CORE.forEach((id) => { if (!cnt.has(id)) cnt.set(id, 0); });
    app.einkCount = cnt;
    const set = new Set(Array.from(cnt.keys()).filter((id) => app.lawMap.has(id)));
    app.einkSet = set.size ? set : null;
    return set;
  }
  function renderEinkLawsList() {
    if (!app.einkSet) {
      elSidebarBody.innerHTML = '<div class="empty-hint">載入國考法規清單…</div>';
      if (app.lawMap.size) ensureEinkLaws().then((st) => { if (st.size && app.sidebarTab === 'laws') renderSidebar(); });
      return;
    }
    renderLawsListByCategory(app.einkSet);
    const n = app.einkSet.size;
    elSidebarBody.insertAdjacentHTML('afterbegin', `<div class="eink-scope">墨水屏簡化版：只列國家考試涉及的 ${n} 部法律（共收錄 ${app.catalog.length} 部）。<br><button class="btn-secondary" id="btnEinkShowAll">顯示全部法規</button></div>`);
    const b = $('btnEinkShowAll');
    if (b) b.onclick = () => { app.einkShowAll = true; renderSidebar(); };
  }

  function renderLawsList() {
    const tx = taxonomy();
    const q0 = (elSidebarLawFilter.value || '').trim().toLowerCase();
    if (IS_LABOR) {
      _pinCache = null;
      renderLaborTaxonomy(q0);
      if (!q0) elSidebarBody.insertAdjacentHTML('afterbegin',
        quickSectionsHTML());
      return;
    }
    if (isEink() && !app.einkShowAll) { _pinCache = null; renderEinkLawsList(); return; }
    _pinCache = null;
    if (tx && !q0) { elSidebarBody.innerHTML = quickSectionsHTML() + renderTaxonomyTree(tx) + '<a class="tx-fanli" href="docs/fanli.html">📖 凡例・分類總覽</a>' + `<div class="tx-cutoff">${Engine.escapeHTML((document.querySelector('meta[name="app-build"]') || {}).content || '')}・法規收錄至民國 ${Engine.escapeHTML(dataCutoff())}<br>括號內為各法最後修正／公布日期</div>`; return; }
    if (tx && q0) {
      const hits = app.catalog.filter((law) => `${law.name} ${(law.shorts || []).join(' ')} ${law.note || ''} ${law.category}`.toLowerCase().includes(q0));
      elSidebarBody.innerHTML = hits.length
        ? `<div class="tx-search-head">找到 ${hits.length} 部</div>` + hits.map((law) => {
            const p = tx.path.get(law.id) || [];
            return `<div class="tx-hit">${lawNavButton(law, 0)}<div class="tx-crumb">${Engine.escapeHTML(p.join(' › '))}</div></div>`;
          }).join('')
        : '<div class="empty-hint">找不到符合的法規名稱</div>';
      return;
    }
    renderLawsListByCategory();
  }

  // L7：勞動版七分類樹（定義見 js/labor-laws.js TAXONOMY）；子法跟母法，歸位不明進「其他」
  function renderLaborTaxonomy(q) {
    const Sel = window.SixLawsLabor;
    const laws = app.catalog.filter((l) => app.laborSet.has(l.id) || l.id === LABOR_EMPLOYMENT.id);
    const match = (law, catName) => !q ||
      `${law.name} ${(law.shorts || []).join(' ')} ${law.note || ''} ${catName}`.toLowerCase().includes(q);
    const byCat = Sel.TAXONOMY.map(() => new Map()); // cat -> rootId -> [law]
    for (const law of laws) {
      const { cat, root } = Sel.classify(law, (id) => app.lawMap.get(id));
      if (!match(law, Sel.TAXONOMY[cat].name)) continue;
      if (!byCat[cat].has(root)) byCat[cat].set(root, []);
      byCat[cat].get(root).push(law);
    }
    const navItem = (law, sub) => {
      const active = (app.currentVirtualId || (app.currentLaw && app.currentLaw.id)) === law.id ? ' active' : '';
      const sc = Storage.getLawStudyCount(law.id === LABOR_EMPLOYMENT.id ? 'civil' : law.id);
      const badge = sc > 0 ? `<span class="study-dot" title="已畫線/註解/書籤條數">${sc}</span>` : '';
      return `<button class="law-nav-item${sub ? ' sub' : ' labor-main'}${active}" data-open-law="${law.id}">
        <span class="law-nav-name" title="${Engine.escapeHTML(law.name)}">${Engine.escapeHTML(law.name)}${lawDateTag(law)}</span>
        <span class="law-nav-meta">${laborLawStatusTag(law)}${badge}<span>${law.activeCount}條</span></span>
      </button>`;
    };
    const parts = [];
    Sel.TAXONOMY.forEach((c, ci) => {
      const groups = byCat[ci];
      const total = [...groups.values()].reduce((n, a) => n + a.length, 0);
      if (!total) return;
      const catKey = 'labor:' + c.name;
      const isClosed = !q && app.closedCats.has(catKey);
      parts.push(`<div class="cat-group labor-cat${isClosed ? ' closed' : ''}" data-cat="${Engine.escapeHTML(catKey)}">`);
      parts.push(`<button class="cat-header" data-toggle-cat="${Engine.escapeHTML(catKey)}">
          <span>${Engine.escapeHTML(c.name)} (${total})</span><span class="cat-chevron">▼</span></button>`);
      parts.push('<div class="cat-list">');
      // 主法依 TAXONOMY 順序；不在勞動清單的母法不作分組標題，子法直接列出（2026-12-25 Arny 定案）
      const roots = c.mains.filter((id) => groups.has(id))
        .concat([...groups.keys()].filter((id) => !c.mains.includes(id)));
      for (const root of roots) {
        const arr = groups.get(root);
        const main = arr.find((l) => l.id === root);
        const subs = arr.filter((l) => l.id !== root);
        if (main) parts.push(navItem(main, false));
        for (const law of subs) parts.push(navItem(law, true));
        if (!main && ci !== Sel.TAXONOMY.length - 1) for (const law of arr) if (!subs.includes(law)) parts.push(navItem(law, true));
      }
      parts.push('</div></div>');
    });
    elSidebarBody.innerHTML = parts.length ? parts.join('')
      : '<div class="empty-hint">找不到符合的法規名稱</div>';
  }

  function renderLawsListByCategory(only) {
    const q = (elSidebarLawFilter.value || '').trim().toLowerCase();
    const grouped = new Map();
    CATEGORY_ORDER.forEach((c) => grouped.set(c, []));

    for (const law of app.catalog) {
      if (only && !only.has(law.id)) continue;
      if (q) {
        const hay = `${law.name} ${(law.shorts || []).join(' ')} ${law.note || ''} ${law.category}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (!grouped.has(law.category)) grouped.set(law.category, []);
      grouped.get(law.category).push(law);
    }

    const parts = [];
    for (const [cat, list] of grouped.entries()) {
      if (list.length === 0) continue;
      const isClosed = !q && app.closedCats.has(cat);
      parts.push(`<div class="cat-group${isClosed ? ' closed' : ''}" data-cat="${Engine.escapeHTML(cat)}">`);
      parts.push(`
        <button class="cat-header" data-toggle-cat="${Engine.escapeHTML(cat)}">
          <span>${Engine.escapeHTML(cat)} (${list.length})</span>
          <span class="cat-chevron">▼</span>
        </button>
      `);
      parts.push('<div class="cat-list">');
      const navItem = (law, sub) => {
        const active = app.currentLaw && app.currentLaw.id === law.id ? ' active' : '';
        const sc = Storage.getLawStudyCount(law.id);
        const badge = sc > 0 ? `<span class="study-dot" title="已畫線/註解/書籤條數">${sc}</span>` : '';
        return `
          <button class="law-nav-item${sub ? ' sub' : ''}${active}" data-open-law="${law.id}">
            <span class="law-nav-name" title="${Engine.escapeHTML(law.name)}">${Engine.escapeHTML(law.name)}${lawDateTag(law)}</span>
            <span class="law-nav-meta">${laborLawStatusTag(law)}${badge}<span>${law.activeCount}條</span></span>
          </button>
        `;
      };
      if (SUBGROUP_CATS.has(cat)) {
        for (const [root, arr] of groupByRootParent(list)) {
          const pm = root && app.lawMap.get(root);
          const open = Boolean(q) || app.openSubs.has(root) || (root && app.currentLaw && app.currentLaw.id === root) || arr.some((l) => app.currentLaw && app.currentLaw.id === l.id);
          parts.push(`<div class="sub-group${open ? '' : ' closed'}">
            <button class="sub-header" data-toggle-sub="${Engine.escapeHTML(root)}">
              <span class="cat-chevron">▼</span><span class="sub-name">${Engine.escapeHTML(pm ? pm.name : '其他（母法未收錄）')}</span><span class="sub-count">${arr.length}</span>
            </button><div class="sub-list">`);
          for (const law of arr) parts.push(navItem(law, true));
          parts.push('</div></div>');
        }
      } else {
        for (const law of list) parts.push(navItem(law, false));
      }
      parts.push('</div></div>');
    }

    elSidebarBody.innerHTML = parts.length
      ? parts.join('')
      : '<div class="empty-hint">找不到符合的法規名稱</div>';
  }

  // L12：勞動版目錄標示各章節起迄條號（共享目錄程式，僅勞動版呈現）
  function laborTocArticleLabel(it) {
    const m = String(it && it.id || '').match(/^(\d+)(?:-(\d+))?$/);
    const base = m ? `第${m[1]}條${m[2] ? `之${m[2]}` : ''}`
      : String(it && it.no || '').replace(/\s+/g, '').replace(/、$/, '');
    return base ? base + (it.d ? '（刪除）' : '') : '';
  }
  function laborTocRangeLabel(articles) {
    if (!articles.length) return '';
    const first = articles[0];
    const last = articles[articles.length - 1];
    const firstLabel = laborTocArticleLabel(first);
    const lastLabel = laborTocArticleLabel(last);
    if (!firstLabel || !lastLabel) return '';
    if (articles.length === 1 || firstLabel === lastLabel) return `（${firstLabel}）`;
    const fm = String(first.id || '').match(/^(\d+)$/);
    const lm = String(last.id || '').match(/^(\d+)$/);
    if (fm && lm && !first.d && !last.d) return `（第${fm[1]}–${lm[1]}條）`;
    return `（${firstLabel}–${lastLabel}）`;
  }
  function laborTocChapterRange(chapters, chapterIndex) {
    const chapter = chapters[chapterIndex];
    const items = app.currentLaw.items || [];
    let endIdx = items.length;
    for (let i = chapterIndex + 1; i < chapters.length; i++) {
      if (chapters[i].indent <= chapter.indent) { endIdx = chapters[i].idx; break; }
    }
    return laborTocRangeLabel(items.slice(chapter.idx + 1, endIdx).filter((it) => it.t === 'A'));
  }

  function renderLawTOC() {
    if (!app.currentLaw) {
      elSidebarBody.innerHTML = '<div class="empty-hint">請先選擇一部法規</div>';
      return;
    }
    let chapters = app.currentLaw.chapters || [];
    if (IS_LABOR && chapters.length) {
      // 性平法增訂尚未施行條文後，預存 chapters.idx 落後實際 items；勞動版以章節標題實際位置為準
      const actualIdx = (app.currentLaw.items || [])
        .map((it, i) => it.t === 'C' ? i : -1).filter((i) => i >= 0);
      if (actualIdx.length === chapters.length) {
        chapters = chapters.map((c, i) => ({ ...c, idx: actualIdx[i] }));
      }
    }
    if (chapters.length === 0) {
      const tocStatus = IS_LABOR ? laborLawStatus(app.currentLaw) : '';
      const tocRange = IS_LABOR
        ? laborTocRangeLabel((app.currentLaw.items || []).filter((it) => it.t === 'A'))
        : '';
      elSidebarBody.innerHTML = `<div class="empty-hint">《${Engine.escapeHTML(app.currentLaw.name)}》無分編章節，共有 ${app.currentLaw.activeCount} 條${tocStatus ? `（${tocStatus}）` : '有效條文'}${tocRange}。</div>` + lawExamTocHTML();
      return;
    }
    // Determine relative indent levels
    const uniqueIndents = Array.from(new Set(chapters.map((c) => c.indent))).sort((a, b) => a - b);
    let curIdx = -1;
    if (app.currentArtId) {
      const ai = (app.currentLaw.items || []).findIndex((it) => it.t === 'A' && it.id === app.currentArtId);
      chapters.forEach((c, i) => { if (ai >= 0 && c.idx <= ai) curIdx = i; });
    }
    const items = app.currentLaw.items || [];
    const fmtArt = (id) => { const p = String(id).split('-'); return p.length > 1 ? `第${p[0]}條之${p[1]}` : `第${p[0]}條`; };
    const rangeOf = (c, i) => {
      let end = items.length;
      for (let j = i + 1; j < chapters.length; j++) { if (chapters[j].indent <= c.indent) { end = chapters[j].idx; break; } }
      let first = null, last = null;
      for (let k = c.idx; k < end && k < items.length; k++) { if (items[k].t === 'A') { if (!first) first = items[k].id; last = items[k].id; } }
      if (!first) return '';
      if (first === last) return fmtArt(first);
      const plain = (id) => !String(id).includes('-');
      return plain(first) && plain(last) ? `第${first}–${last}條` : `${fmtArt(first)}–${fmtArt(last)}`;
    };
    const parts = chapters.map((c, i) => {
      const lvl = Math.min(3, Math.max(0, uniqueIndents.indexOf(c.indent)));
      const rg = IS_LABOR ? laborTocChapterRange(chapters, i) : rangeOf(c, i);
      return `<button class="toc-item lvl-${lvl}${i === curIdx ? ' toc-current' : ''}" data-jump-idx="${c.idx}">${Engine.escapeHTML(c.text)}${rg ? `<span class="toc-range">${Engine.escapeHTML(rg)}</span>` : ''}</button>`;
    });
    elSidebarBody.innerHTML = parts.join('') + lawExamTocHTML();
  }
  function lawExamTocHTML() {
    if (IS_LABOR) return '';
    const n = app.currentLaw && window.SixLawsExams ? SixLawsExams.lawCount(app.currentLaw.id) : 0;
    return n ? `<button class="toc-item lvl-0 toc-exam" data-law-exam-open="1">📝 考古題（${n} 題）</button>` : '';
  }

  // ---- 各法條文最後的「考古題」分頁 ----
  async function appendLawExamTab(law) {
    if (IS_LABOR) return;
    if (!window.SixLawsExams || elReadingContainer.querySelector('.law-exam-tab')) return;
    const sec = document.createElement('section');
    sec.className = 'law-exam-tab';
    sec.id = 'lawExamTab';
    elReadingContainer.appendChild(sec);
    await SixLawsExams.loadBylaw();
    if (!app.currentLaw || app.currentLaw.id !== law.id) return;
    const n = SixLawsExams.lawCount(law.id);
    if (!n) { sec.remove(); return; }
    app.lawExam = { law: law.id, open: false, kind: 0, shown: 0 };
    sec.innerHTML = `<div class="law-exam-tabbar"><span class="law-exam-tab-off">條文</span><button class="law-exam-tab-on" data-law-exam-toggle>📝 考古題<span class="law-exam-n">${n}</span></button></div>
      <div class="law-exam-body" hidden></div>`;
    if (app.sidebarTab === 'toc') renderSidebar();
  }
  async function renderLawExamBody(more) {
    const st = app.lawExam; const sec = $('lawExamTab');
    if (!st || !sec) return;
    const body = sec.querySelector('.law-exam-body');
    const all = SixLawsExams.lawList(st.law);
    await SixLawsExams.loadIndex();
    const list = all.filter(([pid]) => !st.kind || (SixLawsExams.meta(pid) || {}).test === st.kind);
    const cnt = (k) => all.filter(([pid]) => (SixLawsExams.meta(pid) || {}).test === k).length;
    if (!more) {
      st.shown = 0;
      const seg = (k, l, c) => `<button class="filter-chip${st.kind === k ? ' active' : ''}" data-law-exam-kind="${k}">${l}（${c}）</button>`;
      const lawName = Engine.escapeHTML(app.currentLaw.name);
      body.innerHTML = `<div class="law-exam-head">
          <div class="exam-title">📝 ${lawName}・歷屆考題</div>
          <div class="exam-sub">民國 102～115 年律師、111～115 年司法特考與高考二、三級考試中涉及本法之設例題目，由新到舊。每題下方列出解題需要的法條，點選即可展開條文。<br>
            <span class="need-legend need-e">題目引用</span>題目或參考法條明文引用　<span class="need-legend need-c">校訂</span>編者逐題校訂　<span class="need-legend need-i">推定</span>依題目用語比對條文推定，僅供參考</div>
          <div class="filter-chips">${seg(0, '全部', all.length)}${seg(1, '一試選擇題', cnt(1))}${seg(2, '二試申論題', cnt(2))}</div>
        </div><div class="law-exam-list"></div><div class="law-exam-more"></div>`;
    }
    const box = body.querySelector('.law-exam-list');
    const PAGE = 20;
    const slice = list.slice(st.shown, st.shown + PAGE);
    const html = [];
    for (const [pid, n] of slice) {
      const paper = await SixLawsExams.loadPaper(pid);
      const q = paper && paper.qs.find((x) => x.n === n);
      if (!q) continue;
      html.push(SixLawsExams.questionHTML(paper, q, examOpts({ mark: Storage.getExamMark(SixLawsExams.qid(pid, n)), showSource: true, need: st.law })));
    }
    box.insertAdjacentHTML('beforeend', html.join(''));
    st.shown += slice.length;
    body.querySelector('.law-exam-more').innerHTML = st.shown < list.length
      ? `<button class="btn-secondary" data-law-exam-more>再載入 ${Math.min(PAGE, list.length - st.shown)} 題（已顯示 ${st.shown} / ${list.length}）</button>` : '';
  }
  async function openLawExamTab() {
    const law = app.currentLaw; if (!law) return;
    if (isFilterActive()) { app.articleFilter = 'all'; app.inLawQuery = ''; if ($('inLawFilterInput')) $('inLawFilterInput').value = ''; rebuildFilteredItemsAndRender(); }
    appendLawItems((app.filteredItems || law.items).length);
    await appendLawExamTab(law);
    const sec = $('lawExamTab'); if (!sec || !app.lawExam) return;
    if (!app.lawExam.open) await toggleLawExamTab();
    sec.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  async function toggleLawExamTab() {
    const sec = $('lawExamTab'); if (!sec || !app.lawExam) return;
    app.lawExam.open = !app.lawExam.open;
    const body = sec.querySelector('.law-exam-body');
    body.hidden = !app.lawExam.open;
    sec.classList.toggle('open', app.lawExam.open);
    if (app.lawExam.open && !body.innerHTML.trim()) await renderLawExamBody(false);
  }

  function renderStudyDashboard() {
    const filterBtns = [
      ['all', '全部'],
      ['bookmarks', '★ 書籤'],
      ['notes', '📝 註解'],
      ['stickies', '📌 便利貼'],
      ['attachments', '🎨 手繪／心智圖'],
      ['issues', '💡 問題意識'],
      ['links', '🔗 自訂連結'],
      ...Palette.COLORS.map((c) => [c.id, `<span class="color-dot mini c-${c.id}"></span>${Engine.escapeHTML(Palette.label(c.id))}`])
    ];

    const st = Storage.state;
    const keys = new Set();
    const f = app.studyFilter;

    if (f === 'all' || f === 'bookmarks') {
      for (const k of Object.keys(st.bookmarks)) keys.add(k);
    }
    if (f === 'all' || f === 'notes') {
      for (const k of Object.keys(st.notes)) keys.add(k);
    }
    if (f === 'all' || f === 'links') {
      for (const l of st.customLinks) { keys.add(l.from); keys.add(l.to); }
    }
    for (const b of ['stickies', 'attachments', 'userIssues']) {
      if (f === 'all' || f === b || (b === 'userIssues' && f === 'issues')) {
        for (const k of Object.keys(st[b])) keys.add(k);
      }
    }
    if (f === 'all' || COLOR_META[f]) {
      for (const [k, list] of Object.entries(st.highlights)) {
        if (f === 'all' || list.some((h) => h.color === f)) keys.add(k);
      }
    }

    for (const k of Object.keys(noHlMap())) keys.add(k);
    // 筆記只顯示目前這部法的紀錄
    const curLawId = app.currentLaw && app.currentLaw.id;
    if (curLawId) {
      for (const k of [...keys]) if (!k.startsWith(curLawId + ':')) keys.delete(k);
    }
    let html = curLawId ? `<div class="index-head"><div class="index-title">${Engine.escapeHTML(app.currentLaw.name)}｜筆記</div><div class="index-sub">左欄：本法全體 ${keys.size} 則・右欄：目前條文</div></div>` : '';
    html += '<div class="study-filters">';
    for (const [id, lbl] of filterBtns) {
      html += `<button class="filter-chip${app.studyFilter === id ? ' active' : ''}" data-study-filter="${id}">${lbl}</button>`;
    }
    html += '</div>';

    if (keys.size === 0) {
      html += `<div class="empty-hint">本法尚無符合條件的學習紀錄。<br>選取條文文字即可畫重點，或點條文右上角 📝 加註解、★ 加書籤！</div>`;
      elSidebarBody.innerHTML = html;
      return;
    }

    const cards = Array.from(keys).map((key) => {
      const [lid, aid] = key.split(':');
      const law = app.lawMap.get(lid);
      const lawName = law ? law.name : lid;
      const ti = getDisplayTitle(lid, aid);
      const hls = Storage.getHighlights(key).filter((h) => !COLOR_META[f] || h.color === f);
      const note = Storage.getNote(key);
      const star = Storage.isBookmarked(key) ? ' ★' : '';
      const clinks = Storage.getCustomLinksFor(key);

      const sts = Storage.listFor('stickies', key);
      const ats = Storage.listFor('attachments', key);
      const uis = Storage.listFor('userIssues', key);
      let preview = '';
      if (f === 'stickies' && sts.length) preview = `📌 ${sts[0].text || ''}`;
      else if (f === 'attachments' && ats.length) preview = ats.map((a) => `${ATT_ICON[a.type] || '📎'} ${a.title || ''}`).join('　');
      else if (f === 'issues' && uis.length) preview = `💡 ${uis[0].text}`;
      else if (note && note.content) preview = `📝 ${note.content}`;
      else if (hls.length) preview = `🖍 「${hls[0].text}」${hls[0].note ? ' — ' + hls[0].note : ''}`;
      else if (clinks.length) preview = `🔗 已連結 ${clinks.length} 條相關法條`;
      else if (sts.length) preview = `📌 ${sts[0].text || ''}`;
      else if (ats.length) preview = ats.map((a) => `${ATT_ICON[a.type] || '📎'} ${a.title || ''}`).join('　');
      else if (uis.length) preview = `💡 ${uis[0].text}`;

      return `
        <button class="study-card" data-jump-key="${key}">
          <div class="study-card-head">
            <span>${Engine.escapeHTML(lawName)} 第 ${Engine.escapeHTML(aid)} 條${star}</span>
            <span style="font-size:11px;color:var(--text-muted);">${hls.length ? `🖍${hls.length}` : ''}${sts.length ? ` 📌${sts.length}` : ''}${ats.length ? ` 🎨${ats.length}` : ''}</span>
          </div>
          ${ti ? `<div class="study-card-title">【${Engine.escapeHTML(ti)}】</div>` : ''}
          ${preview ? `<div class="study-card-text">${Engine.escapeHTML(preview)}</div>` : ''}
        </button>
      `;
    });

    elSidebarBody.innerHTML = html + cards.join('');
  }

  // =========================================================================
  // Main Reading Pane: Load & Progressive Render
  // =========================================================================
  const CHUNK_SIZE = 60;
  // L16：窄寬手機首批與續載只渲染 24 條（卡片含晶片／畫線／名詞標註，60 條一次建置會卡住切換與捲動）
  const chunkSize = () => (window.innerWidth <= 600 ? 24 : CHUNK_SIZE);

  // 勞基法子法：顯示母法依據條文與其立法院修正理由（data/interp/basis.json）
  async function renderBasisBox(law) {
    let box = $('currentLawBasis');
    if (!box) {
      box = document.createElement('div');
      box.id = 'currentLawBasis';
      box.className = 'law-basis';
      box.addEventListener('click', (e) => {
        const t = e.target.closest('[data-basis-toggle]');
        if (t) { // L20：沿革展開／收合
          const hist = box.querySelector('.basis-hist');
          if (hist) {
            hist.hidden = !hist.hidden;
            t.setAttribute('aria-expanded', String(!hist.hidden));
            t.textContent = t.textContent.replace(hist.hidden ? '收合沿革' : '展開沿革', hist.hidden ? '展開沿革' : '收合沿革').replace(/[▸▾]$/, hist.hidden ? '▸' : '▾');
          }
          return;
        }
        const b = e.target.closest('[data-open-basis]');
        if (b) openLaw(b.dataset.openBasis, b.dataset.art);
      });
      const anchor = $('currentLawParent') || $('currentLawNote');
      if (anchor) anchor.insertAdjacentElement('afterend', box);
    }
    const meta = app.lawMap.get(law.id) || {};
    if ((!law.parent && !meta.regs && !meta.cmp) || !window.SixLawsInterp) { box.style.display = 'none'; box.innerHTML = ''; return; }
    if (law.parent) await SixLawsInterp.load('basis');
    if (meta.regs) await SixLawsInterp.loadRegs(law.id);
    if (meta.cmp) await SixLawsInterp.load('compare');
    if (!app.currentLaw || app.currentLaw.id !== law.id) return;
    const html = (meta.cmp ? SixLawsInterp.compareHTML(law.id) : '') + (law.parent ? SixLawsInterp.basisHTML(law.id) : '') + (meta.regs ? SixLawsInterp.childrenHTML(law.id) : '');
    box.dataset.phlLaw = law.id; // L17：子法說明盒畫線／筆記定位 law:<id>，總覽可跳回本法
    box.innerHTML = html;
    box.style.display = html ? '' : 'none';
  }

  // URL hash routing: #lawId or #lawId:artId, so a specific article can be
  // bookmarked/shared and the browser back button returns to it.
  function parseLocationHash() {
    const hash = location.hash.replace(/^#/, '');
    if (!hash) return null;
    let [lid, aid] = hash.split(':');
    if (lid === 'foreign_work_std_8_11') lid = 'migrant_quals'; // 已合併至原收錄（同法規改名）
    try {
      return { lid: decodeURIComponent(lid), aid: aid ? decodeURIComponent(aid) : null };
    } catch (_) {
      return { lid, aid: aid || null };
    }
  }

  function syncLocationHash(lawId, artId, mode) {
    const hash = `#${lawId}${artId ? ':' + artId : ''}`;
    if (location.hash === hash) return;
    // 帶 pathname：勞動六法有 <base href="../">，只給 hash 會被解析到根目錄
    const url = location.pathname + hash;
    if (mode === 'push') history.pushState(null, '', url);
    else if (mode === 'replace') history.replaceState(null, '', url);
  }

  async function openLaw(lawId, targetArtId = null, targetIdx = null, opts = {}) {
    try {
      app._prevVirtualId = app.currentVirtualId || null;
      if (lawId === 'civil') {
        const n = parseInt(targetArtId, 10) || 1;
        const pt = CIVIL_PARTS.find((x) => n >= x.from && n <= x.to) || CIVIL_PARTS[0];
        return openLaw(pt.id, targetArtId, targetIdx, opts);
      }
      const part = CIVIL_PARTS.find((pt) => pt.id === lawId)
        || (IS_LABOR && lawId === LABOR_EMPLOYMENT.id ? LABOR_EMPLOYMENT : null);
      const baseId = part ? 'civil' : lawId;
      let law = await Engine.loadLaw(baseId);
      if (part) {
        const inRange = (it) => it.t !== 'A' || (parseInt(it.id, 10) >= part.from && parseInt(it.id, 10) <= part.to);
        let started = false; const items = [];
        for (const it of law.items) {
          if (it.t === 'A' && parseInt(it.id, 10) >= part.from) started = true;
          if (started && inRange(it)) items.push(it);
          if (it.t === 'A' && parseInt(it.id, 10) > part.to) break;
        }
        // 去掉尾端章節標題
        while (items.length && items[items.length - 1].t === 'C') items.pop();
        const chapters = [];
        items.forEach((it, i) => { if (it.t === 'C') chapters.push({ idx: i, indent: it.i || 0, text: it.x }); });
        law = { ...law, name: part.id === LABOR_EMPLOYMENT.id ? '民法僱傭（債編第八節）' : part.name,
          note: `民法第${part.from}–${part.to}條${part.id === LABOR_EMPLOYMENT.id ? '節錄' : ''}（共用民法判解與筆記）`,
          items, chapters, activeCount: items.filter((it) => it.t === 'A').length,
          _artMap: new Map(items.filter((it) => it.t === 'A').map((it) => [it.id, it])) };
      }
      app.currentVirtualId = part ? lawId : null;
      navListPush(RECENT_KEY, lawId, 6);
      if ((baseId === 'civil' || baseId === 'labor_std' || baseId === 'labor_union' || baseId === 'coll_agree' || baseId === 'labor_disp' || baseId === 'labor_inc' || baseId === 'gender_work') && window.SixLawsForeign) await SixLawsForeign.loadMap(baseId);
      if (window.SixLawsBook) await SixLawsBook.loadLaw(baseId);
      if (window.SixLawsExams) SixLawsExams.loadBylaw().catch(() => {});
      if (window.SixLawsInterp) {
        if (INTERP_LAWS.has(lawId)) await SixLawsInterp.load(lawId);
        if ((app.lawMap.get(lawId) || {}).regs) await SixLawsInterp.loadRegs(lawId);
      }
      const isSameLaw = app.currentLaw && (app._prevVirtualId || app.currentLaw.id) === lawId;
      const hadCurrentLaw = !!app.currentLaw;
      app.currentLaw = law;
      const validTarget = targetArtId && law._artMap && law._artMap.has(targetArtId)
        ? targetArtId : null;
      if (!isSameLaw || targetArtId) app.currentArtId = validTarget;
      Storage.updateSettings(IS_LABOR ? { lastLawIdLabor: lawId, lastArtIdLabor: targetArtId } : { lastLawId: lawId, lastArtId: targetArtId }); // L35

      if (!isSameLaw) {
        app.articleFilter = 'all';
        app.inLawQuery = '';
        app.expandedHistory.clear();
        const inLawInp = $('inLawFilterInput');
        if (inLawInp) inLawInp.value = '';
        document.querySelectorAll('[data-art-filter]').forEach((b) =>
          b.classList.toggle('active', b.dataset.artFilter === 'all')
        );
      }

      // Show/hide history filter chip for laws with legislative history (民法, 勞動基準法)
      const histChip = $('btnFilterHistory');
      if (histChip) histChip.style.display = law.hasHistory ? 'inline-block' : 'none';
      $('btnOldNew').style.display = law.pred ? '' : 'none';

      const inLawInp2 = $('inLawFilterInput');
      if (inLawInp2) inLawInp2.placeholder = `🔎 只篩《${law.name}》：關鍵字`;
      const jumpInp = $('jumpArtInput');
      if (jumpInp) {
        // L11：換法清空舊條號；提示用本法實際條號（首條／末條）
        jumpInp.value = '';
        const artIds = (law.items || []).filter((it) => it.t === 'A' && !it.d).map((it) => it.id);
        const ex1 = artIds[0] || '1', ex2 = artIds[artIds.length - 1] || ex1;
        jumpInp.placeholder = `本法跳條：${ex2}`;
        jumpInp.title = `只跳到《${law.name}》的條號（本法第 ${ex1} 條至第 ${ex2} 條），按 Enter`;
      }
      $('currentLawName').innerHTML = Engine.escapeHTML(law.name)
        + (law.modifiedDate ? `<span class="law-title-date" title="最後修正／公布日期">（${formatDate(law.modifiedDate).replace(/ /g, '').replace(/修正$/, '')}）</span>` : '');
      const lawStatus = IS_LABOR ? laborLawStatus(law) : '';
      $('currentLawMeta').textContent = (lawStatus
        ? `${law.activeCount} 條（${lawStatus}）`
        : `${law.activeCount} 條有效條文${IS_LABOR && law.totalCount > law.activeCount ? `（另 ${law.totalCount - law.activeCount} 條刪除）` : ''}`)
        + (/(要點|須知|指導原則|注意事項|作業規定|處理原則|原則|基準)$/.test(law.name||'') ? ' · 行政規則' : '') + (law.hasHistory ? ' · 含修法理由' : ''); // L35 層級標示
      const noteEl = $('currentLawNote');
      if (law.note) {
        noteEl.textContent = law.note;
        noteEl.style.display = 'inline-block';
      } else {
        noteEl.style.display = 'none';
      }
      // 法規命令：顯示母法連結
      let parentEl = $('currentLawParent');
      if (!parentEl && noteEl) {
        parentEl = document.createElement('button');
        parentEl.id = 'currentLawParent';
        parentEl.className = 'law-parent-link';
        noteEl.insertAdjacentElement('afterend', parentEl);
        parentEl.addEventListener('click', () => { if (parentEl.dataset.law) openLaw(parentEl.dataset.law); });
      }
      if (parentEl) {
        const pm = law.parent && app.lawMap.get(law.parent);
        parentEl.style.display = pm ? 'inline-block' : 'none';
        parentEl.dataset.law = pm ? law.parent : '';
        parentEl.textContent = pm ? `母法：${pm.name} ↗` : '';
      }
      renderBasisBox(law);

      // Preload history in background if available
      if (law.hasHistory) {
        Engine.loadHistory(baseId).catch(() => {});
      }

      rebuildFilteredItemsAndRender(targetArtId, targetIdx);
      if (targetArtId && app.drawerOpen && app.drawerTab === 'article') {
        app.sideKey = `${baseId}:${targetArtId}`;
        app.activeInspectorKey = app.sideKey;
        app.sideCentralKey = app.sideKey;
        renderDrawer();
      }

      // Reflect location in the URL. Same-law re-renders without a target
      // (settings toggles etc.) keep the current hash; the first load
      // replaces instead of pushing an extra history entry.
      if (!opts.fromHash && (!isSameLaw || targetArtId)) {
        syncLocationHash(lawId, app.currentArtId, hadCurrentLaw ? 'push' : 'replace');
      }
      // L5：跳條後右欄本條資料與左欄索引跟隨新條文，不停留在舊條／舊資料模式
      if (targetArtId) {
        const tk = `${lawId}:${targetArtId}`;
        if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey !== tk) {
          app.sideKey = tk; app.sideView = 'home'; app.activeInspectorKey = tk;
          app.sideCentralKey = tk; app.sideReturn = { key: tk, view: 'home' };
          renderDrawer();
        }
        if (['book', 'shizi', 'xianfa', 'grand', 'exams'].includes(app.sidebarTab)) renderSidebar();
      }

      if (['book', 'shizi', 'xianfa', 'grand', 'exams'].includes(app.sidebarTab)
        || (IS_LABOR && ['judicial', 'admin'].includes(app.sidebarTab))) app.indexLawId = baseId;
      if (['laws', 'toc', 'book', 'shizi', 'xianfa', 'grand', 'study', 'exams'].includes(app.sidebarTab)
        || (IS_LABOR && ['judicial', 'admin'].includes(app.sidebarTab))) {
        renderSidebar();
      }
      // L11／v252：右欄跟著換法（左欄點換法無條號時，右欄本條資料改顯示新法目前條文；大六法與勞動版共用）
      if (!isSameLaw && app.drawerOpen
        && (app.drawerTab === 'article' || (IS_LABOR && ['links', 'note'].includes(app.drawerTab)))
        && (!(app.activeInspectorKey || app.sideKey) || !(app.activeInspectorKey || app.sideKey).startsWith(baseId + ':'))) {
        const firstArt = (law.items || []).find((it) => it.t === 'A' && !it.d);
        const nk = explicitArticleKey() || (firstArt ? `${baseId}:${firstArt.id}` : null);
        if (nk) {
          app.sideKey = nk; app.sideView = 'home'; app.activeInspectorKey = nk;
          app.sideCentralKey = nk; app.sideReturn = { key: nk, view: 'home' };
          renderDrawer();
        }
      }

      // Close mobile sidebar after selecting law
      if (window.innerWidth <= 860) {
        elSidebar.classList.add('collapsed');
        updateBackdrop();
      }
    } catch (err) {
      showToast(`載入法規失敗：${err.message}`);
    }
  }

  function isFilterActive() {
    return app.articleFilter !== 'all' || (app.inLawQuery && app.inLawQuery.trim().length > 0);
  }

  function clearArticleFilter() {
    app.articleFilter = 'all';
    app.inLawQuery = '';
    const inLawInp = $('inLawFilterInput');
    if (inLawInp) inLawInp.value = '';
    document.querySelectorAll('[data-art-filter]').forEach((b) =>
      b.classList.toggle('active', b.dataset.artFilter === 'all')
    );
  }

  function computeFilteredItems() {
    const law = app.currentLaw;
    if (!law) return [];
    if (!isFilterActive()) return law.items;

    const parsedQ = Engine.parseMultiQuery(app.inLawQuery);
    const f = app.articleFilter;
    const hideDel = Storage.getSettings().hideDeleted;
    const out = [];
    for (const it of law.items) {
      if (it.t !== 'A') continue;
      if (hideDel && it.d) continue;
      const key = `${law.id}:${it.id}`;
      if (f === 'bookmarks' && !Storage.isBookmarked(key)) continue;
      if (f === 'highlights' && Storage.getHighlights(key).length === 0) continue;
      if (f === 'notes' && !Storage.getNote(key)) continue;
      if (f === 'history' && !it.hr && !it.ho) continue;
      if (f === 'links' && Storage.getCustomLinksFor(key).length === 0) continue;
      if (f === 'stickies' && !Storage.listFor('stickies', key).length) continue;
      if (f === 'attachments' && !Storage.listFor('attachments', key).length) continue;
      if (f === 'rulings' && !shiziCountOf(law.id, it, key) && !xianfaCountOf(law.id, it, key)) continue;
      if (f === 'grand' && !Study.grandCountFor(key)) continue;
      if (f === 'issues' && !(Study.issueCounts ? (Study.issueCounts(key).real + Study.issueCounts(key).auto) : Study.getIssues(key).length) && !Storage.listFor('userIssues', key).length) continue; // L5：勞動版自動問題計入、已不適用不計

      if (parsedQ.includes.length || parsedQ.excludes.length) {
        const ti = getDisplayTitle(law.id, it.id, it.ti);
        const note = Storage.getNote(key);
        const hay = `${it.no} ${it.id} ${ti} ${it.c} ${note ? note.content : ''}`;
        if (!Engine.matchesMultiQuery(hay, parsedQ)) continue;
      }
      out.push(it);
    }
    return out;
  }

  function exportCurrentView(kind) {
    const law = app.currentLaw;
    if (!law) return;
    const items = app.filteredItems || computeFilteredItems();
    const arts = items.filter((it) => it.t === 'A' && !it.d);
    const cur = document.querySelector('[data-art-filter].active');
    const fl = [cur && cur.dataset.artFilter !== 'all' ? cur.textContent.trim() : '', app.inLawQuery ? `關鍵字「${app.inLawQuery}」` : ''].filter(Boolean).join('、');
    const stamp = new Date().toISOString().slice(0, 10);
    const head = `${law.name}${fl ? `（篩選：${fl}）` : ''}`;
    if (kind === 'md') {
      const out = [`# ${head}`, '', `共 ${arts.length} 條　·　匯出日期 ${stamp}`, ''];
      for (const a of arts) {
        const ti = getDisplayTitle(law.id, a.id);
        out.push(`### ${a.no}${ti ? `【${ti}】` : ''}`, '', a.c.split('\n').join('  \n'), '');
        const n0 = Storage.getNote && Storage.getNote(`${law.id}:${a.id}`); const n = n0 && (n0.content || (typeof n0 === 'string' ? n0 : ''));
        if (n) out.push(`> 📝 ${String(n).split('\n').join('\n> ')}`, '');
      }
      Storage.downloadFile(`${law.name}${fl ? '_篩選' : ''}_${stamp}.md`, out.join('\n'), 'text/markdown;charset=utf-8');
      return;
    }
    const esc = Engine.escapeHTML;
    const body = arts.map((a) => {
      const ti = getDisplayTitle(law.id, a.id);
      const n0 = Storage.getNote && Storage.getNote(`${law.id}:${a.id}`); const n = n0 && (n0.content || (typeof n0 === 'string' ? n0 : ''));
      return `<section><h3>${esc(a.no)}${ti ? ` <span>【${esc(ti)}】</span>` : ''}</h3>${a.c.split('\n').map((l) => `<p class="${/^[一二三四五六七八九十]+、/.test(l.trim()) ? 'k' : ''}">${esc(l)}</p>`).join('')}${n ? `<div class="n">📝 ${esc(String(n))}</div>` : ''}</section>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><title>${esc(head)}</title><style>
      body{font:15px/1.9 "Songti TC","Noto Serif TC",serif;margin:24px 32px;color:#111}h1{font-size:22px;margin:0 0 4px}.m{color:#666;font-size:12px;margin-bottom:16px}
      section{break-inside:avoid;border-top:1px solid #ddd;padding:6px 0}h3{font-size:15px;margin:4px 0}h3 span{color:#8a5a12}p{margin:0 0 3px}p.k{padding-left:2em;text-indent:-2em}
      .n{margin-top:4px;padding:4px 8px;background:#fff8e1;border-left:3px solid #f0b400;font-size:13px;white-space:pre-wrap}</style></head>
      <body><h1>${esc(head)}</h1><div class="m">共 ${arts.length} 條　·　${stamp}　·　互動法典</div>${body}</body></html>`;
    if (window.AndroidBridge) { Storage.downloadFile(`${law.name}_${stamp}.html`, html, 'text/html;charset=utf-8'); return; }
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (_) {} setTimeout(() => fr.remove(), 60000); }, 300);
  }

  // 篩選後右欄本條資料同步到目前條文（不推 hash、不閃爍）
  function syncDrawerToArt(artId) {
    const law = app.currentLaw;
    if (!law || !artId) return;
    app.currentArtId = artId;
    const tk = `${law.id}:${artId}`;
    if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey !== tk) {
      app.sideKey = tk; app.sideView = 'home'; app.activeInspectorKey = tk;
      app.sideCentralKey = tk; app.sideReturn = { key: tk, view: 'home' };
      renderDrawer();
    }
  }

  function rebuildFilteredItemsAndRender(targetArtId = null, targetIdx = null, opts = {}) {
    const law = app.currentLaw;
    if (!law) return;
    // v252：篩選（📜理由／篩選▾／只篩本法）先記住目前條文，篩後還在就停在原條，
    // 不重設捲動到頂、不跳回篩後第一條；原條被篩掉才改停篩後第一條，右欄同步。
    let anchorArtId = null;
    if (opts.preserveArt && !targetArtId) {
      const ck = centralArticleKey();
      anchorArtId = ck ? ck.split(':').slice(1).join(':') : app.currentArtId;
    }
    let items = computeFilteredItems();
    // Explicit jump (e.g. omni-search「民184」) must not be silently blocked
    // by an active in-law filter that excludes the target article: clear the
    // filter, tell the user, and render the full law so the jump can land.
    if (targetArtId && isFilterActive() && law._artMap && law._artMap.has(targetArtId)
        && !items.some((it) => it.t === 'A' && it.id === targetArtId)) {
      clearArticleFilter();
      items = computeFilteredItems();
      showToast(`已清除本法篩選，跳至第 ${targetArtId} 條`);
    }
    app.filteredItems = items;

    const badge = $('filterCountBadge');
    if (badge) {
      if (isFilterActive()) {
        badge.textContent = `符合 ${items.length} 條`;
      } else {
        badge.textContent = '';
      }
    }

    let preserveArtId = null;
    if (anchorArtId) {
      if (items.some((it) => it.t === 'A' && it.id === anchorArtId)) {
        preserveArtId = anchorArtId;
      } else {
        // 原條被篩掉（如第184條無修法理由）：停在條號最接近的一條，不跳回第一條
        const num = (id) => { const m = String(id).match(/^(\d+)(?:-(\d+))?/); return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0) : 0; };
        const target = num(anchorArtId);
        let best = null, bestDiff = Infinity;
        for (const it of items) {
          if (it.t !== 'A') continue;
          const diff = Math.abs(num(it.id) - target) + (num(it.id) < target ? 0.001 : 0);
          if (diff < bestDiff) { bestDiff = diff; best = it.id; }
        }
        preserveArtId = best;
      }
    }
    let initialLimit = Math.min(items.length, chunkSize());
    if (targetArtId || preserveArtId) {
      const idx = items.findIndex((it) => it.t === 'A' && it.id === (targetArtId || preserveArtId));
      if (idx >= 0) initialLimit = Math.min(items.length, Math.max(initialLimit, idx + 24));
    } else if (typeof targetIdx === 'number' && !isFilterActive()) {
      initialLimit = Math.min(items.length, Math.max(initialLimit, targetIdx + 24));
    }

    elReadingContainer.innerHTML = '';
    app.renderedCount = 0;

    if (items.length === 0) {
      const bridgeQ = (app.inLawQuery || '').trim();
      elReadingContainer.innerHTML = `<div class="empty-hint">目前篩選條件在《${Engine.escapeHTML(law.name)}》中無符合條文。${bridgeQ ? `<br>「${Engine.escapeHTML(bridgeQ)}」也許在其他法規裡——` : ''}<br><button class="btn-secondary" id="btnResetArtFilter" style="margin-top:10px;">重置篩選</button>${bridgeQ ? ` <button class="btn-primary" id="btnBridgeOmni" style="margin-top:10px;">🌐 改用全法典速查搜「${Engine.escapeHTML(bridgeQ)}」</button>` : ''}</div>`;
      const bridgeBtn = $('btnBridgeOmni');
      if (bridgeBtn) bridgeBtn.addEventListener('click', () => {
        elOmniSearch.value = bridgeQ;
        elOmniSearch.focus();
        renderOmniSearch(bridgeQ);
      });
      $('btnResetArtFilter')?.addEventListener('click', () => {
        app.articleFilter = 'all';
        app.inLawQuery = '';
        if ($('inLawFilterInput')) $('inLawFilterInput').value = '';
        document.querySelectorAll('[data-art-filter]').forEach((b) =>
          b.classList.toggle('active', b.dataset.artFilter === 'all')
        );
        rebuildFilteredItemsAndRender(null, null, { preserveArt: true });
      });
      return;
    }

    appendLawItems(initialLimit);
    renderScrubRail();

    if (targetArtId) {
      scrollToArticle(targetArtId);
    } else if (preserveArtId) {
      syncDrawerToArt(preserveArtId);
      const card = elReadingContainer.querySelector(`.article-card[data-art-id="${preserveArtId}"]`);
      if (card) {
        const align = () => {
          const cr = card.getBoundingClientRect(), sr = elReadingScroll.getBoundingClientRect();
          elReadingScroll.scrollTop += cr.top - sr.top - 12;
        };
        align();
        [100, 300].forEach((ms) => setTimeout(() => {
          if (card.isConnected && app.currentArtId === preserveArtId) align();
        }, ms));
      } else {
        elReadingScroll.scrollTop = 0;
      }
    } else if (typeof targetIdx === 'number' && !isFilterActive()) {
      const el = elReadingContainer.querySelector(`[data-item-idx="${targetIdx}"]`);
      if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
    } else {
      elReadingScroll.scrollTop = 0;
    }
  }

  // 快速拉取桿：每 50 條一節點，點/拖跳條
  function renderScrubRail() {
    const rail = $('scrubRail');
    if (!rail || !app.currentLaw) return;
    const arts = (app.currentLaw.items || []).filter((it) => it.t === 'A');
    if (arts.length < 60) { rail.innerHTML = ''; rail.style.display = 'none'; return; }
    rail.style.display = '';
    let html = '';
    arts.forEach((a, i) => {
      const n = parseInt(a.id, 10);
      if (i === 0 || (n && n % 50 === 0)) {
        html += `<span class="scrub-node" data-art="${a.id}" style="top:${(i / (arts.length - 1) * 100).toFixed(2)}%">${a.id}</span>`;
      }
    });
    rail.innerHTML = html;
    if (!rail.dataset.wired) {
      rail.dataset.wired = '1';
      const jump = (e) => {
        const law = app.currentLaw; if (!law) return;
        const list = (law.items || []).filter((it) => it.t === 'A');
        if (!list.length) return;
        const r = rail.getBoundingClientRect();
        // 靠近節點時吸附到節點條號
        for (const nd of rail.querySelectorAll('.scrub-node')) {
          const nr = nd.getBoundingClientRect();
          if (Math.abs(e.clientY - (nr.top + nr.height / 2)) <= 12) {
            app.currentArtId = nd.dataset.art; scrollToArticle(nd.dataset.art); return;
          }
        }
        const frac = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
        const art = list[Math.round(frac * (list.length - 1))];
        if (art) { app.currentArtId = art.id; scrollToArticle(art.id); }
      };
      rail.addEventListener('pointerdown', (e) => {
        rail.classList.add('scrubbing'); rail.setPointerCapture(e.pointerId); jump(e);
        const move = (ev) => jump(ev);
        const up = () => { rail.classList.remove('scrubbing');
          rail.removeEventListener('pointermove', move); rail.removeEventListener('pointerup', up); };
        rail.addEventListener('pointermove', move); rail.addEventListener('pointerup', up);
      });
    }
  }

  function appendLawItems(upToIndex) {
    const law = app.currentLaw;
    const items = app.filteredItems || (law ? law.items : []);
    if (!law) return;
    const end = Math.min(items.length, upToIndex);
    if (end <= app.renderedCount) return;

    // Remove existing load-more bar if any
    const oldMore = elReadingContainer.querySelector('.load-more-bar');
    if (oldMore) oldMore.remove();

    const frag = document.createDocumentFragment();
    const minIndent = law.chapters && law.chapters.length
      ? Math.min(...law.chapters.map((c) => c.indent))
      : 0;

    for (let i = app.renderedCount; i < end; i++) {
      const it = items[i];
      if (it.t === 'C') {
        const div = document.createElement('div');
        div.className = 'chapter-heading' + (it.i > minIndent + 1 ? ' indent-deep' : '');
        div.dataset.itemIdx = i;
        div.textContent = it.x;
        frag.appendChild(div);
      } else {
        frag.appendChild(buildArticleCardElement(law.id, it, i));
      }
    }

    app.renderedCount = end;
    elReadingContainer.appendChild(frag);
    if (app.renderedCount >= items.length && !isFilterActive()) appendLawExamTab(law);

    if (app.renderedCount < items.length) {
      const moreBar = document.createElement('div');
      moreBar.className = 'load-more-bar';
      moreBar.innerHTML = `<button class="btn-secondary" id="btnLoadMore">載入更多條文（已顯示 ${app.renderedCount} / 共 ${items.length} 條，含刪除條文）</button>`;
      moreBar.querySelector('button').addEventListener('click', () => {
        appendLawItems(app.renderedCount + chunkSize());
      });
      elReadingContainer.appendChild(moreBar);
    }
  }


  // v271 沿革日期改公布日（原資料為三讀日）、增訂/刪除動作校正；民法與勞基法共用
  const HIST_PUB = {'1929-04-20':'民國18.05.23公布（18.10.10施行）','1929-11-05':'民國18.11.22公布（19.05.05施行）','1929-11-19':'民國18.11.30公布（19.05.05施行）','1930-12-03':'民國19.12.26公布（20.05.05施行）','1981-12-22':'民國71.01.04公布（72.01.01施行）','1985-05-21':'民國74.06.03公布','1985-05-24':'民國74.06.03公布','1994-12-29':'民國84.01.16公布','1996-09-06':'民國85.09.25公布','1998-05-28':'民國87.06.17公布','1999-03-30':'民國88.04.21公布','1999-04-02':'民國88.04.21公布（89.05.05施行，§166-1另定）','1999-12-30':'民國89.01.19公布','2000-04-14':'民國89.04.26公布','2002-06-04':'民國91.06.26公布','2007-03-05':'民國96.03.28公布（公布後六個月施行）','2007-05-04':'民國96.05.23公布','2007-12-14':'民國97.01.02公布','2007-12-19':'民國97.01.09公布','2007-12-21':'民國97.01.09公布','2008-05-02':'民國97.05.23公布','2009-01-12':'民國98.01.23公布（公布後六個月施行）','2009-04-14':'民國98.04.29公布','2009-05-22':'民國98.06.10公布','2009-12-15':'民國98.12.30公布','2010-01-05':'民國99.02.03公布（公布後六個月施行）','2010-01-07':'民國99.01.27公布','2010-04-30':'民國99.05.19公布','2010-05-07':'民國99.05.26公布','2012-05-29':'民國101.06.13公布（公布後六個月施行）','2012-12-07':'民國101.12.26公布','2013-11-22':'民國102.12.11公布','2014-01-10':'民國103.01.29公布','2014-12-30':'民國104.01.14公布','2015-05-26':'民國104.06.10公布','2019-04-09':'民國108.04.24公布','2019-05-24':'民國108.06.19公布','2020-12-25':'民國110.01.13公布（112.01.01施行）','2020-12-29':'民國110.01.20公布（公布後六個月施行）','2020-12-30':'民國110.01.20公布','2026-07-28':'民國115.08.17公布（116.02.17施行）','1984-07-19':'民國73.07.30公布','1996-12-06':'民國85.12.27公布','1998-05-01':'民國87.05.13公布','2000-06-16':'民國89.06.28公布','2000-06-30':'民國89.07.19公布','2002-05-21':'民國91.06.12公布','2002-12-10':'民國91.12.25公布','2008-04-25':'民國97.05.14公布','2009-03-31':'民國98.04.22公布','2011-06-13':'民國100.06.29公布','2013-11-26':'民國102.12.11公布','2015-01-20':'民國104.02.04公布','2015-05-15':'民國104.06.03公布（105.01.01施行）','2015-06-15':'民國104.07.01公布','2015-11-27':'民國104.12.16公布','2016-11-01':'民國105.11.16公布','2016-12-06':'民國105.12.21公布（§37第1項、§38自106.01.01施行）','2017-12-08':'民國106.12.27公布','2018-01-10':'民國107.01.31公布（107.03.01施行）','2018-11-06':'民國107.11.21公布','2019-04-26':'民國108.05.15公布','2020-05-22':'民國109.06.10公布','2024-07-15':'民國113.07.31公布'};
  function formatHistoryHTML(entries, currentText) {
    if (!entries || !entries.length) {
      return '<div style="font-size:13px;color:var(--text-muted);">此條文尚無立法院歷史沿革紀錄。</div>';
    }
    return entries.map((e, idx) => {
      if (e.o) {
        // 全文修正前之舊法（例如憲法訴訟法之前身司法院大法官審理案件法）對應條文
        return `
        <div class="hist-entry hist-old-law">
          <div class="hist-meta">
            <span class="hist-badge act-old">舊法</span>
            <span>${Engine.escapeHTML(e.o)}</span>
            <span style="font-size:11.5px;color:var(--text-muted);">（${Engine.escapeHTML(e.d || '')} 版）</span>
          </div>
          <div class="hist-subhead">舊法條文</div>
          <div class="hist-old-text">${Engine.escapeHTML(e.c || '')}</div>
          ${e.r ? `<details class="hist-old-reason"><summary>舊法當時之立法／修正理由</summary><div class="hist-reason">${Engine.escapeHTML(e.r)}</div></details>` : ''}
        </div>`;
      }
      const act = (e.c || '').trim() === '（刪除）' ? '刪除' : (idx === entries.length - 1 && e.a === '修正' ? '增訂' : e.a);
      const isEnact = act === '制定';
      const badgeCls = isEnact ? 'act-enact' : 'act-amend';
      const reasonTitle = isEnact ? '立法理由' : '修正理由';
      const isLatest = idx === 0;
      const newerEntry = idx > 0 ? entries[idx - 1] : null;

      let textBlock = '';
      if (!isLatest && e.c) {
        // Show pre-amendment old text with diff against the newer version!
        const compareAgainst = newerEntry ? newerEntry.c : currentText;
        const diff = Engine.renderSimpleDiff(e.c, compareAgainst || '');
        textBlock = `
          <div class="hist-subhead">修正前舊條文（紅線為修正刪除處）</div>
          <div class="hist-old-text">${diff.oldHTML}</div>
        `;
      } else if (isLatest && entries.length > 1 && e.c && !entries[1].o) {
        const prevOld = entries[1].c || '';
        const diff = Engine.renderSimpleDiff(prevOld, e.c);
        textBlock = `
          <div class="hist-subhead">現行條文修正異動對照（綠線為新增／修正處）</div>
          <div class="hist-old-text">${diff.newHTML}</div>
        `;
      }

      return `
        <div class="hist-entry">
          <div class="hist-meta">
            <span class="hist-badge ${badgeCls}">${Engine.escapeHTML(act)}</span>
            <span>${Engine.escapeHTML(HIST_PUB[e.d] || e.d || '')}</span>
            ${isLatest ? '<span style="font-size:11.5px;color:var(--text-muted);">（最新沿革）</span>' : '<span style="font-size:11.5px;color:var(--danger);">（修正前舊法）</span>'}
          </div>
          ${e.r ? `<div class="hist-subhead">${reasonTitle}</div><div class="hist-reason">${Engine.escapeHTML(e.r)}</div>` : '<div style="font-size:12px;color:var(--text-muted);margin-bottom:4px;">（立法院系統未收錄該次文字理由）</div>'}
          ${textBlock}
        </div>
      `;
    }).join('');
  }


  // v253 引用連結補強 context：母法對照（施行細則／施行法「本法」指母法）、
  // 法規名稱對照、本法條文順序（前N條展開）。顯示層補齊，不動資料檔。
  let _lawNameMap = null;
  function lawNameMap() {
    if (_lawNameMap) return _lawNameMap;
    _lawNameMap = new Map();
    for (const l of app.catalog || []) {
      for (const n of [l.name, ...(l.shorts || [])]) {
        if (n && n.length >= 2 && !_lawNameMap.has(n)) _lawNameMap.set(n, l.id);
      }
    }
    for (const n of ['民法總則', '民法債編', '民法物權編', '民法親屬編', '民法繼承編']) _lawNameMap.set(n, 'civil');
    return _lawNameMap;
  }
  function refsCtxFor(lawId, art, lawObj) {
    const meta = (app.catalog || []).find((l) => l.id === lawId) || {};
    const subordinate = /(施行細則|施行法|施行條例|實施細則|施行辦法|實施辦法)$/.test(meta.name || '');
    let parentId = null;
    if (subordinate) {
      const base = (meta.name || '')
        .replace(/(總則|債編|物權編|親屬編|繼承編)施行法$/, '')
        .replace(/(施行細則|施行法|施行條例|實施細則|施行辦法|實施辦法)$/, '');
      const par = (app.catalog || []).find((l) => l.name === base || (l.shorts || []).includes(base));
      parentId = par ? par.id : (meta.parent || null);
    }
    const law = lawObj || (app.currentLaw && app.currentLaw.id === lawId ? app.currentLaw : null);
    const artIds = law && law._artList ? law._artList.filter((a) => !a.d).map((a) => a.id) : [];
    return { lawId, artId: art.id, artIds, parentId, subordinate, lawNames: lawNameMap() };
  }
  function bodyHTMLWithRefs(lawId, art, highlights, showParaNums, lawObj) {
    const lo = lawObj || (app.currentLaw && app.currentLaw.id === lawId ? app.currentLaw : null);
    const baseRefs = laborRefs(lawId, art, lo);
    const refs = Engine.augmentRefs ? Engine.augmentRefs(art.c, baseRefs, refsCtxFor(lawId, art, lawObj)) : baseRefs;
    return Engine.renderArticleBodyHTML(art.c, refs, highlights, showParaNums);
  }

  function buildArticleCardElement(lawId, art, itemIdx) {
    const key = `${lawId}:${art.id}`;
    const s = Storage.getSettings();
    const highlights = Storage.getHighlights(key);
    const note = Storage.getNote(key);
    const bookmarked = Storage.isBookmarked(key);
    const customLinks = Storage.getCustomLinksFor(key);
    const title = getDisplayTitle(lawId, art.id, art.ti);

    const totalLinks = laborLinkCount(lawId, art, app.currentLaw, customLinks.length);
    const hlMemos = highlights.filter((h) => h.note && h.note.trim());
    const hasHist = Boolean(art.hc && (art.hr || art.ho));
    const isHistOpen = app.expandedHistory.has(key);
    const isMastered = app.reciteMode && Storage.isMastered(key);
    const isArtRevealed = app.reciteRevealAll || app.reciteRevealedArts.has(key);

    const card = document.createElement('article');
    card.className = 'article-card'
      + (art.d ? ' is-deleted' : '')
      + (bookmarked ? ' is-bookmarked' : '')
      + (isMastered ? ' is-mastered' : '');
    card.dataset.lawId = lawId;
    card.dataset.artId = art.id;
    card.dataset.artKey = key;
    if (typeof itemIdx === 'number') card.dataset.itemIdx = itemIdx;

    let bodyHTML;
    if (art.d) {
      bodyHTML = `<span class="para-line">${Engine.escapeHTML(art.c)}</span>`;
    } else if (app.reciteMode) {
      bodyHTML = Engine.renderClozeBodyHTML(art.c, highlights, {
        mode: app.reciteStyle,
        typingMode: app.reciteTyping,
        showParaNums: s.showParaNums,
        articleRevealed: isArtRevealed,
        revealedIds: app.reciteRevealedBlanks,
        artKey: key
      });
    } else {
      bodyHTML = bodyHTMLWithRefs(lawId, art, highlights, s.showParaNums);
    }

    const allAttachments = Storage.listFor('attachments', key);
    const inkAtt = allAttachments.find((x) => x.type === 'ink') || null;
    const attachments = allAttachments.filter((x) => x.type !== 'ink');
    const stickies = Storage.listFor('stickies', key);
    let extrasHTML = '';
    if (!art.d && (note || hlMemos.length || customLinks.length || attachments.length)) {
      const blocks = [];
      const tiles = [];

      if (note && note.content) {
        const nCol = note.color || 'indigo';
        const nLabel = COLOR_META[nCol] ? `📝 條文註解・${COLOR_META[nCol].name}` : '📝 條文註解';
        tiles.push(`
          <div class="note-tile nc-${Engine.escapeHTML(nCol)}" data-open-note="${key}">
            <div class="note-tile-head">
              <span class="note-tile-badge">${nLabel}</span>
              <span style="font-size:11px;opacity:0.65;">編輯</span>
            </div>
            <div class="note-tile-body">${Engine.renderNoteHTML(note.content, app.catalog)}</div>
          </div>
        `);
      }

      for (const h of hlMemos) {
        const cm = COLOR_META[h.color] || COLOR_META.yellow;
        const colKey = COLOR_META[h.color] ? h.color : 'yellow';
        tiles.push(`
          <div class="note-tile nc-${colKey}" data-open-hl-memo="${h.id}" data-art-key="${key}">
            <div class="note-tile-head">
              <span class="note-tile-badge">🖍 ${cm.name}註解</span>
              <span style="font-size:11px;opacity:0.65;">編輯</span>
            </div>
            <div class="note-tile-quote">「${Engine.escapeHTML(h.text.slice(0, 44))}${h.text.length > 44 ? '…' : ''}」</div>
            <div class="note-tile-body">${Engine.renderNoteHTML(h.note, app.catalog)}</div>
          </div>
        `);
      }

      if (tiles.length) {
        blocks.push(`<div class="note-cards-grid">${tiles.join('')}</div>`);
      }
      if (attachments.length) {
        blocks.push(`<div class="att-grid">${attachments.map((a) => `
          <button class="att-tile" data-open-att="${a.id}" data-art-key="${key}" data-att-type="${a.type}">
            <div class="att-thumb" data-att-thumb="${a.id}"><span class="att-loading">${ATT_ICON[a.type] || '📎'}</span></div>
            <div class="att-cap">${ATT_ICON[a.type] || '📎'} ${Engine.escapeHTML(a.title || ATT_NAME[a.type] || '附件')}</div>
          </button>`).join('')}</div>`);
      }

      if (customLinks.length) {
        blocks.push('<div class="custom-links-row">' + customLinks.map((cl) => {
          const [pl, pa] = cl.peer.split(':');
          const plName = (app.lawMap.get(pl) && app.lawMap.get(pl).name) || pl;
          return `
            <button class="custom-link-chip" data-peek-law="${pl}" data-peek-art="${pa}">
              <span>🔗 ${Engine.escapeHTML(plName)} 第 ${Engine.escapeHTML(pa)} 條</span>
              ${cl.label ? `<span class="custom-link-tag">${Engine.escapeHTML(cl.label)}</span>` : ''}
            </button>
          `;
        }).join('') + '</div>');
      }
      extrasHTML = `<div class="article-extras">${blocks.join('')}</div>`;
    }

    let histInlineHTML = '';
    if (isHistOpen && hasHist) {
      const cachedH = window.__LAW_HISTORY__ && window.__LAW_HISTORY__[lawId] && window.__LAW_HISTORY__[lawId][art.id];
      histInlineHTML = `
        <div class="history-box" data-hist-box="${key}">
          <div class="history-box-head">
            <span>📜 修法沿革・舊條文與立法／修正理由（共 ${art.hc} 次紀錄）</span>
            <div style="display:flex;gap:6px;">
              <button class="hl-popover-btn" data-action="history-drawer" data-art-key="${key}">在右側展開</button>
              <button class="hl-popover-btn" data-action="history" data-art-key="${key}">收合</button>
            </div>
          </div>
          <div class="history-box-content">${cachedH ? formatHistoryHTML(cachedH, art.c) : '<div style="font-size:13px;color:var(--text-muted);">載入修法沿革與立法理由中...</div>'}</div>
        </div>
      `;
    }

    const studyRowHTML = art.d ? '' : buildStudyRowHTML(lawId, art, key);
    const openPanel = app.openStudy.get(key);
    const studyPanelHTML = (!art.d && openPanel)
      ? `<div class="study-panel" data-study-panel="${key}" data-panel-kind="${openPanel}"><div class="study-panel-body"><div class="empty-hint" style="padding:10px;">載入中...</div></div></div>`
      : '';
    const stickyHTML = (!art.d && stickies.length) ? `<div class="sticky-layer">${stickies.map((st) => stickyHTML1(st, key)).join('')}</div>` : '';

    const reciteBtns = app.reciteMode ? `
      <button class="art-btn${isArtRevealed ? ' has-data' : ''}" data-action="recite-reveal" data-art-key="${key}" title="顯示/遮罩本條全文">👁</button>
      <button class="art-btn${isMastered ? ' has-data' : ''}" data-action="recite-master" data-art-key="${key}" title="標記本條已熟記">✓</button>
    ` : '';

    card.innerHTML = `
      <div class="article-header">
        <div class="article-id-group">
          <span class="article-no${noHlClass(key)}" data-no-hl="${key}"${noHlStyle(key)} title="點選以螢光筆標記本條重要性">${Engine.escapeHTML(art.no)}</span>
          ${art.att ? '<span class="article-att" title="本條文有附件（附表、圖式或書表），請點選法規名稱旁的原始網址查閱">📎附件</span>' : ''}
          ${!art.d ? (title ? `<span class="article-subject" data-edit-title="${key}" title="點擊可自訂條文主旨">【${Engine.escapeHTML(title)}】</span>` : `<span class="article-subject empty" data-edit-title="${key}" title="本條尚無題旨，點擊可自行加上">＋題旨</span>`) : ''}
        </div>
        ${!art.d ? `
        <div class="article-actions">
          ${reciteBtns}
          ${hasHist ? `<button class="art-btn${isHistOpen ? ' has-data' : ''}" data-action="history" data-art-key="${key}" title="查看修正前舊條文、立法理由與修正理由">📜${art.ho ? ' 修法' : ' 理由'}</button>` : ''}
          <button class="art-btn" data-action="copy" data-art-key="${key}" title="複製條文（按住 Shift 點擊可連同註解複製）">📋</button>
          <button class="art-btn${bookmarked ? ' bookmarked' : ''}" data-action="bookmark" data-art-key="${key}" title="加入/取消重點書籤">★</button>
          <button class="art-btn${(note || highlights.length) ? ' has-data' : ''}" data-action="note" data-art-key="${key}" title="編輯條文註解與畫線清單">📝${(note || highlights.length) ? ` ${highlights.length + (note ? 1 : 0)}` : ''}</button>
          <button class="art-btn${totalLinks ? ' has-data' : ''}" data-action="links" data-art-key="${key}" title="檢視引用、被引用與新增自訂互連">🔗${totalLinks ? ` ${totalLinks}` : ''}</button>
          <button class="art-btn${inkAtt ? ' has-data' : ''}" data-action="ink" data-art-key="${key}" title="直接在條文上用 Apple Pencil 手寫">✒️</button>
          <button class="art-btn art-btn-insert" data-action="insert" data-art-key="${key}" title="插入便利貼、手繪圖、心智圖、圖片、問題意識">＋</button>
        </div>` : ''}
      </div>
      ${studyRowHTML}
      <div class="article-body" data-art-key="${key}">${bodyHTML}</div>
      ${studyPanelHTML}
      ${histInlineHTML}
      ${extrasHTML}
      ${stickyHTML}
    `;
    if (openPanel) fillStudyPanel(card, lawId, art, key, openPanel);
    if (attachments.length) hydrateAttachmentThumbs(card);
    if (inkAtt) hydrateInk(card, key, inkAtt);
    return card;
  }

  function rerenderArticleCard(lawId, artId) {
    if (!app.currentLaw || app.currentLaw.id !== lawId) return;
    const art = app.currentLaw._artMap.get(artId);
    if (!art) return;
    const existing = elReadingContainer.querySelector(`.article-card[data-art-key="${lawId}:${artId}"]`);
    if (!existing) return;
    const idx = existing.dataset.itemIdx ? Number(existing.dataset.itemIdx) : undefined;
    const fresh = buildArticleCardElement(lawId, art, idx);
    existing.replaceWith(fresh);
    if (app.sidebarTab === 'laws' || app.sidebarTab === 'study') renderSidebar();
  }

  function scrollToArticle(artId) {
    const law = app.currentLaw;
    if (!law) return;
    let items = app.filteredItems || law.items;
    let idx = items.findIndex((it) => it.t === 'A' && it.id === artId);
    if (idx < 0 && isFilterActive() && law._artMap.has(artId)) {
      // Auto-reset filter if user explicitly jumped to a valid article.
      // rebuildFilteredItemsAndRender clears the filter and shows the toast.
      rebuildFilteredItemsAndRender(artId);
      return;
    }
    if (idx < 0) {
      showToast(`《${law.name}》查無第 ${artId} 條`);
      return;
    }
    if (idx >= app.renderedCount) {
      appendLawItems(idx + 24);
    }
    const card = elReadingContainer.querySelector(`.article-card[data-art-id="${artId}"]`);
    if (card) {
      app.currentArtId = artId;
      syncLocationHash(app.currentVirtualId || law.id, artId, location.hash ? 'push' : 'replace');
      // L5：同法跳條後右欄本條資料與左欄索引跟隨新條文（報告4/5）
      const tk = `${law.id}:${artId}`;
      if (app.drawerOpen && (app.drawerTab === 'article'
        || (IS_LABOR && ['links', 'note'].includes(app.drawerTab))) && app.sideKey !== tk) {
        app.sideKey = tk; app.sideView = 'home'; app.activeInspectorKey = tk;
        app.sideCentralKey = tk; app.sideReturn = { key: tk, view: 'home' };
        renderDrawer();
      }
      if (['book', 'shizi', 'xianfa', 'grand', 'exams'].includes(app.sidebarTab)) renderSidebar();
      // content-visibility 讓未渲染卡片先以估計高度佔位，版面沉降後
      // 單次捲動會衝過目標條文（直達連結尤其明顯）。先瞬間定位，
      // 再於版面沉降後校正數次；使用者自行捲動即取消校正。
      const align = () => {
        // L13 勞動版：卡片可能已被重繪替換，每次重新查詢目標卡
        const target = IS_LABOR
          ? (elReadingContainer.querySelector(`.article-card[data-art-id="${artId}"]`) || card)
          : card;
        const cr = target.getBoundingClientRect(), sr = elReadingScroll.getBoundingClientRect();
        elReadingScroll.scrollTop += cr.top - sr.top - 12;
      };
      align();
      if (IS_LABOR) requestAnimationFrame(() => { align(); requestAnimationFrame(align); });
      let cancelled = false;
      const cancel = () => { cancelled = true; };
      elReadingScroll.addEventListener('wheel', cancel, { once: true, passive: true });
      elReadingScroll.addEventListener('touchmove', cancel, { once: true, passive: true });
      (IS_LABOR ? [50, 150, 350, 700, 1200, 2000] : [100, 300, 700, 1200]).forEach((ms) => setTimeout(() => {
        if (!cancelled && card.isConnected && app.currentArtId === artId) align();
      }, ms));
      card.classList.remove('flash-focus');
      void card.offsetWidth;
      card.classList.add('flash-focus');
      setTimeout(() => card.classList.remove('flash-focus'), 2200);
    }
  }

  async function copyArticleText(lawId, artId, includeNotes = false) {
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;
    const title = getDisplayTitle(lawId, artId, art.ti);
    const lines = [`${law.name} ${art.no}${title ? `【${title}】` : ''}`, art.c];
    if (includeNotes) {
      const key = `${lawId}:${artId}`;
      const hls = Storage.getHighlights(key);
      const note = Storage.getNote(key);
      if (hls.length) {
        lines.push('', '【畫線重點】');
        hls.forEach((h) => lines.push(`- ${h.text}${h.note ? `（${h.note}）` : ''}`));
      }
      if (note && note.content) {
        lines.push('', '【個人註解】', note.content);
      }
    }
    const ok = await Engine.copyTextSafe(lines.join('\n'));
    showToast(ok ? (includeNotes ? '📋 已複製條文與個人註解' : `📋 已複製 ${law.name} ${art.no}`) : '複製失敗');
  }

  function updateReciteStat() {
    const el = $('reciteStat');
    if (!el) return;
    if (!app.reciteMode || !app.currentLaw) { el.textContent = ''; return; }
    const cnt = Storage.masteredCount(app.currentLaw.id);
    el.textContent = `本法已熟記 ${cnt} 條`;
  }

  // =========================================================================
  // Text Selection & Highlighting (Mac Floating Popover + iPad Bottom Bar)
  // =========================================================================
  let selDebounce = null;

  function hideSelectionUI() {
    elHlPopover.classList.remove('open');
    elTouchHlBar.classList.remove('open');
    app.pendingSel = null;
  }

  function hideEditHighlightPopover() {
    elHlEditPopover.classList.remove('open');
    app.editingHl = null;
  }

  function inspectCurrentSelection(isPointerUp = false) {
    if (app.isCoarsePointer && !app.hlMode) { hideSelectionUI(); return; } // 手只上下滑動；選螢光筆才選字
    if (app.reciteMode) {
      hideSelectionUI();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideSelectionUI();
      return;
    }
    const range = sel.getRangeAt(0);
    const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const endNode = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
    if (!startNode || !endNode) return;

    const bodyEl = startNode.closest('.article-body');
    if (!bodyEl || bodyEl !== endNode.closest('.article-body')) {
      hideSelectionUI();
      return;
    }

    const artKey = bodyEl.dataset.artKey;
    if (!artKey) return;
    const [lawId, artId] = artKey.split(':');
    const offsets = Engine.getSelectionOffsets(bodyEl, range);
    if (!offsets) {
      hideSelectionUI();
      return;
    }

    const law = app.currentLaw;
    const art = law && law.id === lawId ? law._artMap.get(artId) : null;
    if (!art) return;

    const text = art.c.slice(offsets.start, offsets.end);
    if (!text.trim()) {
      hideSelectionUI();
      return;
    }

    app.pendingSel = { lawId, artId, start: offsets.start, end: offsets.end, text };

    // Instant Highlighter Mode on desktop mouseup. L12 勞動版觸控：長按先選一詞，
    // 不在選取變動時自動上色，改顯示底部確認列讓使用者調整選取後再點顏色。
    if (app.hlMode && (isPointerUp || (app.isCoarsePointer && !IS_LABOR))) {
      commitPendingHighlight(app.hlPresetColor, false);
      return;
    }

    hideEditHighlightPopover();

    // iPad / Touch devices: show fixed bottom bar so iOS native Copy menu never collides!
    if (app.isCoarsePointer || window.innerWidth <= 900) {
      elHlPopover.classList.remove('open');
      elTouchHlBar.classList.add('open');
    } else {
      const rect = range.getBoundingClientRect();
      elTouchHlBar.classList.remove('open');
      elHlPopover.classList.add('open');
      const popW = elHlPopover.offsetWidth || 310;
      const popH = elHlPopover.offsetHeight || 42;
      let left = rect.left + rect.width / 2 - popW / 2;
      left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
      let top = rect.top - popH - 10;
      if (top < 64) top = rect.bottom + 10;
      elHlPopover.style.left = `${left}px`;
      elHlPopover.style.top = `${top}px`;
    }
  }

  function commitPendingHighlight(color, openMemoAfter = false) {
    if (!app.pendingSel) return;
    const { lawId, artId, start, end, text } = app.pendingSel;
    const key = `${lawId}:${artId}`;
    const created = Storage.addHighlight(key, { start, end, text, color });
    window.getSelection().removeAllRanges();
    hideSelectionUI();
    rerenderArticleCard(lawId, artId);
    if (app.drawerOpen && app.drawerTab === 'note' && app.activeInspectorKey === key) {
      renderDrawer();
    }
    showToast(`已畫上${(COLOR_META[color] || COLOR_META.yellow).name}重點`);

    if (openMemoAfter && created) {
      openHighlightMemoModal(key, created.id);
    }
  }

  function openEditHighlightPopover(markEl, artKey) {
    const hlId = markEl.dataset.hlId;
    const [lawId, artId] = artKey.split(':');
    app.editingHl = { lawId, artId, hlId };
    hideSelectionUI();

    const rect = markEl.getBoundingClientRect();
    elHlEditPopover.classList.add('open');
    const popW = elHlEditPopover.offsetWidth || 290;
    const popH = elHlEditPopover.offsetHeight || 42;
    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
    let top = rect.top - popH - 10;
    if (top < 64) top = rect.bottom + 10;
    elHlEditPopover.style.left = `${left}px`;
    elHlEditPopover.style.top = `${top}px`;
  }

  function openHighlightMemoModal(artKey, hlId) {
    const hls = Storage.getHighlights(artKey);
    const hl = hls.find((h) => h.id === hlId);
    if (!hl) return;
    const [lawId, artId] = artKey.split(':');
    app.memoEditingHl = { lawId, artId, hlId, color: hl.color || 'yellow' };
    $('hlMemoQuote').textContent = `「${hl.text}」`;
    $('hlMemoTextarea').value = hl.note || '';
    document.querySelectorAll('#hlMemoColorPicker [data-memo-color]').forEach((b) =>
      b.classList.toggle('selected', b.dataset.memoColor === app.memoEditingHl.color)
    );
    openModal('hlMemoModal');
    setTimeout(() => $('hlMemoTextarea').focus(), 50);
  }

  // =========================================================================
  // 條文側欄（右欄／手機底部面板）：預設「本條資料」，「法條對照」為其中一項功能。
  // 切換側欄內容不移動中央正文；只有「在中央開啟」才跳到另一條。
  // =========================================================================

  // 中央目前正在讀的條文：hash／跳條定位的條文優先——定位後上一條尾巴常還
  // 露在閱讀區頂端，若先抓第一張可見卡片會差一條（如 #labor_std:39 顯示第38條）。
  // 定位條文已捲出畫面（手動捲到別條）時，才改以頂端錨線判定。
  function centralArticleKey() {
    const law = app.currentLaw;
    if (!law) return null;
    const sr = elReadingScroll.getBoundingClientRect();
    const cards = elReadingContainer.querySelectorAll('.article-card');
    // L16：卡片依文件順序排列，bottom 單調遞增；只量測二分搜尋命中的少數卡片，
    // 不再每幀對全部已渲染卡片 getBoundingClientRect（捲動卡頓主因）。
    const rectCache = new Map();
    const rectOfCard = (c) => {
      if (!rectCache.has(c)) rectCache.set(c, c.getBoundingClientRect());
      return rectCache.get(c);
    };
    // 1) hash／定位條文：仍在頂端附近（或正跨越頂端）即為目前條文
    const parsed = parseLocationHash();
    const explicitIds = [];
    if (parsed && parsed.aid
      && (parsed.lid === law.id || parsed.lid === app.currentVirtualId)) {
      explicitIds.push(parsed.aid);
    }
    if (app.currentArtId && !explicitIds.includes(app.currentArtId)) {
      explicitIds.push(app.currentArtId);
    }
    for (const aid of explicitIds) {
      if (!law._artMap || !law._artMap.has(aid)) continue;
      const card = elReadingContainer.querySelector(
        `.article-card[data-art-key="${law.id}:${aid}"]`);
      if (!card) continue;
      const r = rectOfCard(card);
      if (r.bottom > sr.top + 8 && r.top <= sr.top + 140 && r.top < sr.bottom) {
        return card.dataset.artKey;
      }
    }
    // 2) 幾何判定：跨越頂端錨線（定位對齊位置 sr.top+12）的卡片；
    //    錨線落在條間空隙／章節標題時，取錨線下方第一張。
    const anchorY = sr.top + 12;
    // 二分搜尋第一張 bottom 越過錨線的卡片，再只檢查其前後鄰居
    let lo = 0, hi = cards.length - 1, hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rectOfCard(cards[mid]).bottom > anchorY) { hit = mid; hi = mid - 1; }
      else lo = mid + 1;
    }
    if (hit >= 0) {
      const c = cards[hit], r = rectOfCard(c);
      if (r.top < sr.bottom) return c.dataset.artKey; // 跨越錨線，或錨線下方第一張
      if (hit > 0) return cards[hit - 1].dataset.artKey;
    } else if (cards.length) {
      return cards[cards.length - 1].dataset.artKey;
    }
    if (app.currentArtId && law._artMap && law._artMap.has(app.currentArtId)) {
      return `${law.id}:${app.currentArtId}`;
    }
    const first = law._artList && law._artList.find((a) => !a.d);
    return first ? `${law.id}:${first.id}` : null;
  }

  // 開／關側欄會改變中央寬度而重排；以頂端條文為錨點還原閱讀位置。
  function withReadingAnchor(fn) {
    const sr = elReadingScroll.getBoundingClientRect();
    let anchor = null;
    for (const c of elReadingContainer.querySelectorAll('.article-card')) {
      const r = c.getBoundingClientRect();
      if (r.bottom > sr.top + 8 && r.top < sr.bottom) { anchor = c; break; }
    }
    const off = anchor ? anchor.getBoundingClientRect().top - sr.top : null;
    fn();
    if (!anchor || off === null) return;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    elReadingScroll.addEventListener('wheel', cancel, { once: true, passive: true });
    elReadingScroll.addEventListener('touchmove', cancel, { once: true, passive: true });
    [60, 260].forEach((ms) => setTimeout(() => {
      if (cancelled || !anchor.isConnected) return;
      const now = anchor.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top;
      if (Math.abs(now - off) > 1) elReadingScroll.scrollTop += now - off;
    }, ms));
  }

  function openDrawer(tab) {
    app.drawerOpen = true;
    if (tab) app.drawerTab = tab;
    // v252 窄寬：開右欄自動收左欄，左右欄不疊在一起蓋住條文
    if (window.innerWidth <= 860 && !elSidebar.classList.contains('collapsed')) {
      elSidebar.classList.add('collapsed');
    }
    withReadingAnchor(() => {
      elRightDrawer.classList.remove('closed');
      // L26：勞動版 iPad 橫式（>=1024）左＋中＋右三欄共存，開右欄不再自動收左欄
      // （原 1024–1500 自動收合使左欄整欄消失、只剩小標籤）；<=1023 才互斥自動收、關右欄復原。
      // 大六法維持原 1024–1500 自動收合，待蔥蔥同步決定。
      if (IS_LABOR && window.innerWidth <= 1023 && !elSidebar.classList.contains('collapsed')) {
        elSidebar.classList.add('collapsed');
        app.sidebarAutoCollapsed = true;
      } else if (!IS_LABOR && !['book', 'shizi', 'xianfa', 'grand', 'exams'].includes(app.sidebarTab) && window.innerWidth >= 1024 && window.innerWidth < 1500 && !elSidebar.classList.contains('collapsed')) {
        elSidebar.classList.add('collapsed');
        app.sidebarAutoCollapsed = true;
      }
    });
    updateBackdrop();
    renderDrawer();
  }

  function closeDrawer() {
    app.drawerOpen = false;
    withReadingAnchor(() => {
      elRightDrawer.classList.add('closed');
      if (app.sidebarAutoCollapsed) { elSidebar.classList.remove('collapsed'); app.sidebarAutoCollapsed = false; }
    });
    // Free the drawer's DOM (incl. the 786-law select options) while closed;
    // openDrawer re-renders it on demand. sideKey/sideView 保留，同條重開回到上次資料。
    elDrawerBody.innerHTML = '';
    updateBackdrop();
  }

  // 上方「條文側欄」：開啟目前條文的本條資料；同條重開回上次資料，中央已換條則顯示新條。
  // 明確選定的條文（hash 條號／跳條／點晶片），未選條文只選法律時回 null
  function explicitArticleKey() {
    const law = app.currentLaw;
    if (!law) return null;
    const parsed = parseLocationHash();
    if (parsed && parsed.aid && (parsed.lid === law.id || parsed.lid === app.currentVirtualId)) {
      return `${law.id}:${parsed.aid}`;
    }
    if (app.currentArtId) return `${law.id}:${app.currentArtId}`;
    if (app.drawerOpen && app.sideKey && app.sideKey.startsWith(law.id + ':')) return app.sideKey;
    return null;
  }

  function openSidePanel() {
    const central = centralArticleKey();
    if (central && app.sideCentralKey === central && app.sideKey) {
      openDrawer(app.drawerTab || 'article');
      return;
    }
    app.sideKey = central;
    app.sideView = 'home';
    app.sideReturn = central ? { key: central, view: 'home' } : null;
    app.activeInspectorKey = central;
    app.sideCentralKey = central;
    openDrawer('article');
  }

  // 直接開啟某條的指定資料（舊法／理由／判解／考題／比較法／函釋…）
  // 左欄索引分類：判決（含判例）／釋字（不含判例）／大法庭／考題；
  // 左欄只顯示目前這部法全體的該類內容，右欄顯示目前條文的該類內容。
  const INDEX_TAB_OF_VIEW = { book: 'book', rulings: 'shizi', xianfa: 'shizi', grand: 'grand', exams: 'exams' };
  const JUDICIAL_VIEW_OF = { book: 'book', rulings: 'shizi', xianfa: 'shizi', grand: 'grand', uflb: 'uflb' };
  function openArticleData(key, view = 'home', opts = {}) {
    if (!key) return;
    if (IS_LABOR && JUDICIAL_VIEW_OF[view] && !opts.noIndex) {
      // L9：判決／憲釋／大法庭／裁決左欄合併為「司法」分頁小類
      app.judicialView = JUDICIAL_VIEW_OF[view];
      app.indexView = app.judicialView;
      app.indexLawId = key.split(':')[0];
      app.sidebarTab = 'judicial';
      if (window.innerWidth > 860) elSidebar.classList.remove('collapsed');
      renderSidebar();
    } else if (INDEX_TAB_OF_VIEW[view] && !opts.noIndex) {
      app.indexView = INDEX_TAB_OF_VIEW[view];
      app.indexLawId = key.split(':')[0];
      app.sidebarTab = INDEX_TAB_OF_VIEW[view];
      if (window.innerWidth > 860) elSidebar.classList.remove('collapsed');
      renderSidebar();
    }
    app.sideKey = key;
    app.sideView = view;
    app.activeInspectorKey = key;
    if (!opts.keepReturn) app.sideReturn = { key, view };
    if (!opts.fromDrawer) app.sideCentralKey = centralArticleKey();
    openDrawer('article');
  }

  // 法條對照 → 返回本條資料（回到對照前的那一條與那一項資料）
  function returnToArticleData() {
    const ret = app.sideReturn || (app.sideKey ? { key: app.sideKey, view: app.sideView } : null);
    if (ret) {
      app.sideKey = ret.key;
      app.sideView = ret.view;
      app.activeInspectorKey = ret.key;
    } else {
      app.sideKey = centralArticleKey();
      app.sideView = 'home';
      app.activeInspectorKey = app.sideKey;
    }
    openDrawer('article');
  }

  async function peekArticle(lawId, artId, pushHistory = true) {
    const key = `${lawId}:${artId}`;
    // 記下對照前的本條資料，供「返回本條資料」；對照內部跳轉不覆寫。
    if (app.drawerTab === 'article' && app.sideKey) {
      app.sideReturn = { key: app.sideKey, view: app.sideView };
      if (!app.sideCentralKey) app.sideCentralKey = centralArticleKey();
    } else if (!app.sideReturn) {
      const central = centralArticleKey();
      if (central) {
        app.sideReturn = { key: central, view: 'home' };
        app.sideKey = central;
        app.sideView = 'home';
        app.sideCentralKey = central;
      }
    }
    if (pushHistory) {
      if (app.peekCursor < app.peekHistory.length - 1) {
        app.peekHistory = app.peekHistory.slice(0, app.peekCursor + 1);
      }
      if (app.peekHistory[app.peekCursor] !== key) {
        app.peekHistory.push(key);
        app.peekCursor = app.peekHistory.length - 1;
      }
    }
    app.activeInspectorKey = key;
    openDrawer('peek');
  }

  function openInspector(artKey, tab = 'note') {
    if (tab === 'history') { openArticleData(artKey, 'history'); return; }
    if (tab === 'study') { openArticleData(artKey, 'rulings'); return; }
    if (tab === 'foreign') { openArticleData(artKey, 'foreign'); return; }
    app.activeInspectorKey = artKey;
    app.sideKey = artKey;
    app.sideView = 'home';
    app.sideReturn = { key: artKey, view: 'home' };
    app.sideCentralKey = centralArticleKey();
    openDrawer(tab);
  }

  // Law <select> with 786 options is heavy DOM; render only the selected
  // law up front and populate the full list on first focus/pointerdown.
  function lawSelectHTML(id, selectedId, extra = '', laborOnly = false) {
    const sel = app.lawMap.get(selectedId) || app.catalog[0];
    const list = laborOnly && IS_LABOR ? app.catalog.filter((l) => app.laborSet.has(l.id)) : app.catalog;
    return `<select id="${id}" class="select-input" ${extra}${laborOnly ? ' data-labor-only="1"' : ''}>`
      + list.map((l) => `<option value="${l.id}"${sel && l.id === sel.id ? ' selected' : ''}>${Engine.escapeHTML(l.name)}</option>`).join('')
      + '</select>';
  }
  function armLazyLawSelect(id) {
    const el = $(id);
    if (!el || el.dataset.lazyArmed) return;
    el.dataset.lazyArmed = '1';
    const fill = () => {
      if (el.options.length > 1) return;
      const cur = el.value;
      const opt = (l) => `<option value="${l.id}"${l.id === cur ? ' selected' : ''}>${Engine.escapeHTML(l.name)}</option>`;
      // L11：互連新增選單在勞動版只列勞動法規；法條對照仍勞動在前、其他在後
      el.innerHTML = IS_LABOR && el.dataset.laborOnly
        ? app.catalog.filter((l) => app.laborSet.has(l.id)).map(opt).join('')
        : IS_LABOR
        ? `<optgroup label="勞動法規">${app.catalog.filter((l) => app.laborSet.has(l.id)).map(opt).join('')}</optgroup>`
          + `<optgroup label="其他法規">${app.catalog.filter((l) => !app.laborSet.has(l.id)).map(opt).join('')}</optgroup>`
        : app.catalog.map(opt).join('');
      el.value = cur;
    };
    el.addEventListener('focus', fill);
    el.addEventListener('pointerdown', fill);
  }
  // L13 勞動版法條對照：法規下拉前加打字篩選框（900 項免捲找）
  function armCompareFilter() {
    if (!IS_LABOR) return;
    const sel = $('compareLawSelect');
    if (!sel || $('compareLawFilter')) return;
    const inp = document.createElement('input');
    inp.type = 'search'; inp.id = 'compareLawFilter'; inp.className = 'text-input';
    inp.placeholder = '打字篩法規'; inp.setAttribute('aria-label', '篩選對照法規');
    inp.style.cssText = 'flex:0 1 130px;min-width:96px;';
    sel.parentNode.insertBefore(inp, sel);
    inp.addEventListener('input', () => {
      const q = inp.value.trim();
      const cur = sel.value;
      const list = app.catalog.filter((l) => !q || l.name.includes(q)
        || (l.shorts || []).some((x) => x.includes(q)));
      const opt = (l) => `<option value="${l.id}"${l.id === cur ? ' selected' : ''}>${Engine.escapeHTML(l.name)}</option>`;
      sel.innerHTML = `<optgroup label="勞動法規">${list.filter((l) => app.laborSet.has(l.id)).map(opt).join('')}</optgroup>`
        + `<optgroup label="其他法規">${list.filter((l) => !app.laborSet.has(l.id)).map(opt).join('')}</optgroup>`;
      if (list.some((l) => l.id === cur)) sel.value = cur;
      else if (list.length) sel.value = list[0].id;
    });
  }

  async function renderDrawer() {
    document.querySelectorAll('.drawer-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.dtab === app.drawerTab)
    );

    if (app.drawerTab === 'article') {
      await renderArticleTab();
    } else if (app.drawerTab === 'peek') {
      await renderPeekTab();
    } else if (app.drawerTab === 'note') {
      await renderNoteTab();
    } else if (app.drawerTab === 'links') {
      await renderLinksTab();
    } else if (app.drawerTab === 'history') {
      app.sideView = 'history';
      await renderArticleTab();
    } else if (app.drawerTab === 'study') {
      app.sideView = 'rulings';
      await renderArticleTab();
    } else if (app.drawerTab === 'foreign') {
      app.sideView = 'foreign';
      await renderArticleTab();
    }
  }

  const SIDE_VIEW_LABEL = {
    home: '本條資料', history: '舊法／理由', rulings: '釋字', grand: '大法庭',
    book: '判決', issues: '問題', exams: '考題', foreign: '比較法',
    interp: '函釋', regs: '命令', penalty: '裁罰・期限', scope: '適用範圍', uflb: '不當勞動行為裁決'
  };

  // 本條資料：法規名＋條號＋該條已有資料入口；點入口在側欄內顯示該項資料。
  async function renderArticleTab() {
    const key = app.sideKey || centralArticleKey();
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">先在中央開啟一部法規，側欄會顯示目前條文的資料。</div>';
      return;
    }
    app.sideKey = key;
    const [lawId, artId] = key.split(':');
    const view = app.sideView || 'home';
    elDrawerBody.innerHTML = '<div class="empty-hint">載入本條資料中...</div>';
    let law;
    try {
      law = await Engine.loadLaw(lawId);
    } catch (e) {
      elDrawerBody.innerHTML = `<div class="empty-hint">載入失敗，請檢查網路後再點一次。</div>`;
      return;
    }
    const art = law._artMap && law._artMap.get(artId);
    if (!art) {
      elDrawerBody.innerHTML = `<div class="empty-hint">找不到 ${Engine.escapeHTML(law.name)} 第 ${Engine.escapeHTML(artId)} 條</div>`;
      return;
    }
    // 計數所需資料（多半已隨中央法規載入；側欄條文不同法時補載）
    try {
      const jobs = [];
      if (window.SixLawsBook) jobs.push(SixLawsBook.loadLaw(lawId));
      if (window.SixLawsForeign && (lawId === 'civil' || lawId === 'labor_std' || lawId === 'labor_union' || lawId === 'coll_agree' || lawId === 'labor_disp' || lawId === 'labor_inc' || lawId === 'gender_work')) jobs.push(SixLawsForeign.loadMap(lawId));
      if (window.SixLawsInterp && INTERP_LAWS.has(lawId)) jobs.push(SixLawsInterp.load(lawId));
      if (window.SixLawsInterp && (app.lawMap.get(lawId) || {}).regs) jobs.push(SixLawsInterp.loadRegs(lawId));
      if (window.SixLawsExams) jobs.push(SixLawsExams.loadRefs());
      await Promise.all(jobs);
    } catch (_) {}
    if (app.drawerTab !== 'article' || app.sideKey !== key) return; // 已切走，不覆寫

    const title = getDisplayTitle(lawId, artId, art.ti);
    const label = SIDE_VIEW_LABEL[view] || '本條資料';
    const head = `
      <div class="side-head">
        <div class="side-title">${Engine.escapeHTML(law.name)}${Engine.escapeHTML(String(art.no).replace(/\s/g, ''))}｜${Engine.escapeHTML(label)}</div>
        ${title ? `<div class="side-subtitle">【${Engine.escapeHTML(title)}】</div>` : ''}
      </div>`;

    if (view !== 'home') {
      let body = '';
      if (view === 'history') {
        if (!law.hasHistory) {
          body = '<div class="empty-hint">本法目前未收錄修法沿革、舊條文與立法／修正理由。</div>';
        } else {
          const histMap = await Engine.loadHistory(lawId);
          body = formatHistoryHTML(histMap[artId] || [], art.c);
        }
      } else {
        body = await studyPanelInner(lawId, art, key, view);
        if (!body) body = '<div class="empty-hint">本條目前沒有這項資料。</div>';
      }
      if (app.drawerTab !== 'article' || app.sideKey !== key || app.sideView !== view) return;
      elDrawerBody.innerHTML = head + `
        <div class="side-back-row">
          <button class="btn-secondary side-back" data-side-back="home">← 返回本條資料</button>
          <button class="btn-secondary" data-side-tab="peek">⇄ 法條對照</button>
        </div>
        <div class="study-panel-body" data-panel-kind="${Engine.escapeHTML(view)}" data-art-key="${Engine.escapeHTML(key)}">${body}</div>`;
      elDrawerBody.scrollTop = 0;
      return;
    }

    const icc = window.SixLawsInterp && SixLawsInterp.countsFor ? SixLawsInterp.countsFor(lawId, artId) : { valid: 0, obsolete: 0 };
    const allEntries = [
      { view: 'history', icon: '📜', name: IS_LABOR ? '沿革・理由' : '舊法／理由', desc: '舊條文、立法與修正理由', n: art.hc || 0 },
      { view: 'rulings', icon: '⚖️', name: '憲釋', desc: '釋字＋憲法法庭判決及實體裁定', n: shiziCountOf(lawId, art, key) + xianfaCountOf(lawId, art, key), extra: IS_LABOR ? '' : (impCountOf(lawId, art) ? `★${impCountOf(lawId, art)}` : '') },
      { view: 'grand', icon: '🔨', name: '大法庭', desc: '民事・刑事・行政大法庭裁定', n: Study.grandCountFor(key) },
      { view: 'book', icon: '📕', name: '判決', desc: '判決（含判例）・裁定・決議・參照條文', n: judgmentCountOf(lawId, art) },
      ...(window.SixLawsUflb && SixLawsUflb.countFor(key) ? [{ view: 'uflb', icon: '⚖', name: '裁決', desc: '不當勞動行為裁決決定', n: SixLawsUflb.countFor(key) }] : []),
      { view: 'exams', icon: '📝', name: '考題', desc: '歷屆考試引用本條之題目', n: Exams.countFor(key) },
      { view: 'foreign', icon: '🌐', name: '比較法', desc: '外國法對應條文', n: window.SixLawsForeign ? SixLawsForeign.countFor(lawId, art.id) : 0 },
      { view: 'interp', icon: '📩', name: '函釋', desc: '行政函釋', n: icc.valid, extra: icc.obsolete ? `+${icc.obsolete}不適用` : '' },
      { view: 'regs', icon: '📂', name: '命令', desc: '引用本條之法規命令', n: window.SixLawsInterp ? SixLawsInterp.regsCountFor(lawId, art.id) : 0 },
      { view: 'penalty', icon: '⚠', name: '裁罰・期限', desc: '引用本條的罰則與期限條文', n: penaltyFor(lawId, artId, law.items).length },
      // L5 勞動版：數字為真問題意識，函釋自動問題另列於 extra
      { view: 'issues', icon: '💡', name: '問題', desc: IS_LABOR ? '問題意識與爭點（函釋自動問題另列）' : '問題意識與爭點', n: (IS_LABOR && Study.issueCounts ? Study.issueCounts(key).real : Study.getIssues(key).length) + Storage.listFor('userIssues', key).length, extra: IS_LABOR && Study.issueCounts && Study.issueCounts(key).auto ? `函釋自動${Study.issueCounts(key).auto}` : '' },
      { view: 'scope', icon: '🗺️', name: '適用範圍', desc: '本條適用範圍整理', n: window.SixLawsInterp ? SixLawsInterp.scopeCountFor(lawId, art.id) : 0 }
    ];
    // 勞動六法：函釋→子法→判決/裁決→裁罰期限→沿革理由；單一呈現，不設實務／專業切換
    const entries = IS_LABOR
      ? ['interp', 'regs', 'scope', 'book', 'uflb', 'rulings', 'grand', 'penalty', 'issues', 'history']
          .map((v) => allEntries.find((e) => e.view === v)).filter(Boolean)
      : allEntries.filter((e) => e.view !== 'penalty');
    const note = Storage.getNote(key);
    const linksN = laborLinkCount(lawId, art, law, Storage.getCustomLinksFor(key).length);
    elDrawerBody.innerHTML = head + `
      ${app.sideReturn && app.sideReturn.key !== key ? '<div class="side-back-row"><button class="btn-secondary side-back" data-side-back="return">← 返回本條資料</button></div>' : ''}
      <div class="side-entries">
        ${entries.map((en) => `
          <button class="side-entry${(en.n || en.extra) ? ' has' : ' is-empty'}" data-side-view="${en.view}">
            <span class="side-entry-icon">${en.icon}</span>
            <span class="side-entry-main"><span class="side-entry-name">${Engine.escapeHTML(en.name)}</span>
            <span class="side-entry-desc">${Engine.escapeHTML(en.desc)}</span></span>
            <span class="side-entry-count">${en.n}${en.extra ? `<span class="side-entry-extra">${Engine.escapeHTML(en.extra)}</span>` : ''}</span>
          </button>`).join('')}
        <button class="side-entry${note ? ' has' : ''}" data-side-tab="note">
          <span class="side-entry-icon">📝</span>
          <span class="side-entry-main"><span class="side-entry-name">筆記</span>
          <span class="side-entry-desc">本條註解與畫線清單</span></span>
          <span class="side-entry-count">${note ? '1' : ''}</span>
        </button>
        <button class="side-entry${linksN ? ' has' : ' is-empty'}" data-side-tab="links">
          <span class="side-entry-icon">🔗</span>
          <span class="side-entry-main"><span class="side-entry-name">互連</span>
          <span class="side-entry-desc">引用、被引用與自訂連結</span></span>
          <span class="side-entry-count">${linksN}</span>
        </button>
        <button class="side-entry side-entry-compare" data-side-tab="peek">
          <span class="side-entry-icon">⇄</span>
          <span class="side-entry-main"><span class="side-entry-name">法條對照</span>
          <span class="side-entry-desc">對照另一條（同法或跨法規），中央不移動</span></span>
          <span class="side-entry-count">›</span>
        </button>
      </div>`;
    elDrawerBody.scrollTop = 0;
  }

  async function renderPeekTab() {
    // 法條對照：尚無對照目標時，先帶入中央目前條文（可直接改法規/條號，
    // ⇄ 對調也立刻可見可用）；點法條連結則對照該條。
    let key = app.peekCursor >= 0 ? app.peekHistory[app.peekCursor] : null;
    if (!key) {
      const central = centralArticleKey() || app.sideKey;
      if (central) {
        app.peekHistory = [central];
        app.peekCursor = 0;
        key = central;
      }
    }
    if (!key) {
      const curLawId = app.currentLaw ? app.currentLaw.id : (app.catalog[0] && app.catalog[0].id);
      elDrawerBody.innerHTML = `
        <div class="side-back-row">
          <button class="btn-secondary side-back" data-side-back="return">← 返回本條資料</button>
        </div>
        <div class="side-head"><div class="side-title">法條對照</div>
        <div class="side-subtitle">選擇要對照的法規與條號（同法或跨法規）；中央正文不移動。</div></div>
        <div class="compare-bar">
          <div class="compare-bar-row">
            ${lawSelectHTML('compareLawSelect', curLawId, 'title="選擇對照法規"')}
            <input type="text" id="compareArtInput" class="text-input" value="" placeholder="條號">
            <button class="btn-primary" id="btnCompareGo" style="padding:5px 10px;height:32px;">對照</button>
          </div>
        </div>
        <div class="empty-hint">或直接點擊中央條文中的<span style="color:var(--link);border-bottom:1px dotted;">法條連結</span>，即在此對照該條。</div>`;
      const jumpCompare = async () => {
        const lid = $('compareLawSelect').value;
        const rawA = $('compareArtInput').value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
        const targetLaw = await Engine.loadLaw(lid);
        if (rawA && targetLaw._artMap.has(rawA)) {
          peekArticle(lid, rawA);
        } else if (!rawA) {
          showToast('請輸入要對照的條號');
          $('compareArtInput').focus();
        } else {
          showToast(`${targetLaw.name} 查無第 ${rawA} 條`);
        }
      };
      armLazyLawSelect('compareLawSelect'); armCompareFilter();
      $('btnCompareGo').addEventListener('click', jumpCompare);
      $('compareArtInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') jumpCompare(); });
      return;
    }

    const [lawId, artId] = key.split(':');

    elDrawerBody.innerHTML = '<div class="empty-hint">載入對照條文中...</div>';
    try {
      const law = await Engine.loadLaw(lawId);
      const art = law._artMap.get(artId) || law._artList.find((a) => !a.d);
      if (!art) {
        elDrawerBody.innerHTML = `<div class="empty-hint">找不到 ${Engine.escapeHTML(law.name)} 第 ${Engine.escapeHTML(artId)} 條</div>`;
        return;
      }
      const effArtId = art.id;
      const effKey = `${lawId}:${effArtId}`;
      const title = getDisplayTitle(lawId, effArtId, art.ti);
      const highlights = Storage.getHighlights(effKey);
      const note = Storage.getNote(effKey);
      const customLinks = Storage.getCustomLinksFor(effKey);
      const bodyHTML = bodyHTMLWithRefs(lawId, art, highlights, Storage.getSettings().showParaNums, law);

      const activeList = law._artList.filter((a) => !a.d);
      const curPos = activeList.findIndex((a) => a.id === effArtId);
      const prevArt = curPos > 0 ? activeList[curPos - 1] : null;
      const nextArt = curPos >= 0 && curPos + 1 < activeList.length ? activeList[curPos + 1] : null;
      const canBack = app.peekCursor > 0;
      const canFwd = app.peekCursor >= 0 && app.peekCursor < app.peekHistory.length - 1;

      elDrawerBody.innerHTML = `
        <div class="side-back-row">
          <button class="btn-secondary side-back" data-side-back="return">← 返回本條資料</button>
          <span class="side-compare-label">法條對照</span>
        </div>
        <div class="compare-bar">
          <div class="compare-bar-row">
            ${lawSelectHTML('compareLawSelect', lawId, 'title="選擇對照法規"')}
            <input type="text" id="compareArtInput" class="text-input" value="${Engine.escapeHTML(effArtId)}" placeholder="條號">
            <button class="btn-primary" id="btnCompareGo" style="padding:5px 10px;height:32px;">跳</button>
          </div>
          <div class="compare-bar-row" style="justify-content:space-between;flex-wrap:wrap;">
            <div style="display:flex;gap:4px;">
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnPeekBack" ${canBack ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'} title="瀏覽紀錄上一筆">←</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnPeekFwd" ${canFwd ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'} title="瀏覽紀錄下一筆">→</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnComparePrev" ${prevArt ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'}>▲ 上條</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnCompareNext" ${nextArt ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'}>▼ 下條</button>
            </div>
            <div style="display:flex;gap:4px;">
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnCompareSwap" title="將中央與對照法條互換（中央會跳到對照條文）">⇄ 對調</button>
              <button class="btn-primary" style="padding:4px 9px;font-size:12px;" id="btnPeekOpenMain" title="在中央開啟對照條文（中央閱讀位置會移動）">在中央開啟 ↗</button>
            </div>
          </div>
        </div>

        <div class="peek-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div class="peek-law-name">${Engine.escapeHTML(law.name)}</div>
            <button class="art-btn" id="btnPeekCopy" title="複製對照條文">📋 複製</button>
          </div>
          <div class="peek-head">
            <span class="article-no">${Engine.escapeHTML(art.no)}</span>
            ${title ? `<span class="article-subject" style="cursor:default;">【${Engine.escapeHTML(title)}】</span>` : ''}
          </div>
          <div class="peek-body">${bodyHTML}</div>
        </div>

        ${note ? `
          <div class="inline-note-box" data-open-note="${effKey}" style="margin-bottom:12px;">
            <div class="inline-note-label"><span>📝 此條筆記</span></div>
            <div class="inline-note-content">${Engine.renderNoteHTML(note.content, app.catalog)}</div>
          </div>
        ` : ''}

        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-secondary" id="btnPeekArticleData">📂 本條資料</button>
          <button class="btn-secondary" id="btnPeekEditNote">📝 註解</button>
          <button class="btn-secondary" id="btnPeekShowLinks">🔗 關聯 (${laborLinkCount(lawId, art, law, customLinks.length)})</button>
          ${art.hc ? `<button class="btn-secondary" id="btnPeekShowHist">📜 修法理由（${art.hc}）</button>` : ''}
        </div>
      `;

      const jumpCompare = async () => {
        const lid = $('compareLawSelect').value;
        const rawA = $('compareArtInput').value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
        const targetLaw = await Engine.loadLaw(lid);
        if (rawA && targetLaw._artMap.has(rawA)) {
          peekArticle(lid, rawA);
        } else if (!rawA) {
          const first = targetLaw._artList.find((a) => !a.d);
          if (first) peekArticle(lid, first.id);
        } else {
          showToast(`${targetLaw.name} 查無第 ${rawA} 條`);
        }
      };

      armLazyLawSelect('compareLawSelect'); armCompareFilter();
      $('compareLawSelect').addEventListener('change', async () => {
        const lid = $('compareLawSelect').value;
        const targetLaw = await Engine.loadLaw(lid);
        const first = targetLaw._artList.find((a) => !a.d);
        if (first) peekArticle(lid, first.id);
      });
      $('btnCompareGo').addEventListener('click', jumpCompare);
      $('compareArtInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') jumpCompare(); });
      $('btnComparePrev')?.addEventListener('click', () => { if (prevArt) peekArticle(lawId, prevArt.id); });
      $('btnCompareNext')?.addEventListener('click', () => { if (nextArt) peekArticle(lawId, nextArt.id); });
      $('btnCompareSwap')?.addEventListener('click', async () => {
        if (!app.currentLaw) return;
        const central = centralArticleKey();
        const [mainLawId, mainArtId] = central ? central.split(':') : [app.currentLaw.id, app.currentArtId];
        // 先把中央原條文放進對照，再讓中央跳到對照條文；順序不可顛倒，
        // 否則 openLaw 重繪後 peek 會被蓋掉、看起來像互換不見。
        if (mainLawId && mainArtId) await peekArticle(mainLawId, mainArtId);
        await openLaw(lawId, effArtId);
        app.drawerTab = 'peek';
        renderDrawer();
      });
      $('btnPeekCopy')?.addEventListener('click', () => copyArticleText(lawId, effArtId, false));

      $('btnPeekBack')?.addEventListener('click', () => {
        if (app.peekCursor > 0) {
          app.peekCursor--;
          app.activeInspectorKey = app.peekHistory[app.peekCursor];
          renderPeekTab();
        }
      });
      $('btnPeekFwd')?.addEventListener('click', () => {
        if (app.peekCursor < app.peekHistory.length - 1) {
          app.peekCursor++;
          app.activeInspectorKey = app.peekHistory[app.peekCursor];
          renderPeekTab();
        }
      });
      $('btnPeekOpenMain')?.addEventListener('click', () => openLaw(lawId, effArtId));
      $('btnPeekEditNote')?.addEventListener('click', () => {
        app.activeInspectorKey = effKey;
        app.drawerTab = 'note';
        renderDrawer();
      });
      $('btnPeekShowLinks')?.addEventListener('click', () => {
        app.activeInspectorKey = effKey;
        app.drawerTab = 'links';
        renderDrawer();
      });
      $('btnPeekArticleData')?.addEventListener('click', () => {
        openArticleData(effKey, 'home', { fromDrawer: true, keepReturn: true });
      });
      $('btnPeekShowHist')?.addEventListener('click', () => {
        openArticleData(effKey, 'history', { fromDrawer: true, keepReturn: true });
      });
    } catch (e) {
      elDrawerBody.innerHTML = `<div class="empty-hint">載入失敗，請檢查網路後再點一次。</div>`;
    }
  }

  async function renderHistoryTab() {
    if (app.activeInspectorKey) app.sideKey = app.activeInspectorKey;
    app.sideView = 'history';
    await renderArticleTab();
  }

  async function renderNoteTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">請點擊任一條文右上角的「📝」來新增或編輯註解與重點。</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const lawMeta = app.lawMap.get(lawId);
    const lawName = lawMeta ? lawMeta.name : lawId;
    const title = getDisplayTitle(lawId, artId);
    const note = Storage.getNote(key);
    const highlights = Storage.getHighlights(key);

    const curNoteColor = (note && note.color) || 'indigo';

    elDrawerBody.innerHTML = `
      <div class="side-back-row"><button class="btn-secondary side-back" data-side-back="return">← 返回本條資料</button></div>
      <div class="side-head">
        <div class="side-title">${Engine.escapeHTML(lawName)}第${Engine.escapeHTML(artId)}條｜筆記</div>
        ${title ? `<div class="side-subtitle">【${Engine.escapeHTML(title)}】</div>` : ''}
      </div>

      <label class="form-label">條文註解／爭點整理（輸入 [[民法:184]] 或 [[刑法:271]] 會自動變成可點擊連結）</label>
      <div class="note-color-picker" id="drawerNoteColorPicker">
        <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">註解方塊顏色：</span>
        <button type="button" class="color-dot c-indigo${curNoteColor === 'indigo' ? ' selected' : ''}" data-note-color="indigo" title="靛藍"></button>
        ${Palette.dotsHTML('data-note-color', curNoteColor)}
      </div>
      <div class="snippet-bar">
        <button class="snippet-btn" data-insert="【爭點】">＋爭點</button>
        <button class="snippet-btn" data-insert="【實務見解】">＋實務</button>
        <button class="snippet-btn" data-insert="【學說】">+學說</button>
        <button class="snippet-btn" data-insert="【構成要件】">+要件</button>
        <button class="snippet-btn" data-insert="[[民法:]]">＋插入法條</button>
      </div>
      <textarea id="drawerNoteArea" class="text-area" placeholder="寫下您對本條的筆記、考點、實務字號或比較條文...">${Engine.escapeHTML(note ? note.content : '')}</textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
        <span style="font-size:12px;color:var(--text-muted);" id="noteSaveStatus">自動儲存或按按鈕儲存</span>
        <span style="display:flex;gap:6px;">${IS_LABOR && note ? '<button class="btn-secondary" id="btnDeleteDrawerNote" style="color:var(--danger);">刪除筆記</button>' : ''}<button class="btn-primary" id="btnSaveDrawerNote">儲存註解</button></span>
      </div>

      <div class="section-heading"><span>插入</span></div>
      <div class="snippet-bar drawer-insert-bar">
        <button class="snippet-btn" data-drawer-insert="sticky">📌 便利貼</button>
        <button class="snippet-btn" data-drawer-insert="drawing">✏️ 手繪圖</button>
        <button class="snippet-btn" data-drawer-insert="drawing-article">🖊 條文上手寫</button>
        <button class="snippet-btn" data-drawer-insert="mindmap">🌳 心智圖</button>
        <button class="snippet-btn" data-drawer-insert="mindmap-skel">🌳 本條心智圖</button>
        <button class="snippet-btn" data-drawer-insert="image">🖼 圖片</button>
        <button class="snippet-btn" data-drawer-insert="issue">💡 問題意識</button>
        <button class="snippet-btn" id="btnNoteRecord">🎙 錄音</button>
        <button class="snippet-btn" id="btnNoteCopy">📋 複製筆記</button>
      </div>
      ${Storage.listFor('attachments', key).length ? `<div class="att-grid" id="drawerAttGrid">${Storage.listFor('attachments', key).map((a) => `
        <button class="att-tile" data-open-att="${a.id}" data-art-key="${key}" data-att-type="${a.type}">
          <div class="att-thumb" data-att-thumb="${a.id}"><span class="att-loading">${ATT_ICON[a.type] || '📎'}</span></div>
          <div class="att-cap">${ATT_ICON[a.type] || '📎'} ${Engine.escapeHTML(a.title || ATT_NAME[a.type] || '')}</div>
        </button>`).join('')}</div>` : ''}
      ${Storage.listFor('stickies', key).length ? `<div class="section-heading"><span>📌 便利貼（${Storage.listFor('stickies', key).length})</span></div>${Storage.listFor('stickies', key).map((st) => `<div class="sticky-flat sn-${Palette.has(st.color) ? st.color : 'yellow'}">${Engine.renderNoteHTML(st.text || '', app.catalog).replace(/\n/g, '<br>')}</div>`).join('')}` : ''}

      <div class="section-heading">
        <span>本條畫線重點 (${highlights.length})</span>
      </div>
      ${highlights.length === 0
        ? '<div style="font-size:13px;color:var(--text-muted);">尚未畫重點。選取條文文字即可單純畫重點（不須填註解），或點「加註解」附上彩色小方塊筆記。</div>'
        : highlights.map((h) => `
          <div class="peek-card" style="padding:10px 12px;margin-bottom:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">
              <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;">
                <span class="hl-memo-dot" style="margin:0;background:${(COLOR_META[h.color] || COLOR_META.yellow).hex};"></span>
                ${(COLOR_META[h.color] || COLOR_META.yellow).name}
              </span>
              <div style="display:flex;gap:6px;">
                <button class="hl-popover-btn" data-open-hl-memo="${h.id}" data-art-key="${key}">💬 ${h.note ? '編輯註解' : '加註解'}</button>
                <button class="hl-popover-btn danger" data-del-hl="${h.id}" data-art-key="${key}">刪除</button>
              </div>
            </div>
            <div style="font-size:13.5px;margin-bottom:${h.note ? '6px' : '0'};">「${Engine.escapeHTML(h.text)}」</div>
            ${h.note ? `<div style="font-size:13px;color:var(--text-secondary);padding-top:5px;border-top:1px dashed var(--border);">${Engine.renderNoteHTML(h.note, app.catalog)}</div>` : ''}
          </div>
        `).join('')
      }
    `;

    hydrateAttachmentThumbs(elDrawerBody);
    const area = $('drawerNoteArea'); if (area && app.isCoarsePointer) setTimeout(()=>area.focus(),80); // 選筆記直接打字註解
    let selectedColor = curNoteColor;
    const saveNoteNow = (silent = false) => {
      Storage.setNote(key, area.value, selectedColor);
      rerenderArticleCard(lawId, artId);
      $('noteSaveStatus').textContent = '已儲存 ✓';
      if (!silent) showToast('註解已儲存');
    };

    $('drawerNoteColorPicker')?.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-note-color]');
      if (!dot) return;
      selectedColor = dot.dataset.noteColor;
      document.querySelectorAll('#drawerNoteColorPicker [data-note-color]').forEach((b) =>
        b.classList.toggle('selected', b === dot)
      );
      if (area.value.trim()) saveNoteNow(true);
    });

    $('btnSaveDrawerNote').addEventListener('click', () => saveNoteNow(false));
    $('btnDeleteDrawerNote')?.addEventListener('click', () => {
      if (!confirm('刪除本條筆記？')) return;
      clearTimeout(autoTimer);
      area.value = '';
      Storage.setNote(key, '', selectedColor);
      rerenderArticleCard(lawId, artId);
      renderNoteTab();
      showToast('已刪除筆記');
    });
    $('btnNoteRecord')?.addEventListener('click', (e) => { if (window.SixLawsExpand?.toggleRecord) window.SixLawsExpand.toggleRecord(key, e.currentTarget); else showToast('錄音模組未載入'); });
    $('btnNoteCopy')?.addEventListener('click', () => Engine.copyTextSafe(area.value || '').then((ok) => showToast(ok ? '已複製筆記' : '複製失敗')));
    let autoTimer = null;
    area.addEventListener('input', () => {
      $('noteSaveStatus').textContent = '編輯中...';
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => saveNoteNow(true), 600);
    });

    elDrawerBody.querySelectorAll('[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const txt = btn.dataset.insert;
        const start = area.selectionStart;
        const end = area.selectionEnd;
        area.value = area.value.slice(0, start) + txt + area.value.slice(end);
        area.focus();
        const cursor = txt.endsWith(']]') ? start + txt.length - 2 : start + txt.length;
        area.setSelectionRange(cursor, cursor);
        saveNoteNow(true);
      });
    });

    elDrawerBody.querySelectorAll('[data-del-hl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage.deleteHighlight(key, btn.dataset.delHl);
        rerenderArticleCard(lawId, artId);
        renderNoteTab();
        showToast('已刪除畫線');
      });
    });
  }

  async function renderLinksTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">請點擊任一條文右上角的「🔗」檢視自動引用、被引用條文，或新增自訂雙向互連！</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;

    const title = getDisplayTitle(lawId, artId, art.ti);
    const customLinks = Storage.getCustomLinksFor(key);

    // Deduplicate outgoing auto-refs
    const outSeen = new Set();
    const outRefs = [];
    for (const r of laborRefs(lawId, art, law)) {
      const k = `${r[2]}:${r[3]}`;
      if (!outSeen.has(k)) {
        outSeen.add(k);
        outRefs.push(k);
      }
    }
    const backlinks = art.b || [];

    const renderLinkRow = (targetKey, extraTag = '', deleteId = null) => {
      const [tl, ta] = targetKey.split(':');
      const tlName = (app.lawMap.get(tl) && app.lawMap.get(tl).name) || tl;
      const tTitle = getDisplayTitle(tl, ta);
      return `
        <div class="link-list-item">
          <button class="link-item-main" data-peek-law="${tl}" data-peek-art="${ta}" style="text-align:left;">
            <div class="link-item-top">
              ${Engine.escapeHTML(tlName)} 第 ${Engine.escapeHTML(ta)} 條
              ${extraTag ? `<span class="custom-link-tag" style="margin-left:4px;">${Engine.escapeHTML(extraTag)}</span>` : ''}
            </div>
            ${tTitle ? `<div class="link-item-sub">【${Engine.escapeHTML(tTitle)}】</div>` : ''}
          </button>
          ${deleteId ? `<button class="art-btn" data-del-custom-link="${deleteId}" title="移除連結" style="color:var(--danger);">✕</button>` : ''}
        </div>
      `;
    };

    elDrawerBody.innerHTML = `
      <div class="side-back-row"><button class="btn-secondary side-back" data-side-back="return">← 返回本條資料</button></div>
      <div class="side-head">
        <div class="side-title">${Engine.escapeHTML(law.name)}第${Engine.escapeHTML(artId)}條｜互連</div>
        ${title ? `<div class="side-subtitle">【${Engine.escapeHTML(title)}】</div>` : ''}
      </div>

      <div class="peek-card" style="padding:12px;">
        <div style="font-size:13px;font-weight:700;margin-bottom:8px;">➕ 新增自訂雙向互連</div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${lawSelectHTML('linkTargetLaw', lawId, '', true)}
          <div style="display:flex;gap:6px;">
            <input type="text" id="linkTargetArt" class="text-input" placeholder="條號（如 ${Engine.escapeHTML(artId)}）" style="flex:1;">
            <input type="text" id="linkRelationTag" class="text-input" placeholder="關聯標籤（如 舉證責任）" style="flex:1;">
          </div>
          <button class="btn-primary" id="btnAddCustomLink">建立雙向連結</button>
        </div>
      </div>

      <div class="section-heading"><span>我的自訂雙向連結（${customLinks.length}）</span></div>
      ${customLinks.length
        ? customLinks.map((cl) => renderLinkRow(cl.peer, cl.label, cl.id)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">尚無自訂連結，可於上方建立跨法條雙向關聯。</div>'
      }

      <div class="section-heading"><span>本條主動引用（${outRefs.length}）</span></div>
      ${outRefs.length
        ? outRefs.map((k) => renderLinkRow(k)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">本條內文未直接引用其他條文。</div>'
      }

      <div class="section-heading"><span>被以下條文引用・反向連結（${backlinks.length}）</span></div>
      ${backlinks.length
        ? backlinks.map((k) => renderLinkRow(k)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);">目前法典中無其他條文直接引用本條。</div>'
      }
    `;

    armLazyLawSelect('linkTargetLaw');
    $('btnAddCustomLink').addEventListener('click', async () => {
      const targetLawId = $('linkTargetLaw').value;
      const targetArtRaw = $('linkTargetArt').value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
      const relLabel = $('linkRelationTag').value.trim();
      if (!targetArtRaw) {
        showToast('請輸入目標條號');
        return;
      }
      const targetLaw = await Engine.loadLaw(targetLawId);
      if (!targetLaw._artMap.has(targetArtRaw)) {
        showToast(`${targetLaw.name} 查無第 ${targetArtRaw} 條`);
        return;
      }
      const targetKey = `${targetLawId}:${targetArtRaw}`;
      if (targetKey === key) {
        showToast('不能連結到同一條文');
        return;
      }
      Storage.addCustomLink(key, targetKey, relLabel);
      rerenderArticleCard(lawId, artId);
      rerenderArticleCard(targetLawId, targetArtRaw);
      renderLinksTab();
      showToast(`已建立雙向連結 ⇄ ${targetLaw.name} 第 ${targetArtRaw} 條`);
    });

    elDrawerBody.querySelectorAll('[data-del-custom-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lidToDel = btn.dataset.delCustomLink;
        const found = Storage.state.customLinks.find((l) => l.id === lidToDel);
        Storage.deleteCustomLink(lidToDel);
        rerenderArticleCard(lawId, artId);
        if (found) {
          const peer = found.from === key ? found.to : found.from;
          const [pl, pa] = peer.split(':');
          rerenderArticleCard(pl, pa);
        }
        renderLinksTab();
        showToast('已移除自訂連結');
      });
    });
  }

  // =========================================================================
  // Omni-Search (Shorthand + Law Names + 8,216 條文主旨 + Full Text)
  // =========================================================================
  let searchTimer = null;

  function renderOmniSearch(rawQuery) {
    const q = (rawQuery || '').trim();
    elClearSearch.classList.toggle('visible', q.length > 0);
    if (!q) {
      // Scope guide: the four search boxes differ only by range.
      elSearchDropdown.innerHTML = `
        <div class="search-group-title">${IS_LABOR ? '🌐 勞動六法速查（這個框）' : '🌐 全法典速查（這個框）'}</div>
        <div class="search-item-snippet" style="padding:2px 12px 8px;">${IS_LABOR ? '勞基24 直接跳條、釋字494 查判解' : '民184 直接跳條、釋字748 查判解'}、關鍵字搜${IS_LABOR ? '勞動六法 ' + app.laborSet.size : '全部 ' + app.catalog.length} 部法典的主旨與全文</div>
        <div class="search-group-title">其他搜尋框的範圍</div>
        <div class="search-item-snippet" style="padding:2px 12px 4px;">📚 左側「找法規」：只篩法規名稱／簡稱</div>
        <div class="search-item-snippet" style="padding:2px 12px 4px;">🔎 條文上方「只篩本法條文」：只顯示目前這部法符合關鍵字的條文</div>
        <div class="search-item-snippet" style="padding:2px 12px 10px;">↪ 「跳條」：只跳目前這部法的條號</div>`;
      elSearchDropdown.classList.add('open');
      return;
    }

    const sections = [];
    let synSection = '';
    if (IS_LABOR && window.SixLawsLaborL1) {
      const syn = SixLawsLaborL1.synonymHits(q);
      if (syn.length) {
        synSection = '<div class="search-group-title">💡 實務問題</div>' + syn.map((e) =>
          `<button class="search-item" data-search-go="${e.law}:${e.art}"><div class="search-item-head"><span class="search-item-law">${Engine.escapeHTML(e.label)}</span></div><div class="search-item-snippet">口語同義詞對應的解決法條</div></button>`).join('');
      }
    }
    const parsedQ = Engine.parseMultiQuery(q);
    const isMulti = parsedQ.includes.length > 1 || parsedQ.excludes.length > 0;
    const primaryTok = parsedQ.includes[0] || q.toLowerCase();

    // 1. Direct shorthand jump (e.g. "民184", "刑訴95", "191-3")
    const sh = Engine.parseShorthand(q, app.catalog);
    if (sh && (!IS_LABOR || app.laborSet.has(sh.lawId))) {
      const ti = getDisplayTitle(sh.lawId, sh.artId);
      sections.push(`
        <div class="search-group-title">⚡ 條號速跳</div>
        <button class="search-item" data-search-go="${sh.lawId}:${sh.artId}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.escapeHTML(sh.lawName)} ${Engine.escapeHTML(artLabelText(sh.artId, sh.lawId))}</span>
            ${ti ? `<span class="search-item-title">【${Engine.escapeHTML(ti)}】</span>` : ''}
          </div>
          <div class="search-item-snippet">按 Enter 或點擊立即跳轉</div>
        </button>
      `);
    } else if (/^\d+(?:-\d+)?$/.test(q) && app.currentLaw && app.currentLaw._artMap.has(q)) {
      const ti = getDisplayTitle(app.currentLaw.id, q);
      sections.push(`
        <div class="search-group-title">⚡ 本法條號</div>
        <button class="search-item" data-search-go="${app.currentLaw.id}:${q}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.escapeHTML(app.currentLaw.name)} ${Engine.escapeHTML(artLabelText(q, app.currentLaw.id))}</span>
            ${ti ? `<span class="search-item-title">【${Engine.escapeHTML(ti)}】</span>` : ''}
          </div>
        </button>
      `);
    }

    if (/釋|憲判|字第|大字|判例|號|台上|台抗|台非/.test(q)) {
      sections.push('<div id="rulingSearchSlot"><div class="search-group-title">⚖️ 判解字號（搜尋中…）</div></div>');
      Study.loadRulingIndex().then((idx) => {
        const slot = $('rulingSearchSlot');
        if (!slot || elOmniSearch.value.trim() !== q) return;
        const nq = q.replace(/\s/g, '').replace(/^釋字?/, '釋字第').replace(/第第/, '第');
        const hits = idx.filter((r) => (!IS_LABOR || app.laborSet.has(r[2])) && (r[0].replace(/\s/g, '').includes(nq) || r[0].replace(/\s/g, '').includes(q.replace(/\s/g, '')))).slice(0, 12);
        slot.innerHTML = hits.length ? '<div class="search-group-title">⚖️ 判解字號（相關條文）</div>' + hits.map((r) => {
          const law = app.lawMap.get(r[2]);
          const tm = Study.TYPE_META[r[1]] || {};
          return `<button class="search-item" data-search-go="${r[2]}:${r[3]}" data-search-study="${r[1] === 'G' ? 'grand' : r[1] === 'J' ? 'book' : 'rulings'}" data-search-ruling="${Engine.escapeHTML(r[0])}">
            <div class="search-item-head"><span class="search-item-law">${Engine.escapeHTML(r[0])}</span><span class="rbadge ${tm.cls || ''}">${tm.short || ''}</span></div>
            <div class="search-item-snippet">${Engine.escapeHTML(law ? law.name : r[2])} ${Engine.escapeHTML(artLabelText(r[3], r[2]))}${r[4] ? '｜' + Engine.escapeHTML(r[4]) : ''}</div></button>`;
        }).join('') : '';
      });
    }

    // 2. Law name / alias matches
    const lawHits = app.catalog.filter((l) => inScope(l) &&
      Engine.matchesMultiQuery(`${l.name} ${(l.shorts || []).join(' ')} ${l.note || ''}`, parsedQ)
    ).slice(0, 6);
    if (lawHits.length) {
      sections.push('<div class="search-group-title">📚 法規名稱</div>' + lawHits.map((l) => `
        <button class="search-item" data-search-law="${l.id}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.highlightQueryHTML(l.name, parsedQ.includes)}</span>
            <span style="font-size:12px;color:var(--text-muted);">${l.activeCount} 條</span>
          </div>
          ${l.note ? `<div class="search-item-snippet">${Engine.escapeHTML(l.note)}</div>` : ''}
        </button>
      `).join(''));
    }

    // 3. 條文主旨 matches across all 8,216 active articles (supports multi-keyword AND!)
    if (q.length >= 2) {
      const titleHits = [];
      for (let i = 0; i < app.searchIndex.length; i++) {
        const [lid, aid, ti] = app.searchIndex[i];
        if (IS_LABOR && !app.laborSet.has(lid)) continue;
        const effTi = Storage.getCustomTitle(`${lid}:${aid}`) || ti;
        const ln = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
        if (effTi && Engine.matchesMultiQuery(`${ln} 第${aid}條 ${effTi}`, parsedQ)) {
          titleHits.push([lid, aid, effTi]);
          if (titleHits.length >= 16) break;
        }
      }
      if (titleHits.length) {
        sections.push(`<div class="search-group-title">🏷 條文主旨符合${isMulti ? '（多關鍵字 AND）' : ''}</div>` + titleHits.map(([lid, aid, ti]) => {
          const ln = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
          return `
            <button class="search-item" data-search-go="${lid}:${aid}">
              <div class="search-item-head">
                <span class="search-item-law">${Engine.highlightQueryHTML(ln, parsedQ.includes)} ${Engine.escapeHTML(artLabelText(aid, lid))}</span>
                ${ti ? `<span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>` : ''}
              </div>
            </button>
          `;
        }).join(''));
      }

      if (synSection) sections.push(synSection);
      // 4. Current law multi-keyword full-text search
      if (app.currentLaw) {
        const curHits = [];
        for (const art of app.currentLaw._artList) {
          if (art.d) continue;
          const ti = getDisplayTitle(app.currentLaw.id, art.id, art.ti);
          if (Engine.matchesMultiQuery(`${ti} ${art.c}`, parsedQ)) {
            const idx = art.c.toLowerCase().indexOf(primaryTok);
            const s = idx >= 0 ? Math.max(0, idx - 18) : 0;
            const snip = (s > 0 ? '…' : '') + art.c.slice(s, s + 64).replace(/\n/g, ' ');
            curHits.push([art.id, ti, snip]);
            if (curHits.length >= 12) break;
          }
        }
        if (curHits.length) {
          sections.push(`<div class="search-group-title">📄 《${Engine.escapeHTML(app.currentLaw.name)}》全文檢索${isMulti ? '（多關鍵字）' : ''}</div>` + curHits.map(([aid, ti, snip]) => `
            <button class="search-item" data-search-go="${app.currentLaw.id}:${aid}">
              <div class="search-item-head">
                <span class="search-item-law">${Engine.escapeHTML(artLabelText(aid, app.currentLaw.id))}</span>
                ${ti ? `<span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>` : ''}
              </div>
              <div class="search-item-snippet">${Engine.highlightQueryHTML(snip, parsedQ.includes)}</div>
            </button>
          `).join(''));
        }
      }

      // 5. Button to run deep multi-keyword full-text search across ALL 56 laws
      sections.push(`
        <div style="padding:8px 12px;text-align:center;background:var(--bg-subtle);">
          <button class="btn-secondary" id="btnDeepFullText" style="width:100%;">🔎 在${IS_LABOR ? '勞動六法 ' + app.laborSet.size : '全部 ' + app.catalog.length} 部法典內文搜尋「${Engine.escapeHTML(q)}」</button>
        </div>
      `);
    }

    elSearchDropdown.innerHTML = sections.length
      ? sections.join('')
      : '<div class="empty-hint" style="padding:18px;">找不到符合項目（提示：多關鍵字請用空白隔開，-詞 可排除）</div>';
    elSearchDropdown.classList.add('open');

    const deepBtn = $('btnDeepFullText');
    if (deepBtn) {
      deepBtn.addEventListener('click', () => runGlobalFullTextSearch(q));
    }
  }

  async function runGlobalFullTextSearch(q) {
    const parsedQ = Engine.parseMultiQuery(q);
    const primaryTok = parsedQ.includes[0] || q.toLowerCase();
    elSearchDropdown.innerHTML = '<div class="empty-hint" style="padding:20px;">正在多關鍵字檢索全部法典全文...</div>';
    const hits = [];
    for (const lawMeta of app.catalog) {
      if (!inScope(lawMeta)) continue;
      const law = await Engine.loadLaw(lawMeta.id);
      for (const art of law._artList) {
        if (art.d) continue;
        const ti = getDisplayTitle(law.id, art.id, art.ti);
        if (Engine.matchesMultiQuery(`${law.name} ${ti} ${art.c}`, parsedQ)) {
          const idx = art.c.toLowerCase().indexOf(primaryTok);
          const s = idx >= 0 ? Math.max(0, idx - 16) : 0;
          const snip = (s > 0 ? '…' : '') + art.c.slice(s, s + 64).replace(/\n/g, ' ');
          hits.push([law.id, law.name, art.id, ti, snip]);
          if (hits.length >= 60) break;
        }
      }
      if (hits.length >= 60) break;
    }
    if (!hits.length) {
      elSearchDropdown.innerHTML = `<div class="empty-hint" style="padding:20px;">全部法典內文均無同時符合「${Engine.escapeHTML(q)}」的條文</div>`;
      return;
    }
    elSearchDropdown.innerHTML = `<div class="search-group-title">🌐 ${IS_LABOR ? '勞動六法' : '全'} ${IS_LABOR ? app.laborSet.size : app.catalog.length} 部法典多關鍵字全文符合（顯示前 ${hits.length} 條）</div>` + hits.map(([lid, ln, aid, ti, snip]) => `
      <button class="search-item" data-search-go="${lid}:${aid}">
        <div class="search-item-head">
          <span class="search-item-law">${Engine.escapeHTML(ln)} 第 ${Engine.escapeHTML(aid)} 條</span>
          ${ti ? `<span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>` : ''}
        </div>
        <div class="search-item-snippet">${Engine.highlightQueryHTML(snip, parsedQ.includes)}</div>
      </button>
    `).join('');
  }

  // =========================================================================
  // Modals & Responsive Backdrop
  // =========================================================================
  function openModal(id) {
    $(id).classList.add('open');
  }
  function closeModal(id) {
    $(id).classList.remove('open');
  }
  function updateBackdrop() {
    const w = window.innerWidth;
    const sidebarOverlay = w <= 860 && !elSidebar.classList.contains('collapsed');
    // iPad Landscape (>900px): true side-by-side split view -> no backdrop!
    // Mobile (<=760px): bottom preview sheet leaves top half interactive unless expanded!
    const drawerOverlay = (w <= 900 && w > 760 && app.drawerOpen)
      || (w <= 760 && app.drawerOpen && elRightDrawer.classList.contains('expanded'));
    elMobileBackdrop.classList.toggle('open', sidebarOverlay || drawerOverlay);
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    // L26 左欄重開入口：左欄收合時左緣出現明顯「›左欄」按鈕（44px、Pencil／手指可點），
    // 不再只剩頂欄小圖示。MutationObserver 同步所有收合路徑（自動收、選法、backdrop）。
    if (IS_LABOR && !$('btnOpenSidebarEdge')) {
      const edge = document.createElement('button');
      edge.type = 'button';
      edge.id = 'btnOpenSidebarEdge';
      edge.className = 'sidebar-edge-tab';
      edge.textContent = '›左欄';
      edge.title = '開啟左欄（法典／目錄／問題／問答／考題／司法／行政／筆記）';
      edge.setAttribute('aria-label', '開啟左欄');
      document.body.appendChild(edge);
      const syncEdge = () => {
        const collapsed = elSidebar.classList.contains('collapsed');
        edge.classList.toggle('show', collapsed);
        edge.setAttribute('aria-expanded', String(!collapsed));
        $('btnToggleSidebar')?.setAttribute('aria-expanded', String(!collapsed));
      };
      new MutationObserver(syncEdge).observe(elSidebar, { attributes: true, attributeFilter: ['class'] });
      syncEdge();
      let lastEdgeTap = 0;
      const openFromEdge = () => {
        const now = Date.now();
        if (now - lastEdgeTap < 400) return; // pen pointerup + click 去重
        lastEdgeTap = now;
        if (window.innerWidth <= 1023 && app.drawerOpen) closeDrawer(); // 窄寬明確互斥
        elSidebar.classList.remove('collapsed');
        app.sidebarAutoCollapsed = false;
        updateBackdrop();
        syncEdge();
      };
      // Pencil 點按走 pointerup（stylus click 可能被攔截，L23 教訓）；手指／滑鼠走 click
      edge.addEventListener('pointerup', (e) => { if (e.pointerType === 'pen' || e.pointerType === 'mouse') openFromEdge(); });
      edge.addEventListener('click', openFromEdge);
      // 旋轉／放大到 iPad 橫式：自動收合的左欄自動復原，不卡死在收合狀態
      window.addEventListener('resize', () => {
        if (window.innerWidth >= 1024 && app.sidebarAutoCollapsed) {
          elSidebar.classList.remove('collapsed');
          app.sidebarAutoCollapsed = false;
          updateBackdrop();
        }
        syncEdge();
      });
    }
    // Sidebar Toggle
    $('btnToggleSidebar').addEventListener('click', () => {
      if (((IS_LABOR && window.innerWidth <= 1023) || window.innerWidth <= 900) && elSidebar.classList.contains('collapsed') && app.drawerOpen) closeDrawer();
      elSidebar.classList.toggle('collapsed');
      app.sidebarAutoCollapsed = false;
      updateBackdrop();
    });

    $('btnToggleDrawer').addEventListener('click', () => {
      if (app.drawerOpen) closeDrawer();
      else { if (window.innerWidth <= 900) elSidebar.classList.add('collapsed'); openSidePanel(); }
    });
    $('btnCloseDrawer').addEventListener('click', closeDrawer);

    // Mobile Bottom Preview Sheet Expand/Collapse
    const toggleSheetExpand = () => {
      elRightDrawer.classList.toggle('expanded');
      updateBackdrop();
    };
    $('drawerSheetHandle')?.addEventListener('click', toggleSheetExpand);
    $('btnExpandSheet')?.addEventListener('click', toggleSheetExpand);

    elMobileBackdrop.addEventListener('click', () => {
      if (window.innerWidth <= 860) elSidebar.classList.add('collapsed');
      if (window.innerWidth <= 900) {
        if (window.innerWidth <= 760 && elRightDrawer.classList.contains('expanded')) {
          elRightDrawer.classList.remove('expanded');
        } else {
          closeDrawer();
        }
      }
      updateBackdrop();
    });

    // Sidebar Tabs（委派：勞動版注入的「問題」分頁亦可點）
    document.querySelector('.sidebar-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sidebar-tab');
      if (!btn) return;
      {
        app.sidebarTab = btn.dataset.stab;
        renderSidebar();
        const viewOfTab = { book: 'book', shizi: 'rulings', xianfa: 'rulings', grand: 'grand', exams: 'exams', judicial: { book: 'book', shizi: 'rulings', grand: 'grand', uflb: 'uflb' }[app.judicialView] };
        if (viewOfTab[app.sidebarTab]) {
          // 未選具體條文只選法律時，左欄顯示本法全體該類內容（考題依年份、不分科），右欄不硬開某一條；
          // 已選條文時，右欄顯示該條該類內容（考題只該條、依年份）。
          const cur = explicitArticleKey();
          if (cur) openArticleData(cur, viewOfTab[app.sidebarTab]);
        }
      }
    });

    elSidebarLawFilter.addEventListener('input', () => renderLawsList());
    bindExamModal();
    bindOldNew();

    // Sidebar Delegation
    elSidebarBody.addEventListener('click', (e) => {
      if (app.sidebarTab === 'exams' && handleExamSidebarClick(e)) return;
      const catBtn = e.target.closest('[data-toggle-cat]');
      if (catBtn) {
        const cat = catBtn.dataset.toggleCat;
        if (app.closedCats.has(cat)) app.closedCats.delete(cat);
        else app.closedCats.add(cat);
        catBtn.closest('.cat-group').classList.toggle('closed');
        return;
      }
      const pinBtn = e.target.closest('[data-tx-pin]');
      if (pinBtn) { e.stopPropagation(); togglePinnedLaw(pinBtn.dataset.txPin); renderLawsList(); return; }
      const txBtn = e.target.closest('[data-tx-toggle]');
      if (txBtn) {
        const g = txBtn.closest('.tx-group');
        g.classList.toggle('closed');
        app.navOpen.set(txBtn.dataset.txToggle, !g.classList.contains('closed'));
        try { localStorage.setItem('sixlaws_navOpen', JSON.stringify([...app.navOpen])); } catch (_) {}
        return;
      }
      const subBtn = e.target.closest('[data-toggle-sub]');
      if (subBtn) {
        const root = subBtn.dataset.toggleSub;
        const g = subBtn.closest('.sub-group');
        g.classList.toggle('closed');
        if (g.classList.contains('closed')) app.openSubs.delete(root); else app.openSubs.add(root);
        return;
      }
      const lawBtn = e.target.closest('[data-open-law]');
      if (lawBtn) {
        openLaw(lawBtn.dataset.openLaw);
        return;
      }
      if (e.target.closest('[data-law-exam-open]')) { openLawExamTab(); if (window.innerWidth <= 860) { elSidebar.classList.add('collapsed'); updateBackdrop(); } return; }
      const tocBtn = e.target.closest('[data-jump-idx]');
      if (tocBtn) {
        const idx = Number(tocBtn.dataset.jumpIdx);
        if (idx >= app.renderedCount) appendLawItems(idx + 24);
        const el = elReadingContainer.querySelector(`[data-item-idx="${idx}"]`);
        if (el && IS_LABOR) {
          // L12：增量渲染下 smooth 捲動落點會被版面位移打斷；勞動版直接定位並在側欄收合後校正。
          const land = () => {
            elReadingScroll.style.scrollBehavior = 'auto';
            elReadingScroll.scrollTop += el.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top - 8;
          };
          land(); requestAnimationFrame(land);
          setTimeout(() => { land(); elReadingScroll.style.scrollBehavior = ''; }, 260);
        } else if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (window.innerWidth <= 860) {
          elSidebar.classList.add('collapsed');
          updateBackdrop();
        }
        return;
      }
      const sfBtn = e.target.closest('[data-study-filter]');
      if (sfBtn) {
        app.studyFilter = sfBtn.dataset.studyFilter;
        renderStudyDashboard();
        return;
      }
      const idxViewBtn = e.target.closest('[data-index-view]');
      if (idxViewBtn) {
        app.indexView = idxViewBtn.dataset.indexView;
        if (IS_LABOR && app.sidebarTab === 'judicial') app.judicialView = app.indexView;
        renderLawIndexSidebar();
        const cur = app.sideKey || centralArticleKey();
        const viewMap = { book: 'book', shizi: 'rulings', grand: 'grand', uflb: 'uflb', exams: 'exams' };
        if (cur && cur.split(':')[0] === app.indexLawId && viewMap[app.indexView]) openArticleData(cur, viewMap[app.indexView]);
        return;
      }
      const adminViewBtn = e.target.closest('[data-admin-view]');
      if (adminViewBtn) { app.adminView = adminViewBtn.dataset.adminView; renderLaborAdminSidebar(); return; }
      const jumpKeyBtn = e.target.closest('[data-jump-key]');
      if (jumpKeyBtn) {
        const [lid, aid] = jumpKeyBtn.dataset.jumpKey.split(':');
        const panel = jumpKeyBtn.dataset.openStudy;
        openLaw(lid, aid).then(() => { if (panel) openArticleData(`${lid}:${aid}`, panel); });
      }
    });

    // Infinite scroll chunk loader
    let appendTick = false;
    elReadingScroll.addEventListener('scroll', () => {
      if (appendTick) return;
      appendTick = true;
      requestAnimationFrame(() => {
        appendTick = false;
        const items = app.filteredItems || (app.currentLaw ? app.currentLaw.items : []);
        if (!app.currentLaw || app.renderedCount >= items.length) return;
        const dist = elReadingScroll.scrollHeight - elReadingScroll.scrollTop - elReadingScroll.clientHeight;
        if (dist < 900) appendLawItems(app.renderedCount + chunkSize());
      });
    }, { passive: true });

    // Article Filter Bar (Current Law)
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-art-filter]');
      if (!btn) return;
      app.articleFilter = btn.dataset.artFilter;
      document.querySelectorAll('[data-art-filter]').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      const dd = $('ddFilter'); if (dd) dd.open = false;
      rebuildFilteredItemsAndRender(null, null, { preserveArt: true });
    });
    document.addEventListener('foreign:rerender', () => { if (app.drawerOpen && app.drawerTab === 'article' && app.sideView === 'foreign') renderDrawer(); });
    // 匯出目前篩選結果（Markdown／列印）
    $('ddExport')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-export-view]');
      if (!b) return;
      $('ddExport').open = false;
      exportCurrentView(b.dataset.exportView);
    });
    // 篩選下拉：目前條件以一顆「× 取消」標籤顯示在下拉旁
    const syncFilterCurrent = () => {
      const cur = document.querySelector('[data-art-filter].active');
      const el = $('filterCurrent');
      if (!el) return;
      const on = cur && cur.dataset.artFilter !== 'all';
      el.style.display = on ? '' : 'none';
      if (on) el.innerHTML = `${Engine.escapeHTML(cur.textContent.trim())}<span class="x">×</span>`;
    };
    if ($('ddFilter')) new MutationObserver(syncFilterCurrent).observe($('ddFilter'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    if ($('btnFilterHistory')) new MutationObserver(syncFilterCurrent).observe($('btnFilterHistory'), { attributes: true, attributeFilter: ['class'] });
    $('filterCurrent')?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelector('#ddFilter [data-art-filter="all"]')?.click();
    });
    // 面板上直接關閉（✕ 關閉鈕在面板頂部，觸控不必找頁首原鈕）
    document.addEventListener('click', (e) => {
      const c = e.target.closest ? e.target.closest('[data-dd-close]') : null;
      if (c) { const d = c.closest('details.dd'); if (d) d.open = false; }
    });
    // 點選下拉外部即收合
    document.addEventListener('click', (e) => {
      document.querySelectorAll('details.dd[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
    });
    let inLawTimer = null;
    $('inLawFilterInput')?.addEventListener('input', (e) => {
      clearTimeout(inLawTimer);
      inLawTimer = setTimeout(() => {
        app.inLawQuery = e.target.value;
        rebuildFilteredItemsAndRender(null, null, { preserveArt: true });
      }, IS_LABOR && app.isCoarsePointer ? 650 : 140);
    });

    // Recitation & Cloze Mode Controls
    const rerenderAllVisible = () => {
      if (!app.currentLaw) return;
      const anchorKey = centralArticleKey();
      const prevCount = Math.max(app.renderedCount, CHUNK_SIZE);
      elReadingContainer.innerHTML = '';
      app.renderedCount = 0;
      appendLawItems(prevCount);
      if (anchorKey) {
        const card = elReadingContainer.querySelector(`.article-card[data-art-key="${anchorKey}"]`);
        if (card) elReadingScroll.scrollTop += card.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top - 12;
      }
      updateReciteStat();
    };

    $('btnReciteMode')?.addEventListener('click', () => {
      if (!app.reciteMode && app.filteredItems && !app.filteredItems.some((it) => it.t === 'A')) {
        showToast('目前篩選下沒有條文，先重置篩選再開啟背誦模式');
        return;
      }
      app.reciteMode = !app.reciteMode;
      $('btnReciteMode').classList.toggle('active', app.reciteMode);
      $('reciteBar').classList.toggle('open', app.reciteMode);
      elReadingContainer.classList.toggle('recite-on', app.reciteMode);
      if (app.reciteMode) {
        hideSelectionUI();
        showToast('🧠 已開啟背誦填空模式（點空格顯示答案）');
      } else {
        showToast('已關閉背誦模式');
      }
      rerenderAllVisible();
    });

    $('segReciteMode')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      app.reciteStyle = btn.dataset.rmode;
      app.reciteRevealAll = false;
      $('btnReciteRevealAll')?.classList.remove('active');
      document.querySelectorAll('#segReciteMode .seg-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      rerenderAllVisible();
    });

    $('btnReciteTyping')?.addEventListener('click', () => {
      app.reciteTyping = !app.reciteTyping;
      $('btnReciteTyping').classList.toggle('active', app.reciteTyping);
      rerenderAllVisible();
    });

    $('btnReciteRevealAll')?.addEventListener('click', () => {
      app.reciteRevealAll = !app.reciteRevealAll;
      $('btnReciteRevealAll').classList.toggle('active', app.reciteRevealAll);
      $('btnReciteRevealAll').textContent = app.reciteRevealAll ? '🙈 恢復遮罩' : '👁 全部顯示';
      rerenderAllVisible();
    });

    $('btnReciteReset')?.addEventListener('click', () => {
      app.reciteRevealAll = false;
      app.reciteRevealedBlanks.clear();
      app.reciteRevealedArts.clear();
      $('btnReciteRevealAll')?.classList.remove('active');
      if ($('btnReciteRevealAll')) $('btnReciteRevealAll').textContent = '👁 全部顯示';
      rerenderAllVisible();
      showToast('已重新遮罩全部填空');
    });

    // Live check for Cloze Typing Inputs
    elReadingContainer.addEventListener('input', (e) => {
      const inp = e.target.closest('.cloze-input');
      if (!inp) return;
      const val = inp.value.trim();
      const ans = inp.dataset.answer || '';
      if (!val) {
        inp.classList.remove('correct', 'wrong');
      } else if (val === ans) {
        inp.classList.add('correct');
        inp.classList.remove('wrong');
      } else if (ans.startsWith(val)) {
        inp.classList.remove('correct', 'wrong');
      } else {
        inp.classList.add('wrong');
        inp.classList.remove('correct');
      }
    });

    // Law Subbar Controls
    $('jumpArtInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const raw = e.target.value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
        if (raw) scrollToArticle(raw);
      }
    });

    $('btnToggleTitles').addEventListener('click', () => {
      const next = !Storage.getSettings().showTitles;
      Storage.updateSettings({ showTitles: next });
      applySettingsToDOM();
    });

    $('btnToggleCompact').addEventListener('click', () => {
      const next = !Storage.getSettings().compactCards;
      Storage.updateSettings({ compactCards: next });
      applySettingsToDOM();
      showToast(next ? '只看條文：已收起按鈕、判解列與註解' : '已展開所有選項');
    });

    $('btnToggleDeleted').addEventListener('click', () => {
      const next = !Storage.getSettings().hideDeleted;
      Storage.updateSettings({ hideDeleted: next });
      applySettingsToDOM();
    });

    // Highlighter Mode Topbar Controls
    // L29 上排螢光：三路徑 penTap（見上方定義），色點常駐顯示可直接選
    penTap($('btnHlMode'), () => {
      app.hlMode = !app.hlMode;
      $('hlModePill').classList.toggle('active', app.hlMode); document.body.classList.toggle('hl-mode', app.hlMode); if(!app.hlMode) window.getSelection()?.removeAllRanges();
      showToast(app.hlMode ? `選字螢光筆已開啟（選字即畫${COLOR_META[app.hlPresetColor].name}色，顏色在下排馬克筆選）` : '已關閉選字螢光筆模式');
    });


    // Omni-Search Events
    elOmniSearch.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => renderOmniSearch(elOmniSearch.value), 100);
    });
    elOmniSearch.addEventListener('focus', () => {
      renderOmniSearch(elOmniSearch.value);
    });
    elOmniSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        // L13 勞動版：Enter 前先同步刷新下拉，避免點到前一次搜尋的舊結果
        // （網址短暫跳前次結果）；打完字立刻 Enter 也直接跳第一列。
        if (IS_LABOR) { clearTimeout(searchTimer); renderOmniSearch(elOmniSearch.value); }
        const first = elSearchDropdown.querySelector('.search-item');
        if (first) first.click();
      } else if (e.key === 'Escape') {
        elSearchDropdown.classList.remove('open');
        elOmniSearch.blur();
      }
    });
    elClearSearch.addEventListener('click', () => {
      elOmniSearch.value = '';
      elClearSearch.classList.remove('visible');
      elSearchDropdown.classList.remove('open');
      elOmniSearch.focus();
    });
    elSearchDropdown.addEventListener('click', (e) => {
      const go = e.target.closest('[data-search-go]');
      if (go) {
        const [lid, aid] = go.dataset.searchGo.split(':');
        const panel = go.dataset.searchStudy;
        const rulingNo = go.dataset.searchRuling;
        elSearchDropdown.classList.remove('open');
        openLaw(lid, aid).then(() => {
          if (!panel) return;
          openArticleData(`${lid}:${aid}`, panel);
          if (!rulingNo) return;
          // 判解清單可能很長（如憲法第7條175筆）：自動找到該則、展開並捲到它。
          const want = rulingNo.replace(/\s/g, '');
          let tries = 0;
          const locate = () => {
            const item = [...elDrawerBody.querySelectorAll('.ruling-item[data-rno]')]
              .find((el) => el.dataset.rno.replace(/\s/g, '') === want);
            if (!item) { if (++tries < 20) setTimeout(locate, 150); return; }
            const body = item.querySelector('.ruling-body.clamp');
            if (body) body.classList.remove('clamp');
            item.style.outline = '2px solid var(--accent)';
            item.style.outlineOffset = '2px';
            item.scrollIntoView({ block: 'center' });
            setTimeout(() => { item.style.outline = ''; item.style.outlineOffset = ''; }, 4000);
          };
          setTimeout(locate, 100);
        });
        return;
      }
      const goLaw = e.target.closest('[data-search-law]');
      if (goLaw) {
        elSearchDropdown.classList.remove('open');
        openLaw(goLaw.dataset.searchLaw);
      }
    });

    // Global Keyboard Shortcuts (Mac)
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        elOmniSearch.focus();
        elOmniSearch.select();
      } else if (e.key === 'Escape') {
        elSearchDropdown.classList.remove('open');
        hideSelectionUI();
        hideEditHighlightPopover();
        $('insertMenu').classList.remove('open');
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
        document.querySelectorAll('details.dd[open]').forEach((d) => { d.open = false; });
        if (IS_LABOR) {
          // L13：顯示選單與勞動強化面板（判決關鍵字等）可用 Esc 收起
          document.querySelectorAll('.labor-l2-backdrop').forEach((m) => m.remove());
        }
      }
    });

    // Reading Pane Click Delegation
    elReadingContainer.addEventListener('click', (e) => {
      // Sticky notes (edit / fold / color / delete)
      if (e.target.closest('.sticky')) { handleStickyClick(e); return; }

      // 命令連結（勞基法條文 → 施行細則、請假規則等）
      const regLink = e.target.closest('[data-open-reg]');
      if (regLink) { const [rl, ra] = regLink.dataset.openReg.split(':'); openLaw(rl, ra); return; }

      // 條文下方資料晶片（判解／考題／比較法／函釋…）→ 直接開條文側欄該項資料，中央不移動
      const sChip = e.target.closest('[data-study-toggle]');
      if (sChip) {
        const k = sChip.dataset.artKey, panel = sChip.dataset.studyToggle;
        if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey === k && app.sideView === panel) closeDrawer();
        else openArticleData(k, panel, { noIndex: true }); // L35 晶片不自動開左欄
        return;
      }
      if (e.target.closest('[data-law-exam-toggle]')) { toggleLawExamTab(); return; }
      const lek = e.target.closest('[data-law-exam-kind]');
      if (lek) { app.lawExam.kind = Number(lek.dataset.lawExamKind); renderLawExamBody(false); return; }
      if (e.target.closest('[data-law-exam-more]')) { renderLawExamBody(true); return; }
      if (e.target.closest('.exam-q, [data-exam-open]') && handleExamClick(e)) return;
      if (e.target.closest('.study-panel') && !e.target.closest('a.xref-link')) {
        if (handleStudyClick(e)) return;
      }

      // Attachments (手繪圖 / 心智圖 / 圖片)
      const attTile = e.target.closest('[data-open-att]');
      if (attTile) { openAttachment(attTile.dataset.artKey, attTile.dataset.openAtt, attTile.dataset.attType); return; }

      // Cross-reference link click -> Open Split Peek Drawer
      const xref = e.target.closest('a.xref-link');
      if (xref) {
        e.preventDefault();
        elXrefTooltip.classList.remove('open');
        // Alt／⌘／Ctrl＋點擊：在中央開啟被引用條文；一般點擊：側欄法條對照，中央不移動
        if (e.altKey || e.metaKey || e.ctrlKey) openLaw(xref.dataset.law, xref.dataset.art);
        else peekArticle(xref.dataset.law, xref.dataset.art);
        return;
      }

      // Custom link chip -> Open Split Peek Drawer
      const clChip = e.target.closest('[data-peek-law]');
      if (clChip) {
        peekArticle(clChip.dataset.peekLaw, clChip.dataset.peekArt);
        return;
      }

      // Existing highlight clicked (only when no active text selection)
      const mark = e.target.closest('mark.hl');
      if (mark && window.getSelection().isCollapsed) {
        const card = mark.closest('.article-card');
        if (card) {
          openEditHighlightPopover(mark, card.dataset.artKey);
          return;
        }
      }


      // 條號螢光筆
      const noEl = e.target.closest('[data-no-hl]');
      if (noEl) {
        document.querySelectorAll('.no-hl-pop').forEach((x) => x.remove());
        const key2 = noEl.dataset.noHl;
        const cur = noHlMap()[key2] || '';
        const pop = document.createElement('div');
        pop.className = 'no-hl-pop';
        pop.innerHTML = (window.SixLawsPalette ? SixLawsPalette.dotsHTML('data-no-pick', cur) : '')
          + '<button type="button" class="no-hl-clear" data-no-clear="1">清除</button>';
        document.body.appendChild(pop);
        const r = noEl.getBoundingClientRect();
        pop.style.left = Math.min(r.left, innerWidth - 290) + 'px';
        pop.style.top = (r.bottom + 6) + 'px';
        pop.addEventListener('click', (ev) => {
          const pick = ev.target.closest('[data-no-pick]');
          const clr = ev.target.closest('[data-no-clear]');
          if (!pick && !clr) return;
          const m = noHlMap();
          if (clr) delete m[key2]; else m[key2] = pick.dataset.noPick;
          try { localStorage.setItem(NO_HL_KEY, JSON.stringify(m)); } catch (_) {}
          document.querySelectorAll(`[data-no-hl="${CSS.escape(key2)}"]`).forEach((el) => {
            el.classList.toggle('no-hl', !!m[key2]);
            el.style.background = m[key2] ? SixLawsPalette.get(m[key2]).hex : '';
          });
          pop.remove();
        });
        setTimeout(() => document.addEventListener('click', function off(ev2) {
          if (!pop.contains(ev2.target)) { pop.remove(); document.removeEventListener('click', off); }
        }), 0);
        return;
      }

      // Edit 條文主旨
      const subj = e.target.closest('[data-edit-title]');
      if (subj) {
        const key = subj.dataset.editTitle;
        const [lid, aid] = key.split(':');
        app.editingTitleTarget = { lawId: lid, artId: aid, key };
        const lawName = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
        $('titleEditArtLabel').textContent = `${lawName} 第 ${aid} 條`;
        $('titleEditInput').value = getDisplayTitle(lid, aid);
        openModal('titleEditModal');
        setTimeout(() => $('titleEditInput').focus(), 50);
        return;
      }

      // Highlight memo chip click
      const hmChip = e.target.closest('[data-open-hl-memo]');
      if (hmChip) {
        openHighlightMemoModal(hmChip.dataset.artKey, hmChip.dataset.openHlMemo);
        return;
      }

      // Inline note box click
      const noteBox = e.target.closest('[data-open-note]');
      if (noteBox) {
        openInspector(noteBox.dataset.openNote, 'note');
        return;
      }

      // Cloze Mode: tap blank or eye to toggle reveal
      const blankBtn = e.target.closest('[data-reveal-blank]');
      if (blankBtn) {
        const bid = blankBtn.dataset.revealBlank;
        if (app.reciteRevealedBlanks.has(bid)) app.reciteRevealedBlanks.delete(bid);
        else app.reciteRevealedBlanks.add(bid);
        const card = blankBtn.closest('.article-card');
        if (card) rerenderArticleCard(card.dataset.lawId, card.dataset.artId);
        return;
      }
      const fullMask = e.target.closest('[data-toggle-full-reveal]');
      if (fullMask) {
        const k = fullMask.dataset.toggleFullReveal;
        app.reciteRevealedArts.add(k);
        const [lid, aid] = k.split(':');
        rerenderArticleCard(lid, aid);
        return;
      }

      // Article Action Buttons (📜 / 📋 / ★ / 📝 / 🔗 / 👁 / ✓)
      const actBtn = e.target.closest('[data-action]');
      if (actBtn) {
        const act = actBtn.dataset.action;
        const key = actBtn.dataset.artKey;
        const [lid, aid] = key.split(':');
        if (act === 'bookmark') {
          const on = Storage.toggleBookmark(key);
          rerenderArticleCard(lid, aid);
          showToast(on ? '★ 已加入重點書籤' : '已取消重點書籤');
        } else if (act === 'note') {
          openInspector(key, 'note');
        } else if (act === 'links') {
          openInspector(key, 'links');
        } else if (act === 'ink') {
          toggleInk(key);
        } else if (act === 'insert') {
          openInsertMenu(actBtn, key);
        } else if (act === 'copy') {
          copyArticleText(lid, aid, e.shiftKey);
        } else if (act === 'history' || act === 'history-drawer') {
          // 舊法／理由 → 條文側欄，中央正文與閱讀位置不動
          if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey === key && app.sideView === 'history') closeDrawer();
          else openArticleData(key, 'history');
        } else if (act === 'recite-reveal') {
          if (app.reciteRevealedArts.has(key)) app.reciteRevealedArts.delete(key);
          else app.reciteRevealedArts.add(key);
          rerenderArticleCard(lid, aid);
        } else if (act === 'recite-master') {
          Storage.toggleMastered(key);
          rerenderArticleCard(lid, aid);
          updateReciteStat();
        }
      }
    });

    // 條文側欄 Click Delegation（本條資料入口、返回、法條連結、考題…）
    elDrawerBody.addEventListener('click', (e) => {
      const back = e.target.closest('[data-side-back]');
      if (back) {
        if (back.dataset.sideBack === 'home') {
          app.sideView = 'home';
          if (app.sideKey) app.sideReturn = { key: app.sideKey, view: 'home' };
          app.drawerTab = 'article';
          renderDrawer();
        } else {
          returnToArticleData();
        }
        return;
      }
      const sideViewBtn = e.target.closest('[data-side-view]');
      if (sideViewBtn) {
        openArticleData(app.sideKey, sideViewBtn.dataset.sideView, { fromDrawer: true });
        return;
      }
      const sideTabBtn = e.target.closest('[data-side-tab]');
      if (sideTabBtn) {
        const t = sideTabBtn.dataset.sideTab;
        if (t === 'peek') {
          if (app.sideKey) app.sideReturn = { key: app.sideKey, view: app.sideView };
          app.drawerTab = 'peek';
          renderDrawer();
        } else {
          app.activeInspectorKey = app.sideKey || app.activeInspectorKey;
          app.drawerTab = t;
          renderDrawer();
        }
        return;
      }
      if (e.target.closest('.exam-q, [data-exam-open]') && handleExamClick(e)) return;
      const regLink = e.target.closest('[data-open-reg]');
      if (regLink) {
        const [rl, ra] = regLink.dataset.openReg.split(':');
        peekArticle(rl, ra);
        return;
      }
      const basisLink = e.target.closest('[data-open-basis]');
      if (basisLink) {
        const bl = basisLink.dataset.openBasis, ba = basisLink.dataset.art;
        if (ba) peekArticle(bl, ba);
        else Engine.loadLaw(bl).then((l) => {
          const first = l._artList.find((a) => !a.d);
          if (first) peekArticle(bl, first.id);
        }).catch(() => {});
        return;
      }
      const xref = e.target.closest('a.xref-link');
      if (xref) {
        e.preventDefault();
        if (e.altKey || e.metaKey || e.ctrlKey) openLaw(xref.dataset.law, xref.dataset.art);
        else peekArticle(xref.dataset.law, xref.dataset.art);
        return;
      }
      const pBtn = e.target.closest('[data-peek-law]');
      if (pBtn) {
        peekArticle(pBtn.dataset.peekLaw, pBtn.dataset.peekArt);
        return;
      }
      const hmBtn = e.target.closest('[data-open-hl-memo]');
      if (hmBtn) {
        openHighlightMemoModal(hmBtn.dataset.artKey, hmBtn.dataset.openHlMemo);
        return;
      }
      const noteBox = e.target.closest('[data-open-note]');
      if (noteBox) {
        openInspector(noteBox.dataset.openNote, 'note');
      }
    });

    // 條文側欄分頁：本條資料／法條對照／筆記／互連（切換不移動中央）
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.dtab;
        if (t === 'article' && !app.sideKey) { openSidePanel(); return; }
        if (t === 'peek' && app.drawerTab === 'article' && app.sideKey) {
          app.sideReturn = { key: app.sideKey, view: app.sideView };
        }
        if ((t === 'note' || t === 'links') && !app.activeInspectorKey) {
          app.activeInspectorKey = app.sideKey || centralArticleKey();
        }
        app.drawerTab = t;
        renderDrawer();
      });
    });

    // Desktop Hover Tooltip on Cross-Reference Links
    if (!app.isCoarsePointer) {
      elReadingContainer.addEventListener('mouseover', async (e) => {
        const xref = e.target.closest('a.xref-link');
        if (!xref) return;
        const lid = xref.dataset.law;
        const aid = xref.dataset.art;
        const lawMeta = app.lawMap.get(lid);
        if (!lawMeta) return;
        const title = getDisplayTitle(lid, aid);
        const cached = Engine.getCachedArticle(lid, aid);

        elXrefTooltip.innerHTML = `
          <div class="xref-tooltip-head">${Engine.escapeHTML(lawMeta.name)} 第 ${Engine.escapeHTML(aid)} 條</div>
          ${title ? `<div class="xref-tooltip-title">【${Engine.escapeHTML(title)}】</div>` : ''}
          <div class="xref-tooltip-body">${cached ? Engine.escapeHTML(cached.c) : '點擊即可於側欄法條對照閱讀全文...'}</div>
          <div class="xref-tooltip-hint">點擊：側欄法條對照　·　${/Mac/.test(navigator.platform) ? '⌥ 或 ⌘' : 'Alt 或 Ctrl'}＋點擊：在中央開啟</div>
        `;
        const rect = xref.getBoundingClientRect();
        elXrefTooltip.classList.add('open');
        const tw = elXrefTooltip.offsetWidth || 340;
        let left = Math.max(12, Math.min(window.innerWidth - tw - 12, rect.left));
        let top = rect.bottom + 8;
        if (top + 160 > window.innerHeight) top = Math.max(60, rect.top - elXrefTooltip.offsetHeight - 8);
        elXrefTooltip.style.left = `${left}px`;
        elXrefTooltip.style.top = `${top}px`;

        if (!cached) {
          Engine.loadLaw(lid).then((loaded) => {
            const a = loaded._artMap.get(aid);
            if (a && elXrefTooltip.classList.contains('open')) {
              const bodyDiv = elXrefTooltip.querySelector('.xref-tooltip-body');
              if (bodyDiv) bodyDiv.textContent = a.c;
            }
          }).catch(() => {});
        }
      });

      elReadingContainer.addEventListener('mouseout', (e) => {
        if (e.target.closest('a.xref-link')) {
          elXrefTooltip.classList.remove('open');
        }
      });
    }

    // 觸控裝置：title 提示無效且長按干擾，改 aria-label（桌機保留 hover 提示）
    if (app.isCoarsePointer) {
      const stripTitles = (root) => {
        const els = root.querySelectorAll ? root.querySelectorAll('[title]') : [];
        els.forEach((el) => { if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', el.getAttribute('title')); el.removeAttribute('title'); });
      };
      stripTitles(document);
      let tipTimer = null;
      new MutationObserver(() => { clearTimeout(tipTimer); tipTimer = setTimeout(() => stripTitles(document), 400); })
        .observe(document.body, { childList: true, subtree: true });
    }

    // Text Selection Listeners (Mac mouseup + iPad selectionchange)
    elReadingContainer.addEventListener('mouseup', () => {
      setTimeout(() => inspectCurrentSelection(true), 20);
    });
    let selPointerDown = false;
    document.addEventListener('pointerdown', () => { selPointerDown = true; }, true);
    document.addEventListener('pointerup', () => { selPointerDown = false; }, true);
    document.addEventListener('pointercancel', () => { selPointerDown = false; }, true);
    document.addEventListener('selectionchange', () => {
      clearTimeout(selDebounce);
      // 螢光模式＋觸控：等選取穩定（650ms 且手指已放開）才上色，避免只畫到第一詞
      const wait = (app.hlMode && app.isCoarsePointer) ? 650 : 140;
      const fire = () => {
        if (selPointerDown) { selDebounce = setTimeout(fire, 300); return; }
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          hideSelectionUI();
        } else if (app.isCoarsePointer || window.innerWidth <= 900) {
          inspectCurrentSelection(false);
        }
      };
      selDebounce = setTimeout(fire, wait);
    });

    // Highlight Popover & Touch Bar Color Pickers
    const onColorPick = (e) => {
      const btn = e.target.closest('[data-pick-color]');
      if (!btn) return;
      e.preventDefault();
      commitPendingHighlight(btn.dataset.pickColor, false);
    };
    elHlPopover.addEventListener('mousedown', (e) => e.preventDefault());
    elTouchHlBar.addEventListener('mousedown', (e) => e.preventDefault());
    penTap(elHlPopover, onColorPick);
    penTap(elTouchHlBar, onColorPick);

    $('btnHlAndNote').addEventListener('click', () => commitPendingHighlight(app.hlPresetColor, true));
    $('btnTouchHlNote').addEventListener('click', () => commitPendingHighlight(app.hlPresetColor, true));
    $('btnTouchHlCancel').addEventListener('click', () => {
      window.getSelection().removeAllRanges();
      hideSelectionUI();
    });
    $('btnTouchHlCopy')?.addEventListener('click', () => {
      if (app.pendingSel) Engine.copyTextSafe(app.pendingSel.text).then((ok) => showToast(ok ? '已複製選取文字' : '複製失敗'));
      window.getSelection().removeAllRanges(); hideSelectionUI();
    });
    $('btnHlCopy').addEventListener('click', () => {
      if (app.pendingSel) {
        Engine.copyTextSafe(app.pendingSel.text).then((ok) => showToast(ok ? '已複製選取文字' : '複製失敗'));
      }
      window.getSelection().removeAllRanges();
      hideSelectionUI();
    });

    // Existing Highlight Edit Popover
    elHlEditPopover.addEventListener('click', (e) => {
      const colBtn = e.target.closest('[data-edit-color]');
      if (colBtn && app.editingHl) {
        const { lawId, artId, hlId } = app.editingHl;
        Storage.updateHighlight(`${lawId}:${artId}`, hlId, { color: colBtn.dataset.editColor });
        rerenderArticleCard(lawId, artId);
        hideEditHighlightPopover();
        showToast('已變更畫線顏色');
      }
    });
    $('btnEditHlMemo').addEventListener('click', () => {
      if (!app.editingHl) return;
      const { lawId, artId, hlId } = app.editingHl;
      hideEditHighlightPopover();
      openHighlightMemoModal(`${lawId}:${artId}`, hlId);
    });
    $('btnDeleteHl').addEventListener('click', () => {
      if (!app.editingHl) return;
      const { lawId, artId, hlId } = app.editingHl;
      Storage.deleteHighlight(`${lawId}:${artId}`, hlId);
      rerenderArticleCard(lawId, artId);
      if (app.drawerOpen && app.drawerTab === 'note') renderNoteTab();
      hideEditHighlightPopover();
      showToast('已刪除畫線重點');
    });

    // Highlight Memo Modal Color Picker & Save
    $('hlMemoColorPicker')?.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-memo-color]');
      if (!dot || !app.memoEditingHl) return;
      app.memoEditingHl.color = dot.dataset.memoColor;
      document.querySelectorAll('#hlMemoColorPicker [data-memo-color]').forEach((b) =>
        b.classList.toggle('selected', b === dot)
      );
    });
    $('btnSaveHlMemo').addEventListener('click', () => {
      if (!app.memoEditingHl) return;
      const { lawId, artId, hlId, color } = app.memoEditingHl;
      const noteText = $('hlMemoTextarea').value.trim();
      Storage.updateHighlight(`${lawId}:${artId}`, hlId, { note: noteText, color });
      rerenderArticleCard(lawId, artId);
      if (app.drawerOpen && app.drawerTab === 'note') renderNoteTab();
      app.memoEditingHl = null;
      closeModal('hlMemoModal');
      showToast(noteText ? '重點註解已儲存' : '已更新畫線（無註解）');
    });

    // Custom 條文主旨 Modal Save & Reset
    $('btnSaveTitle').addEventListener('click', () => {
      if (!app.editingTitleTarget) return;
      const { lawId, artId, key } = app.editingTitleTarget;
      Storage.setCustomTitle(key, $('titleEditInput').value.trim());
      rerenderArticleCard(lawId, artId);
      closeModal('titleEditModal');
      showToast('已更新條文主旨');
    });
    $('btnResetTitle').addEventListener('click', () => {
      if (!app.editingTitleTarget) return;
      const { lawId, artId, key } = app.editingTitleTarget;
      Storage.setCustomTitle(key, '');
      rerenderArticleCard(lawId, artId);
      closeModal('titleEditModal');
      showToast('已恢復預設條文主旨');
    });

    // Close popovers when clicking outside
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.omni-search-wrap')) elSearchDropdown.classList.remove('open');
      if (elHlEditPopover.classList.contains('open') && !e.target.closest('#hlEditPopover') && !e.target.closest('mark.hl')) {
        hideEditHighlightPopover();
      }
    });

    // Settings Modal
    $('btnSettingsModal').addEventListener('click', () => {
      const build = (document.querySelector('meta[name="app-build"]') || {}).content || '';
      const info = $('appVersionInfo');
      if (info) info.textContent = `目前版本：${build}・法規收錄至民國 ${dataCutoff()}・共 ${IS_LABOR ? (app.laborSet.size + 1) + ' 部（含民法僱傭節錄）' : app.catalog.length + ' 部'}法規${location.protocol === 'file:' ? '・檔案模式（無同步）' : ''}`;
      refreshCacheStatus();
      refreshBackupStatus();
      openModal('settingsModal');
    });
    $('btnSyncModal').addEventListener('click', () => { refreshBackupStatus(); openModal('syncModal'); });
    if (window.SixLawsIrSearch) SixLawsIrSearch.init((lid, aid, panel) => {
      openLaw(lid, aid || null).then(() => {
        if (aid && panel) openArticleData(`${lid}:${aid}`, panel);
      });
    });
    $('btnIrSearch')?.addEventListener('click', () => { openModal('irSearchModal'); $('irKw')?.focus(); if (window.__irFillCats) window.__irFillCats(); });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.remove('open');
      });
    });

    $('segTheme').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      Storage.updateSettings({ theme: btn.dataset.val });
      applySettingsToDOM();
    });
    $('segFont').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      Storage.updateSettings({ font: btn.dataset.val });
      applySettingsToDOM();
    });
    $('segKwWeight').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      Storage.updateSettings({ kwWeight: btn.dataset.val });
      applySettingsToDOM();
    });
    $('kwCatGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-kw]');
      if (!btn) return;
      const cur = new Set(Array.isArray(Storage.getSettings().kwCats) ? Storage.getSettings().kwCats : ['logic', 'time']);
      if (cur.has(btn.dataset.kw)) cur.delete(btn.dataset.kw); else cur.add(btn.dataset.kw);
      Storage.updateSettings({ kwCats: Array.from(cur) });
      applySettingsToDOM();
      if (app.currentLaw) openLaw(app.currentLaw.id, null);
    });
    $('fontSizeSlider').addEventListener('input', (e) => {
      const sz = Number(e.target.value);
      Storage.updateSettings({ fontSize: sz });
      applySettingsToDOM();
    });
    $('lineHeightSlider')?.addEventListener('input', (e) => {
      Storage.updateSettings({ lineHeight: Number(e.target.value) });
      applySettingsToDOM();
    });
    $('chkDashDaily')?.addEventListener('change', (e) => {
      const cfg = Storage.getDashCfg(); cfg.dashDaily = e.target.checked; Storage.setDashCfg(cfg);
    });
    $('dashFormatSelect')?.addEventListener('change', (e) => {
      const cfg = Storage.getDashCfg(); cfg.dashFormat = e.target.value; Storage.setDashCfg(cfg);
    });
    $('dashThemeSelect')?.addEventListener('change', (e) => {
      const cfg = Storage.getDashCfg(); cfg.dashTheme = e.target.value; Storage.setDashCfg(cfg);
    });
    $('chkParaNums').addEventListener('change', (e) => {
      Storage.updateSettings({ showParaNums: e.target.checked });
      applySettingsToDOM();
      if (app.currentLaw) openLaw(app.currentLaw.id);
    });

    $('btnUpdateReload')?.addEventListener('click', () => location.reload());
    $('btnUpdateDismiss')?.addEventListener('click', () => {
      $('updateBanner')?.classList.remove('show');
      try { if (pendingUpdateVersion) sessionStorage.setItem('sixlaws_updateDismissed', pendingUpdateVersion); } catch (_) {}
    });
    $('btnInstallApp')?.addEventListener('click', async () => {
      if (!deferredInstallPrompt) { showToast('請用瀏覽器選單「加入主畫面／安裝應用程式」'); return; }
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice.catch(() => null);
      if (choice && choice.outcome === 'accepted') $('btnInstallApp').style.display = 'none';
      deferredInstallPrompt = null;
    });
    $('btnClearCache')?.addEventListener('click', async () => {
      if (!('caches' in window)) { showToast('此瀏覽器不支援離線快取'); return; }
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      localStorage.removeItem('sixlaws_cacheAllAt');
      showToast('已清除離線快取（筆記與畫線不受影響）');
      refreshCacheStatus();
    });

    // Offline Cache All Laws
    $('btnCacheAllOffline').addEventListener('click', async () => {
      if (location.protocol === 'file:' || window.AndroidBridge) {
        showToast('全部法規已內建於本機，無需快取！');
        return;
      }
      if (!('serviceWorker' in navigator)) {
        showToast('此瀏覽器不支援 Service Worker 離線快取');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const urls = app.catalog.map((l) => `./data/laws/${l.id}.json`);
      app.catalog.forEach((l) => {
        if (l.hasHistory) urls.push(`./data/history/${l.id}.json`);
        if (l.rulingCount) urls.push(`./data/rulings/${l.id}.json`);
        if (l.regs) urls.push(`./data/regs/${l.id}.json`);
      });
      urls.push('./data/grand.json', './data/ruling-index.json', './data/issues.json', './docs/guide/index.html');
      urls.push('./data/exams/index.json', './data/exams/refs.json', ...(Exams.index || []).map((m) => `./data/exams/${m.id}.json`));
      urls.push(...[...INTERP_LAWS].map((id) => `./data/interp/${id}.json`), './data/interp/basis.json', ...Array.from({length:8},(_,i)=>`./data/interp/copyright-${i}.json`));
      if (reg.active) {
        reg.active.postMessage({ type: 'CACHE_ALL_LAWS', urls });
        $('offlineCacheDesc').textContent = '開始離線快取全部法規、判解與修法理由...';
        showToast('開始快取全部法規、判解與修法理由...');
      }
    });

    // Export Scope Selector
    $('segExportScope')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      app.exportScope = btn.dataset.escope;
      document.querySelectorAll('#segExportScope .seg-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    });

    // Backup, Import & Sync
    $('btnExportJSON').addEventListener('click', () => {
      const n = Storage.audioCount ? Storage.audioCount() : 0;
      const includeAudio = !n || confirm(`備份包含 ${n} 段問題意識錄音嗎？\n確定＝含音檔（檔案較大）；取消＝不含音檔（筆記照常備份）`);
      Storage.exportJSON({ includeAudio }).then(() => { refreshBackupStatus(); showToast('已匯出 JSON 備份檔（含手繪圖、心智圖、圖片' + (n ? (includeAudio ? '、錄音' : '，不含錄音') : '') + '）'); });
    });
    $('btnImportJSON').addEventListener('click', () => $('importFileInput').click());
    $('importFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(reader.result);
          Storage.mergeIncoming(parsed, 'merge');
          await Storage.importAttachments(parsed);
          Palette.setLabels(Storage.getSettings().colorLabels);
          renderColorDots();
          applySettingsToDOM();
          if (app.currentLaw) openLaw(app.currentLaw.id);
          renderSidebar();
          closeModal('syncModal');
          showToast('✅ 筆記與重點已智慧合併匯入！');
        } catch (err) {
          showToast('匯入失敗：檔案格式錯誤');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('btnExportMD').addEventListener('click', () => {
      const onlyLaw = app.exportScope === 'current' && app.currentLaw ? app.currentLaw.id : null;
      Storage.exportMarkdown(app.lawMap, (lid, aid) => app.titleMap.get(`${lid}:${aid}`) || '', onlyLaw);
      showToast('已匯出 Markdown 學習筆記');
    });
    $('btnExportHTML')?.addEventListener('click', () => {
      const onlyLaw = app.exportScope === 'current' && app.currentLaw ? app.currentLaw.id : null;
      showToast('正在產生複習講義…');
      Storage.exportPrintableHTML(app.lawMap, (lid, aid) => app.titleMap.get(`${lid}:${aid}`) || '', onlyLaw, renderAttachmentForExport)
        .then(() => showToast('已匯出可列印複習講義（含手繪圖、心智圖）'));
    });

    $('btnLocalSyncNow').addEventListener('click', async () => {
      try {
        await Storage.syncWithLocalServer();
        Palette.setLabels(Storage.getSettings().colorLabels);
        renderColorDots();
        applySettingsToDOM();
        if (app.currentLaw) openLaw(app.currentLaw.id);
        renderSidebar();
        showToast('✅ 已與 Mac 完成雙向同步！');
      } catch (err) {
        showToast(`同步失敗：${err.message}`);
      }
    });

    let resizeAnchor = null, resizeTimer = null;
    // L13 勞動版旋轉/改尺寸跑位：平時記錄中央條文與其頂端偏移，
    // resize 後還原同一偏移（原作法每次對齊頂端+12 且錨點可能差一條，逐次往前退）。
    let laborAnchor = null, laborAnchorTimer = null;
    if (IS_LABOR) {
      // L16：錨點只供 resize 還原，捲動停頓後記錄即可；原作法每幀量測全部卡片，捲動跟不上手指
      elReadingScroll.addEventListener('scroll', () => {
        clearTimeout(laborAnchorTimer);
        laborAnchorTimer = setTimeout(() => {
          const key = centralArticleKey();
          const card = key && elReadingContainer.querySelector(`.article-card[data-art-key="${key}"]`);
          if (card) laborAnchor = { key, delta: card.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top };
        }, 160);
      }, { passive: true });
    }
    let lastWinW = window.innerWidth;
    window.addEventListener('resize', () => {
      updateBackdrop();
      // L18：iOS Safari 工具列收合只改高度、寬度不變，不做錨點還原捲動
      // （原作法書寫中把版面拉回去跳動）；手寫／編輯器開啟中同樣不還原
      const widthChanged = window.innerWidth !== lastWinW;
      lastWinW = window.innerWidth;
      if (!widthChanged || (document.documentElement.classList.contains('ink-lock') || document.documentElement.classList.contains('ink-open')) ||
          document.documentElement.classList.contains('editor-open')) return;
      if (!resizeAnchor) resizeAnchor = centralArticleKey();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (IS_LABOR && laborAnchor) {
          const restore = () => {
            const card = elReadingContainer.querySelector(`.article-card[data-art-key="${laborAnchor.key}"]`);
            if (card) elReadingScroll.scrollTop +=
              (card.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top) - laborAnchor.delta;
          };
          restore();
          [120, 350].forEach((ms) => setTimeout(restore, ms));
        } else {
          const card = resizeAnchor && elReadingContainer.querySelector(`.article-card[data-art-key="${resizeAnchor}"]`);
          if (card) elReadingScroll.scrollTop += card.getBoundingClientRect().top - elReadingScroll.getBoundingClientRect().top - 12;
        }
        resizeAnchor = null;
      }, 180);
    });
    bindNewFeatureEvents();
  }

  // =========================================================================
  // 十色螢光筆色票
  // =========================================================================
  const ATT_ICON = { drawing: '✏️', mindmap: '🌳', image: '🖼', pdf: '📄', ink: '✒️' };
  const ATT_NAME = { drawing: '手繪圖', mindmap: '心智圖', image: '圖片', pdf: 'PDF', ink: '條文手寫' };

  function renderColorDots() {
    const fill = (id, attr, sel) => { const el = $(id); if (el) el.innerHTML = Palette.dotsHTML(attr, sel); };
    { const el=$('hlPresetDots'); if(el) el.innerHTML=''; } // L33 上排色點列移除
    fill('hlPopoverDots', 'data-pick-color', null);
    fill('touchHlDots', 'data-pick-color', null);
    fill('hlEditDots', 'data-edit-color', null);
    fill('hlMemoDots', 'data-memo-color', app.memoEditingHl ? app.memoEditingHl.color : null);
  }

  const COLOR_DEFS = '顏色定義：橙＝定義、綠＝爭點、粉紅＝實務見解、黃＝重點、草橘黃＝分類；螢光五色黃＝重點、桃紅＝實務見解、青綠＝爭點、橙＝定義、紫＝分類。';
  function renderColorLabelGrid() {
    const labels = Storage.getSettings().colorLabels || {};
    $('colorLabelGrid').innerHTML = Palette.COLORS.map((c) => `
      <label class="color-label-item">
        <span class="color-dot c-${c.id}" style="cursor:default;"></span>
        <span class="color-label-name">${c.name}</span>
        <input type="text" class="text-input" data-color-label="${c.id}" value="${Engine.escapeHTML(labels[c.id] || '')}" placeholder="${Engine.escapeHTML(c.label)}" maxlength="8">
      </label>`).join('') + `<div class="setting-desc" style="grid-column:1/-1">${COLOR_DEFS}</div>`;
  }

  function applyColorLabels(labels) {
    Storage.updateSettings({ colorLabels: labels });
    Palette.setLabels(labels);
    renderColorDots();
    if (app.sidebarTab === 'study') renderStudyDashboard();
  }

  // =========================================================================
  // 判解 / 大法庭 / 問題意識 / 名詞解釋
  // =========================================================================
  // 憲釋數＝計數檔（v235 已套掛載收斂、含 shizi 補掛去重，與面板一致；不再另加 shiziCountFor 以免重複，
  // 也不用舊 art.rc/art.ri——那是收斂前數字）。判決數＝書冊判決＋判例（判例歸判決）
  function shiziCountOf(lawId, art, key) {
    const c = Study.rulingCountsFor(lawId, art.id);
    return c ? c.C : 0;
  }
  function xianfaCountOf(lawId, art, key) {
    const c = Study.rulingCountsFor(lawId, art.id);
    return c ? c.CJ : 0;
  }
  function impCountOf(lawId, art) {
    const c = Study.rulingCountsFor(lawId, art.id);
    return c ? c.imp : 0;
  }
  function judgmentCountOf(lawId, art) {
    const c = Study.rulingCountsFor(lawId, art.id);
    return (window.SixLawsBook ? SixLawsBook.countFor(lawId, art.id) : 0) + (c ? c.J : 0);
  }

  // L5 裁罰・期限逐條：只列引用本條的罰則/期限條文（或本條本身即罰則），不再每條列全法清單
  const _penCache = new Map();
  function _cnNum(s) {
    const d = { '零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9 };
    if (/^\d+$/.test(s)) return Number(s);
    let n = 0, cur = 0;
    for (const ch of s) {
      if (ch in d) cur = d[ch];
      else if (ch === '十') { n += (cur || 1) * 10; cur = 0; }
      else if (ch === '百') { n += (cur || 1) * 100; cur = 0; }
      else return NaN;
    }
    return n + cur;
  }
  function _artRefs(text) {
    const refs = new Set(); const re = /第([0-9一二三四五六七八九十百]+)條(?:之([0-9一二三四五六七八九十]+))?/g;
    let m; const hits = [];
    while ((m = re.exec(text || ''))) {
      const a = _cnNum(m[1]), b = m[2] ? _cnNum(m[2]) : null;
      if (!a) continue;
      // L11：「本法第十五條」指母法條文，不是本法第15條，不得掛裁罰・期限
      if (/本法$/.test((text || '').slice(Math.max(0, m.index - 2), m.index))) continue;
      hits.push({ a, b, end: re.lastIndex });
      refs.add(b ? `${a}-${b}` : String(a));
    }
    // 範圍「第X條至第Y條」展開；列舉續寫「、Y條」補入
    for (let i = 0; i + 1 < hits.length; i++) {
      const between = (text || '').slice(hits[i].end, hits[i + 1].end);
      if (/至/.test(between) && !hits[i].b && !hits[i + 1].b && hits[i + 1].a - hits[i].a > 0 && hits[i + 1].a - hits[i].a <= 40)
        for (let x = hits[i].a; x <= hits[i + 1].a; x++) refs.add(String(x));
    }
    const bare = /[、及]([0-9一二三四五六七八九十百]+)條(?:之([0-9一二三四五六七八九十]+))?/g;
    while ((m = bare.exec(text || ''))) {
      const a = _cnNum(m[1]), b = m[2] ? _cnNum(m[2]) : null;
      if (a) refs.add(b ? `${a}-${b}` : String(a));
    }
    return refs;
  }
  function penaltyFor(lawId, artId, items) {
    const law = items ? { id: lawId, items } : (app.currentLaw && app.currentLaw.id === lawId ? app.currentLaw : null);
    if (!law) return [];
    let cands = _penCache.get(lawId);
    if (!cands || items) {
      cands = (law.items || []).filter((it) => it.t === 'A' && !it.d &&
        !/施行日/.test(it.ti || '') &&
        (/罰則|罰鍰|公布|期限|期間/.test(it.ti || '') || /處新臺幣[^。]{0,30}罰鍰/.test(it.c || '')))
        .map((it) => ({ it, refs: _artRefs(it.c || '') }));
      if (!items) _penCache.set(lawId, cands);
    }
    return cands.filter((c) => c.it.id === artId || c.refs.has(artId)).map((c) => c.it);
  }

  function buildStudyRowHTML(lawId, art, key) {
    const rc = shiziCountOf(lawId, art, key);
    const xc = xianfaCountOf(lawId, art, key);
    const rg = Study.grandCountFor(key);
    const ri = impCountOf(lawId, art);
    const iqC = Study.issueCounts ? Study.issueCounts(key) : { real: Study.getIssues(key).length, auto: 0 };
    // L5 勞動版徽章口徑：真問題意識數（含我的）；函釋自動問題數在面板標題呈現
    const iq = (IS_LABOR ? iqC.real : Study.getIssues(key).length) + Storage.listFor('userIssues', key).length;
    const iqAuto = IS_LABOR ? iqC.auto : 0;
    const ec = Exams.countFor(key);
    const icc = window.SixLawsInterp && SixLawsInterp.countsFor ? SixLawsInterp.countsFor(lawId, art.id) : { valid: 0, obsolete: 0 };
    const ic = icc.valid;
    const rgc = window.SixLawsInterp ? SixLawsInterp.regsCountFor(lawId, art.id) : 0;
    const scc = window.SixLawsInterp ? SixLawsInterp.scopeCountFor(lawId, art.id) : 0;
    const open = (app.drawerOpen && app.drawerTab === 'article' && app.sideKey === key) ? app.sideView : app.openStudy.get(key);
    const chip = (panel, label, n, extra = '') => `<button class="study-chip${open === panel ? ' active' : ''}${n ? ' has' : ''}" data-study-toggle="${panel}" data-art-key="${key}">${label}${n ? ` <b>${n}</b>` : ''}${extra}</button>`;
    const fx = window.SixLawsForeign ? SixLawsForeign.countFor(lawId, art.id) : 0;
    const bk = judgmentCountOf(lawId, art);
    const uc = window.SixLawsUflb ? SixLawsUflb.countFor(key) : 0;
    if (!rc && !xc && !rg && !ic && !rgc && !scc && !fx && !bk && !uc && !IS_LABOR) return '';
    if (IS_LABOR) {
      // L9（2026-12-25 Arny 定案）：司法／行政只作左欄分頁，條文旁回復 L7 按鈕列（無分組標籤）
      return `<div class="study-row">
      ${(ic || icc.obsolete) ? chip('interp', '📩 函釋', ic, icc.obsolete ? `<span class="chip-obs" title="已不適用函釋">+${icc.obsolete}不適用</span>` : '') : ''}
      ${rgc ? chip('regs', '📂 命令', rgc) : ''}
      ${scc ? chip('scope', SixLawsInterp.scopeLabelFor(lawId, art.id), scc) : ''}
      ${bk ? chip('book', '📕 判決', bk) : ''}
      ${uc ? chip('uflb', '⚖ 裁決', uc) : ''}
      ${(rc + xc) ? chip('rulings', '⚖️ 憲釋', rc + xc) : ''}
      ${rg ? chip('grand', '🔨 大法庭', rg) : ''}
      ${penaltyFor(lawId, art.id).length ? chip('penalty', '⚠ 裁罰・期限', penaltyFor(lawId, art.id).length) : ''}
      ${fx ? chip('foreign', `${SixLawsForeign.flagFor(lawId, art.id)} 比較`, fx).replace('class="study-chip', 'class="study-chip chip-foreign') : ''}
    </div>`;
    }
    return `<div class="study-row">
      ${scc ? chip('scope', SixLawsInterp.scopeLabelFor(lawId, art.id), scc) : ''}
      ${bk ? chip('book', '📕 判決', bk) : ''}
      ${(rc + xc) ? chip('rulings', '⚖️ 憲釋', rc + xc, ri ? `<span class="chip-imp" title="重要">★${ri}</span>` : '') : ''}
      ${rg ? chip('grand', '🔨 大法庭', rg) : ''}
      ${uc ? chip('uflb', '⚖ 裁決', uc) : ''}
      ${(ic || icc.obsolete) ? chip('interp', '📩 函釋', ic, icc.obsolete ? `<span class="chip-obs" title="已不適用函釋">+${icc.obsolete}不適用</span>` : '') : ''}
      ${rgc ? chip('regs', '📂 命令', rgc) : ''}
      ${fx ? chip('foreign', `${SixLawsForeign.flagFor(lawId, art.id)} 比較`, fx) : ''}
    </div>`;
  }

  function toggleStudyPanel(key, panel) {
    openArticleData(key, panel);
  }

  async function studyPanelInner(lawId, art, key, panel) {
    if (panel === 'rulings' || panel === 'xianfa' || panel === 'grand' || panel === 'book') {
      const all = await Study.loadRulings(lawId);
      const mine = (all[art.id] || []).slice();
      if (panel === 'book') {
        // 判例歸判決：書冊判決之後附本條判例（原判例標示保留）
        const bookHTML = window.SixLawsBook ? SixLawsBook.panelHTML(lawId, art.id) : '';
        const bookKeys = window.SixLawsBook && SixLawsBook.caseKeysFor ? SixLawsBook.caseKeysFor(lawId, art.id) : new Set();
        const prec = mine.filter((r) => r.ty === 'J' && !(window.SixLawsBook && SixLawsBook.caseKey && bookKeys.has(SixLawsBook.caseKey(r.no))));
        if (!prec.length) return bookHTML;
        const precHTML = Study.renderRulingsHTML(prec, {
          filter: 'all', hideAbolished: app.hideAbolished,
          marks: (no) => Storage.getRulingMark(no)
        });
        return (bookHTML && !bookHTML.includes('本條無資料') ? bookHTML : '') +
          `<div class="fk-kind">【判例】（${prec.length}）</div>` + precHTML;
      }
      let list;
      if (panel === 'grand') {
        list = mine.filter((r) => r.ty === 'G');
        const seenNo = new Set(list.map((r) => r.no));
        for (const g of Study.grandFor(key)) if (!seenNo.has(g.no)) list.push(g);
        if (!list.length) return '<div class="empty-hint" style="padding:10px;">本條無大法庭裁定。</div>';
        return Study.renderRulingsHTML(list, {
          filter: 'G', hideAbolished: app.hideAbolished,
          marks: (no) => Storage.getRulingMark(no)
        });
      }
      // 憲釋合併：釋字＋憲判同列（依號碼排序由 renderRulingsHTML 處理），資料/掛載不動
      list = mine.filter((r) => r.ty === 'C' || r.ty === 'CJ');
      const seenNo = new Set(list.map((r) => r.no));
      for (const ty of ['C', 'CJ']) for (const g of Study.shiziFor(key, ty)) if (!seenNo.has(g.no)) { seenNo.add(g.no); list.push(g); }
      if (!list.length) return '<div class="empty-hint" style="padding:10px;">本條無憲釋（釋字／憲法法庭）。</div>';
      let filter = app.rulingFilter.get(key) || 'all';
      if (!['all', 'star', 'C', 'CJ'].includes(filter)) filter = 'all';
      return Study.renderRulingsHTML(list, {
        filter, hideAbolished: app.hideAbolished,
        marks: (no) => Storage.getRulingMark(no)
      });
    }
    if (panel === 'penalty') {
      // 裁罰與期限聚合：本法罰則/期限相關條文（依主旨與條文關鍵字），點選對照閱讀
      const law = await Engine.loadLaw(lawId);
      const hits = penaltyFor(lawId, art.id, law.items);
      if (!hits.length) return '<div class="empty-hint" style="padding:10px;">本條未查得直接相關的罰則或期限條文。</div>';
      return '<div class="fk-kind">【本條相關裁罰與期限】（' + hits.length + '）</div>' + hits.map((it) =>
        `<button class="search-item" data-peek-law="${lawId}" data-peek-art="${it.id}"><div class="search-item-head"><span class="search-item-law">第 ${Engine.escapeHTML(it.id)} 條</span>${it.ti ? `<span class="search-item-title">【${Engine.escapeHTML(it.ti)}】</span>` : ''}</div><div class="search-item-snippet">${Engine.escapeHTML((it.c || '').slice(0, 72).replace(/\n/g, ' '))}…</div></button>`).join('');
    }
    if (panel === 'uflb') { if (!window.SixLawsUflb) return ''; await SixLawsUflb.load(); return SixLawsUflb.panelHTML(key); }
    if (panel === 'issues') return Study.renderIssuesHTML(key, Storage.listFor('userIssues', key));
    if (panel === 'exams') return Exams.articlePanelHTML(key, Storage.getExamMark, lawShortName);
    if (panel === 'interp') return window.SixLawsInterp ? SixLawsInterp.panelHTML(lawId, art.id) : '';
    if (panel === 'regs') return window.SixLawsInterp ? SixLawsInterp.regsPanelHTML(lawId, art.id) : '';
    if (panel === 'scope') return window.SixLawsInterp ? SixLawsInterp.scopeHTML(lawId, art.id) : '';
    if (panel === 'foreign') return window.SixLawsForeign ? SixLawsForeign.panelHTML(lawId, art.id, art.ti || '') : '';
    return '';
  }

  function lawShortName(l) {
    const law = app.lawMap.get(l);
    return law ? ((law.shorts && law.shorts.find((x) => x.length >= 2)) || law.name) : l;
  }

  function keyLabel(k) {
    const [l, a] = k.split(':');
    const law = app.lawMap.get(l);
    const short = law ? ((law.shorts && law.shorts[0]) || law.name) : l;
    return `${short}§${a}`;
  }

  async function fillStudyPanel(card, lawId, art, key, panel) {
    const html = await studyPanelInner(lawId, art, key, panel);
    const box = card.querySelector('.study-panel-body');
    if (box) box.innerHTML = html;
  }

  async function renderStudyTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">點條文下方的資料晶片（判解／考題／函釋…），即可在此詳細閱讀。</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;
    const title = getDisplayTitle(lawId, artId, art.ti);
    const [r, i] = await Promise.all([
      studyPanelInner(lawId, art, key, 'rulings'),
      studyPanelInner(lawId, art, key, 'issues')
    ]);
    elDrawerBody.innerHTML = `
      <div style="margin-bottom:10px;">
        <div style="font-size:12.5px;color:var(--text-muted);">${Engine.escapeHTML(law.name)}</div>
        <div style="font-size:16px;font-weight:700;color:var(--accent);">${Engine.escapeHTML(art.no)} ${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
      </div>
      <div class="section-heading"><span>💡 問題意識</span></div>
      <div class="study-panel-body" data-panel-kind="issues" data-art-key="${key}">${i}</div>
      <div class="section-heading"><span>⚖️ 釋字</span></div>
      <div class="study-panel-body" data-panel-kind="rulings" data-art-key="${key}">${r}</div>`;
  }

  /** Shared click handling inside study panels (inline cards and drawer). */
  function handleStudyClick(e) {
    const panelEl = e.target.closest('.study-panel, .study-panel-body');
    if (!panelEl) return false;
    const card = e.target.closest('.article-card');
    const key = card ? card.dataset.artKey : (e.target.closest('[data-art-key]') || {}).dataset?.artKey || app.activeInspectorKey;
    const refresh = () => {
      if (!key) return;
      const [lid, aid] = key.split(':');
      rerenderArticleCard(lid, aid);
      if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey === key) renderDrawer();
    };
    const fBtn = e.target.closest('[data-rfilter]');
    if (fBtn) { app.rulingFilter.set(key, fBtn.dataset.rfilter); refresh(); return true; }
    const hideAb = e.target.closest('[data-rhideab]');
    if (hideAb) { app.hideAbolished = hideAb.checked; refresh(); return true; }
    const star = e.target.closest('[data-rstar]');
    if (star) {
      const no = star.dataset.rstar;
      const cur = Storage.getRulingMark(no) || {};
      Storage.setRulingMark(no, { star: !cur.star });
      showToast(!cur.star ? '★ 已標為我的重要判解' : '已取消標記');
      refresh();
      return true;
    }
    const rnote = e.target.closest('[data-rnote]');
    if (rnote) {
      const no = rnote.dataset.rnote;
      const cur = Storage.getRulingMark(no) || {};
      openForm({
        title: '判解筆記', sub: no, l1: '我的筆記（爭點、考點、與他號判解比較…）', v1: cur.note || '', single: true,
        onSave: (v1) => { Storage.setRulingMark(no, { note: v1 }); refresh(); showToast('已儲存判解筆記'); }
      });
      return true;
    }
    const exp = e.target.closest('[data-rexpand]');
    if (exp && !e.target.closest('a')) { exp.classList.toggle('clamp'); return true; }
    const addIssue = e.target.closest('[data-uissue-add]');
    if (addIssue && key) { openIssueForm(key); return true; }
    const edIssue = e.target.closest('[data-uissue-edit]');
    if (edIssue && key) { openIssueForm(key, edIssue.dataset.uissueEdit); return true; }
    const delIssue = e.target.closest('[data-uissue-del]');
    if (delIssue && key) {
      if (confirm('刪除這則問題意識？')) { Storage.removeFrom('userIssues', key, delIssue.dataset.uissueDel); refresh(); }
      return true;
    }
    return false;
  }

  function openIssueForm(key, id = null) {
    const cur = id ? Storage.listFor('userIssues', key).find((x) => x.id === id) : null;
    const [lid, aid] = key.split(':');
    const law = app.lawMap.get(lid);
    openForm({
      title: id ? '編輯問題意識' : '新增問題意識',
      sub: `${law ? law.name : lid} 第 ${aid} 條`,
      l1: '問題（例：本條「權利」是否包含純粹經濟上損失？）', v1: cur ? cur.text : '',
      l2: '我的解答／思考方向（可留白，支援 [[民184]] 連結）', v2: cur ? (cur.answer || '') : '',
      onSave: (v1, v2) => {
        if (!v1.trim()) return;
        if (cur) Storage.updateIn('userIssues', key, id, { text: v1.trim(), answer: v2.trim() });
        else Storage.addTo('userIssues', key, { text: v1.trim(), answer: v2.trim() });
        rerenderArticleCard(lid, aid);
        if (app.drawerOpen && app.drawerTab === 'article' && app.sideKey === key) { renderDrawer().then(() => { const els = elDrawerBody.querySelectorAll('[data-uissue-edit]'); const last = els[els.length - 1]; if (last) last.scrollIntoView({ block: 'center' }); }); }
        showToast('已儲存問題意識');
      }
    });
  }

  function openForm({ title, sub = '', l1 = '', v1 = '', l2 = '', v2 = '', single = false, onSave }) {
    $('formModalTitle').textContent = title;
    $('formModalSub').textContent = sub;
    $('formLabel1').textContent = l1;
    $('formInput1').value = v1;
    $('formLabel2').textContent = l2;
    $('formInput2').value = v2;
    $('formLabel2').style.display = single ? 'none' : '';
    $('formInput2').style.display = single ? 'none' : '';
    app.formHandler = onSave;
    openModal('formModal');
    setTimeout(() => $('formInput1').focus(), 60);
  }


  // ---- Sidebar: 本法索引（左欄＝目前這部法全體的該類內容，右欄＝目前條文） ----
  // 分類：判決（含判例）／釋字（不含判例）／大法庭／考題
  const INDEX_VIEW_META = [
    ['book', '📕 判決'], ['shizi', '⚖️ 憲釋'], ['grand', '🔨 大法庭'], ['exams', '🎯 考題']
  ];
  // L9 勞動版「司法」分頁小類（裁決獨立小類，與判決分開呈現）
  const JUDICIAL_META = [
    ['book', '📕 判決'], ['shizi', '⚖️ 憲釋'], ['grand', '🔨 大法庭'], ['uflb', '⚖ 裁決']
  ];
  let _indexSeq = 0;
  async function renderLawIndexSidebar() {
    const seq = ++_indexSeq;
    const lawId = app.indexLawId || (app.currentLaw && app.currentLaw.id);
    const judicial = IS_LABOR && app.sidebarTab === 'judicial';
    const view = (judicial ? JUDICIAL_META : INDEX_VIEW_META).some(([v]) => v === app.indexView) ? app.indexView : (judicial ? 'book' : 'grand');
    if (!lawId) { elSidebarBody.innerHTML = '<div class="empty-hint">先在中央選擇一部法規，左欄會顯示該法全體的索引清單。</div>'; return; }
    elSidebarBody.innerHTML = '<div class="empty-hint">載入本法索引中...</div>';
    let law;
    try { law = (app.currentLaw && app.currentLaw.id === lawId) ? app.currentLaw : await Engine.loadLaw(lawId); }
    catch (e) { elSidebarBody.innerHTML = `<div class="empty-hint">載入失敗，請檢查網路後再點一次。</div>`; return; }
    try {
      const jobs = [Study.loadGrand(), Study.loadShizi(), Study.loadRulingCounts()];
      if (window.SixLawsBook) jobs.push(SixLawsBook.loadLaw(lawId));
      if (window.SixLawsExams) jobs.push(SixLawsExams.loadRefs(), SixLawsExams.loadBylaw(), SixLawsExams.loadIndex());
      if (view === 'shizi') jobs.push(Study.loadRulingIndex());
      if (view === 'uflb' && window.SixLawsUflb) jobs.push(SixLawsUflb.load());
      await Promise.all(jobs);
    } catch (_) {}
    if (seq !== _indexSeq || (app.sidebarTab !== view && !(judicial && app.sidebarTab === 'judicial'))) return;
    const esc = Engine.escapeHTML;
    const label = ((judicial ? JUDICIAL_META : INDEX_VIEW_META).find(([v]) => v === view) || [])[1] || view;
    const explicitKey = explicitArticleKey();
    const curKey = explicitKey && explicitKey.startsWith(lawId + ':') ? explicitKey
      : (view !== 'exams' && app.sideKey && app.sideKey.startsWith(lawId + ':') ? app.sideKey : null);
    let total = 0, listHTML = '';
    if (view === 'grand') {
      // 只顯示涉及目前這部法的大法庭（如公司法 3 則），非 85 則全體
      const grand = (await Study.loadGrand()).filter((g) => (g.arts || []).some((k) => k.startsWith(lawId + ':')));
      total = grand.length;
      listHTML = grand.map((g) => {
        const arts = (g.arts || []).filter((k) => k.startsWith(lawId + ':'));
        const active = arts.includes(curKey) ? ' index-active' : '';
        return `<div class="grand-card${active}">
          <div class="study-card-head"><span>${esc(g.sys)}｜${esc(g.short)}</span><span style="font-size:11px;color:var(--text-muted);">${esc(g.date || '')}</span></div>
          <div class="study-card-text clamp3">${esc(g.main || g.issue || '')}</div>
          <div class="grand-refs">${arts.map((k) => `<span class="mini-ref${k === curKey ? ' index-cur' : ''}" data-jump-key="${k}" data-open-study="grand">${esc(keyLabel(k))}</span>`).join('')}<a href="${esc(g.url || '#')}" target="_blank" rel="noopener" class="mini-ref ext">全文 ↗</a></div>
        </div>`;
      }).join('');
    } else if (view === 'shizi') {
      // 憲釋合併：目前這部法的釋字＋憲判同列（釋字依號、憲判依年號接續），不含判例/大法庭
      const idx = (await Study.loadRulingIndex())
        .filter((r) => r[2] === lawId && (r[1] === 'C' || r[1] === 'CJ'));
      const numOf = (r) => {
        const m = String(r[0]).match(/(\d+)\s*年憲判字第\s*(\d+)\s*號/);
        if (m) return 100000 + Number(m[1]) * 1000 + Number(m[2]);
        const n = String(r[0]).match(/第\s*(\d+)\s*號/);
        return n ? Number(n[1]) : 0;
      };
      idx.sort((a, b) => numOf(a) - numOf(b) || String(a[3]).localeCompare(String(b[3]), 'zh-Hant', { numeric: true }));
      total = idx.length;
      const shown = idx.slice(0, 600);
      listHTML = shown.map((r) => {
        const k = `${r[2]}:${r[3]}`;
        return `<button class="study-card${k === curKey ? ' index-active' : ''}" data-jump-key="${k}" data-open-study="rulings">
          <div class="study-card-head"><span>${esc(r[0])}</span><span class="rbadge ${(Study.TYPE_META[r[1]] || {}).cls || ''}">${(Study.TYPE_META[r[1]] || {}).short || r[1]}</span></div>
          <div class="study-card-text">第 ${esc(r[3])} 條${r[4] ? '｜' + esc(r[4]) : ''}</div></button>`;
      }).join('') + (idx.length > shown.length ? `<div class="empty-hint">共 ${idx.length} 筆，先顯示前 ${shown.length} 筆；點條文晶片可在右欄看該條全部。</div>` : '');
    } else if (view === 'uflb') {
      // 裁決：目前這部法掛載的不當勞動行為裁決（去重），點選跳掛載條文並開裁決面板
      const all = window.SixLawsUflb ? await SixLawsUflb.load() : [];
      const mine = all.filter((e) => (e.arts || []).some((k) => k.startsWith(lawId + ':')))
        .sort((a, b) => String(b.date || b.y).localeCompare(String(a.date || a.y)));
      total = mine.length;
      listHTML = mine.map((e) => {
        const k = (e.arts || []).find((x) => x.startsWith(lawId + ':'));
        return `<button class="study-card${k === curKey ? ' index-active' : ''}" data-jump-key="${esc(k)}" data-open-study="uflb">
          <div class="study-card-head"><span>${esc(e.no)}</span><span class="index-count">${esc(e.date || (e.y + '年'))}${e.res ? '・' + esc(e.res) : ''}</span></div>
          <div class="study-card-text clamp3">${esc(e.gist || e.main || '')}</div>
          <div class="study-card-text">第 ${esc(k.split(':')[1])} 條</div></button>`;
      }).join('');
    } else if (view === 'exams') {
      // 考題左欄依年份、不分科：未選條文＝本法所有考題；選條文＝只該條考題
      const refs = await Exams.loadRefs();
      const raw = curKey
        ? (refs[curKey] || []).map(([pid, n]) => [pid, n, [[curKey.split(':')[1], '']]])
        : Exams.lawList(lawId);
      const items = raw.map(([pid, n, arts]) => ({ pid, n, arts, meta: Exams.meta(pid) }))
        .filter((x) => x.meta)
        .sort((a, b) => (b.meta.roc || 0) - (a.meta.roc || 0) || String(a.pid).localeCompare(String(b.pid)) || a.n - b.n);
      total = items.length;
      let lastYear = null;
      listHTML = items.map((x) => {
        let head = '';
        if (x.meta.roc !== lastYear) {
          lastYear = x.meta.roc;
          head = `<div class="search-group-title exam-year-head">${esc(String(lastYear))} 年（${items.filter((y) => y.meta.roc === lastYear).length} 題）</div>`;
        }
        const artRefs = (x.arts || []).map(([a]) => `§${a}`).join('、');
        return head + `<button class="study-card" data-exam-open="${esc(x.pid)}" data-exam-q="${x.n}">
          <div class="study-card-head"><span>${esc(Exams.paperLabel(x.meta, true))}</span><span class="index-count">第${x.n}題</span></div>
          <div class="study-card-text">${esc(law.name)} ${esc(artRefs)}</div></button>`;
      }).join('');
    } else {
      // 判決（含判例）：依目前這部法的條文列索引（中央條文依條號排序，左欄同序）
      const countOf = (art) => judgmentCountOf(lawId, art);
      const arts = law._artList || (law.items || []).filter((it) => it.t === 'A');
      const rows = arts.map((art) => [art, countOf(art)]).filter(([, n]) => n > 0);
      total = rows.reduce((a, [, n]) => a + n, 0);
      listHTML = rows.map(([art, n]) => {
        const k = `${lawId}:${art.id}`;
        const ti = getDisplayTitle(lawId, art.id, art.ti);
        return `<button class="study-card${k === curKey ? ' index-active' : ''}" data-jump-key="${k}" data-open-study="${view}">
          <div class="study-card-head"><span>${esc(String(art.no).replace(/\s/g, ''))}${ti ? `【${esc(ti)}】` : ''}</span><span class="index-count">${n}</span></div>
        </button>`;
      }).join('');
    }
    if (seq !== _indexSeq || (app.sidebarTab !== view && !(judicial && app.sidebarTab === 'judicial'))) return;
    const subTabs = judicial ? `<div class="labor-subtabs">${JUDICIAL_META.map(([v, l]) =>
      `<button type="button" class="filter-chip${v === view ? ' active' : ''}" data-index-view="${v}">${l}</button>`).join('')}</div>
      <div class="labor-subsearch"><input type="search" class="labor-side-q" placeholder="搜尋本小類（案號、關鍵字）"></div>` : '';
    elSidebarBody.innerHTML = `
      <div class="index-head">
        ${judicial ? `<div class="index-title">司法｜${esc(law.name)}</div>` : `<div class="index-title">${esc(law.name)}｜${esc(label)}索引</div>`}
        ${subTabs}
        <div class="index-sub">左欄：${view === 'exams' ? (curKey ? `第 ${esc(curKey.split(':')[1])} 條考題 ${total} 題（依年份）` : `本法所有考題 ${total} 題（依年份、不分科）`) : `${app.currentLaw ? app.currentLaw.name : '本法'}全體 ${total} 則`}・右欄：目前條文${curKey ? `（第 ${esc(curKey.split(':')[1])} 條）` : ''}</div>
      </div>
      ${listHTML || '<div class="empty-hint">本法目前沒有這項索引資料。</div>'}`;
    const sideQ = elSidebarBody.querySelector('.labor-side-q');
    if (sideQ) sideQ.addEventListener('input', () => {
      const q = sideQ.value.trim();
      elSidebarBody.querySelectorAll('.study-card, .grand-card').forEach((el) => {
        el.style.display = !q || el.textContent.includes(q) ? '' : 'none';
      });
    });
    const cur = elSidebarBody.querySelector('.index-active');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }

  // L9 勞動版「行政」分頁：函釋（索引全收）／命令（勞動法規命令）兩小類
  let _adminSeq = 0;
  async function renderLaborAdminSidebar() {
    const seq = ++_adminSeq;
    const esc = Engine.escapeHTML;
    const view = app.adminView === 'regs' ? 'regs' : 'interp';
    const subTabs = `<div class="labor-subtabs">${[['interp', '📩 函釋'], ['regs', '📂 命令']].map(([v, l]) =>
      `<button type="button" class="filter-chip${v === view ? ' active' : ''}" data-admin-view="${v}">${l}</button>`).join('')}</div>`;
    if (view === 'regs') {
      const regs = app.catalog.filter((l) => app.laborSet.has(l.id) && l.category === '勞動法規命令')
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
      // L11：法規命令與行政規則（要點／須知／指導原則等）分層標示；廢止／停用標狀態
      const isAdminRule = (l) => /(要點|須知|指導原則|注意事項|作業規定|處理原則)$/.test(l.name);
      // L13：每張卡標層級（行政規則／法規命令）；行政規則以「點」計
      const regCard = (l) => `<button class="study-card" data-open-law="${esc(l.id)}"><div class="study-card-head"><span>${esc(l.name)}${laborLawStatusTag(l)}<span class="labor-l2-tag">${isAdminRule(l) ? '行政規則' : '法規命令'}</span></span><span class="index-count">${l.activeCount || ''}${isAdminRule(l) ? '點' : '條'}</span></div></button>`;
      const orders = regs.filter((l) => !isAdminRule(l));
      const rules = regs.filter(isAdminRule);
      elSidebarBody.innerHTML = `<div class="index-head"><div class="index-title">行政｜命令</div>${subTabs}
        <div class="index-sub">勞動法規命令 ${orders.length} 部、行政規則 ${rules.length} 部，點選開啟</div>
        <div class="labor-subsearch"><input type="search" class="labor-side-q" placeholder="搜尋命令名稱"></div></div>
        <div class="labor-admin-list">
        <div class="index-sub" style="padding:8px 12px 2px;font-weight:700;">法規命令（${orders.length}）</div>${orders.map(regCard).join('')}
        <div class="index-sub" style="padding:8px 12px 2px;font-weight:700;">行政規則（${rules.length}）</div>${rules.map(regCard).join('')}</div>`;
    } else {
      elSidebarBody.innerHTML = `<div class="index-head"><div class="index-title">行政｜函釋</div>${subTabs}
        <div class="index-sub">載入函釋索引中…</div></div>`;
      const L2 = window.SixLawsLaborL2;
      const data = L2 && L2.loadInterp ? await L2.loadInterp() : { docs: [], list: [] };
      if (seq !== _adminSeq || app.sidebarTab !== 'admin' || app.adminView !== 'interp') return;
      const cm = {};
      data.docs.forEach((d) => { const ls = new Set((d.mounts || []).map((k) => k.split(':')[0])); ls.forEach((l) => { cm[l] = (cm[l] || 0) + 1; }); });
      const counts = Object.keys(cm).sort((a, b) => cm[b] - cm[a])
        .map((l) => (L2.lawName ? L2.lawName(l) : l) + ' ' + cm[l]).join('、');
      elSidebarBody.innerHTML = `<div class="index-head"><div class="index-title">行政｜函釋</div>${subTabs}
        <div class="index-sub">站內勞動函釋共 ${data.docs.length} 則（同函掛多部法去重；各法依掛載計、同函掛多法各計一則：${esc(counts)}）</div>
        <div class="labor-subsearch"><input type="search" class="labor-side-q" placeholder="字號數字或主旨關鍵字，例：1150254518"></div></div>
        <div class="labor-admin-list"></div>`;
      const listEl = elSidebarBody.querySelector('.labor-admin-list');
      const qEl = elSidebarBody.querySelector('.labor-side-q');
      const renderList = () => {
        const q = qEl.value.trim();
        const digits = q.replace(/\D/g, '');
        const rs = !q ? data.docs.slice(0, 60)
          : data.docs.filter((d) => (digits && d.no.replace(/\D/g, '').includes(digits)) || d.subject.includes(q) || d.no.includes(q)).slice(0, 80);
        listEl.innerHTML = (q ? '' : '<div class="empty-hint">最新 60 則；輸入字號數字或主旨關鍵字搜尋全部。</div>') +
          (rs.length ? rs.map((d) => `<div class="study-card labor-admin-card">
            <div class="study-card-head"><span>${esc(d.no)}</span><span class="index-count">${esc(d.date)}</span></div>
            <div class="study-card-text clamp3">${esc(d.subject.slice(0, 160))}</div>
            ${(d.mounts && d.mounts.length) ? `<div class="grand-refs">${d.mounts.map((k) =>
              `<span class="mini-ref" data-jump-key="${esc(k)}" data-open-study="interp">${esc(L2.lawLabel ? L2.lawLabel(k) : k)} ›</span>`).join('')}</div>` : ''}
          </div>`).join('') : '<div class="empty-hint">站內查無。再查勞動法令查詢系統（只用字號數字）確認後列入待補。</div>');
      };
      qEl.addEventListener('input', renderList);
      renderList();
      return;
    }
    const sideQ = elSidebarBody.querySelector('.labor-side-q');
    if (sideQ) sideQ.addEventListener('input', () => {
      const q = sideQ.value.trim();
      elSidebarBody.querySelectorAll('.study-card').forEach((el) => {
        el.style.display = !q || el.textContent.includes(q) ? '' : 'none';
      });
    });
  }

  // =========================================================================
  // 🔁 新舊條文對照（全文修正、重新編號之法律）
  // =========================================================================
  function oldNums(list) {
    const out = [];
    for (const s of list || []) {
      const m = s.match(/^第(\d+(?:-\d+)?)條/);
      if (m && !out.includes(m[1])) out.push(m[1]);
    }
    return out;
  }
  const artLabel = (n) => `第 ${n.replace('-', ' 條之 ')} 條`.replace(/條之 (\d+) 條$/, '條之 $1');

  function renderOldNew() {
    const law = app.currentLaw;
    const pd = law && law.pred;
    if (!pd) return;
    const mode = app.oldNewMode || 'new';
    const seg = (v, l) => `<button class="filter-chip${mode === v ? ' active' : ''}" data-oldnew-mode="${v}">${l}</button>`;
    const arts = law.items.filter((it) => it.t === 'A');
    const esc = Engine.escapeHTML;
    const title = (id) => app.titleMap.get(`${law.id}:${id}`) || '';
    const goNew = (id) => `<button class="on-new" data-oldnew-go="${esc(id)}">${esc(artLabel(id))}</button>`;
    let moved = 0, added = 0;
    arts.forEach((a) => { if (pd.src[a.id]) moved++; else added++; });
    $('oldNewHead').innerHTML = `<div class="exam-title">🔁 ${esc(law.name)}・新舊條文對照</div>
      <div class="exam-sub">${esc(pd.date.slice(0, 4) - 1911 + '')} 年全文修正、重新編號。舊法＝${esc(pd.name)}。新法 ${arts.length} 條：由舊法移列 ${moved} 條、新增 ${added} 條；舊法刪除（未移列）${Object.keys(pd.gone).length} 條。</div>
      <div class="exam-tools">${seg('new', '依新法條次')}${seg('old', '依舊法條次（舊→新）')}</div>`;
    let html = '';
    if (mode === 'new') {
      html = `<table class="on-table"><thead><tr><th>新法</th><th>來源（舊法）</th></tr></thead><tbody>` + arts.map((a) => {
        const src = pd.src[a.id], ref = pd.ref[a.id];
        const from = src ? src.map((x) => `<span class="on-old">${esc(x)}</span>`).join('、')
          : ref ? `<span class="on-tag new">新增</span> 參照 ${ref.map((x) => `<span class="on-old">${esc(x)}</span>`).join('、')}`
            : '<span class="on-tag new">新增</span>';
        return `<tr><td>${goNew(a.id)}${title(a.id) ? `<div class="on-title">${esc(title(a.id))}</div>` : ''}</td><td>${from}</td></tr>`;
      }).join('') + '</tbody></table>';
    } else {
      const map = new Map();
      for (const a of arts) {
        for (const n of oldNums(pd.src[a.id])) { if (!map.has(n)) map.set(n, []); map.get(n).push({ id: a.id, parts: pd.src[a.id].filter((x) => x.startsWith(`第${n}條`)) }); }
      }
      for (const n of Object.keys(pd.gone)) map.set(n, null);
      const keys = [...map.keys()].sort((x, y) => { const a = x.split('-').map(Number), b = y.split('-').map(Number); return a[0] - b[0] || (a[1] || 0) - (b[1] || 0); });
      html = `<table class="on-table"><thead><tr><th>舊法</th><th>新法</th></tr></thead><tbody>` + keys.map((n) => {
        const to = map.get(n);
        if (!to) {
          return `<tr class="on-gone"><td><span class="on-old">${esc(artLabel(n))}</span></td><td><span class="on-tag del">刪除／未移列</span>
            <details class="on-oldtext"><summary>舊法條文</summary><div>${esc(pd.gone[n]).replace(/\n/g, '<br>')}</div></details></td></tr>`;
        }
        return `<tr><td><span class="on-old">${esc(artLabel(n))}</span></td><td>${to.map((t) => {
          const parts = t.parts.map((x) => x.replace(`第${n}條`, '')).filter(Boolean);
          return `${goNew(t.id)}${parts.length ? `<span class="on-part">（${esc(parts.join('、'))}）</span>` : ''}${title(t.id) ? ` <span class="on-title-inline">${esc(title(t.id))}</span>` : ''}`;
        }).join('<br>')}</td></tr>`;
      }).join('') + '</tbody></table>';
    }
    html += `<p class="exam-side-src">依據：立法院法律系統「法條沿革」之全文修正理由（「本條為原條文第X條移列」等）；理由未明載者依條文內容比對。各條的舊法條文與舊法理由，可在條文的「📜 理由／修法」中查看。</p>`;
    $('oldNewBody').innerHTML = html;
  }

  function bindOldNew() {
    $('btnOldNew').addEventListener('click', () => { renderOldNew(); openModal('oldNewModal'); $('oldNewBody').scrollTop = 0; });
    $('oldNewModal').addEventListener('click', (e) => {
      const m = e.target.closest('[data-oldnew-mode]');
      if (m) { app.oldNewMode = m.dataset.oldnewMode; renderOldNew(); $('oldNewBody').scrollTop = 0; return; }
      const g = e.target.closest('[data-oldnew-go]');
      if (g) { closeModal('oldNewModal'); openLaw(app.currentLaw.id, g.dataset.oldnewGo); }
    });
  }

  // =========================================================================
  // 📝 歷屆考題
  // =========================================================================
  const EXAM_GROUPS = ['公法', '民事', '刑事', '商事', '選試'];

  function examMarkCounts() {
    let star = 0, picks = 0;
    for (const v of Object.values(Storage.state.examMarks || {})) { if (v.star) star++; if (v.pick) picks++; }
    return { star, picks };
  }

  async function renderExamsSidebar() {
    elSidebarBody.innerHTML = '<div class="empty-hint">載入歷屆考題中...</div>';
    const idx = await Exams.loadIndex();
    const f = app.examFilter || (app.examFilter = { test: 0, group: '', cat: '' });
    const marks = Storage.state.examMarks || {};
    const mc = examMarkCounts();
    const list = idx.filter((m) => (!f.test || m.test === f.test) && (!f.group || m.group === f.group) && (!f.cat || (m.cat || '律師') === f.cat));
    const years = [...new Set(list.map((m) => m.roc))];
    const seg = (v, l) => `<button class="filter-chip${f.test === v ? ' active' : ''}" data-exam-test="${v}">${l}</button>`;
    const grp = (g) => `<button class="filter-chip${f.group === g ? ' active' : ''}" data-exam-group="${g}">${g || '全部科目'}</button>`;
    const nMC = idx.filter((m) => m.test === 1).reduce((a, m) => a + m.n, 0);
    const nES = idx.filter((m) => m.test === 2).reduce((a, m) => a + m.n, 0);
    elSidebarBody.innerHTML = `
      <div class="sidebar-filter" style="padding:8px 4px;"><input type="search" id="examSideSearch" placeholder="搜尋考題：表見代理、侵權 故意…" value="${Engine.escapeHTML(app.examQuery || '')}"></div>
      <div class="exam-side-intro">${Engine.escapeHTML(idx.length ? `${idx[idx.length - 1].roc}～${idx[0].roc} 年律師、司法特考與高考考試：選擇題 ${nMC} 題（附答案）、申論題 ${nES} 題` : '')}</div>
      <div class="exam-side-quick">
        <button class="study-card" data-exam-list="wrong"><div class="study-card-head"><span>✗ 錯題本</span></div><div class="study-card-text">一試答錯的題目，重新練習</div></button>
        <button class="study-card" data-exam-list="star"><div class="study-card-head"><span>★ 我標記的考題</span><span>${mc.star}</span></div><div class="study-card-text">按題目右上 ☆ 標記</div></button>
      </div>
      <div class="filter-chips exam-side-filters">${['', '律師', '司法特考', '高考二級', '高考三級'].map((c) => `<button class="filter-chip${(f.cat || '') === c ? ' active' : ''}" data-exam-cat="${c}">${c || '全部考試'}</button>`).join('')}</div>
      <div class="filter-chips exam-side-filters">${seg(0, '全部')}${seg(1, '一試選擇題')}${seg(2, '申論題')}</div>
      <div class="filter-chips exam-side-filters">${grp('')}${EXAM_GROUPS.map(grp).join('')}</div>
      ${years.map((y) => `<div class="search-group-title">${y} 年</div>` + list.filter((m) => m.roc === y).map((m) => {
        const st = Exams.statsFromMarks(m, marks);
        const prog = m.test === 1 && st.answered ? `<span class="exam-prog">已答 ${st.answered}/${m.n}</span>` : '';
        return `<button class="study-card exam-paper-card" data-exam-open="${m.id}">
          <div class="study-card-head"><span><span class="exam-badge t${m.test}">${m.cat || (m.test === 1 ? '一試' : '二試')}</span> ${Engine.escapeHTML(Exams.shortSubject(m.subject))}</span>${prog}</div>
          <div class="study-card-text">${m.test === 1 ? `選擇題 ${m.n} 題` : `申論題 ${m.n} 題`}</div></button>`;
      }).join('')).join('') || '<div class="empty-hint">沒有符合的試卷</div>'}
      <div class="exam-side-src">資料來源：考選部考畢試題查詢。條文對應僅限題目明文引用之條文。</div>`;
    const inp = $('examSideSearch');
    if (inp) {
      const go = () => { app.examQuery = inp.value.trim(); if (app.examQuery) openExamSearch(app.examQuery); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      inp.addEventListener('search', go);
    }
  }

  function handleExamSidebarClick(e) {
    const t = e.target.closest('[data-exam-test]');
    if (t) { app.examFilter.test = Number(t.dataset.examTest); renderExamsSidebar(); return true; }
    const cc = e.target.closest('[data-exam-cat]');
    if (cc) { app.examFilter.cat = cc.dataset.examCat; renderExamsSidebar(); return true; }
    const g = e.target.closest('[data-exam-group]');
    if (g) { app.examFilter.group = g.dataset.examGroup; renderExamsSidebar(); return true; }
    const l = e.target.closest('[data-exam-list]');
    if (l) { openExamList(l.dataset.examList); return true; }
    const o = e.target.closest('[data-exam-open]');
    if (o) { openExamPaper(o.dataset.examOpen); return true; }
    return false;
  }

  function examOpts(extra = {}) {
    return { lawName: lawShortName, ...extra };
  }

  function renderExamHeader() {
    const ex = app.exam;
    const head = $('examModalHead');
    if (!ex) return;
    let tools = '';
    if (ex.mode === 'paper' && ex.paper.test === 1) {
      const st = Exams.stats(ex.paper, Storage.getExamMark);
      const rate = st.answered ? Math.round((st.correct / st.answered) * 100) : 0;
      tools = `<div class="exam-tools">
        <span class="exam-score">已答 ${st.answered}/${st.total}・答對 ${st.correct}${st.answered ? `（${rate}%）` : ''}</span>
        <label class="exam-toggle"><input type="checkbox" data-exam-revealall ${ex.revealAll ? 'checked' : ''}> 顯示全部答案</label>
        <label class="exam-toggle"><input type="checkbox" data-exam-onlywrong ${ex.onlyWrong ? 'checked' : ''}> 只看錯題</label>
        <button class="btn-secondary btn-sm" data-exam-reset>重新作答</button>
      </div>`;
    } else if (ex.mode === 'paper') {
      tools = '<div class="exam-tools"><span class="exam-score">申論題：按 📝 可寫作答架構與筆記</span></div>';
    }
    head.innerHTML = `<div><div class="exam-title">${Engine.escapeHTML(ex.title)}</div>${ex.sub ? `<div class="exam-sub">${Engine.escapeHTML(ex.sub)}</div>` : ''}</div>${tools}`;
  }

  function renderExamBody() {
    const ex = app.exam;
    const body = $('examModalBody');
    if (!ex) return;
    let html = '';
    if (ex.mode === 'paper') {
      let qs = ex.paper.qs;
      if (ex.onlyWrong) qs = qs.filter((q) => Exams.isCorrect(q, (Storage.getExamMark(Exams.qid(ex.paper.id, q.n)) || {}).pick) === false);
      html = qs.map((q) => Exams.questionHTML(ex.paper, q, examOpts({ mark: Storage.getExamMark(Exams.qid(ex.paper.id, q.n)), reveal: ex.revealAll }))).join('')
        || '<div class="empty-hint">沒有答錯的題目</div>';
    } else {
      html = ex.items.map(({ paper, q }) => Exams.questionHTML(paper, q, examOpts({ mark: Storage.getExamMark(Exams.qid(paper.id, q.n)), showSource: true }))).join('')
        || `<div class="empty-hint">${Engine.escapeHTML(ex.empty || '沒有題目')}</div>`;
    }
    body.innerHTML = html;
  }

  async function openExamPaper(pid, n) {
    const paper = await Exams.loadPaper(pid);
    if (!paper) { showToast('無法載入試卷'); return; }
    app.exam = { mode: 'paper', paper, title: Exams.paperLabel(paper), sub: paper.test === 1 ? `選擇題 ${paper.qs.length} 題・點選項作答，立即批改` : `申論題 ${paper.qs.length} 題`, revealAll: false, onlyWrong: false };
    renderExamHeader();
    renderExamBody();
    openModal('examModal');
    const body = $('examModalBody');
    if (n) {
      const el = body.querySelector(`[data-qid="${pid}#${n}"]`);
      if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('flash-focus'); setTimeout(() => el.classList.remove('flash-focus'), 2000); }
    } else body.scrollTop = 0;
  }

  async function openExamList(kind) {
    const items = await Exams.collectMarked(Storage.state.examMarks || {}, kind);
    app.exam = { mode: 'list', kind, items, title: kind === 'wrong' ? '✗ 錯題本' : '★ 我標記的考題', sub: `${items.length} 題`, empty: kind === 'wrong' ? '目前沒有答錯的題目。到一試試卷作答後，答錯的題目會出現在這裡。' : '還沒有標記的考題。按題目右上的 ☆ 即可標記。' };
    renderExamHeader();
    renderExamBody();
    openModal('examModal');
    $('examModalBody').scrollTop = 0;
  }

  async function openExamSearch(q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    app.exam = { mode: 'list', items: [], title: `🔎 搜尋考題「${q}」`, sub: '載入全部考題中…' };
    renderExamHeader();
    $('examModalBody').innerHTML = '<div class="empty-hint">載入全部考題中…</div>';
    openModal('examModal');
    const all = await Exams.loadAll((d, t) => { const s = $('examModalBody').querySelector('.empty-hint'); if (s) s.textContent = `載入全部考題中… ${d}/${t}`; });
    const hits = Exams.search(all, tokens, 200);
    app.exam = { mode: 'list', items: hits, title: `🔎 搜尋考題「${q}」`, sub: `${hits.length >= 200 ? '前 200' : hits.length} 題`, empty: '沒有符合的考題' };
    renderExamHeader();
    renderExamBody();
  }

  async function rerenderExamQuestion(el) {
    const id = el.dataset.qid;
    const [pid, n] = id.split('#');
    const paper = await Exams.loadPaper(pid);
    const q = paper && paper.qs.find((x) => x.n === Number(n));
    if (!q) return;
    const inModal = Boolean(el.closest('#examModal'));
    const noteOpen = !el.querySelector('[data-note-box]')?.classList.contains('hidden');
    const refBox = el.querySelector('[data-ref-box]')?.innerHTML || '';
    const tmp = document.createElement('div');
    tmp.innerHTML = Exams.questionHTML(paper, q, examOpts({
      mark: Storage.getExamMark(id), showSource: el.dataset.src === '1',
      reveal: (inModal && app.exam && app.exam.revealAll) || el.dataset.revealed === '1', noteOpen,
      need: el.closest('.law-exam-tab') && app.lawExam ? app.lawExam.law : undefined
    }));
    const fresh = tmp.firstElementChild;
    if (el.dataset.revealed === '1') fresh.dataset.revealed = '1';
    fresh.querySelector('[data-ref-box]').innerHTML = refBox;
    el.replaceWith(fresh);
    if (inModal) renderExamHeader();
  }

  async function exportExamAnswer(qEl, id) {
    const [pid, n] = id.split('#');
    const paper = await Exams.loadPaper(pid);
    const q = paper && paper.qs.find((x) => x.n === Number(n));
    const answer = qEl.querySelector('textarea[data-exam-answer]')?.value || (Storage.getExamMark(id) || {}).answer || '';
    if (!answer.trim()) { showToast('本題尚無答案可匯出'); return; }
    Storage.downloadFile(`${Exams.paperLabel(paper, true)}-第${n}題答案.md`, Exams.exportAnswerText(paper, q, answer), 'text/markdown;charset=utf-8');
    showToast('答案已匯出');
  }
  function importExamAnswer(qEl, id) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.txt,text/markdown,text/plain';
    input.onchange = async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const text = Exams.parseImportedAnswer(await f.text());
      if (!text) { showToast('檔案內容是空的，未匯入'); return; }
      const cur = (Storage.getExamMark(id) || {}).answer || '';
      if (cur.trim() && !confirm('本題已有答案，匯入將覆蓋現有答案，確定？')) return;
      Storage.setExamMark(id, { answer: text });
      const ta = qEl.querySelector('textarea[data-exam-answer]');
      if (ta) ta.value = text;
      showToast('答案已匯入');
    };
    input.click();
  }

  function handleExamClick(e) {
    if (e.target.closest('textarea[data-exam-note], textarea[data-exam-answer]')) return true;
    const open = e.target.closest('[data-exam-open]');
    if (open) { openExamPaper(open.dataset.examOpen, Number(open.dataset.examQ) || null); return true; }
    const qEl = e.target.closest('.exam-q');
    if (!qEl) return false;
    const id = qEl.dataset.qid;
    const pick = e.target.closest('[data-exam-pick]');
    if (pick) {
      const cur = Storage.getExamMark(id) || {};
      Storage.setExamMark(id, { pick: cur.pick === pick.dataset.opt ? null : pick.dataset.opt });
      rerenderExamQuestion(qEl);
      return true;
    }
    if (e.target.closest('[data-exam-reveal]')) { qEl.dataset.revealed = '1'; rerenderExamQuestion(qEl); return true; }
    if (e.target.closest('[data-exam-star]')) {
      const cur = Storage.getExamMark(id) || {};
      Storage.setExamMark(id, { star: !cur.star });
      showToast(!cur.star ? '★ 已標記此題' : '已取消標記');
      rerenderExamQuestion(qEl);
      return true;
    }
    if (e.target.closest('[data-exam-note-toggle]')) {
      const box = qEl.querySelector('[data-note-box]');
      box.classList.toggle('hidden');
      if (!box.classList.contains('hidden')) box.querySelector('textarea').focus();
      return true;
    }
    if (e.target.closest('[data-exam-answer-export]')) { exportExamAnswer(qEl, id); return true; }
    if (e.target.closest('[data-exam-answer-import]')) { importExamAnswer(qEl, id); return true; }
    const ref = e.target.closest('[data-exam-ref]');
    if (ref) { toggleExamRef(qEl, ref.dataset.examRef, ref); return true; }
    const go = e.target.closest('[data-exam-goto]');
    if (go) {
      const [l, a] = go.dataset.examGoto.split(':');
      closeModal('examModal');
      openLaw(l, a);
      return true;
    }
    return Boolean(e.target.closest('.exam-q'));
  }

  async function toggleExamRef(qEl, key, btn) {
    const box = qEl.querySelector('[data-ref-box]');
    if (box.dataset.key === key && box.innerHTML) { box.innerHTML = ''; box.dataset.key = ''; btn.classList.remove('active'); return; }
    qEl.querySelectorAll('[data-exam-ref]').forEach((b) => b.classList.toggle('active', b === btn));
    const [l, a] = key.split(':');
    box.dataset.key = key;
    box.innerHTML = '<div class="empty-hint" style="padding:6px;">載入條文中…</div>';
    try {
      const law = await Engine.loadLaw(l);
      const art = law._artMap.get(a);
      const title = app.titleMap.get(key) || Storage.getCustomTitle(key);
      box.innerHTML = `<div class="exam-ref-art">
        <div class="exam-ref-title">${Engine.escapeHTML(law.name)} ${Engine.escapeHTML(art.no)}${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
        <div class="exam-ref-body">${Engine.renderArticleBodyHTML(art.c, [], [], true, [])}</div>
        <button class="btn-secondary btn-sm" data-exam-goto="${Engine.escapeHTML(key)}">在中央開啟本條 ›</button>
      </div>`;
    } catch (_) {
      box.innerHTML = '<div class="empty-hint" style="padding:6px;">無法載入條文</div>';
    }
  }

  function bindExamModal() {
    const modal = $('examModal');
    modal.addEventListener('click', (e) => {
      if (e.target.closest('[data-exam-reset]')) {
        if (!confirm('清除本份試卷的作答紀錄，重新作答？（★ 標記與筆記會保留）')) return;
        Storage.clearExamPicks(app.exam.paper.id);
        renderExamHeader(); renderExamBody();
        if (app.sidebarTab === 'exams') renderExamsSidebar();
        return;
      }
      if (e.target.closest('.exam-q, [data-exam-open]')) handleExamClick(e);
    });
    modal.addEventListener('change', (e) => {
      if (e.target.matches('[data-exam-revealall]')) { app.exam.revealAll = e.target.checked; renderExamBody(); }
      if (e.target.matches('[data-exam-onlywrong]')) { app.exam.onlyWrong = e.target.checked; renderExamBody(); }
    });
    let t = null;
    document.addEventListener('input', (e) => {
      const ans = e.target.closest && e.target.closest('textarea[data-exam-answer]');
      if (ans) {
        clearTimeout(t);
        t = setTimeout(() => Storage.setExamMark(ans.dataset.examAnswer, { answer: ans.value }), 500);
        return;
      }
      const ta = e.target.closest && e.target.closest('textarea[data-exam-note]');
      if (!ta) return;
      clearTimeout(t);
      t = setTimeout(() => {
        Storage.setExamMark(ta.dataset.examNote, { note: ta.value });
        const btn = ta.closest('.exam-q')?.querySelector('[data-exam-note-toggle]');
        if (btn) btn.classList.toggle('on', Boolean(ta.value.trim()));
      }, 500);
    });
  }

  // =========================================================================
  // 便利貼 Sticky Notes
  // =========================================================================
  function stickyHTML1(st, key) {
    const c = Palette.has(st.color) ? st.color : 'yellow';
    const txt = Engine.escapeHTML(st.text || '');
    return `<div class="sticky sn-${c}${st.collapsed ? ' collapsed' : ''}" data-sticky-id="${st.id}" data-art-key="${key}"
        style="left:${Math.max(0, Math.min(92, st.x ?? 62))}%;top:${Math.max(0, st.y ?? 8)}px;width:${st.w || 200}px;">
      <div class="sticky-head" data-sticky-drag="1">
        <span class="sticky-pin">📌</span>
        <span class="sticky-peek">${st.collapsed ? txt.slice(0, 10) || '便利貼' : ''}</span>
        <span class="sticky-tools">
          <button data-sticky-color="1" title="換顏色">🎨</button>
          <button data-sticky-fold="1" title="${st.collapsed ? '展開' : '收合'}">${st.collapsed ? '▢' : '—'}</button>
          <button data-sticky-del="1" title="刪除">✕</button>
        </span>
      </div>
      <div class="sticky-body" contenteditable="true" spellcheck="false" data-placeholder="寫點什麼…">${txt}</div>
      <div class="sticky-colors">${Palette.dotsHTML('data-sticky-set-color', c)}</div>
      <div class="sticky-resize" data-sticky-resize="1"></div>
    </div>`;
  }

  function addSticky(key, text = '') {
    const card = elReadingContainer.querySelector(`.article-card[data-art-key="${key}"]`);
    const existing = Storage.listFor('stickies', key).length;
    const narrow = window.innerWidth <= 600;
    const st = Storage.addTo('stickies', key, {
      text,
      color: ['yellow', 'pink', 'cyan', 'lime', 'orange', 'purple'][existing % 6],
      x: narrow ? 30 : 60 - (existing % 3) * 6,
      y: ((card && card.querySelector('.article-body')) ? card.querySelector('.article-body').offsetTop : 70) + existing * 24,
      w: narrow ? 180 : 210,
      collapsed: false
    });
    if (Storage.getSettings().showStickies === false) {
      Storage.updateSettings({ showStickies: true });
      applySettingsToDOM();
    }
    const [lid, aid] = key.split(':');
    rerenderArticleCard(lid, aid);
    setTimeout(() => {
      const el = elReadingContainer.querySelector(`.sticky[data-sticky-id="${st.id}"] .sticky-body`);
      if (el) { el.focus(); placeCaretEnd(el); }
    }, 60);
    if (!card) openLaw(lid, aid);
    showToast('📌 已新增便利貼（拖曳標題列可移動）');
  }

  function placeCaretEnd(el) {
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch (_) {}
  }

  function bindStickyEvents() {
    let drag = null;
    elReadingContainer.addEventListener('pointerdown', (e) => {
      const sticky = e.target.closest('.sticky');
      if (!sticky) return;
      const isHandle = e.target.closest('[data-sticky-drag]') && !e.target.closest('button');
      const isResize = e.target.closest('[data-sticky-resize]');
      if (!isHandle && !isResize) return;
      e.preventDefault();
      const card = sticky.closest('.article-card');
      const cr = card.getBoundingClientRect();
      drag = {
        sticky, card, cr, resize: !!isResize, id: sticky.dataset.stickyId, key: sticky.dataset.artKey,
        sx: e.clientX, sy: e.clientY, ox: sticky.offsetLeft, oy: sticky.offsetTop, ow: sticky.offsetWidth, moved: false
      };
      sticky.setPointerCapture(e.pointerId);
      sticky.classList.add('dragging');
    });
    elReadingContainer.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.resize) {
        drag.sticky.style.width = `${Math.max(130, Math.min(drag.cr.width, drag.ow + dx))}px`;
      } else {
        const nx = Math.max(-20, Math.min(drag.cr.width - 60, drag.ox + dx));
        const ny = Math.max(-10, drag.oy + dy);
        drag.sticky.style.left = `${(nx / drag.cr.width) * 100}%`;
        drag.sticky.style.top = `${ny}px`;
      }
    });
    const end = () => {
      if (!drag) return;
      drag.sticky.classList.remove('dragging');
      if (drag.moved) {
        const patch = drag.resize
          ? { w: drag.sticky.offsetWidth }
          : { x: Math.round((drag.sticky.offsetLeft / drag.cr.width) * 1000) / 10, y: drag.sticky.offsetTop };
        Storage.updateIn('stickies', drag.key, drag.id, patch, true);
      }
      drag = null;
    };
    elReadingContainer.addEventListener('pointerup', end);
    elReadingContainer.addEventListener('pointercancel', end);

    let typeTimer = null;
    elReadingContainer.addEventListener('input', (e) => {
      const body = e.target.closest('.sticky-body');
      if (!body) return;
      const st = body.closest('.sticky');
      clearTimeout(typeTimer);
      typeTimer = setTimeout(() => {
        Storage.updateIn('stickies', st.dataset.artKey, st.dataset.stickyId, { text: body.innerText.replace(/\n$/, '') }, true);
      }, 400);
    });
    elReadingContainer.addEventListener('focusout', (e) => {
      const body = e.target.closest && e.target.closest('.sticky-body');
      if (!body) return;
      const st = body.closest('.sticky');
      clearTimeout(typeTimer);
      Storage.updateIn('stickies', st.dataset.artKey, st.dataset.stickyId, { text: body.innerText.replace(/\n$/, '') });
    });
  }

  function handleStickyClick(e) {
    const st = e.target.closest('.sticky');
    if (!st) return false;
    const key = st.dataset.artKey;
    const id = st.dataset.stickyId;
    const [lid, aid] = key.split(':');
    if (e.target.closest('[data-sticky-del]')) {
      const item = Storage.listFor('stickies', key).find((x) => x.id === id);
      if (item && item.text && !confirm('刪除這張便利貼？')) return true;
      Storage.removeFrom('stickies', key, id);
      rerenderArticleCard(lid, aid);
      return true;
    }
    if (e.target.closest('[data-sticky-fold]')) {
      const item = Storage.listFor('stickies', key).find((x) => x.id === id);
      Storage.updateIn('stickies', key, id, { collapsed: !(item && item.collapsed) });
      rerenderArticleCard(lid, aid);
      return true;
    }
    if (e.target.closest('[data-sticky-color]')) { st.classList.toggle('show-colors'); return true; }
    const setC = e.target.closest('[data-sticky-set-color]');
    if (setC) {
      Storage.updateIn('stickies', key, id, { color: setC.dataset.stickySetColor });
      rerenderArticleCard(lid, aid);
      return true;
    }
    if (st.classList.contains('collapsed') && e.target.closest('.sticky-head')) {
      Storage.updateIn('stickies', key, id, { collapsed: false });
      rerenderArticleCard(lid, aid);
      return true;
    }
    return true; // swallow clicks inside sticky (editing)
  }

  // =========================================================================
  // 附件：手繪圖 / 心智圖 / 圖片
  // =========================================================================
  async function hydrateAttachmentThumbs(root) {
    const slots = root.querySelectorAll('[data-att-thumb]');
    for (const slot of slots) {
      const id = slot.dataset.attThumb;
      const tile = slot.closest('[data-att-type]');
      const type = tile ? tile.dataset.attType : '';
      const rec = await Attach.get(id);
      if (!rec) { slot.innerHTML = '<span class="att-loading">（此裝置尚無附件內容，請同步）</span>'; continue; }
      if (type === 'drawing') {
        const cv = document.createElement('canvas');
        await Draw.preload(rec.data);
        Draw.render(rec.data, cv);
        slot.innerHTML = '';
        slot.appendChild(cv);
      } else if (type === 'mindmap') {
        slot.innerHTML = MindMap.toSVG(rec.data, { fit: true, height: 170 }).svg;
      } else if (type === 'image') {
        slot.innerHTML = `<img src="${rec.data}" alt="">`;
      } else if (type === 'pdf') {
        slot.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:44px;">📄</div>`;
      }
    }
  }

  function articleText(key) {
    const [lid, aid] = key.split(':');
    const law = app.currentLaw && app.currentLaw.id === lid ? app.currentLaw : null;
    const art = law ? law._artMap.get(aid) : Engine.getCachedArticle(lid, aid);
    if (!art) return '';
    const title = getDisplayTitle(lid, aid, art.ti);
    return `${(app.lawMap.get(lid) || {}).name || ''} ${art.no}${title ? `【${title}】` : ''}\n${art.c}`;
  }

  async function saveAttachment(key, type, data, title, existingId) {
    const [lid, aid] = key.split(':');
    let id = existingId;
    if (existingId) {
      Storage.updateIn('attachments', key, existingId, { title });
    } else {
      const meta = Storage.addTo('attachments', key, { type, title });
      id = meta.id;
    }
    await Attach.put(id, { type, data, updatedAt: Date.now() });
    rerenderArticleCard(lid, aid);
    if (app.drawerOpen && app.drawerTab === 'note' && app.activeInspectorKey === key) renderNoteTab();
    showToast(`已儲存${ATT_NAME[type] || '附件'}`);
  }

  async function deleteAttachment(key, id) {
    const [lid, aid] = key.split(':');
    Storage.removeFrom('attachments', key, id);
    await Attach.del(id);
    rerenderArticleCard(lid, aid);
    if (app.drawerOpen && app.drawerTab === 'note' && app.activeInspectorKey === key) renderNoteTab();
    showToast('已刪除附件');
  }


  // 條文透明手寫層：筆劃存附件 type:'ink'，顯示時覆蓋在條文原文上
  const inkEditors = new Map();
  async function hydrateInk(card, key, meta) {
    const rec = await Attach.get(meta.id);
    const body = card.querySelector('.article-body');
    if (!rec || !body || !rec.data || !(rec.data.strokes || []).length) return;
    if (body.querySelector('.ink-canvas')) return;
    body.classList.add('has-ink');
    const cv = document.createElement('canvas');
    cv.className = 'ink-canvas';
    body.appendChild(cv);
    requestAnimationFrame(() => Draw.renderOverlay(cv, rec.data.strokes));
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (cv.isConnected) Draw.renderOverlay(cv, rec.data.strokes); else ro.disconnect(); });
      ro.observe(body);
    }
  }
  async function toggleInk(key) {
    const [lid, aid] = key.split(':');
    if (inkEditors.has(key)) { inkEditors.get(key).destroy(); inkEditors.delete(key); rerenderArticleCard(lid, aid); return; }
    const card = elReadingContainer.querySelector(`.article-card[data-art-key="${key}"]`);
    if (!card) return;
    // L18：不用 smooth 捲動（書寫開始時版面還在滑）；卡片不在可視區才瞬間定位，
    // 掛載後補償 has-ink padding 造成的位移，條文在畫面上不跳
    const sr0 = elReadingScroll.getBoundingClientRect();
    const cr0 = card.getBoundingClientRect();
    if (cr0.bottom < sr0.top || cr0.top > sr0.bottom) card.scrollIntoView({ block: 'center', behavior: 'auto' });
    const topBefore = card.getBoundingClientRect().top;
    const body = card.querySelector('.article-body');
    let meta = Storage.listFor('attachments', key).find((x) => x.type === 'ink') || null;
    const rec = meta ? await Attach.get(meta.id) : null;
    const old = body.querySelector('.ink-canvas'); if (old) old.remove();
    body.classList.add('has-ink');
    let saveTimer = null;
    const save = (strokes) => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        if (!meta) meta = Storage.addTo('attachments', key, { type: 'ink', title: '條文手寫' });
        await Attach.put(meta.id, { type: 'ink', data: { overlay: true, strokes }, updatedAt: Date.now() });
      }, 350);
    };
    const ed = Draw.mountOverlay(body, {
      strokes: rec && rec.data ? rec.data.strokes || [] : [],
      onChange: save,
      onClose: () => { ed.destroy(); inkEditors.delete(key); rerenderArticleCard(lid, aid); showToast('✒️ 手寫已存於本條'); }
    });
    inkEditors.set(key, ed);
    const shift = card.getBoundingClientRect().top - topBefore;
    if (shift) {
      const prevBehavior = elReadingScroll.style.scrollBehavior;
      elReadingScroll.style.scrollBehavior = 'auto';
      elReadingScroll.scrollTop += shift;
      elReadingScroll.style.scrollBehavior = prevBehavior;
    }
  }

  function openDrawingEditor(key, id = null, preset = null) {
    const meta = id ? Storage.listFor('attachments', key).find((a) => a.id === id) : null;
    const go = (rec) => Draw.open({
      data: rec ? rec.data : preset,
      title: meta ? meta.title : (preset && preset.bg === 'article' ? '條文手寫筆記' : ''),
      bgText: articleText(key),
      draftKey: IS_LABOR ? `${key}:${id || 'new'}` : null,
      onSave: (data, title) => saveAttachment(key, 'drawing', data, title || '手繪圖', id),
      onDelete: id ? () => deleteAttachment(key, id) : null
    });
    if (id) Attach.get(id).then(go); else go(null);
  }

  function openMindMapEditor(key, id = null, preset = null) {
    const meta = id ? Storage.listFor('attachments', key).find((a) => a.id === id) : null;
    const go = (rec) => MindMap.open({
      data: rec ? rec.data : preset,
      title: meta ? meta.title : '',
      onSave: (data, title) => saveAttachment(key, 'mindmap', data, title || (data.root.text || '心智圖').split('\n')[0], id),
      onDelete: id ? () => deleteAttachment(key, id) : null,
      onOpenLink: (link) => {
        const sh = link.includes(':') ? { lawId: link.split(':')[0], artId: link.split(':')[1] } : Engine.parseShorthand(link, app.catalog);
        if (sh && app.lawMap.has(sh.lawId)) peekArticle(sh.lawId, sh.artId);
        else showToast('無法辨識的法條連結：' + link);
      }
    });
    if (id) Attach.get(id).then(go); else go(null);
  }

  function openImageViewer(key, id) {
    const meta = Storage.listFor('attachments', key).find((a) => a.id === id);
    Attach.get(id).then((rec) => {
      if (!rec) { showToast('此裝置尚無圖片內容'); return; }
      app.imageEditing = { key, id, rec };
      $('imageModalImg').src = rec.data;
      $('imageTitleInput').value = meta ? meta.title || '' : '';
      openModal('imageModal');
    });
  }

  function openAttachment(key, id, type) {
    if (type === 'ink') toggleInk(key);
    else if (type === 'drawing') openDrawingEditor(key, id);
    else if (type === 'mindmap') openMindMapEditor(key, id);
    else if (type === 'image') openImageViewer(key, id);
    else if (type === 'pdf') openPdfViewer(key, id);
  }

  function pdfDataUrlToBlob(dataUrl) {
    const m = /^data:([^;,]*)?(;base64)?,([\s\S]*)$/.exec(dataUrl || '');
    if (!m) return null;
    const mime = m[1] && m[1] !== 'application/octet-stream' ? m[1] : 'application/pdf';
    let bytes;
    if (m[2]) {
      const bin = atob(m[3].replace(/\s/g, ''));
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
    }
    return new Blob([bytes], { type: 'application/pdf' });
  }

  function showPdfOpenFallback(url, title) {
    const old = document.getElementById('pdfOpenFallback');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'pdfOpenFallback';
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:20px;';
    box.innerHTML = `<div style="background:#fff;color:#111;border-radius:14px;padding:22px;max-width:340px;width:100%;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.3)">
      <div style="font-size:32px">📄</div>
      <div style="font-weight:700;margin:8px 0;word-break:break-all">${Engine.escapeHTML(title || 'PDF 附件')}</div>
      <a href="${url}" target="_blank" rel="noopener" style="display:block;background:#1e3a5f;color:#fff;text-decoration:none;border-radius:10px;padding:13px;font-size:17px;margin:14px 0 8px">開啟 PDF</a>
      <a href="${url}" download="${Engine.escapeHTML((title || 'attachment') + '.pdf')}" style="display:block;color:#1e3a5f;text-decoration:none;padding:8px">下載 PDF</a>
      <button type="button" style="border:0;background:none;color:#666;padding:8px;font-size:15px">關閉</button></div>`;
    box.querySelector('button').onclick = () => box.remove();
    box.addEventListener('click', (e) => { if (e.target === box) box.remove(); });
    document.body.appendChild(box);
  }

  function openPdfViewer(key, id) {
    // iOS Safari：window.open 必須在點擊當下同步呼叫，先非同步讀 IndexedDB 再開會被擋。
    const w = window.open('', '_blank');
    if (w) { try { w.document.write('<title>PDF</title><p style="font-family:sans-serif;padding:20px">載入 PDF 中…</p>'); w.document.close(); } catch (_) {} }
    const meta = Storage.listFor('attachments', key).find((a) => a.id === id);
    Attach.get(id).then((rec) => {
      if (!rec || !rec.data) {
        if (w) w.close();
        showToast('此裝置尚無 PDF 內容，請同步');
        return;
      }
      let url = null;
      try {
        const blob = pdfDataUrlToBlob(rec.data);
        if (blob) url = URL.createObjectURL(blob);
      } catch (_) {}
      if (!url) url = rec.data;
      if (w && !w.closed) {
        w.location.href = url;
      } else {
        // 新分頁被擋（iOS PWA 常見）：給使用者親手點的連結，仍是使用者手勢。
        showPdfOpenFallback(url, meta ? meta.title : 'PDF 附件');
      }
      if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    }).catch(() => {
      if (w) w.close();
      showToast('PDF 讀取失敗，請再試一次');
    });
  }

  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1600;
          const sc = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * sc);
          c.height = Math.round(img.height * sc);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = reject;
        img.src = fr.result;
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function openInsertMenu(btn, key) {
    app.insertTarget = key;
    const m = $('insertMenu');
    m.classList.add('open');
    const r = btn.getBoundingClientRect();
    const w = m.offsetWidth || 200;
    m.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    let top = r.bottom + 6;
    if (top + m.offsetHeight > window.innerHeight - 8) top = Math.max(60, r.top - m.offsetHeight - 6);
    m.style.top = `${top}px`;
  }

  async function doInsert(kind, key) {
    $('insertMenu').classList.remove('open');
    if (!key) return;
    const [lid, aid] = key.split(':');
    if (kind === 'sticky') addSticky(key);
    else if (kind === 'drawing') openDrawingEditor(key, null, null);
    else if (kind === 'drawing-article') toggleInk(key);
    else if (kind === 'mindmap') openMindMapEditor(key, null, null);
    else if (kind === 'mindmap-skel') {
      const law = await Engine.loadLaw(lid);
      const art = law._artMap.get(aid);
      if (art) openMindMapEditor(key, null, MindMap.skeletonFromArticle(law.name, art, getDisplayTitle(lid, aid, art.ti)));
    } else if (kind === 'image') { app.insertTarget = key; $('imageFileInput').click(); }
    else if (kind === 'pdf') { app.insertTarget = key; $('pdfFileInput').click(); }
    else if (kind === 'issue') openIssueForm(key);
    else if (kind === 'note') openInspector(key, 'note');
    else if (kind === 'link') openInspector(key, 'links');
  }

  async function renderAttachmentForExport(meta, rec) {
    if (meta.type === 'drawing') { await Draw.preload(rec.data); return `<img src="${Draw.toPNG(rec.data)}" alt="">`; }
    if (meta.type === 'ink') return `<img src="${Draw.inkToPNG(rec.data && rec.data.strokes)}" alt="">`;
    if (meta.type === 'image') return `<img src="${rec.data}" alt="">`;
    if (meta.type === 'mindmap') return MindMap.toSVG(rec.data).svg;
    return '';
  }


  // 判決／裁定／釋字等右欄資料選字畫線＋筆記（存 localStorage，依條文+面板+文字重現）
  const DRAWER_HL_KEY = 'sixlaws_drawer_hl';
  function drawerHls() { try { return JSON.parse(localStorage.getItem(DRAWER_HL_KEY) || '[]'); } catch (_) { return []; } }
  function saveDrawerHls(a) { try { localStorage.setItem(DRAWER_HL_KEY, JSON.stringify(a)); } catch (_) {} }
  function applyDrawerHls() {
    const panel = elDrawerBody.querySelector('.study-panel-body');
    if (!panel) return;
    const kind = panel.dataset.panelKind, key = panel.dataset.artKey;
    drawerHls().filter((h) => h.kind === kind && h.key === key).forEach((h) => {
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const i = node.nodeValue.indexOf(h.text);
        if (i < 0 || node.parentElement.closest('mark.drawer-hl')) continue;
        const range = document.createRange();
        range.setStart(node, i); range.setEnd(node, i + h.text.length);
        const mark = document.createElement('mark');
        mark.className = 'hl drawer-hl hl-' + (h.color || 'yellow');
        mark.dataset.hlId = h.id;
        mark.title = h.note ? '筆記：' + h.note + '（點按編輯）' : '點按加筆記／刪除';
        try { range.surroundContents(mark); } catch (_) {}
        break;
      }
    });
  }
  function bindDrawerHighlight() {
    elDrawerBody.addEventListener('mouseup', () => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (!text || text.length < 2) return;
      const panel = elDrawerBody.querySelector('.study-panel-body');
      if (!panel || !sel.anchorNode || !panel.contains(sel.anchorNode)) return;
      if (sel.anchorNode.parentElement && sel.anchorNode.parentElement.closest('mark.drawer-hl')) return;
      // L17：panel-hl 區（函釋／判決／修法理由／比較法等）選字改出十色＋筆記 popover，
      // 不再自動上預設色並清除選取（桌機滑鼠與觸控行為一致）；其餘右欄文字維持原自動畫線。
      if (window.SixLawsPanelHL && SixLawsPanelHL.isZone(sel.anchorNode)) return;
      const h = { id: 'dh' + Date.now().toString(36), kind: panel.dataset.panelKind, key: panel.dataset.artKey, text, color: app.hlPresetColor || 'yellow', note: '', at: Date.now() };
      const a = drawerHls(); a.push(h); saveDrawerHls(a);
      sel.removeAllRanges(); applyDrawerHls();
      showToast('已在判決／資料文字畫上重點，點畫線可加筆記');
    });
    elDrawerBody.addEventListener('click', (e) => {
      const mark = e.target.closest('mark.drawer-hl');
      if (!mark) return;
      const a = drawerHls(); const h = a.find((x) => x.id === mark.dataset.hlId);
      if (!h) return;
      const note = prompt('這段重點的筆記（清空並按確定＝刪除畫線）：', h.note || '');
      if (note === null) return;
      if (!note.trim() && !h.note) { saveDrawerHls(a.filter((x) => x.id !== h.id)); mark.replaceWith(document.createTextNode(mark.textContent)); showToast('已刪除畫線'); return; }
      h.note = note.trim(); saveDrawerHls(a); mark.title = '筆記：' + h.note; showToast('已儲存筆記');
    });
    new MutationObserver(() => applyDrawerHls()).observe(elDrawerBody, { childList: true });
  }


  // L31 筆上功能：頂欄所有功能鈕（查詢／顯示／條文／RSS／背誦／朗讀／Aa／
  // 使用說明／條文側欄等）原本只靠 click，iPad Safari Pencil 點按在橫捲
  // topbar-actions 內被當捲動手勢吞掉（pointercancel、click 不產生），
  // 手指點正常、筆點整排失效。改全域委派三路徑啟動：pen pointerup、
  // stylus touchend（pointercancel 後備援）、click；啟動後抑制同鈕隨後
  // 真 click 防雙觸發（逐鈕去重不用全域時間窗，連點不同鈕不被擋）。
  // hlModePill 已有 penTap 專屬處理，排除避免雙切換。
  function bindTopbarPenTap() { bindPenTapZone(document.querySelector('header.topbar')); bindPenTapZone(document.getElementById('readingContainer') || document.querySelector('main')); }
  function bindPenTapZone(bar) {
    if (!bar || bar.dataset.penTapBound) return;
    bar.dataset.penTapBound = '1';
    let down = null, touchDown = null;
    const suppress = new WeakMap();
    const targetOf = (t) => {
      if (!t || t.nodeType !== 1 || t.closest('#hlModePill')) return null;
      const el = t.closest('button,summary,a[href]');
      if (!el) return null;
      // L33 筆旁鍵：閱讀區只接條文列／判解列按鈕，不攔條文內連結與選字
      if (!bar.matches('header.topbar') && !el.closest('.article-actions,.study-row,.article-header')) return null;
      return el;
    };
    const fire = (el) => {
      if (!el) return;
      suppress.set(el, Date.now() + 800);
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      ev.__penSynth = true;
      el.dispatchEvent(ev);
    };
    bar.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'pen') return;
      const el = targetOf(e.target);
      down = el ? { el, x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    });
    bar.addEventListener('pointerup', (e) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down; down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
      fire(d.el);
    });
    bar.addEventListener('pointercancel', () => { down = null; }); // touchend 備援仍啟動
    bar.addEventListener('touchstart', (e) => {
      const t = [...(e.changedTouches || [])].find((x) => x.touchType === 'stylus');
      if (!t) return;
      const el = targetOf(e.target);
      touchDown = el ? { el, x: t.clientX, y: t.clientY } : null;
    }, { passive: true });
    bar.addEventListener('touchend', (e) => {
      const t = [...(e.changedTouches || [])].find((x) => x.touchType === 'stylus');
      if (!t || !touchDown) return;
      const d = touchDown; touchDown = null;
      if (Math.hypot(t.clientX - d.x, t.clientY - d.y) > 12) return;
      if ((suppress.get(d.el) || 0) > Date.now()) return; // pointerup 已啟動
      fire(d.el);
    }, { passive: true });
    bar.addEventListener('click', (e) => {
      const el = targetOf(e.target);
      if (!el) return;
      const until = suppress.get(el) || 0;
      if (until > Date.now() && !e.__penSynth) {
        // 合成 click 本身在 fire() 內同步觸發、時間窗已設：用旗標區分
        e.preventDefault(); e.stopPropagation();
      }
    }, true);
  }
  function bindNewFeatureEvents() {
    bindTopbarPenTap();
    bindDrawerHighlight();
    // Topbar highlighter preset (delegated so dots can be re-rendered)
    // L33：上排螢光色點列已移除，選色只在下排馬克筆。

    bindStickyEvents();

    $('btnToggleStickies').addEventListener('click', () => {
      Storage.updateSettings({ showStickies: Storage.getSettings().showStickies === false });
      applySettingsToDOM();
    });
    const setDisplayAll = (on) => {
      const cs = {};
      ['book', 'rulings', 'grand', 'interp', 'foreign', 'regs', 'penalty', 'issues', 'exams'].forEach((k) => { cs[k] = on; });
      Storage.updateSettings({ showTitles: on, hideDeleted: !on, showStickies: on, chipShow: cs, showStudyChips: true });
      applySettingsToDOM();
    };
    if ($('btnDisplayAll')) $('btnDisplayAll').addEventListener('click', () => setDisplayAll(true));
    if ($('btnDisplayNone')) $('btnDisplayNone').addEventListener('click', () => setDisplayAll(false));
    document.querySelectorAll('[data-chip-toggle]').forEach((b) => b.addEventListener('click', () => {
      const st = Storage.getSettings(), cs = Object.assign({}, st.chipShow || {});
      if (st.showStudyChips === false && cs.rulings === undefined) cs.rulings = false;
      cs[b.dataset.chipToggle] = cs[b.dataset.chipToggle] === false;
      Storage.updateSettings({ chipShow: cs, showStudyChips: true });
      applySettingsToDOM();
    }));

    // Color label editor
    $('btnSettingsModal').addEventListener('click', renderColorLabelGrid);
    $('colorLabelGrid').addEventListener('input', () => {
      const labels = {};
      $('colorLabelGrid').querySelectorAll('[data-color-label]').forEach((inp) => {
        if (inp.value.trim()) labels[inp.dataset.colorLabel] = inp.value.trim();
      });
      applyColorLabels(labels);
    });
    $('btnResetColorLabels').addEventListener('click', () => { applyColorLabels({}); renderColorLabelGrid(); showToast('已恢復預設顏色意義'); });

    // Insert menu
    $('insertMenu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-insert-kind]');
      if (b) doInsert(b.dataset.insertKind, app.insertTarget);
    });
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('#insertMenu') && !e.target.closest('[data-action="insert"]') && !e.target.closest('[data-drawer-insert]')) $('insertMenu').classList.remove('open');
    });

    $('imageFileInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !app.insertTarget) return;
      try {
        const data = await readImageFile(file);
        await saveAttachment(app.insertTarget, 'image', data, file.name.replace(/\.[^.]+$/, ''), null);
      } catch (_) {
        showToast('無法讀取圖片');
      }
    });
    $('pdfFileInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !app.insertTarget) return;
      if (file.size > 5 * 1024 * 1024) { showToast(`PDF ${(file.size/1048576).toFixed(1)}MB 超過 5MB 上限，請先壓縮`); return; }
      try {
        const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
        await saveAttachment(app.insertTarget, 'pdf', data, file.name.replace(/\.pdf$/i, ''), null);
      } catch (_) { showToast('無法讀取 PDF'); }
    });
    $('btnImageSave').addEventListener('click', () => {
      const ie = app.imageEditing; if (!ie) return;
      Storage.updateIn('attachments', ie.key, ie.id, { title: $('imageTitleInput').value.trim() });
      const [lid, aid] = ie.key.split(':');
      rerenderArticleCard(lid, aid);
      closeModal('imageModal');
    });
    $('btnImageDelete').addEventListener('click', () => {
      const ie = app.imageEditing; if (!ie) return;
      if (!confirm('刪除這張圖片？')) return;
      closeModal('imageModal');
      deleteAttachment(ie.key, ie.id);
    });
    $('btnImageAnnotate').addEventListener('click', () => {
      const ie = app.imageEditing; if (!ie) return;
      closeModal('imageModal');
      const img = new Image();
      img.onload = () => {
        // Convert the photo into a drawing background by embedding it as the first stroke layer
        Draw.open({
          data: { w: Draw.W, h: Draw.H, bg: 'blank', strokes: [], img: ie.rec.data },
          title: ($('imageTitleInput').value || '圖片') + '（手繪註記）',
          onSave: (data, title) => saveAttachment(ie.key, 'drawing', data, title, null)
        });
      };
      img.src = ie.rec.data;
    });

    $('btnFormSave').addEventListener('click', () => {
      const h = app.formHandler;
      closeModal('formModal');
      app.formHandler = null;
      if (h) h($('formInput1').value, $('formInput2').value);
    });

    // Selection → sticky
    const selToSticky = () => {
      if (!app.pendingSel) return;
      const { lawId, artId, text } = app.pendingSel;
      window.getSelection().removeAllRanges();
      hideSelectionUI();
      addSticky(`${lawId}:${artId}`, `「${text}」\n`);
    };
    $('btnHlSticky').addEventListener('click', selToSticky);
    $('btnTouchHlSticky').addEventListener('click', selToSticky);

    // Drawer: study tab clicks
    elDrawerBody.addEventListener('click', (e) => {
      if (e.target.closest('.study-panel-body')) {
        const kind = e.target.closest('[data-art-key]');
        if (kind && !app.activeInspectorKey) app.activeInspectorKey = kind.dataset.artKey;
        handleStudyClick(e);
      }
      const ins = e.target.closest('[data-drawer-insert]');
      if (ins) doInsert(ins.dataset.drawerInsert, app.activeInspectorKey);
      const att = e.target.closest('[data-open-att]');
      if (att) openAttachment(att.dataset.artKey, att.dataset.openAtt, att.dataset.attType);
    }, true);
  }

  window.SixLawsApp = {
    currentLawId: () => (app.currentLaw ? app.currentLaw.id : null),
    currentArtKey: () => centralArticleKey(),
    openLaw: (lid, aid) => openLaw(lid, aid),
    openData: (key, view) => openArticleData(key, view), // 筆記總覽跳回附加資料面板（L17）
    lawName: (lid) => ((app.lawMap.get(lid) || {}).name || lid),
    catalog: () => app.catalog,
    edition: () => (IS_LABOR ? 'labor' : 'full'),
    laborSet: () => app.laborSet
  };

  init();
})();
