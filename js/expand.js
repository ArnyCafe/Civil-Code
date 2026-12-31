/* 擴充：收藏判決、待收清單、關鍵字、心智圖聚合、問題意識錄音 */
(function(){
'use strict';
const S=()=>window.SixLawsStorage, esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TERMS='侵權行為 損害賠償 債務不履行 不當得利 無因管理 借名登記 意思表示 法律行為 時效 消滅時效 抵銷 解除契約 終止契約 違約金 定金 保證 連帶責任 共同侵權 過失 故意 違法性 因果關係 舉證責任 自認 既判力 爭點效 再審 上訴 抗告 假扣押 強制執行 所有權 抵押權 質權 留置權 占有 登記 善意取得 物上請求權 共有 分割遺產 特留分 繼承 遺囑 婚姻 離婚 剩餘財產 扶養 監護 勞動契約 解僱 資遣 工資 工時 加班 休假 職業災害 退休金 團體協約 工會 不當勞動行為 勞資爭議 調解 仲裁 行政處分 訴願 行政訴訟 比例原則 信賴保護 平等原則 言論自由 新聞自由 名譽 隱私 人格權 契約自由 誠信原則 權利濫用 公序良俗 消費者保護 公司 股東 董事 票據 保險 證券 專利 商標 著作權 刑法 犯罪 刑罰 緩刑 假釋 憲法 基本權 違憲審查 法律保留 正當程序 聽證 迴避 管轄 送達 證據 鑑定 證人 判決 裁定 和解 調解成立 支付命令 本票 支票 租賃 買賣 贈與 委任 承攬 僱傭 寄託 借貸 使用借貸 消費借貸 合夥 隱名合夥 指示證券 無記名證券 債權讓與 債務承擔 契約承擔 第三人利益契約 附條件 附期限 代理 無權代理 表見代理 錯誤 詐欺 脅迫 虛偽意思表示 通謀虛偽 乘人之危 暴利行為 格式契約 定型化契約 消費者 企業經營者 產品責任 服務責任'.split(' ');
function toast(m){const t=document.createElement('div');t.textContent=m;t.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1e3a5f;color:#fff;padding:8px 14px;border-radius:8px;z-index:99999;font-size:14px';document.body.appendChild(t);setTimeout(()=>t.remove(),2600);}
function catalog(){return (window.SixLawsApp&&SixLawsApp.catalog())||[];}
function parseMount(txt){
  txt=String(txt||'').trim(); if(!txt)return null;
  if(/^[a-z0-9_]+:[0-9-]+$/i.test(txt))return txt;
  const m=txt.match(/^(.+?)(?:第)?\s*([0-9]+)(?:條)?(?:之\s*([0-9]+))?$/); if(!m)return null;
  const name=m[1].replace(/法$/,'法');
  const law=catalog().find(l=>l.name===name||(l.shorts||[]).includes(name)||l.name.replace(/法$/,'')===name.replace(/法$/,''));
  return law?law.id+':'+m[2]+(m[3]?'-'+m[3]:''):null;
}
function currentKey(){const h=decodeURIComponent((location.hash||'').slice(1));return /^[a-z0-9_]+:[0-9-]+$/i.test(h)?h:null;}
function lawLabel(key){const[l,a]=key.split(':');const law=catalog().find(x=>x.id===l);return (law?law.name:l)+'第'+a+'條';}
function askMount(def){
  const labor=window.__EDITION__==='labor';
  const v=prompt(labor?'掛載到哪一條？例：勞基法11、工會法35（可改）':'掛載到哪一條？例：民法184、勞基法11（可改）',
    def||(labor?'勞動基準法11':'民法184'));
  if(v===null)return null; const k=parseMount(v);
  if(!k){(window.__toast||alert)('無法辨識條文，請用「'+(labor?'勞基法11':'民法184')+'」格式');return null;} return k;
}
/* ---- 新訊收藏/待收 ---- */
function decorateNews(root){
  root.querySelectorAll('.news-item:not([data-expand])').forEach(el=>{
    el.dataset.expand='1';
    const title=(el.querySelector('.news-title')||{}).textContent||'';
    const sums=[...el.querySelectorAll('.news-sum')].map(x=>x.textContent).join(' ');
    const link=el.querySelector('a[href^="http"]');
    const url=link?link.href:(el.tagName==='A'?el.href:'');
    const meta=(el.querySelector('.news-item-meta')||{}).textContent||'';
    const bar=document.createElement('div');bar.className='expand-bar';
    const already=(S().state.pendingCases||[]).some(x=>x.title===title.trim()&&x.url===url);
    bar.innerHTML='<button type="button" data-exp="collect">＋收進我的法典</button><button type="button" data-exp="pending">'+(already?'已建議・取消':'建議')+'</button>';
    bar.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      const item={title:title.trim(),summary:sums.trim().slice(0,500),url,date:meta.split('・')[0]||'',source:meta};
      if(e.target.dataset.exp==='pending'){
        const dup=(S().state.pendingCases||[]).find(x=>x.title===item.title&&x.url===item.url);
        if(dup){S().removePendingCase(dup.id);e.target.textContent='建議';toast('已取消建議');}
        else{S().addPendingCase(item);e.target.textContent='已建議・取消';toast('已加入建議收錄清單');}
        const box=root.querySelector('.expand-pending-box');
        if(box)box.dispatchEvent(new Event('click'));
      }
      else{const k=askMount(currentKey()?lawLabel(currentKey()).replace('第','').replace('條',''):(window.__EDITION__==='labor'?'勞動基準法11':'民法184'));if(k){S().addUserCase(k,item);toast('已收進我的法典：'+lawLabel(k));}}
    });
    el.appendChild(bar);
  });
  // 待收清單檢視/匯出
  const body=root.querySelector('.news-body');
  if(body&&!body.querySelector('.expand-pending-box')){
    const box=document.createElement('div');box.className='expand-pending-box';
    const render=()=>{const list=S().state.pendingCases||[];
      box.innerHTML='<div class="expand-note">認為值得收錄請按『建議』，亦可先收進自己法典。</div><b>建議收錄清單（'+list.length+'）</b> '+(list.length?'<button type="button" data-exp="clear">清空</button>':'')+
      list.map(x=>'<div class="expand-row"><span>'+esc(x.title)+(x.url?' <a href="'+esc(x.url)+'" target="_blank" rel="noopener">連結↗</a>':'')+'</span><button type="button" data-del="'+x.id+'">✕</button></div>').join('');
      box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{S().removePendingCase(b.dataset.del);render();});
      const cl=box.querySelector('[data-exp="clear"]');if(cl)cl.onclick=()=>{if(confirm('清空建議收錄清單？')){[...list].forEach(x=>S().removePendingCase(x.id));render();}};
    };
    body.prepend(box);render();
    box.addEventListener('click',()=>setTimeout(render,50));
  }
}
/* ---- 關鍵字 ---- */
function keywordsFor(text){
  const t=String(text||'');const score=new Map();
  for(const term of TERMS){let n=0,i=0;while((i=t.indexOf(term,i))>=0){n++;i+=term.length;}if(n)score.set(term,n*3+term.length);}
  const clean=t.replace(/[^\u4e00-\u9fff]/g,'');
  for(let len=4;len>=2;len--){for(let i=0;i+len<=clean.length;i++){const w=clean.slice(i,i+len);if(/^(的|了|是|在|與|及|或|之|為|以|不|有|無|其|此|該|被|將|而|也|都|就|要|可|得|對|從|到|於|中|上|下|後|前|時|者|所|如|若|則|但|並|且|因|故|應|須|得|使|讓|把|向|給|跟|和|同|等|每|各|某|何|誰|什|麼|怎|樣|這|那|一|二|三|四|五|六|七|八|九|十)+$/.test(w))continue;score.set(w,(score.get(w)||0)+1);}}
  return [...score.entries()].filter(([w,n])=>n>=2||TERMS.includes(w)).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length)
    .map(x=>x[0]).filter((w,i,arr)=>!arr.slice(0,i).some(o=>o.includes(w)&&o!==w)).slice(0,8);
}
function articleText(key){
  const st=S().state;const parts=[];
  if(st.notes[key])parts.push(st.notes[key].content);
  (st.userIssues[key]||[]).forEach(x=>parts.push(x.text,x.answer||''));
  (st.highlights[key]||[]).forEach(x=>parts.push(x.text,x.note||''));
  (st.stickies[key]||[]).forEach(x=>parts.push(x.text));
  return parts.join('\n');
}
function allKeys(){const st=S().state;return [...new Set([...Object.keys(st.notes),...Object.keys(st.userIssues),...Object.keys(st.highlights),...Object.keys(st.stickies),...Object.keys(st.noteKeywords)])];}
function ensureKeywords(key,force){
  const cur=S().state.noteKeywords[key];
  if(cur&&cur.words.length&&!force)return cur.words;
  const words=keywordsFor(articleText(key));
  if(words.length)S().setNoteKeywords(key,words);
  return words;
}
/* ---- 心智圖聚合 ---- */
function buildMindmap(){
  const byKw=new Map();
  for(const key of allKeys()){
    const words=ensureKeywords(key,false);
    for(const w of words){if(!byKw.has(w))byKw.set(w,[]);byKw.get(w).push(key);}
  }
  let seq=0;const nid=()=>'agg'+(++seq);
  const children=[...byKw.entries()].sort((a,b)=>b[1].length-a[1].length).slice(0,60).map(([w,keys])=>({
    id:nid(),text:w+'（'+keys.length+'）',collapsed:true,
    children:[...new Set(keys)].slice(0,80).map(k=>({id:nid(),text:lawLabel(k),link:k,collapsed:true,
      children:[{id:nid(),text:(articleText(k).replace(/\s+/g,' ').slice(0,60)||'（筆記）')}]}))
  }));
  return {root:{id:nid(),text:'我的筆記心智圖',color:'navy',children}};
}
function openAggregate(){
  if(!allKeys().length){(window.__toast||alert)('尚無筆記或問題意識，先寫幾則再生成心智圖');return;}
  const data=buildMindmap();
  if(window.SixLawsMindMap)SixLawsMindMap.open({data,title:'我的筆記心智圖（關鍵字聚合）',
    onSave:(d,title)=>{const k=currentKey()||allKeys()[0];const meta=S().addTo('attachments',k,{type:'mindmap',title:title||'我的筆記心智圖'});window.SixLawsAttach&&SixLawsAttach.put(meta.id,{type:'mindmap',data:d});toast('心智圖已存到'+lawLabel(k));},
    onOpenLink:link=>{const[l,a]=link.split(':');window.SixLawsApp&&SixLawsApp.openLaw(l,a);}});
}
/* ---- 錄音 ---- */
let recorder=null,chunks=[],recKey=null,recStart=0,recog=null,transcript='';
async function toggleRecord(key,btn){
  if(recorder&&recorder.state==='recording'){recorder.stop();return;}
  if(!navigator.mediaDevices||!window.MediaRecorder){(window.__toast||alert)('此瀏覽器不支援錄音');return;}
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(m=>MediaRecorder.isTypeSupported(m))||'';
    recorder=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:48000}:{audioBitsPerSecond:48000});
    chunks=[];recKey=key;recStart=Date.now();
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=async()=>{
      stream.getTracks().forEach(t=>t.stop());
      const blob=new Blob(chunks,{type:recorder.mimeType||'audio/mp4'});
      try{recog&&recog.stop();}catch(e){} recog=null;
      const title=prompt('錄音標題（一句想法）',transcript.slice(0,40))||'問題意識錄音';
      const dataUrl=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(blob);});
      const meta=S().addTo('attachments',recKey,{type:'audio',title,transcript,seconds:Math.round((Date.now()-recStart)/1000),bytes:blob.size});
      await window.SixLawsAttach.put(meta.id,{type:'audio',data:dataUrl,mime:blob.type});
      toast('錄音已存：'+title);location.reload();
    };
    transcript='';const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(SR){try{recog=new SR();recog.lang='zh-TW';recog.continuous=true;recog.interimResults=false;
      recog.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)transcript+=e.results[i][0].transcript;};
      recog.onerror=()=>{};recog.start();}catch(e){recog=null;}}
    recorder.start();btn.textContent='⏹ 停止錄音';toast(recog?'錄音中（同步轉文字），再按一次停止':'錄音中，再按一次停止');
  }catch(e){(window.__toast||alert)('無法開啟麥克風：'+e.message);}
}
async function playAudio(id,btn){
  const rec=await window.SixLawsAttach.get(id);
  if(!rec||!rec.data){(window.__toast||alert)('此裝置尚無音檔（備份未含音檔或未同步）');return;}
  const a=new Audio(rec.data);a.play();btn.textContent='🔊 播放中';
  a.onended=()=>btn.textContent='▶ 播放錄音';
}

/* ---- 問：問題意識橫按鈕（筆記/拍照/錄音/PDF附件） ---- */
function pickFile(accept,capture){
  return new Promise(res=>{
    const inp=document.createElement('input');inp.type='file';inp.accept=accept;
    if(capture)inp.setAttribute('capture','environment');
    inp.style.display='none';document.body.appendChild(inp);
    inp.onchange=()=>{const f=inp.files[0]||null;inp.remove();res(f);};
    inp.click();
  });
}
function readDataUrl(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file);});}
async function askAttach(key,kind){
  const file=await pickFile(kind==='pdf'?'application/pdf,.pdf':'image/*',kind==='image');
  if(!file)return;
  if(kind==='pdf'&&file.size>5*1024*1024){toast('PDF '+(file.size/1048576).toFixed(1)+'MB 超過 5MB 上限，請先壓縮');return;}
  try{
    const data=await readDataUrl(file);
    const title=file.name.replace(/\.[^.]+$/,'');
    const meta=S().addTo('attachments',key,{type:kind,title});
    await window.SixLawsAttach.put(meta.id,{type:kind,data,updatedAt:Date.now()});
    toast(kind==='pdf'?'PDF 已附上：'+title:'照片已存：'+title);location.reload();
  }catch(e){toast('無法讀取檔案');}
}
function askBarHTML(){
  return '<button type="button" class="expand-ask-btn" data-exp="ask" aria-expanded="false" title="問題意識">問</button>'+
    '<div class="expand-ask-menu" hidden>'+
    '<button type="button" data-ask="note">筆記</button>'+
    '<button type="button" data-ask="image">拍照</button>'+
    '<button type="button" data-ask="rec">錄音</button>'+
    '<button type="button" data-ask="pdf">PDF附件</button></div>';
}
/* ---- 條文面板注入 ---- */
function decoratePanels(){
  document.querySelectorAll('.study-panel-body[data-panel-kind="issues"],.study-panel[data-panel="issues"]').forEach(panel=>{
    if(panel.querySelector('.expand-issue-bar'))return;
    const key=panel.dataset.artKey||currentKey();if(!key)return;
    const ask=document.createElement('div');ask.className='expand-ask';ask.innerHTML=askBarHTML();
    panel.prepend(ask);
    ask.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      const menu=ask.querySelector('.expand-ask-menu');
      if(b.dataset.exp==='ask'){menu.hidden=!menu.hidden;b.setAttribute('aria-expanded',String(!menu.hidden));return;}
      if(b.dataset.ask==='note'){const add=panel.querySelector('[data-uissue-add]');if(add)add.click();}
      else if(b.dataset.ask==='image')askAttach(key,'image');
      else if(b.dataset.ask==='pdf')askAttach(key,'pdf');
      else if(b.dataset.ask==='rec')toggleRecord(key,b);
    });
    const bar=document.createElement('div');bar.className='expand-issue-bar';
    const words=ensureKeywords(key,false);
    bar.innerHTML='<button type="button" data-exp="rec">🎙 錄一小段想法</button> <button type="button" data-exp="kw">🏷 生成關鍵字</button> <button type="button" data-exp="map">🧠 筆記心智圖</button>'+
      '<div class="expand-kws">'+words.map(w=>'<span class="expand-kw">'+esc(w)+'<button type="button" data-kwdel="'+esc(w)+'">✕</button></span>').join('')+(words.length?'<button type="button" data-exp="kwadd">＋</button>':'')+'</div>';
    // 錄音清單
    const audios=(S().state.attachments[key]||[]).filter(a=>a.type==='audio');
    if(audios.length)bar.innerHTML+=audios.map(a=>'<div class="expand-row"><span>🎙 '+esc(a.title||'錄音')+'（'+(a.seconds||'?')+'秒）</span><button type="button" data-play="'+a.id+'">▶ 播放錄音</button><button type="button" data-auddel="'+a.id+'">✕</button></div>').join('');
    panel.appendChild(bar);
    bar.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.exp==='rec')toggleRecord(key,b);
      else if(b.dataset.exp==='map')openAggregate();
      else if(b.dataset.exp==='kw'){const w=ensureKeywords(key,true);toast(w.length?'關鍵字：'+w.join('、'):'文字太少，尚生成不出關鍵字');bar.remove();decoratePanels();}
      else if(b.dataset.exp==='kwadd'){const w=prompt('新增關鍵字','');if(w){S().setNoteKeywords(key,[...(S().state.noteKeywords[key]||{words:[]}).words,w]);bar.remove();decoratePanels();}}
      else if(b.dataset.kwdel){S().setNoteKeywords(key,(S().state.noteKeywords[key]||{words:[]}).words.filter(x=>x!==b.dataset.kwdel));bar.remove();decoratePanels();}
      else if(b.dataset.play)playAudio(b.dataset.play,b);
      else if(b.dataset.auddel){if(confirm('刪除這段錄音？')){S().removeFrom('attachments',key,b.dataset.auddel);window.SixLawsAttach.del(b.dataset.auddel);bar.remove();decoratePanels();}}
    });
  });
  // 我的收藏顯示在判決面板
  document.querySelectorAll('.study-panel-body[data-panel-kind="book"],.study-panel[data-panel="book"]').forEach(panel=>{
    if(panel.querySelector('.expand-mine'))return;
    const key=panel.dataset.artKey||currentKey();if(!key)return;
    const list=S().state.userCases[key]||[];if(!list.length)return;
    const box=document.createElement('div');box.className='expand-mine';
    box.innerHTML='<div class="fk-kind">【我的收藏】（'+list.length+'）</div>'+list.map(x=>'<div class="expand-row"><span><b>'+esc(x.title)+'</b>'+(x.summary?'<br>'+esc(x.summary):'')+(x.url?' <a href="'+esc(x.url)+'" target="_blank" rel="noopener">原文↗</a>':'')+'</span><button type="button" data-ucdel="'+x.id+'">✕</button></div>').join('');
    panel.prepend(box);
    box.querySelectorAll('[data-ucdel]').forEach(b=>b.onclick=()=>{S().removeUserCase(key,b.dataset.ucdel);box.remove();decoratePanels();});
  });
}
const style=document.createElement('style');
style.textContent='.expand-ask{margin-bottom:8px}.expand-ask-btn{display:block;width:100%;padding:7px 0;font-size:17px;font-weight:700;letter-spacing:.6em;text-indent:.6em;border:1px solid var(--border,#ccc);border-radius:8px;background:var(--bg-subtle,#f4f0e6);cursor:pointer}.expand-ask-menu{display:flex;gap:6px;margin-top:6px}.expand-ask-menu[hidden]{display:none}.expand-ask-menu button{flex:1;font-size:13.5px;padding:6px 0;border:1px solid var(--border,#ccc);border-radius:8px;background:var(--bg,#fff);cursor:pointer}.expand-bar{display:flex;gap:6px;margin-top:6px}.expand-bar button,.expand-issue-bar button,.expand-pending-box button{font-size:12.5px;padding:3px 9px;border:1px solid var(--border,#ccc);border-radius:12px;background:var(--bg-subtle,#f4f0e6);cursor:pointer}.expand-pending-box{border:1px dashed var(--border,#ccc);border-radius:8px;padding:8px;margin-bottom:8px;font-size:13px}.expand-row{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dotted var(--border,#ddd);font-size:13px}.expand-issue-bar{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.expand-kws{display:flex;flex-wrap:wrap;gap:4px;width:100%}.expand-kw{background:rgba(30,58,95,.1);border-radius:10px;padding:2px 4px 2px 9px;font-size:12.5px}.expand-kw button{border:0;background:none;padding:0 3px}.expand-mine{margin-bottom:8px}';
document.head.appendChild(style);
new MutationObserver(()=>{const m=document.getElementById('newsModal');if(m)decorateNews(m);decoratePanels();}).observe(document.body,{childList:true,subtree:true});
window.SixLawsExpand={keywordsFor,buildMindmap,openAggregate,parseMount,toggleRecord};
})();
