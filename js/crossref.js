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
      let data = null;
      if (location.protocol !== 'file:') {
        try {
          const res = await fetch(`./data/laws/${lawId}.json`);
          if (res.ok) data = await res.json();
        } catch (_) {}
      }
      if (!data) {
        await loadScript(`./data/laws/${lawId}.js`);
        data = global.__LAW_DATA__ && global.__LAW_DATA__[lawId];
      }
      if (!data) throw new Error(`找不到法規：${lawId}`);
      const hydrated = hydrateLaw(data);
      lawCache.set(lawId, hydrated);
      loadingPromises.delete(lawId);
      return hydrated;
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
      let paraBadge = '';
      if (isMultiPara && showParaNums && trimmed.length > 0 && !isSubItem) {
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
      htmlParts.push(`<span class="para-line" data-pidx="${pIdx}">${paraBadge}${seg}</span>`);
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
  const KW_ALT = (arr) => arr.slice().sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const CNUM = '[零〇一二三四五六七八九十百千兩\\d]+';
  const KW_DEFS = {
    logic: new RegExp([
      '(?:^|(?<=[。；，：、\\s）]))但(?!書)',
      '但書', '(?<![監注審檢重忽仇敵凝監坐])視為', '推定', '準用', '不適用', '不在此限', '除外', '例外', '不得', '從其規定', '優先適用', '亦同', '免除', '撤銷', '無效', '不生效力'
    ].join('|'), 'g'),
    scope: new RegExp([
      '以(?:上|下)(?![簡稱])', '未滿', '未逾', '逾', '超過', '不足', '至少', '最長', '最高', '最低', '以內', '以外',
      '下列(?:各款)?(?:情形|事由|情事|規定)?之一', '左列(?:各款)?(?:情形|事由)?之一', '各款', '全部或一部', '全部', '一部', CNUM + '分之' + CNUM, '比例',
    ].join('|'), 'g'),
    general: new RegExp([
      '(?:及|或)?其他[^，。；：、\\n]{1,16}?(?:經常性給與|正當理由|事由|情形|情事|行為|給與|給付|方法|方式|事項|原因|必要|利益|損害|處置|措施|關係|人員|物品|資料|文件|工作|活動|狀況|者)',
      '經常性', '從屬性', '從屬關係', '顯失公平', '不可抗力', '正當理由', '重大事由', '重大', '相當', '適當', '必要', '合理', '類似', '同等', '之類'
    ].join('|'), 'g'),
    time: new RegExp([
      '(?:中華民國)?' + CNUM + '年' + CNUM + '月' + CNUM + '日',
      CNUM + '(?:個)?(?:年|月|星期|週|日|天|小時|分鐘|工作天)(?:內|以內|間)?',
      '每(?:日|週|月|年|次|星期|小時)', '期間', '期限', '期滿', '屆滿', '起算', '之日起', '時起', '即時', '立即', '隨時', '儘速', '事先', '事後', '繼續', '夜間', '休息日', '例假', '假日'
    ].join('|'), 'g'),
    place: new RegExp(KW_ALT([
      '工作場所', '事業場所', '勞務提供地', '勞動場所', '作業場所', '住所', '居所', '所在地', '營業所', '事務所', '境內', '境外', '國內', '國外', '中華民國領域', '臺灣地區', '大陸地區', '現場', '處所', '場所', '轄區', '當地'
    ]), 'g'),
    subj: new RegExp(KW_ALT([
      '雇主', '勞工', '受僱者', '受僱人', '僱用人', '求職者', '事業單位', '中央主管機關', '地方主管機關', '目的事業主管機關', '主管機關', '勞動檢查機構', '勞動檢查員', '法院', '當事人', '工會', '會員', '理事', '監事', '被保險人', '投保單位', '保險人', '受益人', '遺屬', '家屬', '配偶', '子女', '父母', '繼承人', '被繼承人', '債權人', '債務人', '行為人', '被害人', '公務員', '原告', '被告', '承攬人', '定作人', '再承攬人', '原事業單位', '派遣勞工', '派遣事業單位', '要派單位', '外國人', '技術生', '童工', '未成年人', '監護人', '法定代理人', '代理人', '第三人', '申請人', '申訴人', '被申訴人', '最高負責人', '外送員', '外送平臺業者', '調解委員', '仲裁委員', '裁決委員', '勞資雙方', '勞方', '資方', '職工福利委員會'
    ]), 'g'),
    obj: new RegExp(KW_ALT([
      '工資', '平均工資', '基本工資', '最低工資', '資遣費', '退休金', '加班費', '延長工作時間之工資', '職業災害補償', '補償', '損害賠償', '賠償', '津貼', '獎金', '保險費', '保險給付', '傷病給付', '失能給付', '死亡給付', '老年給付', '生育給付', '失業給付', '罰鍰', '罰金', '報酬', '費用', '利息', '勞動契約', '工作規則', '團體協約', '服務證明書', '出勤紀錄', '工資清冊', '勞工名卡', '特別休假', '產假', '病假', '工作時間', '正常工作時間', '延長工作時間', '休息時間', '保險年資', '工作年資'
    ]), 'g')
  };
  const KW_PRI = ['logic', 'scope', 'general', 'time', 'place', 'subj', 'obj'];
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
      let paraBadge = '';
      if (isMultiPara && showParaNums && trimmed.length > 0 && !isSubItem) {
        paraIndex++;
        const sym = CIRCLED_NUMS[paraIndex] || `(${paraIndex})`;
        paraBadge = `<span class="para-num" data-skip-offset="1" title="第 ${paraIndex} 項">${sym}</span>`;
      }

      // Collect boundary points inside [pStart, pEnd]
      const pts = new Set([pStart, pEnd]);
      const pRefs = [];
      for (const r of refs) {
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
      let segHTML = '';
      for (let i = 0; i < sortedPts.length - 1; i++) {
        const s = sortedPts[i];
        const e = sortedPts[i + 1];
        if (s >= e) continue;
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

      htmlParts.push(`<span class="para-line" data-pidx="${pIdx}">${paraBadge}${segHTML}</span>`);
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
    loadLaw,
    loadHistory,
    getCachedArticle,
    parseShorthand,
    parseMultiQuery,
    matchesMultiQuery,
    highlightQueryHTML,
    renderSimpleDiff,
    renderArticleBodyHTML,
    keywordRanges,
    setKeywordCats,
    renderClozeBodyHTML,
    getSelectionOffsets,
    renderNoteHTML,
    copyTextSafe
  };
})(window);
