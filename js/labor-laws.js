/* ==========================================================================
   SixLawsLabor - 「勞動六法」內容選擇（共用定義，大六法與勞動六法同讀一份）
   維護原則（2026-12-21 用戶定案）：
   - 勞動六法是大六法的勞動法呈現層：同一介面程式、同一資料與邏輯，
     差別只在選擇呈現哪些資料；不複製資料、不重作程式。
   - 流程：先改大六法，完成後問用戶要不要更新勞動六法及小六法；
     若介面不相容或與目的不同，就不用問、不跟進（資料自動跟上照舊）。
     動到勞動六法內容時，內容要放進大六法（內容母體，不私藏）。
   - 改大六法時勞動六法隨之更動，不因此動小六法介面；
     改小六法介面直接改小六法，不動大六法。
   - 日後單獨處理會指名大六法、勞動六法或小六法；未註明以大六法為主。
   選擇標準（第一步，2026-12-21）：
   - 大六法分類「勞動法規」（主法）與「勞動法規命令」（子法/命令）全收，
     含勞動部組織法群與其子法（屬勞動行政組織，隨分類全收）。
   - 另加勞動程序：勞動事件法及其施行細則、審理細則（分類在民事訴訟）。
   - 邊界取捨：民法（僱傭在債編）、公司法（勞工董事）、憲法、身心障礙者
     權益保障法、全民健康保險法、船員法等母法不收——僅其勞動相關子法
     若已分類為「勞動法規命令」者隨該分類收錄；需要對照時仍可經法條
     連結開啟（資料共用），但不列入勞動六法清單與查詢範圍。
   增刪勞動法規只改本檔一處，勞動六法自動跟上。
   ========================================================================== */
(function (global) {
  const CATEGORIES = ['勞動法規', '勞動法規命令'];
  const EXTRA_IDS = ['labor_inc', 'labor_inc_rules', 'labor_inc_trial_rules'];
  const extra = new Set(EXTRA_IDS);
  function isLaborLaw(law) {
    return !!law && (extra.has(law.id) || CATEGORIES.includes(law.category));
  }
  function isLaborId(id, category) {
    return extra.has(id) || CATEGORIES.includes(category);
  }
  // 七分類：主法依序歸位；子法沿 parent 鏈跟母法，找不到主法者進「其他」
  const TAXONOMY = [
    { name: '個別勞動關係', mains: ['civil_employment', 'labor_std', 'labor_std_rules', 'labor_leave',
      'gender_work', 'min_wage', 'mass_layoff', 'delivery', 'labor_contract'] },
    { name: '集體勞動關係', mains: ['labor_union', 'coll_agree', 'welfare_fund'] },
    { name: '社會保險與退休', mains: ['labor_ins', 'emp_ins', 'labor_occ_ins', 'labor_pen', 'occ_victim'] },
    { name: '職業安全衛生', mains: ['osha'] },
    { name: '行政管理與就業促進', mains: ['labor_insp', 'emp_serv', 'voc_train', 'senior_emp',
      'foreign_talent', 'mol_org', 'mol_bli_org', 'mol_wda_org', 'mol_ilosh_org', 'mol_blf_org', 'mol_osha_org'] },
    { name: '程序與爭議處理', mains: ['labor_disp', 'labor_inc', 'labor_inc_rules', 'labor_inc_trial_rules'] },
    { name: '其他', mains: [] },
  ];
  const MAIN_CAT = new Map();
  TAXONOMY.forEach((c, i) => c.mains.forEach((id) => MAIN_CAT.set(id, i)));
  const OTHER = TAXONOMY.length - 1;
  // 主題覆寫（2026-12-25 Arny 定案）：母法不在勞動清單的子法，依主題歸位；
  // 未列者（純規費、獎章、交代、兵役、科研成果等）留「其他」，不硬塞。
  const OVERRIDE = {
    // 行政管理與就業促進
    mol_fl002599: 4, // 特殊境遇家庭創業貸款補助辦法
    mol_fl014948: 4, // 勞工教育實施辦法
    mol_fl015134: 4, // 就業安定基金收支保管及運用辦法
    mol_fl015135: 4, // 取得華僑身分香港澳門居民聘僱及管理辦法
    mol_fl015141: 4, // 進用身心障礙者工作績優機關（構）獎勵辦法
    mol_fl015143: 4, // 身心障礙者職業輔導評量實施方式及補助準則
    mol_fl022793: 4, // 勞工志願服務獎勵辦法
    mol_fl033749: 4, // 原住民待工期間職前訓練經費補助辦法
    mol_fl036324: 4, // 律師聘僱外國人從事助理或顧問工作許可及管理辦法
    mol_fl044165: 4, // 家庭暴力被害人創業貸款補助辦法
    mol_fl045260: 4, // 身心障礙者職務再設計實施方式及補助準則
    mol_fl045261: 4, // 身心障礙者庇護工場設立管理及補助準則
    mol_fl045262: 4, // 身心障礙者創業輔導服務實施方式及補助準則
    mol_fl045263: 4, // 庇護工場身心障礙者職業災害補償費用補助辦法
    mol_fl045264: 4, // 身心障礙者職業訓練機構設立管理及補助準則
    mol_fl045265: 4, // 身心障礙者職業重建服務專業人員遴用及培訓準則
    mol_fl045266: 4, // 身心障礙者就業基金撥交就業安定基金提撥及分配辦法
    mol_fl045267: 4, // 身心障礙者就業服務機構設立管理及補助準則
    mol_fl048019: 4, // 從事精神疾病病人社區支持及復健服務獎勵補助辦法
    mol_fl049404: 4, // 人口販運被害人工作許可及管理辦法
    mol_fl061502: 4, // 視覺功能障礙者按摩工作輔導及補助辦法
    mol_fl063950: 4, // 身心障礙者定額進用不列入員工總人數計算單位職務分析標準
    mol_fl070132: 4, // 人力仲介業個人資料檔案安全維護計畫及處理辦法
    mol_fl073488: 4, // 私立職業訓練機構個人資料檔案安全維護計畫及處理辦法
    mol_fl073542: 4, // 金融監督管理委員會輔導及獎勵主管事業機構成立關係企業僱用身心障礙者辦法
    mol_fl073750: 4, // 交通部主管事業機構成立關係企業僱用身心障礙者輔導及獎勵辦法
    mol_fl074315: 4, // 文化部輔導及獎勵主管事業機構成立關係企業僱用身心障礙者辦法
    mol_fl079178: 4, // 家庭暴力被害人就業服務辦法
    mol_fl082982: 4, // 因應貿易自由化勞工就業調整支援措施實施辦法
    mol_fl091622: 4, // 勞動財團法人會計處理及財務報告編製準則
    mol_fl091623: 4, // 勞動財團法人工作計畫經費預算工作報告及財務報表編製辦法
    mol_fl092280: 4, // 內政部輔導及獎勵主管事業機構成立關係企業僱用身心障礙者辦法
    mol_fl092798: 4, // 勞動部主管勞動財團法人誠信經營規範指導原則
    mol_fl093530: 4, // 勞動部對受嚴重特殊傳染性肺炎影響勞工紓困辦法
    mol_fl098454: 4, // 人力供應業個人資料檔案安全維護計畫及處理辦法
    mol_fl105433: 4, // 因應國際情勢支持勞工安定就業辦法
    mol_cybersec_rules: 4, // 勞動部所管特定非公務機關資通安全管理作業辦法（母法資通安全管理法）
    mol_fl087245: 4, // 國際組織技能競賽國家代表隊服補充兵役辦法（職業訓練，L11 自「其他」移入）
    // 組織法統一歸行政管理與就業促進（L11：原隨母法散在個別勞動關係／社保退休）
    wage_arrears_org: 4, // 勞動部積欠工資墊償基金管理委員會組織規程
    city_insp_org: 4, // 直轄市勞動檢查機構組織準則
    abol_retire_supervise: 4, // 勞工退休基金監理委員會組織規程（已廢止）
    // 集體勞動關係
    mol_fl044341: 1, // 民間參與勞工福利設施接管營運辦法
    mol_fl093381: 1, // 勞動部主管職工福利委員會財團法人會計處理及財務報告編製準則
    mol_fl093382: 1, // 勞動部主管職工福利委員會財團法人工作計畫經費預算工作報告及財務報表編製辦法
    mol_fl093383: 1, // 勞動部主管職工福利委員會財團法人誠信經營規範指導原則
    // 社會保險與退休
    mol_fl014090: 2, // 全民健康保險保險人受託辦理職業災害保險醫療給付費用償付辦法
    mol_fl072979: 2, // 勞動業務公益信託許可及監督辦法
    mol_fl081603: 2, // 災區受災勞工保險與勞工職業災害保險及就業保險被保險人保險費支應及傷病給付辦法
    // 職業安全衛生
    mol_fl025345: 3, // 船員體格健康檢查及醫療機構指定辦法
  };
  // 回傳 { cat: 分類索引, root: 歸位的主法 id（其他類為鏈末端 id） }
  function classify(law, getLaw) {
    if (law && OVERRIDE[law.id] !== undefined) return { cat: OVERRIDE[law.id], root: law.parent || '' };
    let cur = law;
    for (let i = 0; i < 10 && cur; i++) {
      if (MAIN_CAT.has(cur.id)) return { cat: MAIN_CAT.get(cur.id), root: cur.id };
      const p = cur.parent && getLaw ? getLaw(cur.parent) : null;
      if (!p) return { cat: OTHER, root: cur === law ? '' : cur.id };
      cur = p;
    }
    return { cat: OTHER, root: law ? law.id : '' };
  }
  const EMPLOYMENT = { id: 'civil_employment', name: '民法僱傭', from: 482, to: 489 };
  global.SixLawsLabor = { CATEGORIES, EXTRA_IDS, isLaborLaw, isLaborId, TAXONOMY, OVERRIDE, classify, EMPLOYMENT };
})(window);

