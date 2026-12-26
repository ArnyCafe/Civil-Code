/* ==========================================================================
   SixLawsEngine - Law Data Loader, Shorthand Parser, Highlight + Cross-Ref Renderer
   ========================================================================== */

(function (global) {
  const lawCache = new Map();
  const loadingPromises = new Map();
  const historyCache = new Map();
  const historyPromises = new Map();

  const CIRCLED_NUMS = [
    '', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
    '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'
  ];

  function escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error('Failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadIndex() {
    if (global.__LAWS_INDEX__) return global.__LAWS_INDEX__;
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('./data/index.json');
        if (res.ok) {
          global.__LAWS_INDEX__ = await res.json();
          return global.__LAWS_INDEX__;
        }
      } catch (_) {}
    }
    await loadScript('./data/index.js');
    return global.__LAWS_INDEX__;
  }

  async function loadTaxonomy() {
    if (global.__TAXONOMY__) return global.__TAXONOMY__;
    try {
      if (location.protocol !== 'file:') {
        const res = await fetch('./data/taxonomy.json');
        if (res.ok) { global.__TAXONOMY__ = await res.json(); return global.__TAXONOMY__; }
      }
      await loadScript('./data/taxonomy.js');
    } catch (_) {}
    return global.__TAXONOMY__ || null;
  }

  async function loadSearchIndex() {
    if (global.__SEARCH_INDEX__) return global.__SEARCH_INDEX__;
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('./data/search-index.json');
        if (res.ok) {
          global.__SEARCH_INDEX__ = await res.json();
          return global.__SEARCH_INDEX__;
        }
      } catch (_) {}
    }
    await loadScript('./data/search-index.js');
    return global.__SEARCH_INDEX__;
  }

  async function loadLaw(lawId) {
    if (lawCache.has(lawId)) return lawCache.get(lawId);
    if (global.__LAW_DATA__ && global.__LAW_DATA__[lawId]) {
      const d = hydrateLaw(global.__LAW_DATA__[lawId]);
      lawCache.set(lawId, d);
      return d;
    }
    if (loadingPromises.has(lawId)) return loadingPromises.get(lawId);

    const p = (async () => {
      try {
        let data = null;
        if (location.protocol !== 'file:') {
          // 一次短暫網路/SW 失敗不應讓該法整段工作階段都載不進來：
          // 失敗後以 cache-bust 重試一次，再退回 .js 備援。
          for (const suffix of ['', `?t=${Date.now()}`]) {
            try {
              const res = await fetch(`./data/laws/${lawId}.json${suffix}`, { cache: 'no-cache' });
              if (res.ok) { data = await res.json(); break; }
            } catch (_) {}
          }
        }
        if (!data) {
          try {
            await loadScript(`./data/laws/${lawId}.js`);
            data = global.__LAW_DATA__ && global.__LAW_DATA__[lawId];
          } catch (_) {}
        }
        if (!data) throw new Error('法規資料暫時載入不了，請檢查網路後再點一次。');
        const hydrated = hydrateLaw(data);
        lawCache.set(lawId, hydrated);
        return hydrated;
      } finally {
        // 成功或失敗都清掉 in-flight 紀錄，失敗不快取，下次點擊可重試。
        loadingPromises.delete(lawId);
      }
    })();

    loadingPromises.set(lawId, p);
    return p;
  }

  function hydrateLaw(data) {
    if (data._artMap) return data;
    const artMap = new Map();
    const artList = [];
    for (let i = 0; i < data.items.length; i++) {
      const it = data.items[i];
      if (it.t === 'A') {
        artMap.set(it.id, it);
        artList.push(it);
      }
    }
    data._artMap = artMap;
    data._artList = artList;
    return data;
  }

  function getCachedArticle(lawId, artId) {
    const law = lawCache.get(lawId);
    if (!law) return null;
    return law._artMap.get(artId) || null;
  }

  async function loadHistory(lawId) {
    if (historyCache.has(lawId)) return historyCache.get(lawId);
    if (global.__LAW_HISTORY__ && global.__LAW_HISTORY__[lawId]) {
      const h = global.__LAW_HISTORY__[lawId];
      historyCache.set(lawId, h);
      return h;
    }
    if (historyPromises.has(lawId)) return historyPromises.get(lawId);

    const p = (async () => {
      let data = null;
      if (location.protocol !== 'file:') {
        try {
          const res = await fetch(`./data/history/${lawId}.json`);
          if (res.ok) data = await res.json();
        } catch (_) {}
      }
      if (!data) {
        try {
          await loadScript(`./data/history/${lawId}.js`);
          data = global.__LAW_HISTORY__ && global.__LAW_HISTORY__[lawId];
        } catch (_) {}
      }
      const out = data || {};
      historyCache.set(lawId, out);
      historyPromises.delete(lawId);
      return out;
    })();
    historyPromises.set(lawId, p);
    return p;
  }

  // Tokenize multi-keyword query: space-separated AND tokens + optional "-exclude"
  function parseMultiQuery(raw) {
    const parts = (raw || '').trim().replace(/　/g, ' ').split(/\s+/).filter(Boolean);
    const includes = [];
    const excludes = [];
    for (const p of parts) {
      if (p.startsWith('-') && p.length > 1) {
        excludes.push(p.slice(1).toLowerCase());
      } else {
        includes.push(p.toLowerCase());
      }
    }
    return { includes, excludes };
  }

  function matchesMultiQuery(haystack, parsed) {
    if (!parsed || (!parsed.includes.length && !parsed.excludes.length)) return true;
    const low = (haystack || '').toLowerCase();
    for (const tok of parsed.includes) {
      if (!low.includes(tok)) return false;
    }
    for (const ex of parsed.excludes) {
      if (low.includes(ex)) return false;
    }
    return true;
  }

  function highlightQueryHTML(text, tokens) {
    if (!tokens || !tokens.length) return escapeHTML(text);
    const valid = tokens.filter((t) => t.length > 0).sort((a, b) => b.length - a.length);
    if (!valid.length) return escapeHTML(text);
    const re = new RegExp('(' + valid.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
    return escapeHTML(text).replace(re, '<mark class="search-hit">$1</mark>');
  }

  // Simple sentence/clause diff between pre-amendment old text and newer text
  function renderSimpleDiff(oldText, newText) {
    const tokenize = (s) => (s || '').split(/([，。；：、\n])/).filter((x) => x.length > 0);
    const a = tokenize(oldText);
    const b = tokenize(newText);
    const m = a.length;
    const n = b.length;
    // Fallback for very long articles to keep UI instant
    if (m * n > 90000) {
      return {
        oldHTML: escapeHTML(oldText),
        newHTML: escapeHTML(newText)
      };
    }
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const oldParts = [];
    const newParts = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        const e = escapeHTML(a[i]);
        oldParts.push(e);
        newParts.push(e);
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        oldParts.push(`<del class="diff-del">${escapeHTML(a[i])}</del>`);
        i++;
      } else {
        newParts.push(`<ins class="diff-ins">${escapeHTML(b[j])}</ins>`);
        j++;
      }
    }
    while (i < m) { oldParts.push(`<del class="diff-del">${escapeHTML(a[i++])}</del>`); }
    while (j < n) { newParts.push(`<ins class="diff-ins">${escapeHTML(b[j++])}</ins>`); }
    return { oldHTML: oldParts.join(''), newHTML: newParts.join('') };
  }

  // Smart Legal Cloze (背誦填空) Regex: durations, ages, ratios, key legal effects & standards
  const SMART_CLOZE_RE = new RegExp(
    '(' + [
      '[一二三四五六七八九十百千萬\\d]+(?:年|個月|月|日|小時|週|星期|歲|倍|元)',
      '(?:百分之|萬分之)[一二三四五六七八九十百\\d]+',
      '[二三四五六七八九十]分之[一二三四五六七八九]',
      '負(?:連帶)?(?:損害)?賠償責任',
      '不得對抗善意第三人',
      '善良管理人之注意',
      '與處理自己事務為同一之注意',
      '無過失(?:責任)?',
      '故意或(?:重大)?過失',
      '過失(?:責任)?',
      '推定(?:為)?',
      '視為',
      '準用之?',
      '不在此限',
      '無效',
      '得撤銷之?',
      '不生效力',
      '效力未定',
      '連帶負責',
      '連帶給付',
      '當然消滅',
      '視為撤回',
      '終止勞動契約',
      '不經預告終止契約',
      '預告期間',
      '延長工作時間',
      '特別休假',
      '資遣費',
      '平均工資',
      '基本工資',
      '例假',
      '休息日',
      '書面為之',
      '公序良俗',
      '誠實及信用方法',
      '權利濫用',
      '正當防衛',
      '緊急避難',
      '無因管理',
      '不當得利',
      '侵權行為',
      '給付遲延',
      '給付不能',
      '不完全給付',
      '同時履行抗辯',
      '消滅時效',
      '除斥期間',
      '善意取得',
      '無權代理',
      '表見代理',
      '無權處分',
      '代位繼承',
      '特留分',
      '應繼分',
      '限定繼承',
      '拋棄繼承',
      '法定財產制',
      '剩餘財產分配',
      '裁判離婚',
      '兩願離婚'
    ].join('|') + ')',
    'g'
  );

  /**
   * Render article body in Recitation / Cloze Fill-in-the-Blank Mode.
   * mode: 'smart' | 'highlights' | 'full'
   */
  function renderClozeBodyHTML(content, highlights = [], {
    mode = 'smart',
    typingMode = false,
    showParaNums = true,
    articleRevealed = false,
    revealedIds = new Set(),
    artKey = ''
  } = {}) {
    if (articleRevealed) {
      return renderArticleBodyHTML(content, [], highlights, showParaNums);
    }

    if (mode === 'full') {
      return `
        <div class="cloze-full-mask" data-toggle-full-reveal="${escapeHTML(artKey)}">
          <div class="cloze-full-hint">🧠 背誦遮罩中 — 請先憑【條文主旨】背誦內容</div>
          <div class="cloze-full-sub">點擊此處顯示完整條文</div>
        </div>
      `;
    }

    // Determine blank ranges [start, end]
    let blanks = [];
    if (mode === 'highlights') {
      blanks = (highlights || []).map((h) => [h.start, h.end]);
    } else {
      let m;
      SMART_CLOZE_RE.lastIndex = 0;
      while ((m = SMART_CLOZE_RE.exec(content)) !== null) {
        blanks.push([m.index, m.index + m[0].length]);
      }
    }

    // Merge overlapping blank ranges
    blanks.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [s, e] of blanks) {
      if (s >= e) continue;
      if (merged.length && s <= merged[merged.length - 1][1]) {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
      } else {
        merged.push([s, e]);
      }
    }

    if (mode === 'highlights' && merged.length === 0) {
      return renderArticleBodyHTML(content, [], highlights, showParaNums)
        + `<div class="cloze-empty-tip">💡 此條尚未畫重點，無法產生「重點填空」；可畫重點或切換「智慧關鍵詞填空」。</div>`;
    }

    const paragraphs = content.split('\n');
    const isMultiPara = paragraphs.filter((p) => p.trim().length > 0).length > 1;
    let cursor = 0;
    let paraIndex = 0;
    let blankSeq = 0;
    const htmlParts = [];

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const pText = paragraphs[pIdx];
      const pStart = cursor;
      const pEnd = pStart + pText.length;
      cursor = pEnd + 1;

      const trimmed = pText.trimStart();
      const isSubItem = /^([一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\(\d+\)|\d+\.)/.test(trimmed);
      const isBanner = /^【[^】]*尚未施行[^】]*】$/.test(trimmed);
      if (isBanner) paraIndex = 0;
      let paraBadge = '';
      if (isMultiPara && showParaNums && trimmed.length > 0 && !isSubItem && !isBanner) {
        paraIndex++;
        const sym = CIRCLED_NUMS[paraIndex] || `(${paraIndex})`;
        paraBadge = `<span class="para-num" data-skip-offset="1">${sym}</span>`;
      }

      let pos = pStart;
      let seg = '';
      for (const [bs, be] of merged) {
        if (be <= pStart || bs >= pEnd) continue;
        const s = Math.max(pStart, bs);
        const e = Math.min(pEnd, be);
        if (s > pos) seg += escapeHTML(content.slice(pos, s));
        const ans = content.slice(s, e);
        const bid = `${artKey}::${blankSeq++}`;
        const isRev = revealedIds.has(bid);
        if (typingMode && !isRev) {
          const widthCh = Math.max(4, Math.min(18, ans.length * 2 + 1));
          seg += `<span class="cloze-type-wrap"><input type="text" class="cloze-input" style="width:${widthCh}ch" data-answer="${escapeHTML(ans)}" data-bid="${escapeHTML(bid)}" placeholder="填空(${ans.length}字)" autocomplete="off"><button class="cloze-peek-eye" data-reveal-blank="${escapeHTML(bid)}" title="看答案">👁</button></span>`;
        } else {
          const maskStr = '＿'.repeat(Math.min(8, Math.max(2, ans.length)));
          seg += `<button type="button" class="cloze-blank${isRev ? ' revealed' : ''}" data-reveal-blank="${escapeHTML(bid)}" data-answer="${escapeHTML(ans)}" title="${isRev ? '點擊重新遮罩' : '點擊顯示答案'}">${isRev ? escapeHTML(ans) : maskStr}</button>`;
        }
        pos = e;
      }
      if (pos < pEnd) seg += escapeHTML(content.slice(pos, pEnd));
      htmlParts.push(`<span class="para-line${isBanner ? ' pending-banner' : ''}${isSubItem ? (/^[一二三四五六七八九十]+、/.test(trimmed) ? ' kuan' : ' mu') : ''}" data-pidx="${pIdx}">${paraBadge}${seg}</span>`);
    }

    return htmlParts.join('');
  }

  async function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove();
    return ok;
  }

  // Parse shorthand queries like "民184", "民法 191-3", "刑訴95", "民訴247", "憲法80"
  function parseShorthand(rawQuery, catalogLaws) {
    const q = (rawQuery || '').trim().replace(/　/g, ' ').replace(/§/g, ' ').replace(/第/g, ' ').replace(/條/g, '').replace(/之/g, '-');
    if (!q) return null;

    // Match "<lawPrefix> <artNo>" or "<lawPrefix><artNo>"
    const m = q.match(/^([^\d\s]+)\s*(\d+(?:-\d+)?)$/);
    if (!m) return null;
    const lawPart = m[1].trim();
    const artId = m[2].trim();
    // 判解字號不是法規簡稱：「釋字557」不可誤跳《釋字748施行法》第557條。
    if (/^(釋字|釋|憲判|判例|大法庭|院解字|院字)$/.test(lawPart)) return null;

    // Find best matching law (exact short -> exact name -> prefix -> includes)
    let best = null;
    let bestScore = 0;
    for (const law of catalogLaws) {
      const candidates = [law.name, ...(law.shorts || [])];
      for (const cand of candidates) {
        let score = 0;
        if (cand === lawPart) score = 100;
        else if (cand.startsWith(lawPart)) score = 70 - (cand.length - lawPart.length);
        else if (cand.includes(lawPart)) score = 40 - (cand.length - lawPart.length);
        if (score > bestScore) {
          bestScore = score;
          best = law;
        }
      }
    }
    if (!best) return null;
    return { lawId: best.id, lawName: best.name, artId };
  }


  // =========================================================================
  // 條文關鍵字加粗：主體、客體、時間、地點、但書／擬制／準用、範圍界限、概括描述
  // 只在顯示層包 <b class="kw kw-類別">，不改變文字，畫線位置不受影響。
  // =========================================================================
    const CNUM = '[零〇一二三四五六七八九十百千兩\\d]+';
  // 只強化兩類：法律效果（但書、準用等）與日期／時間；不視為/視為/除外/適用/期限/不在此限/時起/時限屆滿不粗體
  const KW_DEFS = {
    logic: new RegExp([
      '(?:^|(?<=[。；，：、\\s）]))但(?!書)',
      '但書', '推定', '準用', '例外', '依其規定', '另有規定', '除(?=[^，。；：、\\n]{1,24}?外[，。；者])', '(?<=除[^，。；：、\\n]{1,24}?)外(?=[，。；者])'
    ].join('|'), 'g'),
    time: new RegExp([
      '(?:中華民國)?' + CNUM + '年' + CNUM + '月' + CNUM + '日',
      CNUM + '(?:個)?(?:年|月|星期|週|日|天|小時|分鐘|工作天)(?:內|以內|間)?',
      '每(?:日|週|月|年|星期|小時)', '期間', '期滿', '起算', '之日起'
    ].join('|'), 'g')
  };
  const KW_PRI = ['logic', 'time'];
  let kwEnabled = new Set(KW_PRI);
  function setKeywordCats(cats) { kwEnabled = new Set(cats || []); }
  function keywordRanges(content) {
    if (!kwEnabled.size || !content) return [];
    const cands = [];
    for (const cat of KW_PRI) {
      if (!kwEnabled.has(cat)) continue;
      const re = KW_DEFS[cat];
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(content))) {
        if (!m[0]) { re.lastIndex++; continue; }
        if (m[0].includes('\n')) continue;
        cands.push([m.index, m.index + m[0].length, cat]);
      }
    }
    // 長者優先、同長依類別優先順序；不重疊
    cands.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || KW_PRI.indexOf(a[2]) - KW_PRI.indexOf(b[2]));
    const taken = new Uint8Array(content.length);
    const out = [];
    for (const c of cands) {
      let free = true;
      for (let i = c[0]; i < c[1]; i++) if (taken[i]) { free = false; break; }
      if (!free) continue;
      for (let i = c[0]; i < c[1]; i++) taken[i] = 1;
      out.push(c);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }


  // =========================================================================
  // 引用連結補強（v253）：資料檔 art.r 只連範圍／並列的一端時，顯示層補齊。
  // 範圍「第六條至第八條」中間條文以小字連結附在範圍後；「前二條／前三條」
  // 展開多條；「第四十七條或第六十條」等並列兩端都連；施行細則／施行法
  // 「本法第X條」指母法，不指細則自己。插入連結標 data-skip-offset，
  // 不影響畫線字元位置。
  // =========================================================================
  const CN_NUM_RE = '[0-9零〇一二兩三四五六七八九十百千]+';
  function cnToNum(str) {
    const d = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    if (/^\d+$/.test(str)) return Number(str);
    if (/[十百千]/.test(str)) {
      let n = 0, cur = 0;
      for (const ch of str) {
        if (ch in d) cur = d[ch];
        else if (ch === '十') { n += (cur || 1) * 10; cur = 0; }
        else if (ch === '百') { n += (cur || 1) * 100; cur = 0; }
        else if (ch === '千') { n += (cur || 1) * 1000; cur = 0; }
        else return NaN;
      }
      return n + cur;
    }
    let out = '';
    for (const ch of str) { if (ch in d) out += d[ch]; else return NaN; }
    return out ? Number(out) : NaN;
  }
  function augmentRefs(content, refs, ctx) {
    if (!content || !ctx || !ctx.lawId) return refs || [];
    const out = (refs || []).map((r) => r.slice());
    const artIds = ctx.artIds || [];
    const artSet = new Set(artIds);
    const parentId = ctx.subordinate ? ctx.parentId : null;
    const covered = (s, e) => out.some((r) => r[0] < e && r[1] > s);
    const refAt = (s, e) => out.find((r) => r[0] < e && r[1] > s);
    // 1) 施行細則／施行法「本法／本條例第X條」→ 母法（更正誤連自己者）
    if (parentId) {
      const re = new RegExp('本(?:法|條例)第(' + CN_NUM_RE + ')條(?:之(' + CN_NUM_RE + '))?', 'g');
      let m;
      while ((m = re.exec(content))) {
        const n = cnToNum(m[1]), sub = m[2] ? cnToNum(m[2]) : null;
        if (!n) continue;
        const aid = String(n) + (sub ? '-' + sub : '');
        const artStart = m.index + m[0].indexOf('第');
        const hit = refAt(artStart, m.index + m[0].length);
        if (hit) { if (hit[2] === ctx.lawId) { hit[2] = parentId; hit[3] = aid; } }
        else out.push([artStart, m.index + m[0].length, parentId, aid]);
      }
    }
    // 1b) 串列後續條號沿用前一法名（v270 問題6）：子法「本法第三十七條所定
    //     休假及第三十八條」第二個條號資料誤連子法自己；授權條「○○法（以下
    //     簡稱本法）第六條第三項、第七條」同類。依序處理，後續條號繼承最近
    //     一個他法連結；間隔文字含未更正之條號（追繳第二十七條及第二十八條
    //     之類本子法串列）或本辦法／本細則者不動，避免誤改本子法條文。
    {
      const sorted = out.slice().sort((a, b) => a[0] - b[0]);
      for (const r of sorted) {
        if (r[2] !== ctx.lawId) continue;
        const txt = content.slice(r[0], r[1]);
        if (!/^第.+條/.test(txt)) continue;
        let prev = null;
        for (const p of sorted) {
          if (p[1] <= r[0] && p[2] !== ctx.lawId && (!prev || p[1] > prev[1])) prev = p;
        }
        if (!prev) continue;
        const gap = content.slice(prev[1], r[0]);
        if (gap.length < 1 || gap.length > 30 || /[。；\n]/.test(gap)) continue;
        const aliasGap = /^\s*[（(]以下簡稱本(?:法|條例)[）)]\s*$/.test(gap);
        const quasiGap = new RegExp('^(第' + CN_NUM_RE + '項)?準用$').test(gap);
        if (!aliasGap && !quasiGap && !/(、|，|及|或|與|至|違反)$/.test(gap)) continue;
        if (/本(?:辦法|細則|規則|要點|標準)|不受|追繳/.test(gap)) continue;
        let bad = false;
        const artRe = new RegExp('第' + CN_NUM_RE + '條', 'g');
        let am;
        while ((am = artRe.exec(gap))) {
          const pos = prev[1] + am.index;
          if (!sorted.some((rr) => rr[0] === pos && rr[2] !== ctx.lawId)) { bad = true; break; }
        }
        if (bad) continue;
        const direct = aliasGap || quasiGap
          || new RegExp('^(第' + CN_NUM_RE + '項)?(第' + CN_NUM_RE + '款)?(第' + CN_NUM_RE + '目)?(之' + CN_NUM_RE + ')?(、|，|及|或|與|至)$').test(gap);
        const following = content.slice(r[1], r[1] + 40);
        const descriptive = new RegExp('^(所定|所稱|規定|申請|第' + CN_NUM_RE + '項|第' + CN_NUM_RE + '款所定)').test(following);
        const commaOr = /，或$/.test(gap) && following.slice(0, 35).includes('之規定');
        if (!direct && !descriptive && !commaOr) continue;
        r[2] = prev[2];
      }
    }
    // 2) 一般「第X條（之Y）」漏連補上：並列／範圍續寫繼承前一連結的法規；
    //    法規名稱在前者依名稱對照；本法不存在該條且為子法者指母法。
    {
      const re = new RegExp('第(' + CN_NUM_RE + ')條(?:之(' + CN_NUM_RE + '))?', 'g');
      let m;
      while ((m = re.exec(content))) {
        const s0 = m.index, e0 = m.index + m[0].length;
        if (covered(s0, e0)) continue;
        const n = cnToNum(m[1]), sub = m[2] ? cnToNum(m[2]) : null;
        if (!n) continue;
        const aid = String(n) + (sub ? '-' + sub : '');
        const before = content.slice(Math.max(0, s0 - 24), s0);
        let lawId = null;
        if (/本(?:法|條例)$/.test(before)) lawId = parentId || ctx.lawId;
        if (!lawId) {
          // 並列（、及或與）／範圍（至）續寫：繼承緊鄰前一連結的法規
          let best = null;
          for (const r of out) {
            if (r[1] <= s0 && (!best || r[1] > best[1])) {
              if (/^[、，及或與至\s]*$/.test(content.slice(r[1], s0))) best = r;
            }
          }
          if (best) lawId = best[2];
        }
        if (!lawId && ctx.lawNames) {
          for (let len = Math.min(20, before.length); len >= 2; len--) {
            const name = before.slice(before.length - len);
            if (ctx.lawNames.has(name)) { lawId = ctx.lawNames.get(name); break; }
          }
        }
        if (!lawId) {
          if (/(?:法|條例|細則|辦法|規則|通則)$/.test(before)) continue; // 他法名稱在前但對照不到，不誤連本法
          lawId = ctx.lawId;
        }
        if (lawId === ctx.lawId && artSet.size && !artSet.has(aid)) {
          if (parentId) lawId = parentId; else continue;
        }
        out.push([s0, e0, lawId, aid]);
      }
    }
    // 3) 範圍「第X條至第Y條」：中間條文小字連結附於範圍後（過寬範圍改連「至」至中間條）
    {
      const re = new RegExp('第(' + CN_NUM_RE + ')條(?:之(' + CN_NUM_RE + '))?至(?:第)?(' + CN_NUM_RE + ')條(?:之(' + CN_NUM_RE + '))?', 'g');
      let m;
      while ((m = re.exec(content))) {
        const a = cnToNum(m[1]), aSub = m[2] ? cnToNum(m[2]) : 0;
        const b = cnToNum(m[3]), bSub = m[4] ? cnToNum(m[4]) : 0;
        if (!a || !b || b < a) continue;
        const startRef = refAt(m.index, m.index + 2);
        const lawId = startRef ? startRef[2] : ctx.lawId;
        const middles = [];
        if (a === b) { for (let x = aSub + 1; x < bSub; x++) middles.push(`${a}-${x}`); }
        else {
          for (let x = a + 1; x < b; x++) middles.push(String(x));
          for (let x = 1; x < bSub; x++) middles.push(`${b}-${x}`);
          if (bSub && b - a >= 1 && !middles.includes(String(b))) middles.splice(b - a - 1, 0, String(b));
        }
        const end = m.index + m[0].length;
        if (middles.length && middles.length <= 16) {
          for (const mid of middles) out.push([end, end, lawId, mid, '第' + mid + '條']);
        } else if (middles.length > 16) {
          const zhi = content.indexOf('至', m.index);
          if (zhi >= 0 && !covered(zhi, zhi + 1)) out.push([zhi, zhi + 1, lawId, middles[Math.floor(middles.length / 2)]]);
        }
      }
    }
    // 4) 「前N條／後N條」展開；「前條／後條」漏連補上（依本法條文順序）
    {
      const idx = artIds.indexOf(ctx.artId);
      if (idx >= 0) {
        const re = /(前|後)([二三四五六七八九十\d]*)條/g;
        let m;
        while ((m = re.exec(content))) {
          const cnt = m[2] ? cnToNum(m[2]) : 1;
          if (!cnt || cnt > 10) continue;
          const targets = [];
          for (let i = 1; i <= cnt; i++) {
            const t = artIds[m[1] === '前' ? idx - i : idx + i];
            if (t) targets.push(t);
          }
          if (!targets.length) continue;
          const s0 = m.index, e0 = m.index + m[0].length;
          const hit = refAt(s0, e0);
          if (!hit) out.push([s0, e0, ctx.lawId, targets[0]]);
          for (const t of targets) {
            if (hit && hit[2] === ctx.lawId && hit[3] === t) continue;
            if (!hit && t === targets[0]) continue;
            out.push([e0, e0, ctx.lawId, t, '第' + t + '條']);
          }
        }
      }
    }
    return out;
  }

  /**
   * Render article content with BOTH inline cross-references AND multi-color highlights.
   * Uses exact boundary partitioning so overlapping highlights & cross-refs render cleanly
   * and preserve 100% exact character offsets relative to `content`.
   */
  function renderArticleBodyHTML(content, refs = [], highlights = [], showParaNums = true, terms = []) {
    const paragraphs = content.split('\n');
    const isMultiPara = paragraphs.filter((p) => p.trim().length > 0).length > 1;
    let cursor = 0;
    const kws = keywordRanges(content);
    let paraIndex = 0;
    const htmlParts = [];

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const pText = paragraphs[pIdx];
      const pStart = cursor;
      const pEnd = pStart + pText.length;
      cursor = pEnd + 1; // +1 for '\n'

      // Determine if this paragraph is a true 項 (not an indented款/目 sub-item like "一、...")
      const trimmed = pText.trimStart();
      const isSubItem = /^([一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\(\d+\)|\d+\.)/.test(trimmed);
      const isBanner = /^【[^】]*尚未施行[^】]*】$/.test(trimmed);
      if (isBanner) paraIndex = 0;
      let paraBadge = '';
      if (isMultiPara && showParaNums && trimmed.length > 0 && !isSubItem && !isBanner) {
        paraIndex++;
        const sym = CIRCLED_NUMS[paraIndex] || `(${paraIndex})`;
        paraBadge = `<span class="para-num" data-skip-offset="1" title="第 ${paraIndex} 項">${sym}</span>`;
      }

      // Collect boundary points inside [pStart, pEnd]
      const pts = new Set([pStart, pEnd]);
      const pRefs = [];
      const pInserts = new Map();
      for (const r of refs) {
        if (r[0] === r[1]) {
          if (r[0] >= pStart && r[0] <= pEnd) {
            pts.add(r[0]);
            if (!pInserts.has(r[0])) pInserts.set(r[0], []);
            pInserts.get(r[0]).push(r);
          }
          continue;
        }
        if (r[1] > pStart && r[0] < pEnd) {
          const rs = Math.max(pStart, r[0]);
          const re = Math.min(pEnd, r[1]);
          pts.add(rs);
          pts.add(re);
          pRefs.push([rs, re, r[2], r[3]]);
        }
      }
      const pTerms = [];
      for (const t of terms || []) {
        if (t[0] >= pStart && t[1] <= pEnd) {
          pts.add(t[0]);
          pts.add(t[1]);
          pTerms.push(t);
        }
      }
      const pKws = [];
      for (const k of kws) {
        if (k[0] >= pStart && k[1] <= pEnd) {
          pts.add(k[0]);
          pts.add(k[1]);
          pKws.push(k);
        }
      }
      const pHls = [];
      for (const h of highlights) {
        if (h.end > pStart && h.start < pEnd) {
          const hs = Math.max(pStart, h.start);
          const he = Math.min(pEnd, h.end);
          pts.add(hs);
          pts.add(he);
          pHls.push({ ...h, _s: hs, _e: he });
        }
      }

      const sortedPts = Array.from(pts).sort((a, b) => a - b);
      const insertHTML = (pos) => (pInserts.get(pos) || []).map((r) =>
        `<sup class="xref-mids" data-skip-offset="1"><a class="xref-link xref-mid" data-law="${r[2]}" data-art="${r[3]}" href="#${r[2]}:${r[3]}" title="第${r[3]}條">${escapeHTML(r[4] || ('第' + r[3] + '條'))}</a></sup>`).join('');
      let segHTML = '';
      for (let i = 0; i < sortedPts.length - 1; i++) {
        const s = sortedPts[i];
        const e = sortedPts[i + 1];
        if (s >= e) continue;
        segHTML += insertHTML(s);
        const sliceText = content.slice(s, e);
        let chunk = escapeHTML(sliceText);
        for (const k of pKws) {
          if (k[0] <= s && k[1] >= e) { chunk = `<b class="kw kw-${k[2]}">${chunk}</b>`; break; }
        }

        // Check cross-ref covering [s, e)
        let refMatch = null;
        for (const r of pRefs) {
          if (r[0] <= s && r[1] >= e) { refMatch = r; break; }
        }
        if (!refMatch) {
          for (const t of pTerms) {
            if (t[0] <= s && t[1] >= e) {
              chunk = `<span class="gl-term" data-term="${escapeHTML(t[2])}">${chunk}</span>`;
              break;
            }
          }
        }
        if (refMatch) {
          chunk = `<a class="xref-link" data-law="${refMatch[2]}" data-art="${refMatch[3]}" href="#${refMatch[2]}:${refMatch[3]}">${chunk}</a>`;
        }

        // Check highlight covering [s, e) (prefer newest if overlapping)
        let hlMatch = null;
        for (const h of pHls) {
          if (h._s <= s && h._e >= e) {
            if (!hlMatch || (h.updatedAt || 0) >= (hlMatch.updatedAt || 0)) hlMatch = h;
          }
        }
        if (hlMatch) {
          const isEndOfHl = e === Math.min(pEnd, hlMatch.end);
          const memoCls = (hlMatch.note && isEndOfHl) ? ' has-memo' : '';
          chunk = `<mark class="hl hl-${hlMatch.color}${memoCls}" data-hl-id="${hlMatch.id}">${chunk}</mark>`;
        }

        segHTML += chunk;
      }
      segHTML += insertHTML(pEnd);

      htmlParts.push(`<span class="para-line${isBanner ? ' pending-banner' : ''}${isSubItem ? (/^[一二三四五六七八九十]+、/.test(trimmed) ? ' kuan' : ' mu') : ''}" data-pidx="${pIdx}">${paraBadge}${segHTML}</span>`);
    }

    return htmlParts.join('');
  }

  /**
   * Compute exact character offsets [start, end] inside an `.article-body` element
   * from a DOM Range, completely ignoring `.para-num` badges (`data-skip-offset="1"`).
   */
  function getSelectionOffsets(bodyEl, range) {
    if (!bodyEl || !range || range.collapsed) return null;
    if (!bodyEl.contains(range.startContainer) || !bodyEl.contains(range.endContainer)) return null;

    let offset = 0;
    let start = -1;
    let end = -1;

    const paraLines = bodyEl.querySelectorAll(':scope > .para-line');
    for (let p = 0; p < paraLines.length; p++) {
      if (p > 0) offset += 1; // '\n' between paragraphs
      const line = paraLines[p];
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const el = node.parentElement;
          if (el && el.closest('[data-skip-offset="1"]')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      let node;
      while ((node = walker.nextNode())) {
        if (node === range.startContainer) {
          start = offset + range.startOffset;
        }
        if (node === range.endContainer) {
          end = offset + range.endOffset;
        }
        offset += node.nodeValue.length;
      }

      // Handle edge case where range boundary lands on an element node instead of a text node
      if (start === -1 && range.startContainer === line) {
        start = offset;
      }
      if (end === -1 && range.endContainer === line) {
        end = offset;
      }
    }

    if (start < 0 || end < 0) return null;
    if (start > end) [start, end] = [end, start];
    if (start === end) return null;
    return { start, end };
  }

  /**
   * Render user note text with clickable [[法條]] wiki links (e.g. [[民法:184]], [[刑271]], [[民訴247]])
   */
  function renderNoteHTML(text, catalogLaws) {
    const escaped = escapeHTML(text || '');
    return escaped.replace(/\[\[([^\]]+)\]\]/g, (full, inner) => {
      const cleaned = inner.trim();
      // Support "lawId:artId" directly
      if (cleaned.includes(':')) {
        const [lid, aid] = cleaned.split(':').map((s) => s.trim());
        const law = catalogLaws.find((l) => l.id === lid || l.name === lid || (l.shorts && l.shorts.includes(lid)));
        if (law && aid) {
          return `<a class="xref-link" data-law="${law.id}" data-art="${aid}" href="#${law.id}:${aid}">🔗 ${escapeHTML(law.name)} 第 ${escapeHTML(aid)} 條</a>`;
        }
      }
      const sh = parseShorthand(cleaned, catalogLaws);
      if (sh) {
        return `<a class="xref-link" data-law="${sh.lawId}" data-art="${sh.artId}" href="#${sh.lawId}:${sh.artId}">🔗 ${escapeHTML(sh.lawName)} 第 ${escapeHTML(sh.artId)} 條</a>`;
      }
      return full;
    });
  }

  global.SixLawsEngine = {
    escapeHTML,
    loadIndex,
    loadSearchIndex,
    loadTaxonomy,
    loadLaw,
    loadHistory,
    getCachedArticle,
    parseShorthand,
    parseMultiQuery,
    matchesMultiQuery,
    highlightQueryHTML,
    renderSimpleDiff,
    renderArticleBodyHTML,
    augmentRefs,
    keywordRanges,
    setKeywordCats,
    renderClozeBodyHTML,
    getSelectionOffsets,
    renderNoteHTML,
    copyTextSafe
  };
})(window);
