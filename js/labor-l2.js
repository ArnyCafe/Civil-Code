/* 勞動六法 L2（2026-12-24）／L5（2026-12-25）修正：筆記／問題意識／名詞解釋／函釋索引／判決關鍵字強化。
   只在勞動版啟用；大六法/小六法載入不做任何事。資料共用既有 storage 與 data/，不複製。 */
(function () {
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  // 勞動法核心名詞：[名詞, 解釋, 法源 law:art]
  var TERMS = [
    ['勞動契約','勞雇雙方約定勞工提供勞務、雇主給付報酬之契約；不以書面為必要，事實上從屬關係即可能成立。','labor_std:2'],
    ['勞工','受雇主僱用從事工作獲致工資者。','labor_std:2'],
    ['雇主','僱用勞工之事業主、事業經營負責人或代表事業主處理有關勞工事務之人。','labor_std:2'],
    ['工資','勞工因工作而獲得之報酬，包括工資、薪金及按計時、計日、計月、計件以現金或實物等方式給付之獎金、津貼及其他任何名義之經常性給與。','labor_std:2'],
    ['平均工資','計算事由發生之當日前六個月內所得工資總額除以該期間之總日數所得之金額。','labor_std:2'],
    ['定期契約','臨時性、短期性、季節性及特定性工作得為定期契約；繼續性工作應為不定期契約。','labor_std:9'],
    ['不定期契約','繼續性工作之勞動契約型態；定期契約屆滿後勞工繼續工作而雇主不即表示反對者，視為不定期契約。','labor_std:9'],
    ['競業禁止','離職後競業禁止約定須具正當營業利益、勞工接觸營業秘密、期間區域範圍合理、合理補償，期間最長二年。','labor_std:9-1'],
    ['最低服務年限','約定勞工最低服務年限須雇主提供專業技術培訓費用或合理補償，且期間合理。','labor_std:15-1'],
    ['資遣','雇主依勞基法第11條預告終止勞動契約，須給預告期間與資遣費。','labor_std:11'],
    ['懲戒解僱','雇主依勞基法第12條不經預告終止，限法定事由且知悉後三十日內行使。','labor_std:12'],
    ['不能勝任工作','勞基法第11條第5款資遣事由；實務要求客觀不能勝任或主觀能而不為，且符合最後手段原則。','labor_std:11'],
    ['最後手段原則','解僱須為雇主不得已之最後手段，先以輔導、訓練、調整職務等較輕微方式處理仍無法改善，始得解僱。','labor_std:11'],
    ['預告期間','資遣預告：滿三月未滿一年十日、滿一年未滿三年二十日、滿三年三十日；未預告應給預告工資。','labor_std:16'],
    ['資遣費','舊制每滿一年一個月平均工資；新制每滿一年半個月、最高六個月；終止後三十日內發給。','labor_std:17'],
    ['謀職假','預告期間內勞工每週得請假二日另謀工作，工資照給。','labor_std:16'],
    ['工資清冊','雇主應置備勞工工資清冊，記入工資各項目計算方式明細，保存五年。','labor_std:23'],
    ['延長工時','正常工時以外之工作時間（加班）；須工會或勞資會議同意，每日總工時與每月延長時數有上限。','labor_std:32'],
    ['加班費','平日延長工時前二小時加給三分之一以上、再二小時加給三分之二以上；休息日出勤另有加給標準。','labor_std:24'],
    ['變形工時','二週、四週、八週彈性工時制度，須工會或勞資會議同意，於各該週期內分配正常工時。','labor_std:30'],
    ['例假','每七日中至少一日之例假，原則不得使勞工工作，法定例外始得出勤並補假。','labor_std:36'],
    ['休息日','每七日二日休息中除例假外之一日；出勤應給休息日加班費。','labor_std:36'],
    ['特別休假','依年資給予之有薪休假，期日由勞工排定；未休畢雇主應折算工資。','labor_std:38'],
    ['工作規則','僱用三十人以上事業單位應訂立，報主管機關核備並公開揭示，不得違反法令與團體協約。','labor_std:70'],
    ['職業災害','勞工因執行職務致傷害、疾病、失能或死亡；雇主負無過失補償責任。','labor_std:59'],
    ['職災補償','醫療費用、原領工資補償、失能補償、死亡補償；保險給付得抵充同一事故補償。','labor_std:59'],
    ['原領工資','職災醫療期間補償之計算基礎，指勞工遭遇職災前一日正常工作時間所得工資。','labor_std:59'],
    ['退休金','舊制依勞基法基數計算；新制依勞工退休金條例個人專戶提繳。','labor_std:55'],
    ['勞工退休金個人專戶','新制退休金專戶，雇主每月提繳不低於工資百分之六，勞工得自願提繳。','labor_pen:14'],
    ['團體協約','工會與雇主或雇主團體就勞動條件等事項簽訂之書面契約。','coll_agree:2'],
    ['誠信協商','勞資雙方進行團體協約協商應本誠實信用原則，無正當理由不得拒絕協商。','coll_agree:6'],
    ['不當勞動行為','雇主或代表雇主行使管理權之人對工會或勞工之不利益對待、支配介入、拒絕協商等行為。','labor_union:35'],
    ['支配介入','雇主不當影響、妨礙或限制工會之成立、組織或活動之不當勞動行為類型。','labor_union:35'],
    ['會務假','工會理事、監事等為辦理會務得請公假，時數依工會法與約定。','labor_union:36'],
    ['勞資爭議','權利事項與調整事項之勞資爭議；權利事項得調解、仲裁或裁決，調整事項得調解、仲裁。','labor_disp:5'],
    ['權利事項','勞資雙方關於法令、團體協約、勞動契約所定權利義務之爭議。','labor_disp:5'],
    ['調整事項','勞資雙方對於勞動條件主張繼續維持或變更之爭議。','labor_disp:5'],
    ['爭議行為','勞資爭議當事人為達成主張所為之罷工或其他阻礙事業正常運作及與之對抗之行為。','labor_disp:5'],
    ['罷工','勞工所為暫時拒絕提供勞務之行為，須經調解不成立、工會會員投票等程序。','labor_disp:53'],
    ['裁決','不當勞動行為裁決委員會就工會法第35條等爭議所為之裁決決定。','labor_disp:39'],
    ['勞動調解','勞動事件起訴前之強制調解程序，由勞動調解委員會行之；調解成立與確定判決有同一效力。','labor_inc:16'],
    ['定暫時狀態處分','勞動事件中為避免重大損害或急迫危險，法院得定暫時狀態之保全處分，如解僱爭議繼續僱用。','labor_inc:49'],
    ['性騷擾','性別平等工作法所定敵意性或交換性性騷擾；雇主知悉應採取立即有效之糾正及補救措施。','gender_work:12'],
    ['育嬰留職停薪','受僱者任職滿六個月後，於子女滿三歲前得申請育嬰留職停薪，期間最長二年。','gender_work:16'],
    ['產假','分娩前後停止工作八星期；受僱滿六個月工資照給，未滿六個月減半。','labor_std:50'],
    ['陪產檢及陪產假','受僱者於配偶妊娠期間陪同產檢及分娩時得請假，合計七日（修正後十四日，自2027-01-01施行）。','gender_work:15'],
    ['家庭照顧假','受僱者於家庭成員預防接種、發生嚴重疾病或其他重大事故須親自照顧時得請假，全年以七日為限。','gender_work:20'],
    ['就業保險','提供失業給付、提早就業獎助津貼、職業訓練生活津貼、育嬰留職停薪津貼等給付之社會保險。','emp_ins:1'],
    ['非自願離職','被保險人因投保單位關廠、遷廠、休業、解散、破產宣告離職，及其他依法得不經預告終止或雇主預告終止等情形。','emp_ins:11'],
    ['失業給付','非自願離職被保險人經公立就業服務機構推介就業或安排職訓仍無法就業，發給平均月投保薪資百分之六十。','emp_ins:16'],
    ['勞工保險','普通事故保險（生育、傷病、失能、老年、死亡）與職業災害保險（已另立專法）之社會保險。','labor_ins:2'],
    ['投保薪資','勞保、就保、職災保險費與給付計算基礎，依月薪資總額分級申報。','labor_ins:14'],
    ['勞動檢查','勞動檢查機構對事業單位勞動條件、安全衛生實施之檢查；檢查員得進入工作場所、詢問、調閱資料。','labor_insp:15'],
    ['大量解僱','雇主於六十日內解僱勞工達法定人數比例，應提出解僱計畫書並協商。','mass_layoff:4'],
    ['派遣','要派單位與派遣事業單位訂立要派契約，派遣勞工至要派單位提供勞務；派遣事業單位為雇主。','labor_std:9'],
    ['承攬','一方完成一定工作、他方給付報酬之契約；與勞動契約之區別在從屬性。','civil:490'],
    ['從屬性','勞動契約認定核心：人格從屬（受指揮監督）、經濟從屬、組織從屬。','labor_std:2'],
    ['最低工資','勞工工資不得低於最低工資審議公告之月薪與時薪標準。','min_wage:5'],
    ['積欠工資墊償','雇主歇業、清算或破產宣告時，積欠工資未滿六個月部分由墊償基金墊償。','labor_std:28'],
    ['職業安全衛生','雇主應設置安全衛生設施、實施健康檢查與教育訓練，預防職業災害。','osha:6'],
    ['職場霸凌','勞工執行職務因他人行為遭受身體或精神不法侵害；雇主應預防、申訴調查處理。','osha:6'],
    ['函釋','主管機關就法令適用疑義所為之解釋性行政規則或個案函復，實務辦理依據。','labor_std:1']
  ];
  // L11：移除 civil_safety_health（公務人員執行職務安全及衛生防護辦法，非勞動法，
  // 原混入行政分頁各法統計）；其函釋若同時掛勞動法規，仍由該勞動法規檔收錄
  var INTERP_FILES = ['labor_std','emp_serv','labor_ins','emp_ins','osha','gender_work','labor_union','labor_occ_ins','labor_pen','labor_disp','coll_agree','bully_complaint','gender_work_rules','mol_fl015045','mol_fl054051','welfare_fund'];
  window.SixLawsLaborL2 = { isLabor: IS_LABOR, terms: TERMS, interpFiles: INTERP_FILES, version: 'L37（2026-12-28）' };
  if (!IS_LABOR) return;

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function state(){return (window.SixLawsStorage&&SixLawsStorage.state)||{};}
  function go(key){close();var p=key.split(':');location.hash='#'+p[0]+(p[1]?':'+p[1]:'');window.dispatchEvent(new HashChangeEvent('hashchange'));}
  var modal=null;
  function close(){if(modal){modal.remove();modal=null;}}
  function open(title,bodyHTML,onReady){
    close();
    modal=document.createElement('div');modal.className='labor-l2-backdrop';
    modal.innerHTML='<div class="labor-l2-card" role="dialog" aria-modal="true" aria-label="'+esc(title)+'">'+
      '<div class="labor-l2-head"><b>'+esc(title)+'</b><button type="button" class="labor-l2-x" aria-label="關閉">✕</button></div>'+
      '<div class="labor-l2-body">'+bodyHTML+'</div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click',function(e){
      if(e.target===modal||e.target.closest('.labor-l2-x')){close();return;}
      var g=e.target.closest('[data-go]');if(g)go(g.dataset.go);
    });
    if(onReady)onReady(modal.querySelector('.labor-l2-body'));
  }
  var LAW_NAMES={labor_std:'勞動基準法',emp_serv:'就業服務法',labor_ins:'勞工保險條例',emp_ins:'就業保險法',
    osha:'職業安全衛生法',gender_work:'性別平等工作法',labor_union:'工會法',labor_occ_ins:'勞工職業災害保險及保護法',
    labor_pen:'勞工退休金條例',labor_disp:'勞資爭議處理法',coll_agree:'團體協約法',bully_complaint:'地方主管機關受理最高負責人職場霸凌事件申訴處理辦法',
    gender_work_rules:'性別平等工作法施行細則',civil_safety_health:'公務人員執行職務安全及衛生防護辦法',
    mol_fl015045:'勞工作業環境監測實施辦法',mol_fl054051:'就業保險促進就業實施辦法',welfare_fund:'職工福利金條例',
    labor_inc:'勞動事件法',labor_insp:'勞動檢查法',mass_layoff:'大量解僱勞工保護法',min_wage:'最低工資法',civil:'民法'};
  function lawName(id){
    var cat=(window.SixLawsApp&&SixLawsApp.catalog&&SixLawsApp.catalog())||[];
    var law=cat.filter(function(l){return l.id===id;})[0];
    return (law&&law.name)||LAW_NAMES[id]||id;
  }
  function lawLabel(key){var p=String(key).split(':');var m=p[1]&&String(p[1]).match(/^表(\d+)$/);return lawName(p[0])+(p[1]?(m?' 附表訂立事項'+m[1]:' 第'+p[1]+'條'):'');}
  // L5：筆記／問題意識只列勞動範圍（大六法的民法等筆記不混入）；catalog 未就緒時以已知勞動法 id 判斷
  function inLaborScope(key){
    var id=String(key).split(':')[0];
    var set=(window.SixLawsApp&&SixLawsApp.laborSet&&SixLawsApp.laborSet())||null;
    if(set&&set.size)return set.has(id);
    return !!LAW_NAMES[id]&&id!=='civil';
  }

  /* ---- 筆記總覽：條文筆記＋附加資料（函釋/判決/修法理由/比較法/問答/勞動問題等）
     筆記與畫線＋右欄舊畫線＋收藏，搜尋與分類；點選跳回原處（L17） ---- */
  var PANEL_CAT={interp:'函釋',ruling:'判決・憲釋・裁決',book:'判解',history:'修法理由',foreign:'比較法',
    faq:'問答',problem:'勞動問題',regs:'命令',scope:'適用範圍',compare:'新舊對照',basis:'子法說明'};
  function panelTarget(key,kind,id){
    // 回傳 {key,view} 開右欄面板、{faqId}、{problemId} 或 {lawId}（法規層說明盒）
    if(kind==='faq')return{faqId:id};
    if(kind==='problem')return{problemId:id};
    if(key.indexOf('law:')===0)return{lawId:key.slice(4)};
    var view={interp:'interp',book:'book',history:'history',foreign:'foreign',regs:'regs',scope:'scope'}[kind];
    if(kind==='ruling'){
      view=/釋字|憲判|憲裁/.test(id)?'rulings':(/大法庭|台上大|台抗大|大字第/.test(id)?'grand':
        (/勞裁|^\d+-\d+$/.test(id)?'uflb':'book'));
    }
    return{key:key,view:view||null};
  }
  function panelLabel(key,kind){
    if(kind==='faq')return'勞動部常見問答';
    if(kind==='problem')return'勞動法問題';
    if(key.indexOf('law:')===0)return lawName(key.slice(4))+'（子法說明）';
    return lawLabel(key);
  }
  function collectNotes(){
    var st=state(),out=[];
    Object.keys(st.notes||{}).forEach(function(k){out.push({cat:'條文筆記',key:k,text:(st.notes[k]||{}).content||''});});
    try{var pn=JSON.parse(localStorage.getItem('sixlaws_panelNotes')||'{}');
      Object.keys(pn).forEach(function(k){var p=k.split('|'),key=p[0],kind=p[1],id=p.slice(2).join('|');
        (pn[k]||[]).forEach(function(n){out.push({cat:(PANEL_CAT[kind]||'附加資料')+'筆記',key:key,
          label:panelLabel(key,kind),target:panelTarget(key,kind,id),
          text:(n.quote?'「'+n.quote+'」 ':'')+(n.text||'')});});});
    }catch(_){}
    try{var ph=JSON.parse(localStorage.getItem('sixlaws_panelHl')||'{}');
      Object.keys(ph).forEach(function(k){var p=k.split('|'),key=p[0],kind=p[1],id=p.slice(2).join('|');
        (ph[k]||[]).forEach(function(h){out.push({cat:(PANEL_CAT[kind]||'附加資料')+'畫線',key:key,
          label:panelLabel(key,kind),target:panelTarget(key,kind,id),text:h.text||''});});});
    }catch(_){}
    try{var dh=JSON.parse(localStorage.getItem('sixlaws_drawer_hl')||'[]');
      dh.forEach(function(h){out.push({cat:'右欄畫線',key:h.key,label:lawLabel(h.key),
        target:{key:h.key,view:h.kind},text:(h.text||'')+(h.note?' — '+h.note:'')});});
    }catch(_){}
    Object.keys(st.highlights||{}).forEach(function(k){(st.highlights[k]||[]).forEach(function(h){out.push({cat:'畫線重點',key:k,text:(h.text||'')+(h.note?' — '+h.note:'')});});});
    Object.keys(st.stickies||{}).forEach(function(k){(st.stickies[k]||[]).forEach(function(s){out.push({cat:'便利貼',key:k,text:s.text||''});});});
    Object.keys(st.userCases||{}).forEach(function(k){(st.userCases[k]||[]).forEach(function(c){
      // L11：最低工資公告等公告類收藏不是判決，另歸「收藏公告」
      var isNotice=/公告/.test((c.title||'')+(c.summary||''))||k.split(':')[0]==='min_wage';
      out.push({cat:isNotice?'收藏公告':'收藏判決',key:k,text:(c.title||'')+' '+(c.summary||'')});});});
    return out.filter(function(x){
      if(!x.text.trim())return false;
      if(x.target&&(x.target.faqId||x.target.problemId))return true;
      if(x.target&&x.target.lawId)return inLaborScope(x.target.lawId+':1');
      return inLaborScope(x.key);
    });
  }
  function goTarget(t,key){
    close();
    if(t&&t.faqId&&window.SixLawsLaborFaq){SixLawsLaborFaq.openFaq(t.faqId);return;}
    if(t&&t.problemId&&window.SixLawsLaborL1&&SixLawsLaborL1.openProblems){SixLawsLaborL1.openProblems(t.problemId);return;}
    if(t&&t.lawId){
      go(t.lawId+':1');
      setTimeout(function(){var box=document.getElementById('currentLawBasis');
        if(box){box.querySelectorAll('details').forEach(function(d){d.open=true;});
          box.scrollIntoView({block:'start'});}},700);
      return;
    }
    go(key);
    if(t&&t.view&&window.SixLawsApp&&SixLawsApp.openData){
      setTimeout(function(){SixLawsApp.openData(key,t.view);},450);
    }
  }
  function openNotes(){
    var items=collectNotes(),cats=['全部'].concat([...new Set(items.map(function(x){return x.cat;}))]);
    open('我的筆記（勞動六法）',
      '<div class="labor-l2-tools"><input type="search" class="labor-l2-q" placeholder="搜尋筆記內容…">'+
      cats.map(function(c,i){return '<button type="button" class="labor-l2-chip'+(i?'':' active')+'" data-cat="'+esc(c)+'">'+esc(c)+'</button>';}).join('')+'</div>'+
      '<div class="labor-l2-list"></div>',
      function(body){
        var cat='全部';
        function render(){
          var q=body.querySelector('.labor-l2-q').value.trim();
          var rows=items.filter(function(x){return (cat==='全部'||x.cat===cat)&&(!q||x.text.indexOf(q)>=0);});
          body.querySelector('.labor-l2-list').innerHTML=rows.length?rows.map(function(x){
            return '<button type="button" class="labor-l2-row" data-note-idx="'+items.indexOf(x)+'"><span class="labor-l2-tag">'+esc(x.cat)+'</span> <b>'+esc(x.label||lawLabel(x.key))+'</b><br>'+esc(x.text.slice(0,220))+'</button>';
          }).join(''):'<div class="labor-l2-empty">尚無符合的筆記。條文旁寫筆記，或在函釋／判決／修法理由／比較法／問答等附加資料選字畫重點、加筆記後，會彙整在這裡，點選跳回原處。</div>';
        }
        body.querySelector('.labor-l2-list').addEventListener('click',function(e){
          var b=e.target.closest('[data-note-idx]');if(!b)return;
          var x=items[+b.dataset.noteIdx];if(x)goTarget(x.target,x.key);
        });
        body.querySelector('.labor-l2-q').addEventListener('input',render);
        body.querySelectorAll('[data-cat]').forEach(function(b){b.onclick=function(){cat=b.dataset.cat;
          body.querySelectorAll('[data-cat]').forEach(function(x){x.classList.toggle('active',x===b);});render();};});
        render();
      });
  }

  /* ---- 問題意識：自訂問題＋關鍵字＋錄音彙整，心智圖入口 ---- */
  function openIssues(){
    var st=state(),rows=[];
    Object.keys(st.userIssues||{}).forEach(function(k){(st.userIssues[k]||[]).forEach(function(q){
      rows.push({key:k,text:q.text||'',sub:q.answer||'',kw:((st.noteKeywords||{})[k]||{}).words||[]});});});
    Object.keys(st.attachments||{}).forEach(function(k){(st.attachments[k]||[]).filter(function(a){return a.type==='audio';})
      .forEach(function(a){rows.push({key:k,text:'🎙 '+(a.title||'問題意識錄音')+'（'+(a.seconds||'?')+'秒）',sub:'',kw:[]});});});
    rows=rows.filter(function(x){return inLaborScope(x.key);});
    var unresolved=rows.filter(function(x){return !x.sub;}).length;
    var centers=[];rows.forEach(function(x){x.kw.forEach(function(w){if(centers.indexOf(w)<0)centers.push(w);});});
    var step='flex:1;min-width:0;border:1px solid var(--border,#ddd);border-radius:10px;padding:10px;font-size:13px;line-height:1.6';
    var demo='<figure style="margin:0 0 12px"><div style="display:flex;gap:8px;align-items:stretch;flex-wrap:wrap">'+
      '<div style="'+step+'"><b>① 在法條上寫疑問</b><br>勞基法第24條<br>「加班費為何分段計算？」</div>'+
      '<div style="align-self:center">→</div>'+
      '<div style="'+step+'"><b>② 疑問集中到這裡</b><br>各條的疑問都列在下面，點一下就跳回那條法條。</div>'+
      '<div style="align-self:center">→</div>'+
      '<div style="'+step+'"><b>③ 想通後整理成中心標題</b><br>例：「工資計算」<br>相關疑問歸到同一標題下。</div>'+
      '</div><figcaption style="font-size:12px;color:var(--text-muted,#777);margin-top:6px">示範：先在條文寫下疑問，疑問會集中到這裡；想通後歸成中心標題，慢慢長成你的體系。</figcaption></figure>';
    open('🧭 我的標題・集中筆記',
      '<div class="labor-l2-note" style="font-size:14px;color:inherit">這裡集中你在各條法條上寫的疑問。點疑問，跳回那條法條。想通後把疑問整理成中心標題，就是你的體系。</div>'+
      demo+
      '<div class="labor-l2-tools"><input type="search" class="labor-l2-q" placeholder="搜尋疑問／關鍵字…">'+
      '<button type="button" class="labor-l2-chip" data-act="map">🧠 筆記心智圖</button></div>'+
      '<div style="font-weight:700;margin:6px 0">❓ 未解決疑問 '+unresolved+'</div>'+
      '<div class="labor-l2-list"></div>'+
      '<div style="font-weight:700;margin:14px 0 6px">🏷 我的標題（中心）</div>'+
      (centers.length?'<div>'+centers.map(function(w){return '<span class="labor-l2-tag">'+esc(w)+'</span>';}).join(' ')+'</div>'
        :'<div class="labor-l2-empty" style="padding:4px">還沒有中心標題。先在法條上寫疑問、加上關鍵字，關鍵字會集中到這裡，成為你的中心標題。</div>'),
      function(body){
        function render(){
          var q=body.querySelector('.labor-l2-q').value.trim();
          var rs=rows.filter(function(x){return !q||x.text.indexOf(q)>=0||x.sub.indexOf(q)>=0||x.kw.join(' ').indexOf(q)>=0;});
          body.querySelector('.labor-l2-list').innerHTML=rs.length?rs.map(function(x){
            return '<button type="button" class="labor-l2-row" data-go="'+esc(x.key)+'"><b>'+esc(lawLabel(x.key))+'</b> '+esc(x.text)+
              (x.kw.length?'<br>'+x.kw.map(function(w){return '<span class="labor-l2-tag">'+esc(w)+'</span>';}).join(' '):'')+
              (x.sub?'<br><span class="labor-l2-sub">'+esc(x.sub.slice(0,200))+'</span>':'')+'</button>';
          }).join(''):'<div class="labor-l2-empty" style="padding:4px">還沒有疑問。先選一條法條，按「問」寫下你的疑問，就會出現在這裡。</div>';
        }
        body.querySelector('.labor-l2-q').addEventListener('input',render);
        body.querySelector('[data-act="map"]').onclick=function(){close();if(window.SixLawsExpand)SixLawsExpand.openAggregate();};
        render();
      });
  }

  /* ---- 名詞解釋：詞條搜尋＋條文內點選 ---- */
  function openTerms(){
    open('勞動法名詞解釋',
      '<div class="labor-l2-tools"><input type="search" class="labor-l2-q" placeholder="搜尋名詞…"></div><div class="labor-l2-list"></div>',
      function(body){
        function render(){
          var q=body.querySelector('.labor-l2-q').value.trim();
          var rs=TERMS.filter(function(t){return !q||t[0].indexOf(q)>=0||t[1].indexOf(q)>=0;});
          body.querySelector('.labor-l2-list').innerHTML=rs.map(function(t){
            return '<div class="labor-l2-term"><b>'+esc(t[0])+'</b> '+esc(t[1])+
              ' <button type="button" class="labor-l2-chip" data-go="'+esc(t[2])+'">法源 ›</button></div>';
          }).join('')||'<div class="labor-l2-empty">查無此名詞。</div>';
        }
        body.querySelector('.labor-l2-q').addEventListener('input',render);render();
      });
  }
  var termByName={};TERMS.forEach(function(t){termByName[t[0]]=t;});
  var termNames=TERMS.map(function(t){return t[0];}).sort(function(a,b){return b.length-a.length;});
  function decorateTerms(root){
    (root||document).querySelectorAll('.article-body:not([data-l2-terms])').forEach(function(el){
      el.dataset.l2Terms='1';
      var walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
        return (n.parentElement&&n.parentElement.closest('a,button,mark,.labor-term,.labor-plain'))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
      var nodes=[];var n;while((n=walker.nextNode()))nodes.push(n);
      nodes.forEach(function(node){
        var text=node.nodeValue,hit=null,idx=-1;
        for(var i=0;i<termNames.length;i++){var j=text.indexOf(termNames[i]);if(j>=0&&(idx<0||j<idx)){idx=j;hit=termNames[i];}}
        if(!hit)return;
        var after=node.splitText(idx);after.splitText(hit.length);
        var span=document.createElement('span');span.className='labor-term';span.dataset.term=hit;
        span.title='名詞解釋：'+hit;span.textContent=hit;
        after.parentNode.replaceChild(span,after);
      });
    });
  }
  document.addEventListener('click',function(e){
    var s=e.target.closest&&e.target.closest('.labor-term');if(!s)return;
    var t=termByName[s.dataset.term];if(!t)return;
    open('名詞解釋：'+t[0],'<div class="labor-l2-term"><b>'+esc(t[0])+'</b> '+esc(t[1])+
      '<br><button type="button" class="labor-l2-chip" data-go="'+esc(t[2])+'">看法源條文 ›</button> '+
      '<button type="button" class="labor-l2-chip" data-act="allterms">全部名詞</button></div>',
      function(body){body.querySelector('[data-act="allterms"]').onclick=openTerms;});
  });

  /* ---- 判決關鍵字：值得參考勞動判決＋不當勞動行為裁決，詞典標籤與篩選 ---- */
  var EXTRA_KW = ['調職','降調','懲處','差別待遇','團結權','複數工會','中立義務','代扣會費','工會幹部','理事','監事','會員','團體協商','協商','罷工','爭議行為','誠信','拒絕協商','不利益對待','解僱','終止契約','工資','加班','休假','特休','退休','職災','職業災害','性騷擾','懷孕','產假','育嬰','派遣','承攬','試用期','工作規則','勞動檢查','罰鍰','調解','仲裁','裁決','訴訟','管轄','時效','舉證','損害賠償','慰撫金','年終獎金','獎金','津貼','績效','考核','曠工','遲到','請假','病假','事假','婚假','喪假','公假','會務假','安全衛生','健康檢查','教育訓練','外國人','移工','就業服務','失業','保險','投保','提繳','專戶','大量解僱','歇業','虧損','業務緊縮','不能勝任','最後手段','預告','資遣費','平均工資','最低工資','競業禁止','營業秘密','服務年限','違約金'];
  function keywordsOf(text){
    var t=String(text||'');
    var all=termNames.concat(EXTRA_KW.filter(function(w){return termNames.indexOf(w)<0;}));
    return all.filter(function(w){return t.indexOf(w)>=0;})
      .sort(function(a,b){return t.indexOf(a)-t.indexOf(b);}).slice(0,6);
  }
  var caseCache=null;
  function loadCases(){
    if(caseCache)return Promise.resolve(caseCache);
    return Promise.all([
      fetch('./data/book/ref-cases.json').then(function(r){return r.json();}).catch(function(){return {};}),
      fetch('./data/uflb.json').then(function(r){return r.json();}).catch(function(){return [];})
    ]).then(function(res){
      var out=[],rc=res[0]||{},byNo={};
      // L5：以勞動範圍（catalog 分類）判斷，不用 id 字串比對（舊法 coll 誤配 tax_coll 稅法判決）；
      // 同案掛多條只列一則，掛載條文併列；連結與案號不符者不顯示（避免連到下級審）。
      Object.keys(rc).forEach(function(lid){Object.keys(rc[lid]||{}).forEach(function(art){
        (rc[lid][art]||[]).forEach(function(c){
          if(!inLaborScope(lid+':'+art))return;
          var no=c.no||'',url=c.src||c.url||'';
          var m=no.match(/(\d+)年度?(.+?)字第(\d+)號/);
          if(url&&m){var dec='';try{dec=decodeURIComponent(url);}catch(_){dec=url;}
            if(dec.indexOf(m[1])<0||dec.indexOf(m[2])<0||dec.indexOf(m[3])<0)url='';}
          if(byNo[no]){byNo[no].keys.push(lid+':'+art);return;}
          var item={kind:'法院判決',no:no,date:c.date||'',title:c.cause||'',text:c.t||'',url:url,key:lid+':'+art,keys:[lid+':'+art]};
          byNo[no]=item;out.push(item);
        });});});
      (res[1]||[]).forEach(function(c){out.push({kind:'不當勞動行為裁決',no:c.no||'',date:c.date||'',title:'',text:c.gist||'',url:c.url||'',key:'labor_union:35',keys:['labor_union:35']});});
      out.sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
      out.forEach(function(c){c.kw=keywordsOf(c.title+' '+c.text);});
      caseCache=out;return out;
    });
  }
  function openCases(){
    open('勞動判決關鍵字','<div class="labor-l2-empty">載入判決與裁決中…</div>',function(body){
      loadCases().then(function(cases){
        var freq={};cases.forEach(function(c){c.kw.forEach(function(w){freq[w]=(freq[w]||0)+1;});});
        var top=Object.keys(freq).sort(function(a,b){return freq[b]-freq[a];}).slice(0,24);
        var active='';
        body.innerHTML='<div class="labor-l2-tools"><input type="search" class="labor-l2-q" placeholder="搜尋案號／關鍵字／要旨…"></div>'+
          '<div class="labor-l2-tools">'+top.map(function(w){return '<button type="button" class="labor-l2-chip" data-kw="'+esc(w)+'">'+esc(w)+' '+freq[w]+'</button>';}).join('')+'</div>'+
          '<div class="labor-l2-note">共 '+cases.length+' 則（法院判決 '+cases.filter(function(c){return c.kind==='法院判決';}).length+
          '、裁決 '+cases.filter(function(c){return c.kind!=='法院判決';}).length+'），逐則以勞動法名詞詞典標關鍵字。</div><div class="labor-l2-list"></div>';
        function render(){
          var q=body.querySelector('.labor-l2-q').value.trim();
          var rs=cases.filter(function(c){return (!active||c.kw.indexOf(active)>=0)&&
            (!q||c.no.indexOf(q)>=0||c.title.indexOf(q)>=0||c.text.indexOf(q)>=0||c.kw.join(' ').indexOf(q)>=0);}).slice(0,120);
          body.querySelector('.labor-l2-list').innerHTML=rs.length?rs.map(function(c){
            return '<div class="labor-l2-row2"><span class="labor-l2-tag">'+esc(c.kind)+'</span> <b>'+esc(c.no)+'</b> '+esc(c.date)+' '+esc(c.title)+
              '<br>'+c.kw.map(function(w){return '<span class="labor-l2-tag">'+esc(w)+'</span>';}).join(' ')+
              '<br><span class="labor-l2-sub">'+esc(c.text.replace(/\s+/g,' ').slice(0,180))+'…</span>'+
              '<br>'+(c.keys||[c.key]).map(function(k){return '<button type="button" class="labor-l2-chip" data-go="'+esc(k)+'">'+esc(lawLabel(k))+' ›</button>';}).join(' ')+
              (c.url?' <a class="labor-l2-chip" href="'+esc(c.url)+'" target="_blank" rel="noopener">全文↗</a>':' <span class="labor-l2-tag">未能尋獲判決全文</span>')+'</div>';
          }).join(''):'<div class="labor-l2-empty">查無符合判決。</div>';
        }
        body.querySelector('.labor-l2-q').addEventListener('input',render);
        body.querySelectorAll('[data-kw]').forEach(function(b){b.onclick=function(){
          active=(active===b.dataset.kw?'':b.dataset.kw);
          body.querySelectorAll('[data-kw]').forEach(function(x){x.classList.toggle('active',x.dataset.kw===active);});render();};});
        render();
      });
    });
  }

  /* ---- 函釋索引：全收筆數與字號數字搜尋（先查站內） ---- */
  var interpCache=null;
  function loadInterp(){
    if(interpCache)return Promise.resolve(interpCache);
    return Promise.all(INTERP_FILES.map(function(f){
      return fetch('./data/interp/'+f+'.json').then(function(r){return r.json();})
        .then(function(d){return {file:f,docs:d.docs||{},arts:d.arts||{}};})
        .catch(function(){return {file:f,docs:{},arts:{}};});
    })).then(function(list){
      var docs=[],seenDoc={};
      list.forEach(function(x){
        // L11：一函可掛同一法多條，全部列出（原只取第一條，致工作規則函漏掛第70條等）；
        // 同一函重複掛同一條去重
        var mount={};Object.keys(x.arts).forEach(function(art){(x.arts[art]||[]).forEach(function(id){
          if(!mount[id])mount[id]=[];
          var k=x.file+':'+art;
          if(mount[id].indexOf(k)<0)mount[id].push(k);
        });});
        Object.keys(x.docs).forEach(function(id){var d=x.docs[id];
          // 同一函釋掛多部法只列一則（掛載併列），不重複顯示
          var dk=(d.date||'')+'|'+String(d.no||'').replace(/\s/g,'');
          var ms=mount[id]||[];
          if(seenDoc[dk]){ms.forEach(function(k){
            if(seenDoc[dk].mounts.indexOf(k)<0)seenDoc[dk].mounts.push(k);});return;}
          var item={file:x.file,no:d.no||'',date:d.date||'',subject:d.subject||'',body:d.body||'',
            art:ms.length?ms[0].split(':')[1]:'',mounts:ms.slice()};
          seenDoc[dk]=item;docs.push(item);});
      });
      // L11 函釋誤掛覆寫（勞動呈現層，不改全站函釋資料；整類規則）：
      // 工作規則審核要點修正函原只掛本次修正涉及條文（第20/30/54條、災保法第84條），
      // 主掛應加勞基法第70條（要點依第70條核備事項訂定），原相關掛載保留；
      // 勞動發就字第1150500974號公告主旨串列（主旨寫技能檢定委託、內文為僱用安定措施），
      // 依內文更正主旨顯示，掛載就業保險促進就業實施辦法第6/9/12條保留；
      // 身障獎勵辦法「違反勞動法令情節重大」函原掛勞基法第21條，改掛獎勵辦法第13條
      docs.forEach(function(d){
        var s=d.subject||'';
        // L13：配合修正提及條文不再掛（第20/30/54條、災保法第84條移除），只掛第70條
        if(/修正「工作規則審核要點」/.test(s)){
          d.mounts=['labor_std:70'];
        }else if(/1150500974/.test(d.no||'')){
          d.subject='公告辦理就業保險促進就業實施辦法僱用安定措施（主旨依原文更正）';
        }else if(/進用身心障礙者工作績優機關.*獎勵辦法.*違反勞動法令情節重大/.test(s)){
          d.mounts=['mol_fl015141:13'];
          d.subject=s+'（附件「情節重大」範圍含勞基法第21條等七款，主掛獎勵辦法第13條）';
        }
        if(/1150517244/.test(d.no||''))d.mounts=d.mounts.filter(function(k){return k.indexOf('emp_ins:')!==0;});
        if(/1080130246/.test(d.no||''))d.subject=s+'（編註：「第24-1條」應為勞基法第24條第1項，勞基法無第24條之1）';
        if(d.mounts.length)d.art=d.mounts[0].split(':')[1];
      });
      // 重要性星等：新近度為主，掛載條數／跨法／被其他函釋引用為輔（方法見 interp.js importance）
      var byNum={};docs.forEach(function(d){var n=String(d.no||'').replace(/\D/g,'');if(n.length>=8)byNum[n]=d;});
      docs.forEach(function(d){d.cites=0;});
      docs.forEach(function(d){var seen={};String(d.body||'').replace(/\D/g,' ').split(/\s+/).forEach(function(t){if(t&&byNum[t]&&byNum[t]!==d&&!seen[t]){seen[t]=1;byNum[t].cites++;}});});
      docs.forEach(function(d){
        var laws={};(d.mounts||[]).forEach(function(k){laws[k.split(':')[0]]=1;});
        var imp=(window.SixLawsInterp&&SixLawsInterp.importance)?SixLawsInterp.importance(d,(d.mounts||[]).length,Object.keys(laws).length,d.cites):{score:0,stars:1};
        d.score=imp.score;d.stars=imp.stars;
        d.hay=(d.no+' '+d.date+' '+d.subject+' '+d.body).toLowerCase();
      });
      docs.sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
      interpCache={list:list,docs:docs};return interpCache;
    });
  }
  function openInterp(){
    open('勞動部函釋搜尋（關鍵字＋重要性★）','<div class="labor-l2-empty">載入函釋中…</div>',function(body){
      loadInterp().then(function(data){
        var cm={};data.docs.forEach(function(d){var ls={};(d.mounts||[]).forEach(function(k){ls[k.split(':')[0]]=1;});Object.keys(ls).forEach(function(l){cm[l]=(cm[l]||0)+1;});});var counts=Object.keys(cm).sort(function(a,b){return cm[b]-cm[a];}).map(function(l){return lawName(l)+' '+cm[l];}).join('、');
        var sd={1:0,2:0,3:0};data.docs.forEach(function(d){sd[d.stars]++;});
        body.innerHTML='<div class="labor-l2-tools"><input type="search" class="labor-l2-q" placeholder="輸入關鍵字找函釋，例：加班費 補休；或字號數字 1150254518">'+
          '<select class="labor-l2-sort"><option value="imp" selected>重要性 ★</option><option value="desc">新 → 舊</option><option value="asc">舊 → 新</option></select></div>'+
          '<div class="labor-l2-note">站內勞動函釋共 <b>'+data.docs.length+'</b> 則（同函掛多部法去重後：'+esc(counts)+'）。'+
          '★ 重要性：越新越重要，另計掛載條數、跨法與被其他函釋引用，已不適用扣分（★★★ '+sd[3]+' 則、★★ '+sd[2]+' 則、★ '+sd[1]+' 則）；網路被指出次數無可靠資料，不虛構。'+
          '例：輸入「加班費 補休」找同時提到兩者的函釋。查漏先查站內字號數字；搜尋引擎未索引不代表漏收。</div>'+
          '<div class="labor-l2-cnt"></div><div class="labor-l2-list"></div>';
        function render(){
          var raw=body.querySelector('.labor-l2-q').value.trim().toLowerCase();
          var terms=raw.split(/\s+/).filter(Boolean);
          var rs=data.docs.filter(function(d){
            return terms.every(function(t){
              if(/^\d+$/.test(t))return d.no.replace(/\D/g,'').indexOf(t)>=0;
              return d.hay.indexOf(t)>=0;
            });
          });
          var mode=body.querySelector('.labor-l2-sort').value;
          rs.sort(function(a,b){
            if(mode==='imp')return (b.score-a.score)||String(b.date).localeCompare(String(a.date));
            if(mode==='asc')return String(a.date).localeCompare(String(b.date));
            return String(b.date).localeCompare(String(a.date));
          });
          body.querySelector('.labor-l2-cnt').textContent=(terms.length?('符合 '+rs.length+' 則'):'全部 '+rs.length+' 則')+(rs.length>80?'，先顯示前 80 則，請加關鍵字縮小':'');
          var star=function(n){return '★★★'.slice(0,n)+'☆☆☆'.slice(0,3-n);};
          body.querySelector('.labor-l2-list').innerHTML=rs.length?rs.slice(0,80).map(function(d){
            return '<div class="labor-l2-row2"><span title="重要性 '+star(d.stars)+'（'+d.score+'分）">'+star(d.stars)+'</span> <b>'+esc(d.no)+'</b> '+esc(d.date)+'<br>'+esc(d.subject.slice(0,160))+
              ((d.mounts&&d.mounts.length)?'<br>'+d.mounts.map(function(k){return '<button type="button" class="labor-l2-chip" data-go="'+esc(k)+'">'+esc(lawLabel(k))+' ›</button>';}).join(' '):'')+'</div>';
          }).join(''):'<div class="labor-l2-empty">站內查無符合函釋。換關鍵字，或以字號數字再查勞動法令查詢系統（只用數字部分）確認後列入待補。</div>';
        }
        body.querySelector('.labor-l2-q').addEventListener('input',render);
        body.querySelector('.labor-l2-sort').addEventListener('change',render);
        render();
      });
    });
  }
  function injectBar(){
    var bar=document.getElementById('mainPane');
    if(!bar||document.getElementById('laborL2Bar'))return;
    var nav=document.createElement('nav');nav.id='laborL2Bar';nav.className='labor-l2-bar';
    nav.setAttribute('aria-label','勞動六法強化入口');
    nav.innerHTML='<span class="labor-bar-title">強化</span>'+
      [['notes','📝 筆記總覽'],['issues','💡 問題意識'],['terms','📖 名詞解釋'],['cases','⚖️ 判決關鍵字'],['interp','🏛 函釋搜尋'],['stage','🎯 考前縮小'],['judge','⚖ 蓋住主文先判'],['chapter','📤 挑一章匯出']]
      .map(function(x){return '<button type="button" data-l2="'+x[0]+'">'+x[1]+'</button>';}).join('');
    bar.insertBefore(nav,bar.firstChild);
    nav.addEventListener('click',function(e){
      var b=e.target.closest('[data-l2]');if(!b)return;
      ({notes:openNotes,issues:openIssues,terms:openTerms,cases:openCases,interp:openInterp,stage:openStage,judge:openJudgeFirst,chapter:exportChapter})[b.dataset.l2]();
    });
  }
  function boot(){
    injectBar();decorateTerms(document);
    var rc=document.getElementById('readingContainer');
    if(rc&&window.MutationObserver)new MutationObserver(function(){injectBar();decorateTerms(rc);})
      .observe(document.body,{childList:true,subtree:false});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  window.SixLawsLaborL2.openNotes=openNotes;window.SixLawsLaborL2.openIssues=openIssues;
  window.SixLawsLaborL2.openTerms=openTerms;window.SixLawsLaborL2.openCases=openCases;
  window.SixLawsLaborL2.openInterp=openInterp;window.SixLawsLaborL2.keywordsOf=keywordsOf;
  window.SixLawsLaborL2.loadInterp=loadInterp;window.SixLawsLaborL2.lawName=lawName;window.SixLawsLaborL2.lawLabel=lawLabel;
})();
