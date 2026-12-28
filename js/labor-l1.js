/* 勞動六法 L1–L37（2026-12-28）：實務任務導向呈現層。
   只在勞動版（window.__EDITION__==='labor'）啟用；大六法/小六法載入本檔不做任何事。
   資料共用一份，不複製法條。L3 起取消情境功能：問題列在左欄「問題」分頁，
   每題標明解決法條；條文卡片反向連結相關問題，雙向可達。
   L10 勞動法問題系統：實務問題 42 題＋補充題庫 100 題共 142 題逐題答案、
   搜尋（問題／答案／分類／法條）、分類篩選、點題展開答案、答案內多法條 chips 跳條、
   條文反向連回並展開該題；答案為通說或一般說法（Arny 審查中），使用者可自改存本機。
   L4 新增「問答」分頁（js/labor-faq.js，勞動部常見問答全收），與「問題」並存。
   L5 依 L3 功能測試報告修勞動範圍問題（版號點擊、提示文字、說明橫幅等）。
   L6 加回「考題」分頁（js/labor-exams.js，只收律師二試選試勞動社會法），與問答分開。
   L7 左欄法典改以勞動法為核心的七分類（定義 js/labor-laws.js TAXONOMY），
   民法僱傭（§482–489）節錄置個別勞動關係首位，子法跟母法、歸位不明列「其他」。 */
(function () {
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  // L15：移除實務／專業切換，固定原實務版單一呈現；清除舊版儲存值與 class。
  function applySinglePresentation() {
    if (!IS_LABOR) return;
    try { localStorage.removeItem('sixlaws.laborMode'); } catch (_) {}
    document.body.classList.remove('labor-pro', 'labor-practical');
    document.querySelectorAll('#laborModeSwitch [data-labor-mode]').forEach(function (b) { b.remove(); });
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
    { words: ['資遣費'], label: '解僱與離職', law: 'labor_std', art: '17' },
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
    { words: ['育嬰', '留停'], label: '休假請假', law: 'gender_work', art: '16' },
    { words: ['延長工時', '延長工作時間'], label: '工資工時', law: 'labor_std', art: '24' },
    { words: ['延長工時', '延長工作時間'], label: '工資工時', law: 'labor_std', art: '32' }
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
    labor_union: '工會法', coll_agree: '團體協約法', labor_insp: '勞動檢查法',
    labor_leave: '勞工請假規則', emp_ins: '就業保險法', labor_pen: '勞工退休金條例',
    emp_serv: '就業服務法', min_wage: '最低工資法'
  };
  // 問題清單攤平：id 供條文反向連結定位；law/art 為解決法條

  // L10 勞動法問題系統：42 題逐題答案（結論先行／判斷要點／實務下一步）與多法條連結。
  // 答案依站內法條原文核對；不杜撰函釋結論。refs 第一個為主要解決法條。
  var PROBLEM_ANSWERS = {
    p1: { refs: [['labor_std','11'],['labor_std','16'],['labor_std','17']],
      a: '結論：勞基法未明文規定試用期，實務上得約定合理試用期間，但試用期仍是勞動契約存續期間，解僱仍須符合法定事由。\n要點：雇主預告終止須有第11條五款事由之一（如不能勝任工作），並依第16條預告、給付資遣費；不能以「試用期未通過」逕行解僱而免除事由證明。試用期間長短應與職務性質相當。\n下一步：保留考核紀錄與輔導改善證據；終止時書面載明事由、預告日與資遣費計算。' },
    p2: { refs: [['labor_std','9'],['labor_std','18'],['labor_std','10']],
      a: '結論：真正定期契約期滿離職，勞工不得請求預告工資與資遣費（第18條第2款）。\n要點：前提是契約性質確屬臨時、短期、季節或特定性工作（第9條）；繼續性工作縱簽定期契約，仍應認定為不定期契約，期滿不續約即屬資遣，須符第11條事由並給資遣費。定期契約屆滿未滿三個月再訂新約，年資合併計算（第10條）。\n下一步：先判斷工作是否繼續性；屬繼續性者，依資遣程序處理，不要以期滿為由直接不續約。' },
    p3: { refs: [['labor_std','9-1']],
      a: '結論：離職後競業禁止約定須同時符合第9條之1四項要件，欠一即無效；競業期間最長二年。\n要點：雇主有應受保護之正當營業利益；勞工職務能接觸營業秘密；期間、區域、職業活動範圍合理；雇主給予合理補償（補償不含在職期間給付）。\n下一步：簽約時逐項寫明補償金額、給付方式與競業範圍；離職時確認補償是否實際給付，未給付者約定無效。' },
    p4: { refs: [['labor_std','15-1']],
      a: '結論：最低服務年限約定須雇主提供專業技術培訓費用，或給予合理補償，且約定期間合理，否則無效。\n要點：合理性綜合考量培訓期間與成本、人力替補可能性、補償額度與範圍等。因不可歸責於勞工之事由提前終止契約者，勞工不負違約責任。\n下一步：保留培訓費用憑證與補償紀錄；違約金數額應與實際支出相當，避免過高被酌減。' },
    p5: { refs: [['labor_std','17-1'],['labor_std','63-1'],['labor_std','9']],
      a: '結論：派遣勞工的雇主是派遣事業單位；要派單位是受領勞務者，但負有法定責任與限制。\n要點：要派單位不得在派遣單位與勞工簽約前先面試或指定特定派遣勞工；違反且已受領勞務者，勞工得於九十日內書面要求與要派單位訂定勞動契約，逾期未協商或不成立，視為成立契約（第17條之1）。派遣與要派雙方不得因勞工行使此權利而為不利處分，違者無效。\n下一步：要派單位避免面試指定人選；派遣契約應載明勞務內容、工作場所與指揮監督關係。' },
    p6: { refs: [['labor_std','70'],['labor_std','71']],
      a: '結論：僱用勞工三十人以上者應訂立工作規則，報請主管機關核備後並公開揭示。\n要點：工作規則應載明工時、休息休假、工資、考勤、獎懲、解僱資遣等事項（第70條）；違反法令強制或禁止規定或其他有關該事業適用之團體協約者無效（第71條）。未核備、未揭示者，據以懲戒易生爭議。\n下一步：訂定或修正後送核備，並以公告、內網或發給方式揭示，保留揭示紀錄。' },
    p7: { refs: [['labor_std','24'],['labor_std','32'],['labor_std','39']],
      a: '結論：平日加班前二小時加給三分之一以上，再延長二小時加給三分之二以上；休息日出勤前二小時加給一又三分之一倍，逾二小時加給一又三分之二倍。\n要點：以平日每小時工資額為計算基礎。加班後補休須經勞工同意並約定期限，逾期未休應發給加班費。\n下一步：核實出勤紀錄與加班申請；薪資明細逐項列明加班時數與費率。' },
    p8: { refs: [['labor_std','30'],['labor_std','30-1'],['labor_std','34']],
      a: '結論：正常工作時間每日不得超過八小時，每週不得超過四十小時；彈性工時須經工會或勞資會議同意。\n要點：二週彈性：二週內二日正常工時分配於其他工作日，每日不得超過十小時；八週彈性：八週內正常工時分配，每日不得超過八小時；四週彈性（第30條之1，限指定行業）每日不得超過十小時。輪班制更換班次至少應有連續十一小時休息（第34條）。\n下一步：排班前完成勞資會議同意並留紀錄；出勤紀錄保存五年。' },
    p9: { refs: [['labor_std','32'],['labor_std','24']],
      a: '結論：延長工作時間須經工會或勞資會議同意；每日連同正常工時不得超過十二小時，每月延長不得超過四十六小時。\n要點：經工會或勞資會議同意，延長工時得放寬為每月五十四小時、每三個月不得超過一百三十八小時。天災事變突發事件得先延長，但應於事後補給適當休息並報備。\n下一步：建立加班同意與時數統計，月底檢核上限；勞工拒絕違法加班不得為不利處分。' },
    p10: { refs: [['labor_std','22'],['labor_std','26'],['labor_std','23']],
      a: '結論：工資應全額直接給付勞工，不得預扣工資作為違約金或賠償費用。\n要點：法令另有規定或勞雇雙方另有約定者，不在此限；但預扣作為違約金、賠償費用為絕對禁止（第26條）。遲到、損壞設備逕自扣款，屬違法扣款。\n下一步：扣款項目逐一檢視法律依據；損害賠償應循協商或訴訟，不得自工資逕扣。' },
    p11: { refs: [['labor_std','23'],['labor_std','22']],
      a: '結論：工資給付應有定期，每月至少定期發給二次；另有約定或按月預付者，從其約定。\n要點：雇主應置備勞工工資清冊，記明工資、計算項目及總額等事項，保存五年；給付工資時應提供各項目計算方式明細。\n下一步：薪資單列明本薪、津貼、加班費與扣款項目；清冊電子化保存並備查。' },
    p12: { refs: [['labor_std','36'],['labor_std','37'],['labor_std','39']],
      a: '結論：每七日應有二日休息，一日為例假、一日為休息日，性質不同。\n要點：例假原則不得出勤，僅天災事變突發事件得停止假期並加倍給薪、事後補假；休息日經勞工同意出勤，給付加班費（第24條第2項）。紀念日、節日、勞動節等應放假日另依第37條。\n下一步：排班表明確標示例假與休息日；例假出勤務必符合法定例外並報備。' },
    p13: { refs: [['labor_std','38']],
      a: '結論：特休天數依年資：滿六個月三日、滿一年七日、滿二年十日、滿三年十四日、滿五年十五日，滿十年起每一年加給一日，最高三十日。\n要點：特休期日由勞工排定；雇主基於企業經營急迫需求或勞工因個人因素，得協商調整。\n下一步：以到職日計算年資並公告特休天數；排定與調整均留書面或系統紀錄。' },
    p14: { refs: [['labor_std','38'],['labor_std','39']],
      a: '結論：特休因年度終結或契約終止而未休畢者，雇主應發給工資折算。\n要點：折算以未休日數乘以一日工資計算；不得要求勞工放棄特休或以約定免除折算義務。年度終結指特休年度屆滿，非必為曆年。\n下一步：年度終結前提醒排休；未休畢部分於次月薪資或終止時結清並列明細。' },
    p15: { refs: [['labor_std','39'],['labor_std','40'],['labor_std','24']],
      a: '結論：例假、休息日、國定假日與特休，工資照給；經勞工同意於休假日工作，工資應加倍發給。\n要點：休息日出勤依第24條第2項加班費率計算；國定假日出勤加倍給薪；天災事變停止假期者加倍給薪並事後補假（第40條）。\n下一步：先確認出勤日性質再選費率；月薪制亦同，不得以已含月薪為由不給。' },
    p16: { refs: [['labor_std','43'],['labor_leave','4'],['labor_leave','7'],['labor_leave','9']],
      a: '結論：普通傷病假未住院一年內合計不得超過三十日，住院二年內合計不得超過一年；一年內未超過三十日部分工資折半發給。事假一年內合計不得超過十四日，不給工資。\n要點：婚、喪、公傷病假及公假，雇主不得視為缺勤影響全勤獎金；普通傷病假全勤獎金扣發應按日數比例計算（勞工請假規則第9條）。\n下一步：假別與天數以系統控管；證明文件要求不得過苛，病假不得扣全薪。' },
    p17: { refs: [['labor_std','50'],['gender_work','15'],['labor_std','51']],
      a: '結論：產假八星期；受僱工作六個月以上者工資照給，未滿六個月者減半發給。\n要點：妊娠三個月以上流產給予產假四星期（性別平等工作法第15條另有二個月以上未滿三個月一星期、未滿二個月五日之規定，薪資依相關法令）。妊娠期間得申請改調較輕易工作，雇主不得拒絕或減薪（第51條）。\n下一步：確認受僱期間與預產期，排定產假起訖；產假期間不得解僱或不利對待。' },
    p18: { refs: [['gender_work','16'],['gender_work','17'],['emp_ins','11']],
      a: '結論：任職滿六個月，於每一子女滿三歲前得申請育嬰留職停薪，至子女滿三歲止，最長二年；期滿申請復職，雇主原則不得拒絕。\n要點：留停期間得繼續參加社會保險，雇主負擔保費免繳、受僱者部分得遞延三年。拒絕復職限歇業虧損等法定情形並經主管機關同意（第17條）。就業保險育嬰留停津貼：保險年資合計滿一年以上（就業保險法第11條）。\n新制提醒：2026年12月2日修正、定自2027年1月1日施行之新條文，將改為育兒留職停薪（撫育八歲以下子女、至滿九歲止）；施行前仍適用現行育嬰留停規定。\n下一步：書面申請載明期間；復職前一個月確認職務安排。' },
    p19: { refs: [['labor_std','11'],['labor_std','16'],['labor_std','17']],
      a: '結論：雇主預告終止契約（資遣）限第11條五款事由：歇業或轉讓、虧損或業務緊縮、不可抗力暫停工作逾一個月、業務性質變更無適當工作可供安置、勞工不能勝任工作。\n要點：須證明事由存在，且解僱為最後手段（如不能勝任應先輔導改善、業務變更應先安置）。符合事由後，依第16條預告並給付資遣費。\n下一步：蒐集事由證據與安置、輔導紀錄；書面通知載明事由與終止日。' },
    p20: { refs: [['labor_std','12'],['labor_std','18']],
      a: '結論：不經預告終止（懲戒解僱）限第12條法定事由，勞工不得請求預告工資與資遣費。\n要點：事由包括訂約時虛偽意思表示、對雇主或同事施暴侮辱、受有期徒刑確定未諭知緩刑、違反契約或工作規則情節重大、故意損耗機器或洩漏營業秘密致損害、無正當理由曠工三日或一月內六日。雇主應自知悉之日起三十日內行使。\n下一步：確認知悉日期與證據；情節重大應衡量比例原則並給予說明機會。' },
    p21: { refs: [['labor_std','14'],['labor_std','17']],
      a: '結論：有第14條事由時，勞工得不經預告終止契約，並準用資遣費規定請求資遣費。\n要點：事由包括雇主虛偽意思表示、施暴侮辱、違反契約或法令致權益受損、未依約給付報酬、對於按件計酬不給予充分工作、要求從事違反法令或公序良俗工作。應自知悉之日起三十日內為之（第14條第2項準用第12條第2項）。\n下一步：以書面載明事由與終止日並保留送達證明；勿簽自願離職書。' },
    p22: { refs: [['labor_std','16'],['labor_std','11']],
      a: '結論：預告期間：工作滿三個月未滿一年十日前、滿一年未滿三年二十日前、滿三年三十日前預告。\n要點：雇主未依規定預告而終止者，應給付預告期間工資。預告期間勞工得請謀職假，每星期不得超過二日，工資照給。\n下一步：以終止日回推預告日並書面通知；謀職假以系統登記不得拒絕。' },
    p23: { refs: [['labor_std','17'],['labor_pen','12']],
      a: '結論：資遣費新制（勞工退休金條例）：每滿一年發給二分之一個月平均工資，未滿一年比例計給，最高六個月；舊制每滿一年一個月平均工資。\n要點：均應於終止勞動契約後三十日內發給。平均工資為事由發生前六個月工資總額除以日數（經常性給與應計入）。\n下一步：確認適用新舊制與年資分段；檢附平均工資計算明細，三十日內匯付。' },
    p24: { refs: [['labor_std','53'],['labor_std','54'],['labor_std','55']],
      a: '結論：自請退休：工作十五年以上年滿五十五歲、工作二十五年以上、工作十年以上年滿六十歲。強制退休限年滿六十五歲或身心障礙不堪勝任工作。\n要點：強制退休年齡得由勞雇協商延後。舊制退休金每滿一年二基數、逾十五年每一年一基數，最高四十五基數，三十日內給付（第55條）；新制為雇主按月提繳不低於工資百分之六至個人專戶。\n下一步：確認年資與新舊制分段；退休申請與給付期限書面確認。' },
    p25: { refs: [['labor_std','59'],['labor_std','60'],['labor_std','61']],
      a: '結論：職災補償包括醫療費用、原領工資補償、失能補償、死亡補償（喪葬費五個月、遺屬補償四十個月平均工資）。\n要點：雇主補償責任不以有無過失為要件。醫療中不能工作期間按原領工資數額補償，屆滿二年未痊癒經指定醫院診斷喪失原有工作能力且不合失能給付者，得一次給付四十個月平均工資後免除責任。受領補償權時效二年（第61條）。\n下一步：先協助就醫與通報，保存醫療單據；逐項計算補償與保險給付抵充差額。' },
    p26: { refs: [['labor_std','13'],['labor_std','59']],
      a: '結論：勞工在產假或職災醫療期間，雇主不得終止契約。\n要點：例外僅雇主因天災事變或其他不可抗力致事業不能繼續，經報主管機關核定者。違反禁止規定之終止不生效力。\n下一步：醫療期間保留診斷證明與請假紀錄；雇主如主張例外，應查核主管機關核定文件。' },
    p27: { refs: [['labor_std','60'],['labor_std','59']],
      a: '結論：雇主已依勞工保險條例或其他法令給付者，得抵充同一事故之職災補償。\n要點：抵充限雇主自己依保險或其他法令所為給付，且須同一事故、同一項目性質；第三人侵權賠償不得主張抵充。抵充後不足部分雇主仍應補足。\n下一步：製作抵充明細表，逐項對照保險給付與補償金額，差額限期給付。' },
    p28: { refs: [['labor_occ_ins','27'],['labor_occ_ins','42'],['labor_occ_ins','43'],['labor_occ_ins','49']],
      a: '結論：勞工職業災害保險給付包括醫療、傷病、失能、死亡及失蹤給付（第27條）。\n要點：傷病給付自不能工作第四日起，前二個月按平均月投保薪資、第三個月起百分之七十，最長二年（第42條）；失能給付有一次金與年金（第43條）；死亡給付含喪葬津貼與遺屬年金或一次金（第49條）。\n下一步：備齊診斷證明與事故證明向勞保局申請；與雇主職災補償差額併同計算。' },
    p29: { refs: [['osha','6'],['osha','37']],
      a: '結論：雇主應就機械、墜落、化學品、電熱等危害提供符合規定之必要安全衛生設備及措施，並規劃重複性作業、異常工作負荷、不法侵害預防等措施。\n要點：工作場所發生職業災害應即急救搶救、會同勞工代表調查紀錄；死亡、三人以上罹災、一人以上需住院等災害，應於八小時內通報勞動檢查機構，非經許可不得移動破壞現場（第37條）。\n下一步：建立危害辨識與教育訓練紀錄；重大職災先救人、通報、保全現場。' },
    p30: { refs: [['labor_disp','9'],['labor_disp','10'],['labor_disp','23']],
      a: '結論：向勞方勞務提供地之直轄市或縣（市）主管機關提出調解申請書。\n要點：申請書載明當事人、請求調解事項與選定調解方式（第10條）。調解成立視為當事人間契約；一方為工會時視為團體協約（第23條）。\n下一步：備齊契約、薪資與出勤等證據影本；請求事項具體金額化，利於成立與執行。' },
    p31: { refs: [['labor_disp','25'],['labor_inc','16']],
      a: '結論：調解不成立，權利事項爭議得循勞動事件法起訴（先經法院勞動調解）；調整事項得雙方共同申請仲裁。\n要點：仲裁原則須雙方共同申請，書面同意得不經調解逕付仲裁；特定影響公眾生活利益重大者主管機關得依職權交付仲裁（第25條）。個別勞工權利爭議（如工資、資遣費）以訴訟為主。\n下一步：判斷爭議屬權利或調整事項；注意請求權時效，儘速起訴或申請仲裁。' },
    p32: { refs: [['labor_disp','39'],['labor_disp','40'],['labor_union','35']],
      a: '結論：勞工因工會法第35條不當勞動行為所生爭議，得向中央主管機關（勞動部）申請裁決。\n要點：應自知悉違反事由或事實發生之次日起九十日內申請（第39條）；申請書載明當事人與請求事項及原因事實（第40條）。逾期不受理，期限務必控管。\n下一步：蒐集不利待遇與工會活動關聯證據，九十日內提出；同時評估調解或訴訟救濟。' },
    p33: { refs: [['labor_inc','6'],['labor_inc','16'],['labor_inc','17']],
      a: '結論：勞工為原告者，由被告住所地或原告勞務提供地法院管轄；雇主為原告者，由被告住所或現在、最後勞務提供地法院管轄。\n要點：勞動事件起訴前原則應經法院勞動調解程序，逕行起訴視為調解聲請（第16條）；性別平等工作法第12條性騷擾爭議等例外得逕訴。\n下一步：選擇勞務提供地法院就近起訴；起訴狀載明請求與證據，配合勞動調解期日。' },
    p34: { refs: [['labor_inc','49'],['labor_inc','50']],
      a: '結論：提起確認僱傭關係存在之訴，法院認勞工有勝訴之望且雇主繼續僱用非顯有重大困難者，得依聲請為繼續僱用及給付工資之定暫時狀態處分。\n要點：第一審判決僱傭關係存在者，第二審法院應依聲請為處分；法院得免供擔保。調動爭議另有確認調動無效之定暫時狀態處分（第50條）。\n下一步：起訴同時聲請處分，提出解僱違法之釋明證據與生活急迫情形。' },
    p35: { refs: [['labor_union','35'],['labor_disp','39']],
      a: '結論：雇主因勞工組織、加入工會或參加工會活動而拒絕僱用、解僱、降調、減薪或不利待遇，屬不當勞動行為；所為解僱、降調、減薪無效。\n要點：亦禁止以不加入工會為僱用條件、不當影響妨礙限制工會成立組織活動。\n下一步：九十日內向勞動部申請裁決；保存工會活動與不利待遇時間關聯證據。' },
    p36: { refs: [['labor_union','36']],
      a: '結論：工會理事、監事辦理會務之公假，由工會與雇主約定時數；無約定者，企業工會理事長得以半日或全日、其他理事監事每月五十小時範圍內請公假。\n要點：擔任全國性工會聯合組織理事長且無約定者，亦得以半日或全日請公假。\n下一步：工會與雇主先行約定會務假時數與申請程序，避免逐次爭議。' },
    p37: { refs: [['coll_agree','6'],['labor_disp','39']],
      a: '結論：勞資雙方應本誠實信用進行團體協約協商，無正當理由不得拒絕。\n要點：拒絕合理協商內容時間地點、未於六十日內提出對應方案進行協商、拒絕提供必要資料，均屬無正當理由。勞方須具協商資格（企業工會或會員人數逾二分之一等）。\n下一步：以書面提出協商通知並載明內容時間地點；遭拒絕得申請不當勞動行為裁決。' },
    p38: { refs: [['labor_disp','53'],['labor_disp','54'],['labor_disp','55']],
      a: '結論：罷工須先經調解不成立，且經工會會員直接、無記名投票全體過半數同意；權利事項爭議不得罷工。\n要點：教師及國防部所屬勞工不得罷工；自來水、電力燃氣、醫院等事業須先約定必要服務條款。爭議行為應依誠實信用與權利不得濫用原則，雇主不得請求賠償合法爭議行為損害。\n下一步：完成調解程序與投票紀錄；必要服務條款先行約定並送備查。' },
    p39: { refs: [['labor_insp','15'],['labor_std','74']],
      a: '結論：勞動檢查員得詢問有關人員、通知提出報告紀錄工資清冊、檢查文件資料並影印拍照錄影測量；事業單位不得拒絕規避妨礙。\n要點：勞工得向雇主、主管機關或檢查機構申訴違法情事，雇主不得因申訴為不利處分，違者無效；主管機關應於六十日內書面通知處理情形（勞基法第74條）。\n下一步：指定專人陪同檢查並備齊清冊紀錄；檢查結果有異議循救濟程序。' },
    p40: { refs: [['labor_std','79'],['labor_std','80-1']],
      a: '結論：違反工資、工時、休假等規定，處新臺幣二萬元以上一百萬元以下罰鍰；部分違規為九萬元以上四十五萬元或二萬元以上三十萬元。\n要點：主管機關得依事業規模、違反人數或情節加重至最高額二分之一，並應公布事業單位名稱、負責人、處分期日、違反條文與罰鍰金額。補發工資與裁罰是兩回事。\n下一步：收到處分書注意訴願期間；先改善並補發，再循救濟主張。' },
    p41: { refs: [['labor_std','78'],['labor_std','79']],
      a: '結論：未依標準或期限給付資遣費、退休金者，處三十萬元以上一百五十萬元以下罰鍰，並限期令給付，屆期未給付按次處罰。\n要點：違反產假、職災醫療期間解僱禁止等規定，處九萬元以上四十五萬元以下罰鍰。\n下一步：終止契約三十日內給付資遣費與退休金；爭議金額先給付無爭議部分。' },
    p42: { refs: [['labor_std','80-1'],['labor_std','79']],
      a: '結論：違反勞基法經處以罰鍰者，主管機關應公布事業單位或事業主名稱、負責人姓名、處分期日、違反條文及罰鍰金額，並限期改善。\n要點：屆期未改善者按次處罰；量罰得審酌違反勞工人數、累計違法次數與未依法給付金額。\n下一步：改善後檢附證明陳報主管機關；公布內容有誤得請求更正。' }
  };

  var PROBLEMS = [];
  PROBLEM_GROUPS.forEach(function (g) {
    g.qs.forEach(function (q) {
      var id = 'p' + (PROBLEMS.length + 1);
      var ans = PROBLEM_ANSWERS[id] || { refs: [[q[1], q[2]]], a: '' };
      var refs = ans.refs.map(function (r) {
        return { law: r[0], art: r[1], lawName: LAW_NAMES[r[0]] || r[0] };
      });
      PROBLEMS.push({ id: id, section: 'practical', label: '實務問題', sourceType: '通說／一般說法', sourceName: '',
        group: g.name, q: q[0], a: ans.a, refs: refs,
        law: refs[0].law, art: refs[0].art, lawName: refs[0].lawName });
    });
  });
  // 條文反向連結：主要與相關法條都連回問題（雙向）
  function problemsFor(law, art) {
    return PROBLEMS.filter(function (p) {
      return p.refs.some(function (r) { return r.law === law && r.art === art; });
    });
  }
  // L10 補充題庫 100 題：獨立資料檔 data/labor-problems-supplement.js 動態載入後併入
  var supplementLoaded = false;
  function mergeSupplement() {
    var data = window.SixLawsLaborProblemsSupplement;
    if (!data || !data.items || supplementLoaded) return false;
    supplementLoaded = true;
    data.items.forEach(function (it) {
      if (PROBLEMS.some(function (p) { return p.id === it.id; })) return;
      PROBLEMS.push({ id: it.id, section: 'supplement', label: it.label, sourceType: it.sourceType || '通說／一般說法', sourceName: it.sourceName || '',
        group: it.group, q: it.q, a: it.a, refs: it.refs,
        law: it.refs[0].law, art: it.refs[0].art, lawName: it.refs[0].lawName });
    });
    return true;
  }
  // 使用者自改答案：只存本機 localStorage，不上傳伺服器
  var CUSTOM_KEY = 'sixlaws.laborProblemAnswer.';
  function customAnswer(id) {
    try { return localStorage.getItem(CUSTOM_KEY + id); } catch (_) { return null; }
  }
  function setCustomAnswer(id, text) {
    try {
      if (text == null) localStorage.removeItem(CUSTOM_KEY + id);
      else localStorage.setItem(CUSTOM_KEY + id, text);
    } catch (_) {}
  }
  function displayAnswer(p) {
    var c = customAnswer(p.id);
    return c == null ? p.a : c;
  }

  // 勞基法核心條文白話要點：要點／常見錯誤／檢查清單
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
    isLabor: IS_LABOR,
    problems: PROBLEMS, problemGroups: PROBLEM_GROUPS, problemsFor: problemsFor,
    synonymHits: synonymHits, plain: PLAIN,
    version: 'L37（2026-12-28）'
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

  // L10「勞動問題」分頁：單獨分頁可查詢，點題展開答案，答案內法條 chips 跳條文
  var problemState = { kw: '', group: '', openId: null, editingId: null, openGroups: {}, artFilter: null };
  function injectProblemCSS() {
    if (document.getElementById('labor-problems-css')) return;
    var st = document.createElement('style');
    st.id = 'labor-problems-css';
    st.textContent =
      '.labor-problems-filters{display:flex;gap:6px;margin:0 12px 2px}' +
      '.labor-problems-filters select{flex:0 0 auto;max-width:88%;padding:7px 4px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:13px;background:var(--bg,#fff);color:inherit}' +
      '.labor-problems-count{font-size:12px;color:var(--text-muted);padding:6px 12px 0}' +
      '.labor-problem.open{border-color:var(--accent)}' +
      '.labor-problem-a{display:block;font-size:13.5px;line-height:1.65;margin-top:8px;white-space:pre-wrap;overflow-wrap:anywhere}' +
      '.labor-problem-refs{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}' +
      '.labor-problem-ref{border:1px solid var(--border,#cbbfa5);background:none;color:var(--accent);border-radius:999px;padding:3px 9px;font-size:12px;cursor:pointer}' +
      '.labor-problem-ref.main{border-color:var(--accent);font-weight:700}' +
      '.labor-problems-note{font-size:12px;line-height:1.6;color:var(--text-muted);padding:2px 12px 6px}' +
      '.labor-problems-section{font-size:13px;font-weight:700;padding:14px 12px 2px;border-top:1px solid var(--border,#e7dcc4);margin-top:8px}' +
      '.labor-problem-badge{display:inline-block;font-size:11px;border:1px solid var(--border,#cbbfa5);border-radius:999px;padding:0 6px;margin-right:5px;color:var(--text-muted)}' +
      '.labor-problem-badge.custom{border-color:var(--accent);color:var(--accent);font-weight:700}' +
      '.labor-problem-tools{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}' +
      '.labor-problem-tool{border:1px solid var(--border,#cbbfa5);background:none;color:inherit;border-radius:999px;padding:3px 9px;font-size:12px;cursor:pointer}' +
      '.labor-problem-edit{width:100%;box-sizing:border-box;min-height:180px;margin-top:8px;padding:8px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:13.5px;line-height:1.65;background:var(--bg,#fff);color:inherit}' +
      '.labor-article-problems details>summary{cursor:pointer;font-size:12px;color:var(--text-muted)}' +
      '.labor-article-problems .labor-ap-group{display:block;font-size:11px;color:var(--text-muted);margin-top:5px}';
    document.head.appendChild(st);
  }
  function problemGroups() {
    var groups = [];
    PROBLEMS.forEach(function (p) {
      if (groups.indexOf(p.group) < 0) groups.push(p.group);
    });
    return groups;
  }
  function renderProblemsSidebar(body, highlightId) {
    if (!body) return;
    injectProblemCSS();
    if (highlightId) { problemState.openId = highlightId; problemState.kw = ''; problemState.group = ''; problemState.editingId = null; }
    var practicalCount = PROBLEMS.filter(function (p) { return p.section === 'practical'; }).length;
    var supplementCount = PROBLEMS.length - practicalCount;
    body.innerHTML =
      '<div class="labor-problems-head">勞動法問題（' + PROBLEMS.length + ' 題）</div>' +
      '<div class="labor-problems-note">答案為通說或一般說法，Arny 審查中，可自改；選取答案文字可畫重點、加筆記。</div>' +
      (problemState.artFilter
        ? '<div class="labor-problems-note">本條問題：' + esc(problemState.artFilter.label) +
          ' <button type="button" class="labor-problem-tool" data-problem-clear-art>顯示全部</button></div>'
        : '') +
      '<input type="search" class="labor-problems-q" placeholder="🔎 查問題／答案／法條：加班、資遣、勞動基準法第24條…" aria-label="搜尋勞動法問題">' +
      '<div class="labor-problems-filters"><select class="labor-problems-group-sel" aria-label="依分類篩選">' +
      '<option value="">全部分類</option>' + problemGroups().map(function (g) {
        return '<option value="' + esc(g) + '">' + esc(g) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="labor-problems-count"></div>' +
      '<div class="labor-problems-list"></div>';
    var list = body.querySelector('.labor-problems-list');
    var input = body.querySelector('.labor-problems-q');
    var sel = body.querySelector('.labor-problems-group-sel');
    var countEl = body.querySelector('.labor-problems-count');
    input.value = problemState.kw; sel.value = problemState.group;
    function matches(p, kw) {
      if (problemState.artFilter && !p.refs.some(function (r) {
        return r.law === problemState.artFilter.law && r.art === problemState.artFilter.art;
      })) return false;
      if (problemState.group && p.group !== problemState.group) return false;
      if (!kw) return true;
      var custom = customAnswer(p.id);
      var hay = p.label + p.q + p.a + (custom || '') + (custom != null ? '已自改' : '') +
        p.group + p.refs.map(function (r) {
          return r.lawName + '第' + r.art + '條' + r.art;
        }).join('');
      return hay.replace(/\s/g, '').toLowerCase().indexOf(kw) >= 0;
    }
    function itemHTML(p) {
      var open = problemState.openId === p.id;
      var custom = customAnswer(p.id);
      var editing = open && problemState.editingId === p.id;
      var h = '<div class="labor-problem' + (open ? ' open' : '') +
        (p.id === highlightId ? ' highlight' : '') + '" data-problem-id="' + esc(p.id) + '">' +
        '<button type="button" class="labor-problem-toggle" data-problem-toggle="' + esc(p.id) +
        '" aria-expanded="' + (open ? 'true' : 'false') + '" style="display:block;width:100%;text-align:left;border:0;background:none;color:inherit;padding:0;cursor:pointer">' +
        '<span class="labor-problem-q">' + (open ? '▾ ' : '▸ ') +
        (p.section === 'supplement' ? '<span class="labor-problem-badge">' + esc(p.label) + '</span>' : '') +
        (p.sourceType === 'AI推論' ? '<span class="labor-problem-badge custom">AI推論</span>' : '') +
        (custom != null ? '<span class="labor-problem-badge custom">已自改</span>' : '') +
        esc(p.q) + '</span>' +
        '<span class="labor-problem-src">' + esc(p.group) + '・解決法條：' +
        esc(p.lawName) + '第 ' + esc(p.art) + ' 條・來源：' + esc(p.sourceType) +
        (p.sourceName ? '（' + esc(p.sourceName) + '）' : '') + '</span></button>';
      if (open) {
        if (editing) {
          h += '<textarea class="labor-problem-edit" data-problem-edit="' + esc(p.id) +
            '" aria-label="修改我的答案">' + esc(displayAnswer(p)) + '</textarea>' +
            '<span class="labor-problem-tools">' +
            '<button type="button" class="labor-problem-tool" data-problem-save="' + esc(p.id) + '">儲存我的答案（只存本機）</button>' +
            '<button type="button" class="labor-problem-tool" data-problem-cancel="' + esc(p.id) + '">取消</button>' +
            (custom != null ? '<button type="button" class="labor-problem-tool" data-problem-restore="' + esc(p.id) + '">還原通說版</button>' : '') +
            '</span>';
        } else {
          h += '<span class="labor-problem-a">' + esc(displayAnswer(p)) + '</span>' +
            '<span class="labor-problem-tools">' +
            '<button type="button" class="labor-problem-tool" data-problem-edit-btn="' + esc(p.id) + '">修改我的答案</button>' +
            (custom != null ? '<button type="button" class="labor-problem-tool" data-problem-restore="' + esc(p.id) + '">還原通說版</button>' : '') +
            '</span>';
        }
        h += '<span class="labor-problem-refs">' + p.refs.map(function (r, i) {
          return '<button type="button" class="labor-problem-ref' + (i === 0 ? ' main' : '') +
            '" data-go-law="' + esc(r.law) + '" data-go-art="' + esc(r.art) + '">' +
            esc(r.lawName) + '第 ' + esc(r.art) + ' 條 ›</button>';
        }).join('') + '</span>';
      }
      return h + '</div>';
    }
    function render(scrollToOpen) {
      var kw = problemState.kw.replace(/\s/g, '').toLowerCase();
      var shown = PROBLEMS.filter(function (p) { return matches(p, kw); });
      countEl.textContent = '符合 ' + shown.length + ' 題（共 ' + PROBLEMS.length + ' 題）';
      var html = '';
      var sectionShown = {};
      problemGroups().forEach(function (g) {
        var items = shown.filter(function (p) { return p.group === g; });
        if (!items.length) return;
        var section = items[0].section;
        if (!sectionShown[section]) {
          sectionShown[section] = true;
          html += '<div class="labor-problems-section">' +
            (section === 'supplement'
              ? '補充題庫 ' + supplementCount + ' 題（依勞基法各章＋跨法規附編）'
              : '實務問題 ' + practicalCount + ' 題') + '</div>';
        }
        var expanded = !!(kw || problemState.group || problemState.openGroups[g] ||
          items.some(function (p) { return p.id === problemState.openId; }));
        html += '<button type="button" class="labor-problems-group" data-problem-group="' + esc(g) +
          '" aria-expanded="' + (expanded ? 'true' : 'false') +
          '" style="display:block;width:100%;text-align:left;border:0;background:none;color:inherit;cursor:pointer">' +
          (expanded ? '▾ ' : '▸ ') + esc(g) + '（' + items.length + ' 題）</button>' +
          (expanded ? items.map(itemHTML).join('') : '');
      });
      list.innerHTML = html || '<div class="labor-problems-empty">沒有符合的問題，換個關鍵字或分類試試。</div>';
      if (scrollToOpen && problemState.openId) {
        var el = list.querySelector('[data-problem-id="' + problemState.openId + '"]');
        if (el) el.scrollIntoView({ block: 'center' });
      }
    }
    var clearArt = body.querySelector('[data-problem-clear-art]');
    if (clearArt) clearArt.addEventListener('click', function () {
      problemState.artFilter = null; renderProblemsSidebar(body, null);
    });
    input.addEventListener('input', function () { problemState.kw = input.value; render(false); });
    sel.addEventListener('change', function () { problemState.group = sel.value; render(false); });
    list.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-go-law]');
      if (chip) {
        go(chip.dataset.goLaw, chip.dataset.goArt || null);
        var t0 = Date.now();
        [80, 400, 1000].forEach(function (ms) {
          setTimeout(function () {
            if (window.__laborTabTouchedAt && window.__laborTabTouchedAt > t0) return;
            var b = document.getElementById('sidebarBody');
            if (b && !b.querySelector('.labor-problems-list') &&
                document.querySelector('[data-stab="problems"]')) openProblemsTab(problemState.openId);
          }, ms);
        });
        return;
      }
      var save = e.target.closest('[data-problem-save]');
      if (save) {
        var ta = list.querySelector('[data-problem-edit="' + save.dataset.problemSave + '"]');
        if (ta) setCustomAnswer(save.dataset.problemSave, ta.value);
        problemState.editingId = null;
        render(false);
        return;
      }
      var restore = e.target.closest('[data-problem-restore]');
      if (restore) {
        setCustomAnswer(restore.dataset.problemRestore, null);
        problemState.editingId = null;
        render(false);
        return;
      }
      var cancel = e.target.closest('[data-problem-cancel]');
      if (cancel) { problemState.editingId = null; render(false); return; }
      var editBtn = e.target.closest('[data-problem-edit-btn]');
      if (editBtn) { problemState.editingId = editBtn.dataset.problemEditBtn; render(false); return; }
      var gb = e.target.closest('[data-problem-group]');
      if (gb) {
        var gname = gb.dataset.problemGroup;
        problemState.openGroups[gname] = !problemState.openGroups[gname];
        render(false);
        return;
      }
      var t = e.target.closest('[data-problem-toggle]');
      if (t) {
        problemState.openId = problemState.openId === t.dataset.problemToggle ? null : t.dataset.problemToggle;
        problemState.editingId = null;
        render(false);
      }
    });
    render(!!highlightId);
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
      '<div class="labor-l2-head"><b>勞動六法 L37（2026-12-28）</b>' +
      '<button type="button" class="labor-l2-x" aria-label="關閉">✕</button></div>' +
      '<div class="labor-l2-body"><div class="labor-l2-note">' +
      'L37：顯示選單新增💡 勞動問題、📝 考題開關，可收起條文下入口，納入全選／全不選。<br>' +
      'L35：L34 試用報告修正——判決摘要去識別化與頁尾雜訊清洗、兩站狀態分開、使用說明連結修正、浮動手寫列與左欄把手不蓋條文、函釋掛載修正、用語與速查同義詞統一。<br>' +
      '<br>L33：螢光只留一個選項——選色只在下排手寫馬克筆五螢光色，上排只留螢光筆開關、色點列移除，選字畫線用下排所選色映射最近色（黃→黃、桃紅→粉、青綠→青、橙→橘、紫→紫）；筆旁鍵（理由／複製／星號／筆記／連結／手寫／＋）Pencil 三路徑點按兩邊都套；快取更新機制強化（SW 版號遞增、updateViaCache none、開頁與回前景即查新版）。<br>L32：上下螢光與筆上按鈕修復改大六法、勞動版兩邊都套，行距不變。<br>L31：上下螢光分開——頂欄選字螢光色獨立儲存、與下排手寫馬克筆互不連動；頂欄功能鈕 Pencil 三路徑點按（查詢／顯示／背誦／朗讀／Aa 等筆點不再被橫捲吞掉）；上下兩列縮高、圖示色點縮小、字級不縮；Safari 收不到 Pencil 雙點／擠壓，改畫布快速雙點切換筆／筆擦。<br>L30：條文卡片間距壓縮——條號列、判決列、卡片內距與條文行距收緊，空間盡量留給條文，按鈕觸控高度維持32px。<br>L29：下排鋼筆改正紅、正黑、正藍純色；螢光筆五色（螢光黃、螢光桃紅、螢光青綠、螢光橙、螢光紫），寬只留細6／中粗12兩檔與鋼筆寬分開記住；上排螢光色點常駐顯示、Pencil 三路徑點按修復。<br>L28：筆與馬克筆色盤分開——鋼筆非螢光三色（黑、深綠、土黃），馬克筆螢光三色（螢光黃、螢光桃紅、螢光青綠），切換工具色盤跟著換、各自記住選色，粉紅與淺綠重複色刪除，既有筆跡不變；筆上功能修復——工具列按鈕 Pencil 點按不再被橫捲手勢吞掉。<br>L27：手寫筆粗細精簡——去掉中3、粗5兩檔，只留極細1／細1.5／中細2三檔，預設細1.5，舊偏好3／5自動改中細2；橡皮擦小中大不變。顏色在維持工具列寬度下加螢光桃紅、螢光青綠兩色（共七色：黑、綠、黃、粉紅、淺綠、螢光桃紅、螢光青綠），色點縮小容納、總寬不變，既有筆跡不變。<br>L26：左欄消失修復——iPad 橫式左＋中＋右三欄共存，開右欄不再自動收左欄；左欄收合時左緣出現「›左欄」按鈕可重開，旋轉放大自動復原。<br>L25：手寫筆顏色刪紅紫橘藍灰，留黑、綠、黃、粉紅、淺綠，既有筆跡不變。<br>L24：手寫筆粗細可選——常駐列補粗細入口，三條工具列共用五檔（極細1／細1.5／中細2／中3／粗5px），預設細筆1.5px，偏好記住重載保留；橡皮擦大小三檔（小6／中14／大28px，預設小），選筆擦時顯示，筆劃局部擦除只去掉碰到的一段；手繪編輯器重開不再累積綁定。' +
      '<br>L23：手寫工具列 Pencil 點按修復——筆擦／顏色／收起／完成／復原整類可用（stylus 攔截豁免按鈕、工具列 pointerup 啟動）。' +
      '<br>L22：手寫筆往上飄修正——live 筆跡改畫條文錨點畫布（與存檔同一座標系，不經 fixed 全螢幕 canvas 的 visualViewport 偏移），增量線段跟筆。' +
      '<br>L21：修法名黏連誤連（有關稅法不再連關稅法、國民法官不再連民法等整類495處）；復原／重做／筆擦移到工具列最前。' +
      '<br>L20：子法母法沿革預設收合只留一行（母法依據＋查看母法條＋展開沿革），點開限高捲動，不再佔大半畫面；沿革內筆記畫重點保留。' +
      '<br>L19：就業保險法施行細則115年12月23日修正（116年1月1日施行）加未施行橫幅與條末標示，現行條文不覆寫。' +
      '<br>L18：手寫時版面不跳——工具列改固定底部不推擠條文、手寫期間鎖定捲動、iOS 工具列收合不再觸發錨點還原、畫布書寫中不 refit。' +
      '<br>L17：附加資料（函釋／判決／裁決／憲釋／大法庭／修法理由／命令說明／比較法／問答／勞動問題答案）全面可選字畫重點、加筆記，筆記總覽彙整跳回，備份含之。' +
      '<br>L16：手機窄寬標題區直向堆疊（母法按鈕與依據面板全寬）、頂欄與強化列收斂；捲動與切換法規加速（窄寬首批 24 條、中央條文二分搜尋）。' +
      '<br>L15：條文手寫畫布 iPad 定位與 Pencil／觸控筆跡修正；移除實務／專業切換，固定單一呈現；＋選單補回自增連結入口。' +
      '<br>L14：問題、考題移出條文，條文旁入口點開左欄顯示；顯示選單全選／全不選；說明精簡。' +
      'L13 綜合報告修正；L12 目錄起迄與 iPad 版面；L11 試用報告修正；' +
      'L10 勞動問題 142 題；L9 司法／行政分頁；L7 七分類；L6 考題分頁；L4 問答 300 則。</div></div></div>';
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
        b.innerHTML = '<b>勞動六法導讀</b>：左欄分頁查勞動問題、問答、考題、司法、行政；條文旁入口點開左欄顯示。以下為共用說明。';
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
    applySinglePresentation();
    // 版號（頁首）；點版號看版本資訊
    var actions = document.querySelector('.topbar-actions');
    if (actions && !document.getElementById('laborVersionWrap')) {
      var sw = document.createElement('span');
      sw.id = 'laborVersionWrap';
      sw.innerHTML =
        '<button type="button" class="labor-ver" title="勞動六法版號，點看版本資訊">L37</button>';
      actions.insertBefore(sw, actions.firstChild);
      sw.addEventListener('click', function (e) {
        if (e.target.closest('.labor-ver')) showVersion();
      });
    }
    // 「問題」分頁（左欄，法典／目錄之後）：取代已取消的情境入口列
    var tabs = document.querySelector('.sidebar-tabs');
    if (tabs && !tabs.querySelector('[data-stab="problems"]')) {
      var tab = document.createElement('button');
      tab.className = 'sidebar-tab';
      tab.dataset.stab = 'problems';
      tab.title = '勞動法問題系統：142 題可搜尋、分類篩選，點題展開答案，答案法條連回條文，條文旁可連回問題';
      tab.textContent = '勞動問題';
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
    // L11：查詢提示與類型選單一致（勞動版無「考題」類型，考題在左欄考題分頁）
    var irHint = document.querySelector('#irResults .empty-hint');
    if (irHint && /查考題先選類型/.test(irHint.textContent)) {
      irHint.textContent = '輸入關鍵字或年份後按「查詢」。例：關鍵字「霸凌」、起年 115；勞動社會法考題請用左欄「考題」分頁。';
    }
  }

  // 白話要點：勞基法核心條文卡片注入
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

  // L14：問題不列在條文內，條文旁只留入口鈕，點開左欄「勞動問題」只列本條
  function injectArticleProblems(root) {
    (root || document).querySelectorAll('.article-card[data-art-key]').forEach(function (card) {
      if (card.querySelector('.labor-article-problems')) return;
      var parts = String(card.dataset.artKey || '').split(':');
      var items = problemsFor(parts[0], parts[1]);
      if (!items.length) return;
      var box = document.createElement('div');
      box.className = 'labor-article-problems';
      box.innerHTML = '<button type="button" class="labor-entry-btn" data-problem-entry>' +
        '💡 勞動問題 ' + items.length + ' 題</button>';
      box.addEventListener('click', function (e) {
        if (!e.target.closest('[data-problem-entry]')) return;
        var lawName = (items[0].refs.find(function (r) {
          return r.law === parts[0] && r.art === parts[1];
        }) || {}).lawName || parts[0];
        problemState.artFilter = { law: parts[0], art: parts[1],
          label: lawName + '第 ' + parts[1] + ' 條' };
        problemState.kw = ''; problemState.group = ''; problemState.openId = null;
        openProblemsTab(null);
      });
      var body = card.querySelector('.article-body');
      if (body) card.insertBefore(box, body);
      else card.appendChild(box);
    });
  }

  // L12：hover-only title 在 iPad 無法查看；勞動版長按有 title 的按鈕顯示說明並攔下該次點擊。
  function installLongPressTips() {
    if (document.documentElement.dataset.laborLongPress) return;
    document.documentElement.dataset.laborLongPress = '1';
    var timer = null, tip = null, suppressUntil = 0;
    function hide() { if (tip) tip.remove(); tip = null; }
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var b = e.target.closest && e.target.closest('button[title],summary[title],a[title]');
      if (!b || !b.title) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        hide();
        tip = document.createElement('div');
        tip.className = 'labor-longpress-tip';
        tip.textContent = b.title;
        document.body.appendChild(tip);
        var r = b.getBoundingClientRect();
        tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left)) + 'px';
        tip.style.top = Math.min(window.innerHeight - tip.offsetHeight - 8, r.bottom + 8) + 'px';
        suppressUntil = Date.now() + 900;
        setTimeout(hide, 3200);
      }, 550);
    }, true);
    ['pointerup', 'pointercancel', 'pointermove'].forEach(function (t) {
      document.addEventListener(t, function () { clearTimeout(timer); }, true);
    });
    document.addEventListener('click', function (e) {
      if (Date.now() < suppressUntil && e.target.closest('button[title],summary[title],a[title]')) {
        e.preventDefault(); e.stopPropagation();
      } else hide();
    }, true);
  }

  // L13 勞動版 OCR 殘字呈現修正（共享書載/勞裁資料本體列轉交蔥蔥）：
  // 紀年3月1日→88年3月1日、坂金/圾金→獎金、日期H→日、必頇→必須、頇→須（顢頇為正字不改）；
  // 台南地院一O五南勞簡五五查無官方連結，標「未能尋獲判決」不拼湊。
  function fixLaborText(root) {
    if (!root || !document.createTreeWalker) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode;
        if (!p || /^(SCRIPT|STYLE|TEXTAREA|INPUT)$/.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
        return /紀年3月1日|坂金|圾金|必頇|頇|南勞簡五五|年\d+月\d+H|歷審裁判|資訊處製作|非以純文字製作|回上方|OCR／未能與官方全文比對|台北高等行政(?!法院)|台中高分院/.test(n.nodeValue)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var nodes = [], n;
    while ((n = w.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      var t = node.nodeValue, o = t;
      t = t.replace(/紀年3月1日/g, '88年3月1日')
        .replace(/坂金/g, '獎金').replace(/圾金/g, '獎金')
        .replace(/(年\d+月\d+)H/g, '$1日')
        .replace(/必頇/g, '必須')
        .replace(/(?<!顢)頇/g, '須')
        .replace(/歷審裁判：?/g, '').replace(/相關法條：?/g, '')
        .replace(/回上方司法院資訊處製作/g, '').replace(/司法院資訊處製作/g, '')
        .replace(/本裁判書非以純文字製作，欲查閱全文內容，請下載全文檔案。?/g, '（全文請點案號連結）')
        .replace(/OCR／未能與官方全文比對/g, '摘要')
        .replace(/台北高等行政(?!法院)/g, '臺北高等行政法院')
        .replace(/台中高分院/g, '臺灣高等法院臺中分院');
      if (/台南地院一O五南勞簡五五/.test(t) && !/未能尋獲判決/.test(t)) {
        t = t.replace(/台南地院一O五南勞簡五五/g, '台南地院一O五南勞簡五五（未能尋獲判決）');
      }
      if (t !== o) node.nodeValue = t;
    });
  }

  function boot() {
    installLongPressTips();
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
    // L10 補充題庫 100 題資料：只在勞動版動態載入，併入後刷新反向連結與分頁
    if (!document.querySelector('script[src$="data/labor-problems-supplement.js"]')) {
      var ps = document.createElement('script');
      ps.src = './data/labor-problems-supplement.js';
      ps.onload = function () {
        if (!mergeSupplement()) return;
        document.querySelectorAll('.labor-article-problems').forEach(function (el) { el.remove(); });
        injectArticleProblems(document);
        var b = document.getElementById('sidebarBody');
        if (b && b.querySelector('.labor-problems-list')) renderProblemsSidebar(b, null);
      };
      document.head.appendChild(ps);
    }
    injectPlain(document);
    injectArticleProblems(document);
    fixLaborText(document.body);
    var rc = document.getElementById('readingContainer');
    if (rc && window.MutationObserver) {
      new MutationObserver(function () { injectPlain(rc); injectArticleProblems(rc); fixLaborText(rc); })
        .observe(rc, { childList: true, subtree: false });
    }
    var drawer = document.getElementById('drawerBody');
    if (drawer && window.MutationObserver) {
      new MutationObserver(function () { fixLaborText(drawer); })
        .observe(drawer, { childList: true, subtree: true });
    }
    var sidebar = document.getElementById('sidebarBody');
    if (sidebar && window.MutationObserver) {
      new MutationObserver(function () { fixLaborText(sidebar); })
        .observe(sidebar, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
