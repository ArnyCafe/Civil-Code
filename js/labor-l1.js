/* 勞動六法 L1–L9（2026-12-25）：實務任務導向呈現層。
   只在勞動版（window.__EDITION__==='labor'）啟用；大六法/小六法載入本檔不做任何事。
   資料共用一份，不複製法條。L3 起取消情境功能：問題列在左欄「問題」分頁，
   每題標明解決法條；條文卡片反向連結相關問題，雙向可達。
   L4 新增「問答」分頁（js/labor-faq.js，勞動部常見問答全收），與「問題」並存。
   L5 依 L3 功能測試報告修勞動範圍問題（版號點擊、提示文字、說明橫幅等）。
   L6 加回「考題」分頁（js/labor-exams.js，只收律師二試選試勞動社會法），與問答分開。
   L7 左欄法典改以勞動法為核心的七分類（定義 js/labor-laws.js TAXONOMY），
   民法僱傭（§482–489）節錄置個別勞動關係首位，子法跟母法、歸位不明列「其他」。 */
(function () {
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  var MODE_KEY = 'sixlaws.laborMode'; // 'practical'（實務版，預設）| 'pro'（專業版）

  function mode() {
    try { return localStorage.getItem(MODE_KEY) === 'pro' ? 'pro' : 'practical'; }
    catch (_) { return 'practical'; }
  }
  function setMode(m) {
    try { localStorage.setItem(MODE_KEY, m === 'pro' ? 'pro' : 'practical'); } catch (_) {}
    applyMode();
  }
  function applyMode() {
    if (!IS_LABOR) return;
    document.body.classList.toggle('labor-pro', mode() === 'pro');
    document.body.classList.toggle('labor-practical', mode() !== 'pro');
    document.querySelectorAll('[data-labor-mode]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.laborMode === mode());
      b.setAttribute('aria-pressed', b.dataset.laborMode === mode() ? 'true' : 'false');
    });
  }

  // 問題分組：常見問題（口語）→ 解決法條（L3 取消情境入口，改列「問題」分頁）
  var PROBLEM_GROUPS = [
    { id: 'hire', name: '僱用與契約', desc: '試用期、定期契約、派遣、競業禁止',
      laws: [['labor_std', '勞動基準法'], ['emp_serv', '就業服務法'], ['labor_pen', '勞工退休金條例']],
      qs: [
        ['試用期可以約定嗎？試用期解僱要預告嗎？', 'labor_std', '11'],
        ['定期契約到期不續約，要給資遣費嗎？', 'labor_std', '9'],
        ['離職後競業禁止要符合什麼要件？', 'labor_std', '9-1'],
        ['最低服務年限、違約金約定有效嗎？', 'labor_std', '15-1'],
        ['派遣勞工的雇主是誰？要派單位責任？', 'labor_std', '9'],
        ['工作規則何時要訂、要不要核備？', 'labor_std', '70']
      ] },
    { id: 'wage', name: '工資工時', desc: '加班、排班、變形工時、最低工資',
      laws: [['labor_std', '勞動基準法'], ['min_wage', '最低工資法']],
      qs: [
        ['加班費怎麼算？休息日出勤呢？', 'labor_std', '24'],
        ['正常工時上限與彈性工時怎麼排？', 'labor_std', '30'],
        ['加班上限、加班要經誰同意？', 'labor_std', '32'],
        ['工資可以扣款、延遲發放嗎？工資清冊？', 'labor_std', '22'],
        ['工資每月至少發幾次？明細要給嗎？', 'labor_std', '23'],
        ['例假與休息日有什麼不同？', 'labor_std', '36']
      ] },
    { id: 'leave', name: '休假請假', desc: '特休、病假、產假、育嬰留停',
      laws: [['labor_std', '勞動基準法'], ['gender_work', '性別平等工作法'], ['labor_leave', '勞工請假規則']],
      qs: [
        ['特休天數怎麼算？誰排定？', 'labor_std', '38'],
        ['特休沒休完，雇主要折算工資嗎？', 'labor_std', '38'],
        ['休假日出勤工資怎麼給？', 'labor_std', '39'],
        ['病假、事假天數與工資怎麼給？', 'labor_std', '43'],
        ['產假幾週？產假工資誰付？', 'labor_std', '50'],
        ['育嬰留停與復職保障？', 'gender_work', '16']
      ] },
    { id: 'fire', name: '解僱與離職', desc: '資遣、懲戒解僱、預告、退休',
      laws: [['labor_std', '勞動基準法'], ['emp_ins', '就業保險法'], ['labor_pen', '勞工退休金條例']],
      qs: [
        ['資遣（預告終止）要符合什麼事由？', 'labor_std', '11'],
        ['懲戒解僱（不經預告）事由有哪些？', 'labor_std', '12'],
        ['勞工可以不經預告離職的情形？', 'labor_std', '14'],
        ['預告期間幾天？謀職假怎麼請？', 'labor_std', '16'],
        ['資遣費怎麼算？何時發給？', 'labor_std', '17'],
        ['自請退休與強制退休條件？', 'labor_std', '53']
      ] },
    { id: 'injury', name: '職災與保險', desc: '職災補償、勞保、就保、通報',
      laws: [['labor_std', '勞動基準法'], ['labor_ins', '勞工保險條例'],
             ['labor_occ_ins', '勞工職業災害保險及保護法'], ['osha', '職業安全衛生法']],
      qs: [
        ['職災補償項目有哪些？雇主責任？', 'labor_std', '59'],
        ['職災醫療期間可以解僱嗎？', 'labor_std', '13'],
        ['勞保給付與職災補償可以抵充嗎？', 'labor_std', '60'],
        ['職災保險給付種類？', 'labor_occ_ins', '1'],
        ['職業安全衛生雇主責任與通報？', 'osha', '6']
      ] },
    { id: 'dispute', name: '勞資爭議', desc: '調解、仲裁、裁決、勞動訴訟',
      laws: [['labor_disp', '勞資爭議處理法'], ['labor_inc', '勞動事件法'], ['labor_union', '工會法']],
      qs: [
        ['勞資爭議調解怎麼申請？效力？', 'labor_disp', '9'],
        ['調解不成立，下一步仲裁或訴訟？', 'labor_disp', '25'],
        ['不當勞動行為裁決怎麼申請？', 'labor_disp', '39'],
        ['勞動訴訟管轄與勞動調解程序？', 'labor_inc', '6'],
        ['解僱爭議的定暫時狀態處分？', 'labor_inc', '49']
      ] },
    { id: 'union', name: '工會與團協', desc: '工會組織、不當勞動行為、團體協約',
      laws: [['labor_union', '工會法'], ['coll_agree', '團體協約法'], ['labor_disp', '勞資爭議處理法']],
      qs: [
        ['雇主打壓工會算不當勞動行為嗎？', 'labor_union', '35'],
        ['工會幹部會務假與保障？', 'labor_union', '36'],
        ['團體協約協商義務與誠信協商？', 'coll_agree', '6'],
        ['罷工的合法要件與程序？', 'labor_disp', '53']
      ] },
    { id: 'inspect', name: '檢查與裁罰', desc: '勞動檢查、罰鍰、公布事業單位',
      laws: [['labor_insp', '勞動檢查法'], ['osha', '職業安全衛生法'], ['labor_std', '勞動基準法']],
      qs: [
        ['勞動檢查員權限與事業單位配合義務？', 'labor_insp', '15'],
        ['違反工資工時休假規定罰多少？', 'labor_std', '79'],
        ['違反解僱、退休規定罰則？', 'labor_std', '78'],
        ['公布事業單位名稱的規定？', 'labor_std', '80-1']
      ] }
  ];

  // 口語同義詞：搜尋先給實務問題的解決法條，再給條文（app.js renderOmniSearch 取用）
  var SYNONYMS = [
    { words: ['被開除', '被炒', '開除', '炒魷魚', '解僱', '資遣', '被fire', 'fire'], label: '解僱與離職', law: 'labor_std', art: '11' },
    { words: ['加班沒給錢', '加班費', '沒給加班', '加班'], label: '工資工時', law: 'labor_std', art: '24' },
    { words: ['懷孕被調職', '懷孕', '孕婦', '產假'], label: '休假請假', law: 'gender_work', art: '11' },
    { words: ['不給特休', '特休', '年假'], label: '休假請假', law: 'labor_std', art: '38' },
    { words: ['試用期'], label: '僱用與契約', law: 'labor_std', art: '11' },
    { words: ['競業'], label: '僱用與契約', law: 'labor_std', art: '9-1' },
    { words: ['職災', '工傷', '受傷'], label: '職災與保險', law: 'labor_std', art: '59' },
    { words: ['調解'], label: '勞資爭議', law: 'labor_disp', art: '9' },
    { words: ['工會', '打壓'], label: '工會與團協', law: 'labor_union', art: '35' },
    { words: ['勞檢', '勞動檢查', '罰鍰', '被罰'], label: '檢查與裁罰', law: 'labor_insp', art: '15' },
    { words: ['退休金', '退休'], label: '解僱與離職', law: 'labor_std', art: '53' },
    { words: ['育嬰', '留停'], label: '休假請假', law: 'gender_work', art: '16' }
  ];
  function synonymHits(q) {
    if (!IS_LABOR || !q) return [];
    var s = String(q).replace(/\s/g, '').toLowerCase();
    return SYNONYMS.filter(function (e) {
      return e.words.some(function (w) { return s.indexOf(w.toLowerCase()) >= 0; });
    });
  }

  var LAW_NAMES = {
    labor_std: '勞動基準法', gender_work: '性別平等工作法',
    labor_occ_ins: '勞工職業災害保險及保護法', osha: '職業安全衛生法',
    labor_disp: '勞資爭議處理法', labor_inc: '勞動事件法',
    labor_union: '工會法', coll_agree: '團體協約法', labor_insp: '勞動檢查法'
  };
  // 問題清單攤平：id 供條文反向連結定位；law/art 為解決法條
  var PROBLEMS = [];
  PROBLEM_GROUPS.forEach(function (g) {
    g.qs.forEach(function (q) {
      PROBLEMS.push({ id: 'p' + (PROBLEMS.length + 1), group: g.name,
        q: q[0], law: q[1], art: q[2], lawName: LAW_NAMES[q[1]] || q[1] });
    });
  });
  function problemsFor(law, art) {
    return PROBLEMS.filter(function (p) { return p.law === law && p.art === art; });
  }

  // 勞基法核心條文白話要點（實務版）：要點／常見錯誤／檢查清單
  // 只寫條文本身可確認的內容；函釋結論另由既有函釋面板聚合，不在此杜撰。
  var PLAIN = {
    '9': { p: '繼續性工作應為不定期契約；定期契約只限臨時、短期、季節、特定性工作。', e: '常見錯誤：用「一年一聘」包裝繼續性工作，仍可能被認定不定期契約。', c: '檢查：工作性質是否繼續性？契約有無明定起訖與事由？' },
    '9-1': { p: '離職後競業禁止須同時具備：雇主正當營業利益、勞工職務能接觸營業秘密、期間/區域/範圍合理、雇主給合理補償；最長二年。', e: '常見錯誤：只簽競業條款不給補償，約定無效。', c: '檢查：補償金額與給付方式有無寫明？期間是否逾二年？' },
    '11': { p: '雇主預告終止（資遣）限五款事由：歇業轉讓、虧損業務緊縮、不可抗力停工逾月、業務性質變更無適當工作、勞工不能勝任。', e: '常見錯誤：以「組織調整」資遣卻未證明事由與最後手段。', c: '檢查：事由證據？有無先安置/輔導？預告與資遣費是否依法？' },
    '12': { p: '懲戒解僱（不經預告）限法定事由，如重大侮辱脅迫、無正當理由曠工三日或一月六日、違反契約情節重大；知悉後三十日內行使。', e: '常見錯誤：逾三十日才解僱，或情節未達重大即解僱。', c: '檢查：知悉日期？證據與懲戒程序？比例原則？' },
    '14': { p: '勞工得不經預告終止：雇主虛偽意思表示、施暴侮辱、未依約給付報酬、違反法令契約致權益受損等；準用資遣費規定。', e: '常見錯誤：勞工被迫離職卻簽自願離職書，喪失資遣費。', c: '檢查：離職原因文件？工資給付紀錄？' },
    '15-1': { p: '最低服務年限約定須雇主提供專業培訓費用或合理補償，且期間合理；不可歸責勞工事由提前離職者不負違約責任。', e: '常見錯誤：未給培訓/補償就約定違約金。', c: '檢查：培訓費用證明？補償？期間與職務是否相當？' },
    '16': { p: '預告期間：滿三月未滿一年十日、滿一年未滿三年二十日、滿三年三十日；預告期內每週得請謀職假二日，工資照給。', e: '常見錯誤：未給預告期間又未給預告工資。', c: '檢查：年資計算？預告通知送達日？謀職假紀錄？' },
    '17': { p: '資遣費：舊制每滿一年一個月平均工資；新制（勞退條例）每滿一年半個月、最高六個月；終止後三十日內發給。', e: '常見錯誤：平均工資漏計經常性獎金津貼。', c: '檢查：平均工資六個月明細？適用新舊制？發給日期？' },
    '21': { p: '工資由勞雇議定，但不得低於最低工資（基本工資）。', e: '常見錯誤：以獎金、津貼名目湊最低工資，或扣款後低於最低工資。', c: '檢查：經常性給與項目？扣款後實領？' },
    '22': { p: '工資應全額直接給付勞工；不得預扣工資作為違約金或賠償費用。', e: '常見錯誤：遲到、損壞設備直接從工資扣款。', c: '檢查：扣款項目與法律依據？勞工書面同意不能取代法定禁止。' },
    '23': { p: '工資每月至少定期發給二次（另有約定或按月預付除外），並提供各項目計算明細（工資清冊）。', e: '常見錯誤：只給總額、無明細；清冊未保存五年。', c: '檢查：清冊項目、計算方式、保存年限？' },
    '24': { p: '平日加班：前二小時加給三分之一以上，再二小時加給三分之二以上；休息日出勤前二小時一又三分之一、之後一又三分之二。', e: '常見錯誤：以補休代替加班費未經勞工同意；加班時數未核實記錄。', c: '檢查：出勤紀錄？加班申請與實際時數？補休同意與期限？' },
    '30': { p: '正常工時每日八小時、每週四十小時；彈性工時（二週/四週/八週）須工會或勞資會議同意並符合各該上限。', e: '常見錯誤：未經勞資會議同意就排變形工時。', c: '檢查：勞資會議紀錄？排班表與出勤紀錄保存五年？' },
    '32': { p: '延長工時須工會或勞資會議同意；每日總工時上限十二小時、每月延長上限四十六小時（經同意得放寬至五十四、每三月一三八）。', e: '常見錯誤：勞工「自願」加班未留同意與時數紀錄。', c: '檢查：同意程序？每月加班時數統計？' },
    '36': { p: '每七日二日休息：一日例假（原則不得出勤）、一日休息日（出勤給加班費）。', e: '常見錯誤：例假與休息日混用，例假出勤未符合法定例外。', c: '檢查：排班週期？例假出勤事由與補假？' },
    '38': { p: '特休：滿六月三日、滿一年七日、滿二年十日、滿三年十四日、滿五年十五日、滿十年起每年加一日最高三十日；期日由勞工排定。未休畢雇主應折算工資。', e: '常見錯誤：要求勞工放棄特休、未休不折算。', c: '檢查：年資與特休天數？排定紀錄？年度終結折算？' },
    '39': { p: '例假、休息日、國定假日、特休工資照給；經勞工同意休假日工作，工資加倍發給。', e: '常見錯誤：月薪制休假日出勤只給一日或不給。', c: '檢查：出勤日性質？加倍計算基礎？' },
    '43': { p: '婚喪病事假等假期與工資給付最低標準依勞工請假規則；病假一年內未逾三十日工資折半。', e: '常見錯誤：病假扣全薪或以全勤獎金變相處罰請假。', c: '檢查：假別天數、證明文件要求是否過苛？' },
    '50': { p: '產假八星期；受僱滿六個月工資照給，未滿六個月減半。妊娠三月以上流產四星期。', e: '常見錯誤：產假期間解僱或調職不利對待。', c: '檢查：受僱期間？產假起訖與工資計算？' },
    '53': { p: '自請退休：工作十五年滿五十五歲、二十五年、或十年滿六十歲。', e: '常見錯誤：年資中斷計算錯誤、舊制年資未結算。', c: '檢查：年資證明？新舊制分段？' },
    '55': { p: '舊制退休金：每滿一年二基數、逾十五年每一年一基數、最高四十五基數；平均工資乘基數，三十日內給付。', e: '常見錯誤：平均工資漏計經常性給與。', c: '檢查：基數、平均工資、給付期限？' },
    '59': { p: '職災補償：醫療費用、原領工資補償、失能補償、死亡補償（喪葬費五個月、遺屬補償四十個月平均工資）。', e: '常見錯誤：以勞保給付主張免除全部補償，未算差額。', c: '檢查：職災認定？醫療與工資補償期間？抵充明細？' },
    '60': { p: '雇主已依勞保或其他法令給付者，得抵充同一事故職災補償；抵充僅限雇主自己給付。', e: '常見錯誤：第三人侵權賠償也主張抵充。', c: '檢查：給付來源與項目是否同一事故？' },
    '70': { p: '僱用三十人以上應訂工作規則，報主管機關核備並公開揭示；內容不得違反法令與團體協約。', e: '常見錯誤：工作規則未核備未揭示卻據以懲戒。', c: '檢查：核備函？揭示方式？內容與法令衝突？' },
    '79': { p: '違反工資、工時、休假等規定，罰鍰二萬元至一百萬元，並得公布事業單位名稱。', e: '常見錯誤：以為補發加班費就免罰，裁罰與補發是兩回事。', c: '檢查：違規項目、改善期限、申訴救濟期間？' }
  };

  window.SixLawsLaborL1 = {
    isLabor: IS_LABOR, mode: mode, setMode: setMode,
    problems: PROBLEMS, problemGroups: PROBLEM_GROUPS, problemsFor: problemsFor,
    synonymHits: synonymHits, plain: PLAIN,
    version: 'L9（2026-12-25）'
  };
  if (!IS_LABOR) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function go(law, art) {
    location.hash = '#' + law + (art ? ':' + art : '');
    // hash 未變時 hashchange 不觸發，補送一次讓 app 開啟
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    if (window.innerWidth <= 860) {
      var sb = document.getElementById('sidebar');
      if (sb) sb.classList.add('collapsed');
      var bd = document.getElementById('mobileBackdrop');
      if (bd) bd.classList.remove('show');
    }
  }

  // 「問題」分頁：列出全部問題，每題標明解決法條，點選跳該條文
  function renderProblemsSidebar(body, highlightId) {
    if (!body) return;
    body.innerHTML =
      '<div class="labor-problems-head">實務問題（' + PROBLEMS.length + ' 題）' +
      '<span>點問題跳到解決法條；條文旁亦可連回問題</span></div>' +
      '<input type="search" class="labor-problems-q" placeholder="🔎 篩問題：加班、資遣、特休…" aria-label="篩選問題">' +
      '<div class="labor-problems-list"></div>';
    var list = body.querySelector('.labor-problems-list');
    var input = body.querySelector('.labor-problems-q');
    function render() {
      var kw = (input.value || '').replace(/\s/g, '');
      var html = '';
      PROBLEM_GROUPS.forEach(function (g) {
        var items = PROBLEMS.filter(function (p) {
          return p.group === g.name &&
            (!kw || (p.q + p.lawName + '第' + p.art + '條').replace(/\s/g, '').indexOf(kw) >= 0);
        });
        if (!items.length) return;
        html += '<div class="labor-problems-group">' + esc(g.name) + '</div>' + items.map(function (p) {
          return '<button type="button" class="labor-problem' +
            (p.id === highlightId ? ' highlight' : '') + '" data-problem-id="' + esc(p.id) +
            '" data-go-law="' + esc(p.law) + '" data-go-art="' + esc(p.art) + '">' +
            '<span class="labor-problem-q">' + esc(p.q) + '</span>' +
            '<span class="labor-problem-src">解決法條：' + esc(p.lawName) + '第 ' + esc(p.art) + ' 條 ›</span></button>';
        }).join('');
      });
      list.innerHTML = html || '<div class="labor-problems-empty">沒有符合的問題，換個關鍵字試試。</div>';
      if (highlightId) {
        var el = list.querySelector('[data-problem-id="' + highlightId + '"]');
        if (el) el.scrollIntoView({ block: 'center' });
      }
    }
    input.addEventListener('input', render);
    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-go-law]');
      if (!b) return;
      go(b.dataset.goLaw, b.dataset.goArt || null);
      // L5（報告30）：跳條後左欄停在「問題」分頁；app 若重繪左欄，補回問題清單
      var t0 = Date.now();
      [80, 400, 1000].forEach(function (ms) {
        setTimeout(function () {
          if (window.__laborTabTouchedAt && window.__laborTabTouchedAt > t0) return;
          var body = document.getElementById('sidebarBody');
          if (body && !body.querySelector('.labor-problems-list') &&
              document.querySelector('[data-stab="problems"]')) openProblemsTab(null);
        }, ms);
      });
    });
    render();
  }
  function openProblemsTab(highlightId) {
    injectUI();
    document.querySelectorAll('.sidebar-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.stab === 'problems');
    });
    var fw = document.getElementById('sidebarFilterWrap');
    if (fw) fw.style.display = 'none';
    var sb = document.getElementById('sidebar');
    if (sb) sb.classList.remove('collapsed');
    renderProblemsSidebar(document.getElementById('sidebarBody'), highlightId || null);
  }
  window.SixLawsLaborL1.renderProblemsSidebar = renderProblemsSidebar;
  window.SixLawsLaborL1.openProblems = openProblemsTab;

  function showVersion() {
    var old = document.getElementById('laborVerModal'); if (old) { old.remove(); return; }
    var set = (window.SixLawsApp && SixLawsApp.laborSet && SixLawsApp.laborSet()) || null;
    var m = document.createElement('div');
    m.id = 'laborVerModal'; m.className = 'labor-l2-backdrop';
    m.innerHTML = '<div class="labor-l2-card" role="dialog" aria-modal="true" aria-label="勞動六法版本資訊">' +
      '<div class="labor-l2-head"><b>勞動六法 L9（2026-12-25）</b>' +
      '<button type="button" class="labor-l2-x" aria-label="關閉">✕</button></div>' +
      '<div class="labor-l2-body"><div class="labor-l2-note">' +
      '勞動法規' + (set && set.size ? ' ' + set.size + ' 部' : '') + '，與大六法共用同一份資料。' +
      'L4 新增「問答」分頁（勞動部常見問答 300 則）；L5 依功能測試報告修勞動範圍問題：' +
      '裁罰・期限逐條、朗讀清單改勞動範圍、判決關鍵字去重、問題意識與筆記只列勞動範圍、' +
      '函釋索引顯示法規名稱、提示文字改勞動法舉例；L6 加回「考題」分頁（律師二試選試勞動社會法），與問答分開；' +
      'L7 左欄法典改七分類（個別勞動關係、集體勞動關係、社會保險與退休、職業安全衛生、行政管理與就業促進、程序與爭議處理、其他），民法僱傭節錄置首，子法跟母法歸位，不在勞動清單的母法不作分組標題；L9 左欄分頁：法典、目錄、問題、問答、考題、司法（判決、憲釋、大法庭、裁決）、行政（函釋、命令）、筆記；條文旁按鈕回復原列，不加司法／行政標籤。</div></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.closest('.labor-l2-x')) m.remove();
    });
  }

  // L5：勞動版提示文字（不沿用大六法舉例與數字口徑）
  function patchTexts() {
    var f = document.getElementById('sidebarLawFilter');
    if (f) f.placeholder = '📚 找法規：名稱或簡稱（勞安、工會、勞退）';
    var j = document.getElementById('jumpArtInput');
    if (j) { j.placeholder = '本法跳條：24'; j.title = '只跳到目前這部法的條號（例如 24 或 9-1），按 Enter'; }
    document.querySelectorAll('.setting-desc').forEach(function (el) {
      if (/墨水屏：純黑白、法規只列國考相關/.test(el.textContent))
        el.textContent = '墨水屏：純黑白、法規只列勞動法規。';
    });
    var oc = document.getElementById('offlineCacheDesc');
    if (oc && /全部法規約 50 MB/.test(oc.textContent))
      oc.textContent = '全部法規與判解資料約 50–75 MB（視已快取範圍；下方為實際快取量）';
    document.querySelectorAll('#syncModal strong, .sync-card strong').forEach(function (el) {
      if (el.textContent.trim() === 'https://arnycafe.github.io/Civil-Code/')
        el.textContent = 'https://arnycafe.github.io/Civil-Code/labor/';
    });
  }

  // L5：使用說明為四版共用頁；勞動版開啟時在說明頁頂加勞動六法導讀橫幅
  function patchGuide() {
    var fr = document.getElementById('guideFrame');
    if (!fr || fr.dataset.laborGuide) return;
    fr.dataset.laborGuide = '1';
    fr.addEventListener('load', function () {
      try {
        var doc = fr.contentDocument;
        if (!doc || doc.getElementById('laborGuideBanner')) return;
        var b = doc.createElement('div');
        b.id = 'laborGuideBanner';
        b.style.cssText = 'background:#14532d;color:#fff;padding:14px 18px;font-size:15px;line-height:1.7';
        b.innerHTML = '<b>勞動六法導讀</b>：左欄「問題」42 題點題跳解決法條；「問答」為勞動部常見問答 300 則，' +
          '可搜尋、分類篩選、展開官方答案。條文按鈕依實務順序：函釋→子法→判決／裁決→裁罰・期限→沿革・理由。' +
          '上方「強化」列有筆記總覽、問題意識、名詞解釋、判決關鍵字、函釋索引。' +
          '以下為四版共用說明，勞動六法考題只收勞動社會法一科，且沒有背誦與星級入口，相關段落可略過。';
        doc.body.insertBefore(b, doc.body.firstChild);
      } catch (_) {}
    });
  }

  function injectUI() {
    document.body.classList.add('labor-l1');
    patchTexts(); patchGuide();
    if (!window.__laborTabWatch) {
      window.__laborTabWatch = true;
      document.addEventListener('click', function (e) {
        var tb = e.target.closest && e.target.closest('.sidebar-tab');
        if (tb && tb.dataset.stab !== 'problems') window.__laborTabTouchedAt = Date.now();
      }, true);
    }
    applyMode();
    // 版號 L9 + 實務/專業切換（頁首）；點版號看版本資訊
    var actions = document.querySelector('.topbar-actions');
    if (actions && !document.getElementById('laborModeSwitch')) {
      var sw = document.createElement('span');
      sw.id = 'laborModeSwitch';
      sw.className = 'labor-mode-switch';
      sw.innerHTML =
        '<button type="button" class="labor-ver" title="勞動六法版號，點看版本資訊">L9</button>' +
        '<button type="button" data-labor-mode="practical" title="實務版：白話要點、函釋結論先行（人資、調解人、勞工局）">實務</button>' +
        '<button type="button" data-labor-mode="pro" title="專業版：完整判解、沿革理由、比較法（律師、法官）">專業</button>';
      actions.insertBefore(sw, actions.firstChild);
      sw.addEventListener('click', function (e) {
        if (e.target.closest('.labor-ver')) { showVersion(); return; }
        var b = e.target.closest('[data-labor-mode]');
        if (b) setMode(b.dataset.laborMode);
      });
      applyMode();
    }
    // 「問題」分頁（左欄，法典／目錄之後）：取代已取消的情境入口列
    var tabs = document.querySelector('.sidebar-tabs');
    if (tabs && !tabs.querySelector('[data-stab="problems"]')) {
      var tab = document.createElement('button');
      tab.className = 'sidebar-tab';
      tab.dataset.stab = 'problems';
      tab.title = '左欄列出實務問題與解決法條；點問題跳條文，條文旁可連回問題';
      tab.textContent = '問題';
      var toc = tabs.querySelector('[data-stab="toc"]');
      if (toc && toc.nextSibling) tabs.insertBefore(tab, toc.nextSibling);
      else tabs.appendChild(tab);
    }
    // L9 左欄分頁：法典、目錄、問題、問答、考題、司法、行政、筆記
    // 原判決／憲釋／大法庭三個分頁合併為「司法」（小類切換），新增「行政」（函釋／命令）
    if (tabs && !tabs.querySelector('[data-stab="judicial"]')) {
      ['book', 'shizi', 'grand'].forEach(function (v) {
        var el = tabs.querySelector('[data-stab="' + v + '"]'); if (el) el.remove();
      });
      var study = tabs.querySelector('[data-stab="study"]');
      [['judicial', '司法', '左欄：本法判決、憲釋、大法庭、裁決索引（小類切換）；右欄：目前條文'],
       ['admin', '行政', '左欄：函釋索引與命令清單（小類切換）']].forEach(function (x) {
        var t = document.createElement('button');
        t.className = 'sidebar-tab'; t.dataset.stab = x[0]; t.title = x[2]; t.textContent = x[1];
        if (study) tabs.insertBefore(t, study); else tabs.appendChild(t);
      });
    }
    // 拿掉不合對象入口（資料不刪）：考題分頁、背誦、查詢類型考題
    document.querySelectorAll('.sidebar-tab[data-stab="exams"]').forEach(function (el) { el.remove(); });
    var recite = document.getElementById('btnReciteMode'); if (recite) recite.remove();
    var reciteBar = document.getElementById('reciteBar'); if (reciteBar) reciteBar.remove();
    var irType = document.getElementById('irType');
    if (irType) irType.querySelectorAll('option[value="5"]').forEach(function (o) { o.remove(); });
    var irHead = document.querySelector('#irSearchModal .exam-head-inner');
    if (irHead) irHead.innerHTML = '<b>🏛 函釋／判決查詢</b> <span style="color:var(--text-muted);font-size:12px;">依年份・關鍵字列出完整內容；年份可用民國（115）或西元（2026）</span>';
    var irBtn = document.getElementById('btnIrSearch');
    if (irBtn) irBtn.title = '依年份與關鍵字查函釋、判決判解';
  }

  // 實務版白話要點：勞基法核心條文卡片注入（專業版以 CSS 隱藏）
  function injectPlain(root) {
    (root || document).querySelectorAll('.article-card[data-art-key^="labor_std:"]').forEach(function (card) {
      if (card.querySelector('.labor-plain')) return;
      var artId = card.dataset.artKey.split(':')[1];
      var d = PLAIN[artId];
      if (!d) return;
      var box = document.createElement('div');
      box.className = 'labor-plain';
      box.innerHTML = '<div class="labor-plain-head">實務要點</div>' +
        '<div>' + esc(d.p) + '</div>' +
        (d.e ? '<div class="labor-plain-err">' + esc(d.e) + '</div>' : '') +
        (d.c ? '<div class="labor-plain-check">' + esc(d.c) + '</div>' : '');
      var body = card.querySelector('.article-body');
      if (body) card.insertBefore(box, body);
    });
  }

  // 條文反向連結：本條能解決的問題列在條文卡片上，點選回「問題」分頁定位
  function injectArticleProblems(root) {
    (root || document).querySelectorAll('.article-card[data-art-key]').forEach(function (card) {
      if (card.querySelector('.labor-article-problems')) return;
      var parts = String(card.dataset.artKey || '').split(':');
      var items = problemsFor(parts[0], parts[1]);
      if (!items.length) return;
      var box = document.createElement('div');
      box.className = 'labor-article-problems';
      box.innerHTML = '<span class="labor-article-problems-head">本條解決的問題</span>' + items.map(function (p) {
        return '<button type="button" data-problem-link="' + esc(p.id) + '">' + esc(p.q) + '</button>';
      }).join('');
      box.addEventListener('click', function (e) {
        var b = e.target.closest('[data-problem-link]');
        if (b) openProblemsTab(b.dataset.problemLink);
      });
      var body = card.querySelector('.article-body');
      if (body) card.insertBefore(box, body);
      else card.appendChild(box);
    });
  }

  function boot() {
    injectUI();
    // L4「問答」分頁：只在勞動版動態載入（大六法/小六法不載）
    if (!document.querySelector('script[src$="js/labor-faq.js"]')) {
      var fs = document.createElement('script');
      fs.src = './js/labor-faq.js';
      document.head.appendChild(fs);
    }
    // L6「考題」分頁（勞動社會法）：只在勞動版動態載入
    if (!document.querySelector('script[src$="js/labor-exams.js"]')) {
      var es = document.createElement('script');
      es.src = './js/labor-exams.js';
      document.head.appendChild(es);
    }
    injectPlain(document);
    injectArticleProblems(document);
    var rc = document.getElementById('readingContainer');
    if (rc && window.MutationObserver) {
      new MutationObserver(function () { injectPlain(rc); injectArticleProblems(rc); })
        .observe(rc, { childList: true, subtree: false });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
