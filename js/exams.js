/* ==========================================================================
   SixLawsExams - 歷屆律師考試試題（考選部考畢試題）
   第一試：綜合法學選擇題（附標準答案，可作答、計分、錯題複習）
   第二試：申論題（可寫作答筆記）
   條文 ↔ 考題：題目或選項明文引用之條文（如「民法第 184 條」）
   ========================================================================== */
(function (global) {
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const LETTERS = 'ABCDE';
  let index = null;
  let refs = null;
  const papers = new Map();
  const pending = new Map();

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadData(name, globalName, key) {
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch(`./data/exams/${name}.json`);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    try {
      await loadScript(`./data/exams/${name}.js`);
      const g = global[globalName];
      return key ? (g && g[key]) : g;
    } catch (_) {
      return null;
    }
  }

  async function loadIndex() {
    if (!index) index = (await loadData('index', '__EXAM_INDEX__')) || [];
    return index;
  }
  async function loadRefs() {
    if (!refs) refs = (await loadData('refs', '__EXAM_REFS__')) || {};
    return refs;
  }
  function loadPaper(id) {
    if (papers.has(id)) return Promise.resolve(papers.get(id));
    if (pending.has(id)) return pending.get(id);
    global.__EXAMS__ = global.__EXAMS__ || {};
    const p = loadData(id, '__EXAMS__', id).then((d) => {
      papers.set(id, d);
      pending.delete(id);
      return d;
    });
    pending.set(id, p);
    return p;
  }
  async function loadAll(onProgress) {
    const idx = await loadIndex();
    let done = 0;
    for (let i = 0; i < idx.length; i += 8) {
      await Promise.all(idx.slice(i, i + 8).map((m) => loadPaper(m.id)));
      done = Math.min(idx.length, i + 8);
      if (onProgress) onProgress(done, idx.length);
    }
    return idx.map((m) => papers.get(m.id)).filter(Boolean);
  }

  // 各法「考古題」分頁：bylaw = {lawId: [[pid, n, [[art, flag], …]], …]}；flag e=題目引用 c=編者校訂 i=推定
  let bylaw = null;
  let qneed = null;
  async function loadBylaw() {
    if (bylaw) return bylaw;
    bylaw = (await loadData('bylaw', '__EXAM_BYLAW__')) || {};
    qneed = new Map();
    for (const [lid, list] of Object.entries(bylaw)) {
      for (const [pid, n, arts] of list) {
        const k = qid(pid, n);
        if (!qneed.has(k)) qneed.set(k, []);
        for (const [a, f] of arts) qneed.get(k).push([`${lid}:${a}`, f]);
      }
    }
    return bylaw;
  }
  function lawCount(lawId) { return bylaw && bylaw[lawId] ? bylaw[lawId].length : 0; }
  function lawList(lawId) { return (bylaw && bylaw[lawId]) || []; }
  const FLAG = { e: ['題目引用', '題目、選項或參考法條明文引用'], c: ['校訂', '編者逐題校訂'], i: ['推定', '依題目用語比對條文內容推定，僅供參考'] };
  function needChips(id, curLaw, lawName) {
    const list = (qneed && qneed.get(id)) || [];
    if (!list.length) return '<div class="exam-need"><span class="exam-need-h">解題法條</span><span class="exam-need-none">（未能推定，請依題意查閱）</span></div>';
    const sorted = list.slice().sort((a, b) => (b[0].startsWith(curLaw + ':') ? 1 : 0) - (a[0].startsWith(curLaw + ':') ? 1 : 0));
    return `<div class="exam-need"><span class="exam-need-h">解題法條</span>${sorted.map(([k, f]) => {
      const [l, a] = k.split(':');
      const del = l === 'civil' && ['981','990','833','1030'].includes(a) ? '（修正前）' : '';
      return `<button class="exam-ref need-${f}" data-exam-ref="${esc(k)}" title="${esc(FLAG[f][1])}・點選展開條文">${esc(lawName(l))} §${esc(a)}${del}<span class="need-flag">${FLAG[f][0]}</span></button>`;
    }).join('')}</div>`;
  }

  function meta(id) { return (index || []).find((m) => m.id === id) || null; }
  function countFor(key) { return refs && refs[key] ? refs[key].length : 0; }

  function paperLabel(m, short) {
    if (!m) return '';
    const subj = short ? shortSubject(m.subject) : m.subject;
    const tag = m.cls || (m.src ? '類科' + String(m.src).split('/')[1] : '');
    if (m.cat) return `${m.roc} 年${m.cat}・${subj}${tag ? '（' + tag + '）' : ''}`;
    const t = m.test === 1 ? '一試' : '二試';
    return `${m.roc} 年律師${t}・${subj}`;
  }
  function shortSubject(s) {
    s = s.replace(/^綜合法學（[一二]）/, '');
    if (s.startsWith('（') && s.endsWith('）')) s = s.slice(1, -1);
    const open = (s.match(/（/g) || []).length, close = (s.match(/）/g) || []).length;
    if (open > close) s += '）'.repeat(open - close);
    return s
      .replace(/^民法與民事訴訟法（民法部分）$/, '民法與民訴（民法）')
      .replace(/^民法與民事訴訟法（民事訴訟法及民法與民事訴訟法綜合題部分）$/, '民法與民訴（民訴及綜合）');
  }

  // 正確答案可能是一個字母，也可能是多選（如 "BD"）或送分（"#"／"*"）
  function isCorrect(q, pick) {
    if (!q.a || !pick) return null;
    if (/[#*]/.test(q.a)) return true;
    return q.a.includes(pick);
  }

  function qid(pid, n) { return `${pid}#${n}`; }

  function refChips(q, lawName) {
    if (!q.refs || !q.refs.length) return '';
    return `<div class="exam-refs">${q.refs.map((k) => {
      const [l, a] = k.split(':');
      return `<button class="exam-ref" data-exam-ref="${esc(k)}" title="展開條文">📖 ${esc(lawName(l))} §${esc(a)}</button>`;
    }).join('')}</div>`;
  }

  function isEssayBox(q) { return !(q.o && q.o.length); }
  // 單題答案匯出文字（.md）：題目出處＋題目＋答案；匯入時 parseImportedAnswer 只取答案段
  function exportAnswerText(paper, q, answer) {
    return `# ${paperLabel(paper)}・第 ${q.n} 題\n\n## 題目\n\n${String(q.q || '').trim()}\n\n## 答案\n\n${String(answer || '').trim()}\n`;
  }
  function parseImportedAnswer(text) {
    const t = String(text || '').replace(/\r\n?/g, '\n');
    const m = t.match(/^##\s*答案\s*$/m);
    return (m ? t.slice(m.index + m[0].length) : t).trim();
  }
  function formatEssay(text) {
    const parts = String(text).split('【參考法條】');
    const body = esc(parts[0]).replace(/\n/g, '<br>');
    const app = parts[1] ? `<details class="exam-appendix"><summary>參考法條</summary><div>${esc(parts[1].trim()).replace(/\n/g, '<br>')}</div></details>` : '';
    return body + app;
  }

  /**
   * 一題的 HTML。opts.mark = Storage 的作答紀錄；opts.reveal = 是否直接顯示答案；opts.showSource = 顯示出處（條文面板用）
   */
  function questionHTML(paper, q, opts = {}) {
    const id = qid(paper.id, q.n);
    const mark = opts.mark || {};
    const pick = mark.pick;
    const reveal = opts.reveal || Boolean(pick);
    const src = opts.showSource ? `<button class="exam-src" data-exam-open="${esc(paper.id)}" data-exam-q="${q.n}" title="開啟整份試卷">${esc(paperLabel(paper, true))} ›</button>` : '';
    const star = `<button class="exam-star${mark.star ? ' on' : ''}" data-exam-star="${esc(id)}" title="標記此題">${mark.star ? '★' : '☆'}</button>`;
    let body = '';
    let status = '';
    if (q.o && q.o.length) {
      body = `<ol class="exam-opts">${q.o.map((o, i) => {
        const L = LETTERS[i];
        let cls = '';
        if (reveal && q.a) {
          if (q.a.includes(L) || /[#*]/.test(q.a)) cls = ' correct';
          else if (pick === L) cls = ' wrong';
        } else if (pick === L) cls = ' picked';
        return `<li class="exam-opt${cls}" data-exam-pick="${esc(id)}" data-opt="${L}"><span class="exam-letter">${L}</span><span>${esc(o)}</span></li>`;
      }).join('')}</ol>`;
      if (q.a) {
        const ok = isCorrect(q, pick);
        if (pick) status = `<span class="exam-result ${ok ? 'ok' : 'ng'}">${ok ? '✓ 答對' : `✗ 答錯（你選 ${esc(pick)}）`}・答案 ${esc(q.a)}</span>`;
        else if (reveal) status = `<span class="exam-result">答案 ${esc(q.a)}</span>`;
        else status = `<button class="exam-reveal" data-exam-reveal="${esc(id)}">看答案</button>`;
      }
    } else {
      body = `<div class="exam-essay">${formatEssay(q.q)}</div>`;
    }
    const stem = (q.o && q.o.length) ? `<div class="exam-stem">${esc(q.q)}</div>` : '';
    const answer = mark.answer || '';
    const answerBox = isEssayBox(q) ? `<div class="exam-answer" data-answer-box="${esc(id)}">
      <div class="exam-answer-head"><span>✍️ 我的答案</span><span class="exam-answer-tools"><button data-exam-answer-export="${esc(id)}" title="匯出本題答案為 .md 檔">匯出</button><button data-exam-answer-import="${esc(id)}" title="匯入 .md／.txt 檔為本題答案">匯入</button></span></div>
      <textarea data-exam-answer="${esc(id)}" placeholder="在此寫申論答案，自動存本機；也可先在電腦打好，再按「匯入」帶進來。">${esc(answer)}</textarea>
    </div>` : '';
    const note = mark.note || '';
    const noteOpen = opts.noteOpen || Boolean(note);
    const isEssay = !(q.o && q.o.length);
    return `<div data-src="${opts.showSource ? 1 : 0}" class="exam-q${pick && q.a ? (isCorrect(q, pick) ? ' is-ok' : ' is-ng') : ''}" data-qid="${esc(id)}" id="exq-${esc(id.replace('#', '-'))}">
      <div class="exam-q-head"><span class="exam-no">${isEssay ? '第 ' + q.n + ' 題' : q.n + '.'}</span>${src}<span class="exam-q-tools">${status}${star}<button class="exam-note-btn${note ? ' on' : ''}" data-exam-note-toggle="${esc(id)}" title="${isEssay ? '寫作答筆記' : '寫筆記'}">📝</button></span></div>
      ${stem}${body}
      ${opts.need ? needChips(id, opts.need, opts.lawName || ((x) => x)) : refChips(q, opts.lawName || ((x) => x))}
      <div class="exam-ref-box" data-ref-box="${esc(id)}"></div>
      ${answerBox}
      <div class="exam-note${noteOpen ? '' : ' hidden'}" data-note-box="${esc(id)}"><textarea data-exam-note="${esc(id)}" placeholder="${isEssay ? '作答架構、爭點、參考條文與實務見解…' : '筆記：為什麼選這個、易混淆之處…'}">${esc(note)}</textarea></div>
    </div>`;
  }

  /** 條文卡片「🎯 考題」面板：列出明文引用本條的歷屆考題 */
  async function articlePanelHTML(key, getMark, lawName) {
    const r = await loadRefs();
    const list = (r[key] || []).slice();
    if (!list.length) return '<div class="empty-hint" style="padding:10px;">歷屆考題尚無明文引用本條。</div>';
    await loadIndex();
    const items = [];
    for (const [pid, n] of list) {
      const paper = await loadPaper(pid);
      const q = paper && paper.qs.find((x) => x.n === n);
      if (!q) continue;
      items.push({ paper, q, n });
    }
    // 右邊考題以年份標示（新→舊），不分科
    items.sort((a, b) => (b.paper.roc || 0) - (a.paper.roc || 0) || String(a.paper.id).localeCompare(String(b.paper.id)) || a.n - b.n);
    let out = '', lastYear = null;
    for (const { paper, q, n } of items) {
      if (paper.roc !== lastYear) {
        lastYear = paper.roc;
        const cnt = items.filter((x) => x.paper.roc === lastYear).length;
        out += `<div class="search-group-title exam-year-head">${esc(String(lastYear))} 年（${cnt} 題）</div>`;
      }
      out += questionHTML(paper, q, { mark: getMark(qid(paper.id, n)), showSource: true, lawName });
    }
    return `<div class="exam-panel-hint">歷屆考題中，題目或選項明文引用本條者（${items.length} 題），依年份排列。選擇題可直接作答。</div>${out}`;
  }

  /** 錯題、★ 標記題的清單 */
  async function collectMarked(marks, kind) {
    const items = [];
    for (const [id, v] of Object.entries(marks)) {
      const [pid, n] = id.split('#');
      if (kind === 'star' && !v.star) continue;
      if (kind === 'wrong' && !v.pick) continue;
      const paper = await loadPaper(pid);
      const q = paper && paper.qs.find((x) => x.n === Number(n));
      if (!q) continue;
      if (kind === 'wrong' && isCorrect(q, v.pick) !== false) continue;
      items.push({ paper, q, t: v.updatedAt || 0 });
    }
    items.sort((a, b) => b.t - a.t);
    return items;
  }

  function stats(paper, getMark) {
    let answered = 0, correct = 0;
    for (const q of paper.qs) {
      const m = getMark(qid(paper.id, q.n));
      if (m && m.pick && q.a) {
        answered++;
        if (isCorrect(q, m.pick)) correct++;
      }
    }
    return { answered, correct, total: paper.qs.filter((q) => q.a).length };
  }

  function statsFromMarks(m, marks) {
    // 不載入試卷，只用作答紀錄估算進度（側欄用）
    let answered = 0;
    const pre = m.id + '#';
    for (const [id, v] of Object.entries(marks)) if (v.pick && id.startsWith(pre)) answered++;
    return { answered, total: m.n };
  }

  function search(allPapers, tokens, limit = 200) {
    const hits = [];
    for (const p of allPapers) {
      for (const q of p.qs) {
        const hay = q.q + ' ' + (q.o || []).join(' ');
        if (tokens.every((t) => hay.includes(t))) {
          hits.push({ paper: p, q });
          if (hits.length >= limit) return hits;
        }
      }
    }
    return hits;
  }

  global.SixLawsExams = {
    loadIndex, loadRefs, loadPaper, loadAll, meta, countFor, loadBylaw, lawCount, lawList, paperLabel, shortSubject,
    questionHTML, articlePanelHTML, collectMarked, stats, statsFromMarks, isCorrect, search, qid, exportAnswerText, parseImportedAnswer,
    get index() { return index; }
  };
})(window);
