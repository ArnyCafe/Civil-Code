/* =========================================================
   SixLawsTTS - 條文朗讀＋參考資料朗讀（判決/憲釋/大法庭/函釋/立法理由/比較法譯文）
   - 法規：國家考試試題曾引用之法規（依引用次數排序），另含目前開啟之法規
   - 範圍：全部／某編章節款／自訂條號起訖
   - 播放、暫停、繼續、停止；停止後再按播放，從停止的條文接著讀
   使用瀏覽器內建 Web Speech API（speechSynthesis），離線可用（視系統語音而定）
   ========================================================= */
(function () {
  'use strict';
  const Engine = window.SixLawsEngine;
  const LS = 'sixlaws_tts';
  const synth = window.speechSynthesis;

  const st = {
    lawId: null, law: null, scope: 'all', from: '', to: '',
    rate: 1, voiceURI: '',
    queue: [],        // [{id, no, chunks:[...] }]
    pos: 0, chunk: 0, // 目前條文、段落
    playing: false, paused: false, token: 0,
    examLaws: null
  };

  function save() {
    try {
      localStorage.setItem(LS, JSON.stringify({
        lawId: st.lawId, scope: st.scope, from: st.from, to: st.to,
        rate: st.rate, voiceURI: st.voiceURI,
        posKey: st.queue[st.pos] ? st.queue[st.pos].id : null
      }));
    } catch (e) { /* ignore */ }
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; }
  }

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (Engine ? Engine.escapeHTML(s) : String(s));

  async function loadExamLaws() {
    if (st.examLaws) return st.examLaws;
    let refs = window.__EXAM_REFS__;
    if (!refs) {
      try { refs = await (await fetch('./data/exams/refs.json')).json(); } catch (e) { refs = {}; }
    }
    const cnt = {};
    Object.entries(refs || {}).forEach(([k, v]) => {
      const lid = k.split(':')[0];
      cnt[lid] = (cnt[lid] || 0) + (v ? v.length : 0);
    });
    let idx = null;
    try { idx = await Engine.loadIndex(); } catch (e) { idx = null; }
    const laws = (idx && (idx.laws || idx)) || [];
    const byId = new Map(laws.map((l) => [l.id, l]));
    // L5：勞動六法朗讀清單改勞動範圍（目錄順序、主法在前），不用國考引用排序
    if (window.__EDITION__ === 'labor' && window.SixLawsLabor) {
      st.examLaws = laws.filter((l) => SixLawsLabor.isLaborLaw(l))
        .map((l) => ({ id: l.id, name: l.name, n: 0 }));
      return st.examLaws;
    }
    st.examLaws = Object.keys(cnt)
      .filter((id) => byId.has(id))
      .sort((a, b) => cnt[b] - cnt[a])
      .map((id) => ({ id, name: byId.get(id).name, n: cnt[id] }));
    return st.examLaws;
  }

  // ---------- 文字處理 ----------
  function noText(no) {
    return String(no || '').replace(/\s+/g, '');
  }
  function chunksOf(text) {
    const t = String(text || '')
      .replace(/\r/g, '')
      .replace(/[ \t　]+/g, '')
      .trim();
    if (!t) return [];
    const parts = t.split(/(?<=[。；：\n])/);
    const out = [];
    let cur = '';
    parts.forEach((p) => {
      p = p.replace(/\n/g, '');
      if (!p) return;
      if ((cur + p).length > 120 && cur) { out.push(cur); cur = p; } else cur += p;
      while (cur.length > 160) { out.push(cur.slice(0, 160)); cur = cur.slice(160); }
    });
    if (cur) out.push(cur);
    return out;
  }

  // ---------- 範圍 ----------
  function chapterOptions(law) {
    const ch = law.chapters || [];
    const minInd = ch.reduce((m, c) => Math.min(m, c.indent), 99);
    return ch.map((c) => {
      const depth = Math.round((c.indent - minInd) / 3);
      return `<option value="ch:${c.idx}">${'　'.repeat(depth)}${esc(c.text.replace(/\s+/g, ' '))}</option>`;
    }).join('');
  }
  function artNum(id) {
    const m = String(id).match(/^(\d+)(?:-(\d+))?/);
    return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0) : NaN;
  }
  function parseNum(s) {
    const m = String(s || '').replace(/\s/g, '').match(/(\d+)(?:(?:條)?之|-)?(\d+)?/);
    return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0) : NaN;
  }
  function buildQueue() {
    const law = st.law;
    if (!law) return [];
    const items = law.items || [];
    let lo = 0, hi = items.length;
    if (st.scope.startsWith('ch:')) {
      const i0 = Number(st.scope.slice(3));
      const chs = law.chapters || [];
      const k = chs.findIndex((c) => c.idx === i0);
      lo = i0;
      if (k >= 0) {
        const ind = chs[k].indent;
        const nx = chs.slice(k + 1).find((c) => c.indent <= ind);
        hi = nx ? nx.idx : items.length;
      }
    }
    const f = parseNum(st.from), t = parseNum(st.to);
    const q = [];
    for (let i = lo; i < hi; i++) {
      const it = items[i];
      if (!it || it.t !== 'A' || it.d) continue;
      const n = artNum(it.id);
      if (!isNaN(f) && n < f) continue;
      if (!isNaN(t) && n > t) continue;
      const chunks = chunksOf(it.c);
      if (!chunks.length) continue;
      // 2027-01-01 Arny：朗讀同時讀法條要旨（自訂題旨優先，其次資料 ti）
      let title = '';
      try { title = (window.SixLawsStorage && SixLawsStorage.getCustomTitle) ? (SixLawsStorage.getCustomTitle(law.id + ':' + it.id) || '') : ''; } catch (e) {}
      if (!title) title = String(it.ti || '').trim();
      const head = noText(it.no) + (title ? '，' + title + '。' : '。');
      q.push({ id: it.id, no: noText(it.no), title, text: String(it.c || ''), chunks: [head].concat(chunks) });
    }
    return q;
  }

  // ---------- 語音 ----------
  function zhVoices() {
    const vs = synth ? synth.getVoices() : [];
    const zh = vs.filter((v) => /^zh|cmn/i.test(v.lang));
    zh.sort((a, b) => (/TW|Hant/i.test(b.lang + b.name) ? 1 : 0) - (/TW|Hant/i.test(a.lang + a.name) ? 1 : 0));
    return zh;
  }
  function fillVoices() {
    const sel = $('ttsVoice');
    if (!sel) return;
    const vs = zhVoices();
    sel.innerHTML = '<option value="">系統預設中文</option>' +
      vs.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)}（${esc(v.lang)}）</option>`).join('');
    sel.value = vs.some((v) => v.voiceURI === st.voiceURI) ? st.voiceURI : '';
  }

  function speakCurrent() {
    const tok = ++st.token;
    const a = st.queue[st.pos];
    if (!a) { finish(); return; }
    const text = a.chunks[st.chunk];
    if (text == null) { st.pos++; st.chunk = 0; save(); speakCurrent(); return; }
    mark(a.id);
    status();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    u.rate = st.rate;
    const v = zhVoices().find((x) => x.voiceURI === st.voiceURI) || zhVoices()[0];
    if (v) { u.voice = v; u.lang = v.lang; }
    u.onend = () => {
      if (tok !== st.token || !st.playing || st.paused) return;
      st.chunk++;
      speakCurrent();
    };
    u.onerror = (e) => {
      if (tok !== st.token) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      st.chunk++;
      if (st.playing && !st.paused) setTimeout(speakCurrent, 50);
    };
    synth.speak(u);
  }

  function finish() {
    st.playing = false; st.paused = false;
    st.pos = 0; st.chunk = 0;
    mark(null);
    save();
    status('已讀完所選範圍。');
    buttons();
  }

  async function ensureLaw() {
    if (!st.law || st.law.id !== st.lawId) st.law = await Engine.loadLaw(st.lawId);
  }

  async function play(fromStart) {
    if (!synth) { status('此瀏覽器不支援語音朗讀。'); return; }
    readForm();
    await ensureLaw();
    const prevKey = st.queue[st.pos] ? st.queue[st.pos].id : (load().posKey || null);
    st.queue = buildQueue();
    if (!st.queue.length) { status('所選範圍沒有可朗讀的條文。'); return; }
    if (st.paused && !fromStart) {
      st.paused = false; st.playing = true;
    } else {
      const k = fromStart ? -1 : st.queue.findIndex((a) => a.id === prevKey);
      st.pos = k >= 0 ? k : 0;
      st.chunk = 0;
      st.playing = true; st.paused = false;
    }
    const App = window.SixLawsApp;
    if (App && App.currentLawId() !== st.lawId) {
      try { await App.openLaw(st.lawId, st.queue[st.pos].id); } catch (e) { /* ignore */ }
    }
    synth.cancel();
    buttons();
    speakCurrent();
  }
  function pause() {
    if (!st.playing) return;
    st.paused = true; st.token++;
    synth.cancel();
    save();
    showNow();
    status();
    buttons();
  }
  function stop() {
    st.token++;
    synth && synth.cancel();
    const was = st.playing;
    st.playing = false; st.paused = false; st.chunk = 0;
    save();
    mark(null);
    status(was ? '已停止；再按「播放」會從' + (st.queue[st.pos] ? st.queue[st.pos].no : '原處') + '接著讀。' : '');
    buttons();
  }
  function step(d) {
    if (!st.queue.length) return;
    st.pos = Math.max(0, Math.min(st.queue.length - 1, st.pos + d));
    st.chunk = 0;
    save();
    if (st.playing && !st.paused) { synth.cancel(); speakCurrent(); } else { mark(st.queue[st.pos].id); status(); }
  }

  // ---------- 畫面 ----------
  let lastMarkedId = null;
  // 2027-01-01 Arny：邊朗讀，畫面中間出現正在朗讀的條文
  function nowCard() {
    let el = $('ttsNow');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ttsNow'; el.className = 'tts-now'; el.hidden = true;
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="tts-now-head"></div><div class="tts-now-body"></div><div class="tts-now-foot"></div>';
    document.body.appendChild(el);
    return el;
  }
  function showNow() {
    const a = st.queue[st.pos];
    const el = nowCard();
    if (!a || (!st.playing && !st.paused)) { el.hidden = true; return; }
    const lawName = (st.law && st.law.name) || '';
    el.querySelector('.tts-now-head').textContent =
      (st.paused ? '⏸ 已暫停　' : '🔊 朗讀中　') + lawName + ' ' + a.no + (a.title ? '【' + a.title + '】' : '');
    el.querySelector('.tts-now-body').textContent = a.chunks[st.chunk] || '';
    el.querySelector('.tts-now-foot').textContent = (st.pos + 1) + '／' + st.queue.length + ' 條';
    el.hidden = false;
  }
  function hideNow() { const el = $('ttsNow'); if (el) el.hidden = true; }
  function mark(id) {
    document.querySelectorAll('.article-card.tts-reading').forEach((c) => c.classList.remove('tts-reading'));
    if (!id) { lastMarkedId = null; hideNow(); return; }
    const App = window.SixLawsApp;
    if (App && App.currentLawId() !== st.lawId) { showNow(); return; }
    const card = document.querySelector(`.article-card[data-art-id="${CSS.escape(id)}"]`);
    if (card) {
      card.classList.add('tts-reading');
      // 換條時捲到畫面中間；同一條讀下一段不重捲，避免畫面跳動
      if (id !== lastMarkedId) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    lastMarkedId = id;
    showNow();
  }
  function status(msg) {
    const el = $('ttsStatus');
    if (!el) return;
    if (msg != null && msg !== undefined && msg !== '') { el.textContent = msg; return; }
    const a = st.queue[st.pos];
    if (!a) { el.textContent = ''; return; }
    const what = st.paused ? '已暫停：' : st.playing ? '朗讀中：' : '下一條：';
    el.textContent = `${what}${a.no}${a.title ? '【' + a.title + '】' : ''}（${st.pos + 1}／${st.queue.length}）`;
  }
  function buttons() {
    const p = $('ttsPlay'), z = $('ttsPause');
    if (!p) return;
    p.textContent = st.paused ? '▶ 繼續' : '▶ 播放';
    p.disabled = st.playing && !st.paused;
    z.disabled = !st.playing || st.paused;
    $('ttsStop').disabled = !st.playing && !st.paused;
    const b = $('btnTTS');
    if (b) b.classList.toggle('active', st.playing && !st.paused);
  }
  function readForm() {
    st.lawId = $('ttsLaw').value || st.lawId;
    st.scope = $('ttsScope').value || 'all';
    st.from = $('ttsFrom').value.trim();
    st.to = $('ttsTo').value.trim();
    st.rate = Number($('ttsRate').value) || 1;
    st.voiceURI = $('ttsVoice').value || '';
  }

  async function fillScope() {
    await ensureLaw();
    const sel = $('ttsScope');
    sel.innerHTML = '<option value="all">全部條文</option>' + chapterOptions(st.law);
    sel.value = [...sel.options].some((o) => o.value === st.scope) ? st.scope : 'all';
    st.scope = sel.value;
  }

  function rangeChanged() {
    // 範圍或法規改變：從頭開始（保留在新範圍內的位置）
    if (st.playing || st.paused) stop();
    readForm();
    st.queue = buildQueue();
    const k = st.queue.findIndex((a) => a.id === (load().posKey || ''));
    st.pos = k >= 0 ? k : 0; st.chunk = 0;
    save();
    status(st.queue.length ? '' : '所選範圍沒有可朗讀的條文。');
    if (st.queue.length) status();
  }

  async function open() {
    let panel = $('ttsPanel');
    if (panel) { panel.hidden = !panel.hidden; return; }
    const saved = load();
    Object.assign(st, {
      scope: saved.scope || 'all', from: saved.from || '', to: saved.to || '',
      rate: saved.rate || 1, voiceURI: saved.voiceURI || ''
    });
    const App = window.SixLawsApp;
    const cur = App && App.currentLawId();
    const exam = await loadExamLaws();
    st.lawId = saved.lawId || cur || (exam[0] && exam[0].id) || 'civil';
    if (saved.lawId && cur && saved.lawId !== cur) { st.lawId = cur; st.scope = 'all'; st.from = ''; st.to = ''; }
    const opts = exam.slice();
    if (cur && !opts.some((l) => l.id === cur)) opts.unshift({ id: cur, name: App.lawName(cur), n: 0 });
    if (!opts.some((l) => l.id === st.lawId)) opts.unshift({ id: st.lawId, name: App ? App.lawName(st.lawId) : st.lawId, n: 0 });

    panel = document.createElement('div');
    panel.id = 'ttsPanel';
    panel.className = 'tts-panel';
    panel.innerHTML = `
      <div class="tts-head"><b>🔊 條文朗讀</b><span class="tts-sub">讀條號、要旨與條文，畫面中間同步顯示</span><button class="tts-x" id="ttsClose" title="關閉（停止朗讀）">✕</button></div>
      <label>法規<select id="ttsLaw">${opts.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}${l.n ? `（國考引用 ${l.n}）` : ''}</option>`).join('')}</select></label>
      <label>範圍<select id="ttsScope"></select></label>
      <div class="tts-row"><label>從第<input id="ttsFrom" inputmode="text" placeholder="例 ${window.__EDITION__ === 'labor' ? '11' : '125'}"></label><label>到第<input id="ttsTo" inputmode="text" placeholder="例 ${window.__EDITION__ === 'labor' ? '24' : '147'}">條</label></div>
      <div class="tts-row"><label>語速<select id="ttsRate">${[0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.8, 2].map((r) => `<option value="${r}">${r}×</option>`).join('')}</select></label>
        <label class="tts-voice">語音<select id="ttsVoice"></select></label></div>
      <div class="tts-btns">
        <button id="ttsPrev" title="上一條">⏮</button>
        <button id="ttsPlay" class="primary">▶ 播放</button>
        <button id="ttsPause">⏸ 暫停</button>
        <button id="ttsStop">⏹ 停止</button>
        <button id="ttsNext" title="下一條">⏭</button>
        <button id="ttsRestart" title="從所選範圍第一條重新開始">↺ 從頭</button>
      </div>
      <div class="tts-status" id="ttsStatus"></div>`;
    document.body.appendChild(panel);
    $('ttsLaw').value = st.lawId;
    $('ttsFrom').value = st.from; $('ttsTo').value = st.to;
    $('ttsRate').value = String(st.rate);
    fillVoices();
    if (synth && 'onvoiceschanged' in synth) synth.addEventListener('voiceschanged', fillVoices);
    await fillScope();
    st.queue = buildQueue();
    const curKey = App && App.currentArtKey ? App.currentArtKey() : null;
    const curAid = curKey && curKey.split(':')[0] === st.lawId ? curKey.split(':')[1] : null;
    const k = curAid ? st.queue.findIndex((a) => a.id === curAid) : st.queue.findIndex((a) => a.id === saved.posKey);
    st.pos = k >= 0 ? k : 0;
    status(); buttons();
    if (!synth) status('此瀏覽器不支援語音朗讀。');

    $('ttsClose').onclick = () => { stop(); panel.hidden = true; };
    $('ttsPlay').onclick = () => play(false);
    $('ttsPause').onclick = pause;
    $('ttsStop').onclick = stop;
    $('ttsPrev').onclick = () => step(-1);
    $('ttsNext').onclick = () => step(1);
    $('ttsRestart').onclick = () => { stop(); play(true); };
    $('ttsLaw').onchange = async () => { stop(); st.lawId = $('ttsLaw').value; st.scope = 'all'; await fillScope(); $('ttsFrom').value = ''; $('ttsTo').value = ''; rangeChanged(); };
    $('ttsScope').onchange = rangeChanged;
    $('ttsFrom').onchange = rangeChanged;
    $('ttsTo').onchange = rangeChanged;
    $('ttsRate').onchange = () => { readForm(); save(); if (st.playing && !st.paused) { synth.cancel(); speakCurrent(); } };
    $('ttsVoice').onchange = () => { readForm(); save(); if (st.playing && !st.paused) { synth.cancel(); speakCurrent(); } };
  }

  // 頁面關閉時停止
  window.addEventListener('pagehide', () => { if (synth) synth.cancel(); });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#btnTTS')) return;
    // v252：朗讀中再按頁首🔊＝停止朗讀（條文與參考資料都停）並收面板，不只是收面板
    if (st.playing || st.paused || ref.playing || ref.paused) {
      stop(); refStop();
      const panel = $('ttsPanel'); if (panel) panel.hidden = true;
      if (window.__toast) window.__toast('🔊 已停止朗讀');
      return;
    }
    open();
  });

  /* ===== 參考資料朗讀（v180）：右欄判決/憲釋/大法庭/函釋、立法理由、比較法譯文 =====
     每則右上角 🔊 整則朗讀；選取文字浮出「🔊 朗讀選取」；底部控制列暫停/繼續/停止/語速。
     比較法優先讀中文譯文（.fx-zh/.fx-kr），無譯文才讀原文並依 lang 選語音。 */
  const ref = { queue: [], pos: 0, playing: false, paused: false, token: 0, title: '', el: null };
  const REF_SEL = '.ruling-item, .ip-item, .fx-art, .fx-entry, .hist-reason, .bk-ref li, .bk-notes li, .issue-item';

  function cleanCloneText(el, fx) {
    const c = el.cloneNode(true);
    c.querySelectorAll('button, .phl-notes, .ruling-tools, .ruling-note, .ip-foot, .fx-src, .fx-nozh, .ref-tts-btn').forEach((n) => n.remove());
    if (fx) {
      const zh = [...c.querySelectorAll('.fx-zh, .fx-kr')].map((n) => n.textContent.trim()).filter(Boolean);
      if (zh.length) {
        const head = (c.querySelector('.fx-h') || {}).textContent || '';
        return [{ text: head.replace(/原文\s*↗|韓文原文\s*↗/g, '').trim(), lang: 'zh-TW' }]
          .concat(zh.map((t) => ({ text: t, lang: 'zh-TW' })));
      }
      const orig = [...c.querySelectorAll('.fx-de, .fx-ja')];
      if (orig.length) return orig.map((n) => ({ text: n.textContent.trim(), lang: n.getAttribute('lang') || 'zh-TW' })).filter((s) => s.text);
    }
    return [{ text: c.textContent.replace(/\s+/g, ' ').trim(), lang: 'zh-TW' }];
  }
  function refBar() {
    let bar = $('refTtsBar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'refTtsBar'; bar.className = 'ref-tts-bar'; bar.hidden = true;
    bar.innerHTML = `<span class="ref-tts-title"></span>
      <button data-ref-tts="pause">⏸ 暫停</button><button data-ref-tts="stop">⏹ 停止</button>
      <label>語速<select data-ref-tts-rate>${[0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.8, 2].map((r) => `<option value="${r}">${r}×</option>`).join('')}</select></label>`;
    document.body.appendChild(bar);
    bar.querySelector('[data-ref-tts="pause"]').onclick = refPauseToggle;
    bar.querySelector('[data-ref-tts="stop"]').onclick = () => refStop(true);
    bar.querySelector('[data-ref-tts-rate]').onchange = (e) => {
      st.rate = Number(e.target.value) || 1; save();
      if (ref.playing && !ref.paused) { synth.cancel(); refSpeak(); }
    };
    return bar;
  }
  function refUI() {
    const bar = refBar();
    bar.hidden = !ref.playing && !ref.paused;
    bar.querySelector('.ref-tts-title').textContent = (ref.paused ? '已暫停：' : '朗讀中：') + ref.title;
    bar.querySelector('[data-ref-tts="pause"]').textContent = ref.paused ? '▶ 繼續' : '⏸ 暫停';
    bar.querySelector('[data-ref-tts-rate]').value = String(st.rate || 1);
    document.querySelectorAll('.ref-tts-reading').forEach((n) => n.classList.remove('ref-tts-reading'));
    if ((ref.playing || ref.paused) && ref.el) ref.el.classList.add('ref-tts-reading');
  }
  function refSpeak() {
    const tok = ++ref.token;
    const seg = ref.queue[ref.pos];
    if (!seg) { refStop(false); return; }
    refUI();
    const u = new SpeechSynthesisUtterance(seg.text);
    u.lang = seg.lang || 'zh-TW'; u.rate = st.rate || 1;
    const vs = synth.getVoices();
    const v = /^zh/i.test(u.lang)
      ? (vs.find((x) => x.voiceURI === st.voiceURI) || zhVoices()[0])
      : vs.find((x) => x.lang && x.lang.toLowerCase().startsWith(u.lang.toLowerCase().slice(0, 2)));
    if (v) { u.voice = v; u.lang = v.lang; }
    u.onend = () => { if (tok === ref.token && ref.playing && !ref.paused) { ref.pos++; refSpeak(); } };
    u.onerror = (e) => {
      if (tok !== ref.token || (e && (e.error === 'interrupted' || e.error === 'canceled'))) return;
      ref.pos++; if (ref.playing && !ref.paused) setTimeout(refSpeak, 50);
    };
    synth.speak(u);
  }
  function speakSegments(segs, title, el) {
    if (!synth) { (window.__toast||alert)('此瀏覽器不支援語音朗讀。'); return; }
    stop(); // 停條文朗讀，避免重疊
    const saved = load(); if (saved.rate) st.rate = saved.rate;
    if (saved.voiceURI) st.voiceURI = saved.voiceURI;
    ref.queue = [];
    segs.forEach((s) => chunksOf(String(s.text).replace(/🔊/g, '')).forEach((t) => ref.queue.push({ text: t, lang: s.lang })));
    if (!ref.queue.length) return;
    ref.pos = 0; ref.title = title || '參考資料'; ref.el = el || null;
    ref.playing = true; ref.paused = false;
    synth.cancel(); refSpeak();
  }
  function refPauseToggle() {
    if (ref.paused) { ref.paused = false; ref.playing = true; synth.cancel(); refSpeak(); }
    else if (ref.playing) { ref.paused = true; ref.token++; synth.cancel(); refUI(); }
  }
  function refStop(announce) {
    ref.token++; if (synth) synth.cancel();
    ref.playing = false; ref.paused = false; ref.queue = []; ref.pos = 0;
    refUI();
  }
  function refTitle(el) {
    const h = el.querySelector('.ruling-no, .ip-no, .fx-h, .fx-sys');
    if (el.classList.contains('hist-reason')) return '立法／修正理由';
    return ((h && h.textContent) || el.textContent || '參考資料').replace(/\s+/g, ' ').trim().slice(0, 40);
  }
  function addRefButtons(root) {
    (root || document).querySelectorAll(REF_SEL).forEach((el) => {
      if (el.dataset.refTts) return;
      if (el.classList.contains('fx-entry') && el.querySelector('.fx-art')) return; // 條目內已有各條按鈕
      el.dataset.refTts = '1';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ref-tts-btn'; b.textContent = '🔊';
      b.title = '朗讀這一則參考資料（可暫停、停止、調語速）';
      b.onclick = (e) => {
        e.preventDefault(); e.stopPropagation();
        const fx = el.classList.contains('fx-art') || el.classList.contains('fx-entry');
        speakSegments(cleanCloneText(el, fx), refTitle(el), el);
      };
      const host = el.querySelector('.ruling-tools') || el.querySelector('.ruling-head') ||
        el.querySelector('summary') || el.querySelector('.fx-h') || el;
      host.appendChild(b);
    });
  }
  // 選取朗讀：參考資料區選字後浮出按鈕
  let selBtn = null;
  function hideSelBtn() { if (selBtn) { selBtn.remove(); selBtn = null; } }
  document.addEventListener('mouseup', () => setTimeout(maybeSelBtn, 10));
  document.addEventListener('touchend', () => setTimeout(maybeSelBtn, 350));
  function maybeSelBtn() {
    hideSelBtn();
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length < 2 || !sel.rangeCount) return;
    const node = sel.getRangeAt(0).commonAncestorContainer;
    const el = (node.nodeType === 1 ? node : node.parentElement);
    if (!el || !el.closest(REF_SEL + ', .article-card')) return;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    selBtn = document.createElement('button');
    selBtn.className = 'ref-tts-sel'; selBtn.textContent = '🔊 朗讀選取';
    selBtn.style.left = Math.max(8, r.left) + 'px';
    selBtn.style.top = Math.max(8, r.top - 38) + 'px';
    selBtn.onclick = () => { hideSelBtn(); speakSegments([{ text, lang: 'zh-TW' }], '選取文字', null); };
    document.body.appendChild(selBtn);
    setTimeout(hideSelBtn, 6000);
  }
  new MutationObserver((ms) => {
    if (ms.some((m) => m.addedNodes.length)) addRefButtons(document);
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState !== 'loading') addRefButtons(document);
  else document.addEventListener('DOMContentLoaded', () => addRefButtons(document));

  window.SixLawsTTS = { open, play, pause, stop, speakSegments, refStop, _st: st, _ref: ref };
})();
