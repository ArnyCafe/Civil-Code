'use strict';
/* 小六法 MV1：大六法隨身版。最精簡基礎＋量身訂做；資料共用 ../data/，不複製。
   原 m38 小法典 /m/ 不動。 */
const BUILD='MV1';
const BASE=["const", "const_add", "civil", "civ_proc", "crim", "crim_proc", "admin_proc", "admin_lit", "comp_exec", "family", "non_lit", "conflict_laws", "company", "insurance", "bill", "securities", "maritime", "const_proc", "admin_pen", "admin_exec", "state_comp", "admin_app", "court_org", "land", "land_reg_rules", "labor_std", "lawyer", "lawyer_ethics", "crsl", "local_gov", "law_d0030001", "consumer", "fair_trade", "copyright", "trademark", "patent", "pdpa", "gov_info", "law_h0080067", "dom_violence", "trade_secret", "labor_union", "coll_agree", "labor_disp", "labor_ins", "emp_ins", "labor_occ_ins", "gender_work", "labor_pen", "tax_coll", "income_tax", "vat", "estate_tax", "land_tax", "house_tax", "fiscal_div", "taxpayer", "ocean_basic", "territorial_sea", "eez", "ship", "seafarer", "civil_gen_enf", "civil_obl_enf", "civil_prop_enf", "civil_fam_enf", "civil_succ_enf", "civ_proc_enf", "crim_enf", "crim_proc_enf", "law_a0030156", "law_d0060002", "family_rules", "non_lit_rules", "law_g0380029", "law_g0390003", "law_g0400002", "labor_std_rules", "law_i0020005", "law_i0020007", "law_d0030022", "law_j0170002", "law_d0050072", "law_j0070008", "law_j0070002", "law_j0150006", "union_rules", "gender_work_rules", "labor_ins_rules", "emp_ins_rules", "labor_occ_ins_rules", "labor_pen_rules", "law_g0340039", "law_g0340004", "law_g0340097"];
const GAPS=['積體電路電路布局保護法','植物品種及種苗法'];
const COLORS=[['orange','橙・定義'],['green','綠・爭點'],['pink','粉紅・實務見解'],['yellow','黃・重點'],['grass','草橘黃・分類']];
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let INDEX=null; const lawCache={}, rulingCache={};
let S=load();
function load(){try{return Object.assign({added:[],custom:{},notes:{},highlights:{},judgments:{},hidden:[]},JSON.parse(localStorage.getItem('sixlaws_mv1')||'{}'))}catch(e){return{added:[],custom:{},notes:{},highlights:{},judgments:{},hidden:[]}}}
function save(){localStorage.setItem('sixlaws_mv1',JSON.stringify(S))}
function toast(t){const e=$('#toast');e.textContent=t;e.style.opacity=1;setTimeout(()=>e.style.opacity=0,1800)}
async function getJSON(p){const r=await fetch('../data/'+p);if(!r.ok)throw new Error(p);return r.json()}
async function law(id){if(S.custom[id])return S.custom[id];if(!lawCache[id])lawCache[id]=await getJSON('laws/'+id+'.json');return lawCache[id]}
async function rulings(id){if(S.custom[id])return{};if(!rulingCache[id]){try{rulingCache[id]=await getJSON('rulings/'+id+'.json')}catch(e){rulingCache[id]={}}}return rulingCache[id]}
function myIds(){return [...BASE,...S.added.filter(id=>!BASE.includes(id)&&!S.hidden.includes(id)),...Object.keys(S.custom).filter(id=>!S.hidden.includes(id))]}
function lawName(id){return S.custom[id]?.name||INDEX.laws.find(l=>l.id===id)?.name||id}
async function home(){
 $('#view').innerHTML=`<h1>我的小六法 ${BUILD}</h1><p class="hint">結構基礎 ${BASE.length} 部＋憲釋，結構內不需訂制、不可刪除。結構外法律可隱藏／還原，或自行增加：從大六法截取，或從全國法規資料庫貼上／匯入編輯。站內缺口：${GAPS.join('、')}。</p>`+
 myIds().map(id=>`<button class="law" data-law="${esc(id)}">${esc(lawName(id))}${BASE.includes(id)?' <small>（結構）</small>':' <small>（我加入）</small>'}</button>`).join('')+
 (S.hidden.length?`<h2>已隱藏（結構外）</h2>`+S.hidden.map(id=>`<div class="item">${esc(lawName(id))} <button data-restore="${esc(id)}">還原</button></div>`).join(''):'')+`<div class="row"><button id="exportBtn">匯出我的小六法</button><label><button>匯入</button><input id="importFile" type="file" accept=".json" hidden></label></div>`;
 document.querySelectorAll('[data-law]').forEach(b=>b.onclick=()=>showLaw(b.dataset.law));document.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{S.hidden=S.hidden.filter(x=>x!==b.dataset.restore);save();home()});
 $('#exportBtn').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S,null,2)],{type:'application/json'}));a.download='小六法-MV1.json';a.click()};
 $('#importFile').onchange=async e=>{S=Object.assign(S,JSON.parse(await e.target.files[0].text()));save();home();toast('已匯入')};
}
function applyHl(text,key){
 let out=esc(text);
 for(const h of (S.highlights[key]||[])){const t=esc(h.text);if(t&&out.includes(t))out=out.replace(t,`<mark class="hl-${h.color}">${t}</mark>`)}
 return out;
}
async function showLaw(id,focus){
 const d=await law(id), r=await rulings(id);
 let html=`<h1>${esc(d.name)}</h1><div class="row"><button onclick="home()">← 我的法典</button>${BASE.includes(id)?'':`<button id="hideLaw">隱藏</button><button id="removeLaw">移出我的小六法</button>`}</div>`;
 for(const it of d.items||[]){
  if(it.t==='C'){html+=`<div class="chap">${esc(it.x)}</div>`;continue}
  if(it.t!=='A')continue;
  const key=id+':'+it.id, xs=(r[it.id]||[]).filter(x=>x.ty==='C'||x.ty==='CJ'), mine=S.judgments[key]||[];
  html+=`<article class="art" id="art-${esc(it.id)}" data-key="${esc(key)}"><h3>${esc(it.no||('第 '+it.id+' 條'))}<span class="ti">${esc(it.ti||'')}</span></h3><div class="body">${applyHl(it.c||'',key)}</div>
  ${S.notes[key]?`<div class="note">${esc(S.notes[key])}</div>`:''}
  <div class="row"><button data-note="${esc(key)}">筆記</button>${xs.length?`<button data-xs="${esc(id)}:${esc(it.id)}">憲釋 ${xs.length}</button>`:''}<button data-addj="${esc(key)}">＋加入判決</button>${mine.length?`<button data-myj="${esc(key)}">我的判決 ${mine.length}</button>`:''}</div></article>`;
 }
 $('#view').innerHTML=html; window.scrollTo(0,0);
 const hb=$('#hideLaw');if(hb)hb.onclick=()=>{if(!S.hidden.includes(id))S.hidden.push(id);save();home()};const rm=$('#removeLaw'); if(rm)rm.onclick=()=>{S.added=S.added.filter(x=>x!==id);delete S.custom[id];save();home()};
 document.querySelectorAll('[data-note]').forEach(b=>b.onclick=()=>editNote(b.dataset.note));
 document.querySelectorAll('[data-xs]').forEach(b=>b.onclick=()=>showXs(...b.dataset.xs.split(':')));
 document.querySelectorAll('[data-addj]').forEach(b=>b.onclick=()=>addJudgment(b.dataset.addj));
 document.querySelectorAll('[data-myj]').forEach(b=>b.onclick=()=>showMyJudgments(b.dataset.myj));
 if(focus){const e=document.getElementById('art-'+focus);if(e){e.scrollIntoView({block:'start'});e.style.outline='2px solid #8f2a20'}}
}
function sheet(title,html){$('#sheetTitle').textContent=title;$('#sheetBody').innerHTML=html;$('#sheet').hidden=false}
$('#sheetClose').onclick=()=>$('#sheet').hidden=true;
function editNote(key){sheet('筆記',`<textarea class="field" id="noteText">${esc(S.notes[key]||'')}</textarea><button id="noteSave">儲存</button>`);
 $('#noteSave').onclick=()=>{S.notes[key]=$('#noteText').value;save();$('#sheet').hidden=true;showLaw(key.split(':')[0],key.split(':')[1])}}
async function showXs(id,art){const r=await rulings(id),xs=(r[art]||[]).filter(x=>x.ty==='C'||x.ty==='CJ');
 sheet('憲釋',xs.map(x=>`<div class="item">${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.no)}</a>`:esc(x.no)} ${esc(x.date||'')}<div>${esc((x.parts?.[0]?.[1]||'').slice(0,500))}</div></div>`).join('')||'本條無憲釋')}
function addJudgment(key){sheet('加入判決到本條',`<input class="field" id="jTitle" placeholder="案號／標題"><input class="field" id="jUrl" placeholder="判決全文連結"><textarea class="field" id="jNote" placeholder="我的重點"></textarea><button id="jSave">加入我的小六法</button>`);
 $('#jSave').onclick=()=>{(S.judgments[key]??=[]).push({title:$('#jTitle').value,url:$('#jUrl').value,note:$('#jNote').value});save();$('#sheet').hidden=true;showLaw(key.split(':')[0],key.split(':')[1])}}
function showMyJudgments(key){sheet('我的判決',(S.judgments[key]||[]).map((j,i)=>`<div class="item">${j.url?`<a href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.title)}</a>`:esc(j.title)}<div>${esc(j.note)}</div><button data-delj="${i}">刪除</button></div>`).join(''));
 document.querySelectorAll('[data-delj]').forEach(b=>b.onclick=()=>{S.judgments[key].splice(+b.dataset.delj,1);save();showMyJudgments(key)})}
/* 量身訂做：兩法加入法律 */
function tailor(){
 sheet('量身訂做：加入法律',`<h3>一、從大六法截取</h3><input class="field" id="pickQ" placeholder="搜尋大六法法規名"><div id="pickList"></div>
 <h3>二、從全國法規資料庫貼上／匯入編輯</h3><p class="hint">到全國法規資料庫複製條文貼上，或匯入文字檔，編輯後加入。</p><input class="field" id="customFile" type="file" accept=".txt,.md"><input class="field" id="customName" placeholder="法律名稱">
 <textarea class="field" id="customText" placeholder="貼上條文，格式：第 1 條&#10;條文內容&#10;第 2 條&#10;條文內容"></textarea>
 <button id="customSave">編輯完成，加入我的小六法</button>`);
 const render=q=>{const list=INDEX.laws.filter(l=>!q||l.name.includes(q)||(l.shorts||[]).some(s=>s.includes(q))).slice(0,30);
  $('#pickList').innerHTML=list.map(l=>`<div class="item">${esc(l.name)} <button data-pick="${esc(l.id)}">${BASE.includes(l.id)?'已在結構':myIds().includes(l.id)?'已在我的法典':'截取加入'}</button></div>`).join('');
  document.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{if(!S.added.includes(b.dataset.pick))S.added.push(b.dataset.pick);save();toast('已加入我的小六法');tailor()})};
 render(''); $('#pickQ').oninput=e=>render(e.target.value.trim());
 $('#customFile').onchange=async e=>{$('#customText').value=await e.target.files[0].text()};$('#customSave').onclick=()=>{const name=$('#customName').value.trim(),text=$('#customText').value.trim();if(!name||!text)return toast('請填名稱與條文');
  const items=[];const parts=text.split(/(?=第\s*\d+(?:-\d+)?\s*條)/).filter(Boolean);
  for(const p of parts){const m=p.match(/^第\s*(\d+(?:-\d+)?)\s*條\s*([\s\S]*)$/);if(m)items.push({t:'A',id:m[1],no:'第 '+m[1]+' 條',c:m[2].trim()})}
  if(!items.length)items.push({t:'A',id:'1',no:'第 1 條',c:text});
  const id='custom_'+Date.now();S.custom[id]={id,name,items};save();$('#sheet').hidden=true;showLaw(id)};
}
$('#addBtn').onclick=tailor; $('#homeBtn').onclick=home;
/* 搜尋跳條 */
$('#jump').addEventListener('keydown',async e=>{if(e.key!=='Enter')return;const q=e.target.value.trim();if(!q)return;
 for(const id of myIds()){const names=[lawName(id),...(INDEX.laws.find(l=>l.id===id)?.shorts||[])];
  for(const n of names){if(q.startsWith(n)){const num=q.slice(n.length).replace(/[第條\s]/g,'');if(num)return showLaw(id,num)}}}
 const hits=[];
 for(const id of myIds()){const d=await law(id);for(const it of d.items||[])if(it.t==='A'&&((it.ti||'').includes(q)||(it.c||'').includes(q)))hits.push([id,it])}
 sheet('搜尋',hits.slice(0,50).map(([id,it])=>`<div class="item"><button data-hit="${esc(id)}:${esc(it.id)}">${esc(lawName(id))} ${esc(it.no||it.id)} ${esc(it.ti||'')}</button></div>`).join('')||'我的小六法內查無；可按「＋量身訂做」從大六法加入法律');
 document.querySelectorAll('[data-hit]').forEach(b=>b.onclick=()=>{$('#sheet').hidden=true;showLaw(...b.dataset.hit.split(':'))});
});
/* 五色畫線 */
document.addEventListener('selectionchange',()=>{const sel=getSelection(),t=sel.toString().trim(),bar=$('#hlbar');
 if(!t||!sel.anchorNode?.parentElement?.closest('.art')){bar.hidden=true;return}
 const key=sel.anchorNode.parentElement.closest('.art').dataset.key;
 bar.innerHTML=COLORS.map(([c,label])=>`<button class="hl-${c}" data-color="${c}">${label.split('・')[0]}</button>`).join('');bar.hidden=false;
 bar.querySelectorAll('button').forEach(b=>b.onclick=()=>{(S.highlights[key]??=[]).push({text:t,color:b.dataset.color});save();bar.hidden=true;showLaw(key.split(':')[0],key.split(':')[1])});
});
(async()=>{INDEX=await getJSON('index.json');await home();
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})})();
