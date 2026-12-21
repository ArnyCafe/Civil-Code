/* ==========================================================================
   SixLawsShared - 大六法（完整版）與小六法（考用可筆記小六法）共用定義
   維護原則（2026-12-21 定）：先維護大六法，小六法盡量自動跟上；
   兩者共用同一份資料與邏輯，差別只在介面與選擇呈現哪些資料。
   共用清單只在此定義一份，大六法改了，小六法自動跟進，不要在 m/ 複製。
   ========================================================================== */
(function (global) {
  // 六法核心法典（大六法墨水屏簡化版與小六法「核心六法」共用）
  const EINK_CORE = ['const', 'const_add', 'civil', 'civ_proc', 'crim', 'crim_proc', 'admin_proc', 'admin_lit', 'admin_exec', 'admin_pen', 'state_comp', 'company', 'insurance', 'bill', 'securities', 'maritime', 'labor_std', 'land', 'non_lit', 'comp_exec', 'conflict_laws'];
  // 有函釋資料的法規（data/interp/<id>.json）
  const INTERP_LAWS = ['labor_std', 'osha', 'gender_work', 'emp_serv', 'labor_ins', 'emp_ins', 'labor_pen', 'labor_union', 'coll_agree', 'labor_disp', 'labor_occ_ins', 'bully_complaint', 'mol_fl054051', 'mol_fl015045', 'gender_work_rules', 'civil_safety_health', 'welfare_fund', 'copyright'];
  global.SixLawsShared = { EINK_CORE, INTERP_LAWS };
})(window);
