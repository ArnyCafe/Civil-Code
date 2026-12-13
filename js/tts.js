/* =========================================================
   SixLawsTTS - 條文朗讀（只讀條號與條文）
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
      q.push({ id: it.id, no: noText(it.no), chunks: [noText(it.no) + '。'].concat(chunks) });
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
  function mark(id) {
    document.querySelectorAll('.article-card.tts-reading').forEach((c) => c.classList.remove('tts-reading'));
    if (!id) return;
    const App = window.SixLawsApp;
    if (App && App.currentLawId() !== st.lawId) return;
    const card = document.querySelector(`.article-card[data-art-id="${CSS.escape(id)}"]`);
    if (card) {
      card.classList.add('tts-reading');
      const r = card.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight - 140) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
  function status(msg) {
    const el = $('ttsStatus');
    if (!el) return;
    if (msg != null && msg !== undefined && msg !== '') { el.textContent = msg; return; }
    const a = st.queue[st.pos];
    if (!a) { el.textContent = ''; return; }
    const what = st.paused ? '已暫停：' : st.playing ? '朗讀中：' : '下一條：';
    el.textContent = `${what}${a.no}（${st.pos + 1}／${st.queue.length}）`;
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
      <div class="tts-head"><b>🔊 條文朗讀</b><span class="tts-sub">只讀條號與條文</span><button class="tts-x" id="ttsClose" title="關閉（停止朗讀）">✕</button></div>
      <label>法規<select id="ttsLaw">${opts.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}${l.n ? `（國考引用 ${l.n}）` : ''}</option>`).join('')}</select></label>
      <label>範圍<select id="ttsScope"></select></label>
      <div class="tts-row"><label>從第<input id="ttsFrom" inputmode="text" placeholder="例 125"></label><label>到第<input id="ttsTo" inputmode="text" placeholder="例 147">條</label></div>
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
    const k = st.queue.findIndex((a) => a.id === saved.posKey);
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
    if (e.target.closest('#btnTTS')) open();
  });

  window.SixLawsTTS = { open, play, pause, stop, _st: st };
})();
