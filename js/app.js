/* ==========================================================================
   SixLawsApp - Main Interactive Controller (Mac & iPad)
   ========================================================================== */

(function () {
  const Storage = window.SixLawsStorage;
  const Engine = window.SixLawsEngine;

  const COLOR_META = {
    yellow: { name: '重點', hex: '#ffe052' },
    pink:   { name: '爭點', hex: '#ffa0b8' },
    green:  { name: '要件', hex: '#8ce09e' },
    blue:   { name: '實務', hex: '#8ac8ff' },
    orange: { name: '例外', hex: '#ffba76' }
  };

  const CATEGORY_ORDER = [
    '憲法及基本法',
    '民法及商事法',
    '勞動法規',
    '刑法及特別刑法',
    '刑事訴訟及關係法規',
    '行政法及稅法',
    '民事訴訟及關係法規'
  ];

  // App Runtime State
  const app = {
    catalog: [],            // 56 law metadata objects
    lawMap: new Map(),      // lawId -> catalog meta
    titleMap: new Map(),    // "lawId:artId" -> default 條文主旨
    searchIndex: [],        // [ [lawId, artId, title], ... ]
    currentLaw: null,       // hydrated law object
    renderedCount: 0,
    sidebarTab: 'laws',     // 'laws' | 'toc' | 'study'
    studyFilter: 'all',     // 'all' | 'yellow' | 'pink' | 'green' | 'blue' | 'orange' | 'notes' | 'bookmarks' | 'links'
    closedCats: new Set(),

    // Right Drawer State
    drawerOpen: false,
    drawerTab: 'peek',      // 'peek' | 'note' | 'links' | 'history'
    activeInspectorKey: null, // "lawId:artId" for note/links/history tabs
    peekHistory: [],        // [ "lawId:artId", ... ]
    peekCursor: -1,

    // Article Filter & In-Law Search State
    articleFilter: 'all',   // 'all' | 'bookmarks' | 'highlights' | 'notes' | 'history' | 'links'
    inLawQuery: '',
    filteredItems: null,
    expandedHistory: new Set(),

    // Recitation / Cloze Mode State
    reciteMode: false,
    reciteStyle: 'smart',   // 'smart' | 'highlights' | 'full'
    reciteTyping: false,
    reciteRevealAll: false,
    reciteRevealedBlanks: new Set(),
    reciteRevealedArts: new Set(),
    reciteMastered: new Set(),

    // Export Scope
    exportScope: 'all',

    // Highlighter State
    hlMode: false,
    hlPresetColor: 'yellow',
    pendingSel: null,       // { lawId, artId, start, end, text }
    editingHl: null,        // { lawId, artId, hlId } for floating popover
    memoEditingHl: null,    // { lawId, artId, hlId } for #hlMemoModal
    editingTitleTarget: null,

    // Local Server info
    serverInfo: null,
    isCoarsePointer: window.matchMedia && window.matchMedia('(pointer: coarse)').matches
  };

  // DOM References
  const $ = (id) => document.getElementById(id);
  const elSidebar = $('sidebar');
  const elSidebarBody = $('sidebarBody');
  const elSidebarFilterWrap = $('sidebarFilterWrap');
  const elSidebarLawFilter = $('sidebarLawFilter');
  const elReadingScroll = $('readingScroll');
  const elReadingContainer = $('readingContainer');
  const elRightDrawer = $('rightDrawer');
  const elDrawerBody = $('drawerBody');
  const elMobileBackdrop = $('mobileBackdrop');
  const elOmniSearch = $('omniSearch');
  const elSearchDropdown = $('searchDropdown');
  const elClearSearch = $('btnClearSearch');
  const elHlPopover = $('hlPopover');
  const elTouchHlBar = $('touchHlBar');
  const elHlEditPopover = $('hlEditPopover');
  const elXrefTooltip = $('xrefTooltip');
  const elToast = $('toast');

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2400);
  }

  function formatDate(yyyymmdd) {
    if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd || '';
    const y = Number(yyyymmdd.slice(0, 4));
    const m = Number(yyyymmdd.slice(4, 6));
    const d = Number(yyyymmdd.slice(6, 8));
    return `民國 ${y - 1911} 年 ${m} 月 ${d} 日修正`;
  }

  function getDisplayTitle(lawId, artId, fallbackDefault = '') {
    const key = `${lawId}:${artId}`;
    const custom = Storage.getCustomTitle(key);
    if (custom) return custom;
    return app.titleMap.get(key) || fallbackDefault || '';
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    await Storage.init();
    applySettingsToDOM();

    // Auto-collapse sidebar on narrow portrait screens at launch
    if (window.innerWidth <= 860) {
      elSidebar.classList.add('collapsed');
    }

    const [indexData, searchIdx] = await Promise.all([
      Engine.loadIndex(),
      Engine.loadSearchIndex()
    ]);

    app.catalog = indexData.laws || [];
    app.catalog.forEach((l) => app.lawMap.set(l.id, l));
    app.searchIndex = searchIdx || [];
    for (const row of app.searchIndex) {
      app.titleMap.set(`${row[0]}:${row[1]}`, row[2]);
    }

    bindEvents();
    renderSidebar();
    registerServiceWorker();
    checkServer();

    // Determine initial law/article from URL hash or last visited
    const hash = location.hash.replace(/^#/, '');
    if (hash && hash.includes(':')) {
      const [lid, aid] = hash.split(':');
      if (app.lawMap.has(lid)) {
        await openLaw(lid, aid);
        return;
      }
    }
    const settings = Storage.getSettings();
    const startLaw = app.lawMap.has(settings.lastLawId) ? settings.lastLawId : app.catalog[0].id;
    await openLaw(startLaw, settings.lastArtId);
  }

  function applySettingsToDOM() {
    const s = Storage.getSettings();
    document.documentElement.setAttribute('data-theme', s.theme || 'paper');
    document.documentElement.setAttribute('data-font', s.font || 'sans');
    document.documentElement.style.setProperty('--reading-size', `${s.fontSize || 17}px`);

    elReadingContainer.classList.toggle('hide-titles', !s.showTitles);
    elReadingContainer.classList.toggle('hide-para-nums', !s.showParaNums);
    elReadingContainer.classList.toggle('hide-deleted', !!s.hideDeleted);

    $('btnToggleTitles').classList.toggle('active', !!s.showTitles);
    $('btnToggleDeleted').classList.toggle('active', !!s.hideDeleted);
    $('fontSizeSlider').value = s.fontSize || 17;
    $('fontSizeVal').textContent = s.fontSize || 17;
    $('chkParaNums').checked = !!s.showParaNums;

    document.querySelectorAll('#segTheme .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (s.theme || 'paper'))
    );
    document.querySelectorAll('#segFont .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (s.font || 'sans'))
    );
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
      navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'CACHE_PROGRESS') {
          const { done, total } = e.data;
          const desc = $('offlineCacheDesc');
          if (done >= total) {
            desc.textContent = `已完成！全部 ${total} 部法規與核心程式均已離線快取`;
            showToast('✅ 全部 56 部法規已離線快取完成');
          } else {
            desc.textContent = `正在快取法規... (${done} / ${total})`;
          }
        }
      });
    }
  }

  async function checkServer() {
    const info = await Storage.checkLocalServer();
    if (!info) return;
    app.serverInfo = info;
    const box = $('localServerBox');
    box.style.display = 'block';
    const lanUrl = info.lanUrl || location.origin;
    $('localServerUrl').innerHTML = `iPad 同 Wi-Fi 連線網址：<strong style="user-select:all;">${Engine.escapeHTML(lanUrl)}</strong>`;
    if (info.qrSvg) {
      $('ipadQrWrap').innerHTML = `
        <div style="display:inline-block;padding:10px;background:#fff;border-radius:10px;border:1px solid var(--border);">
          ${info.qrSvg}
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">iPad 相機掃描此 QR Code 即可直接開啟</div>
      `;
    }
  }

  // =========================================================================
  // Sidebar: 56 Laws / TOC / Study Dashboard
  // =========================================================================
  function renderSidebar() {
    document.querySelectorAll('.sidebar-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.stab === app.sidebarTab)
    );
    elSidebarFilterWrap.style.display = app.sidebarTab === 'laws' ? 'block' : 'none';

    if (app.sidebarTab === 'laws') renderLawsList();
    else if (app.sidebarTab === 'toc') renderLawTOC();
    else renderStudyDashboard();
  }

  function renderLawsList() {
    const q = (elSidebarLawFilter.value || '').trim().toLowerCase();
    const grouped = new Map();
    CATEGORY_ORDER.forEach((c) => grouped.set(c, []));

    for (const law of app.catalog) {
      if (q) {
        const hay = `${law.name} ${(law.shorts || []).join(' ')} ${law.note || ''} ${law.category}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (!grouped.has(law.category)) grouped.set(law.category, []);
      grouped.get(law.category).push(law);
    }

    const parts = [];
    for (const [cat, list] of grouped.entries()) {
      if (list.length === 0) continue;
      const isClosed = !q && app.closedCats.has(cat);
      parts.push(`<div class="cat-group${isClosed ? ' closed' : ''}" data-cat="${Engine.escapeHTML(cat)}">`);
      parts.push(`
        <button class="cat-header" data-toggle-cat="${Engine.escapeHTML(cat)}">
          <span>${Engine.escapeHTML(cat)} (${list.length})</span>
          <span class="cat-chevron">▼</span>
        </button>
      `);
      parts.push('<div class="cat-list">');
      for (const law of list) {
        const active = app.currentLaw && app.currentLaw.id === law.id ? ' active' : '';
        const sc = Storage.getLawStudyCount(law.id);
        const badge = sc > 0 ? `<span class="study-dot" title="已畫線/註解/書籤條數">${sc}</span>` : '';
        parts.push(`
          <button class="law-nav-item${active}" data-open-law="${law.id}">
            <span class="law-nav-name" title="${Engine.escapeHTML(law.name)}">${Engine.escapeHTML(law.name)}</span>
            <span class="law-nav-meta">${badge}<span>${law.activeCount}條</span></span>
          </button>
        `);
      }
      parts.push('</div></div>');
    }

    elSidebarBody.innerHTML = parts.length
      ? parts.join('')
      : '<div class="empty-hint">找不到符合的法規名稱</div>';
  }

  function renderLawTOC() {
    if (!app.currentLaw) {
      elSidebarBody.innerHTML = '<div class="empty-hint">請先選擇一部法規</div>';
      return;
    }
    const chapters = app.currentLaw.chapters || [];
    if (chapters.length === 0) {
      elSidebarBody.innerHTML = `<div class="empty-hint">《${Engine.escapeHTML(app.currentLaw.name)}》無分編章節，共有 ${app.currentLaw.activeCount} 條有效條文。</div>`;
      return;
    }
    // Determine relative indent levels
    const uniqueIndents = Array.from(new Set(chapters.map((c) => c.indent))).sort((a, b) => a - b);
    const parts = chapters.map((c) => {
      const lvl = Math.min(3, Math.max(0, uniqueIndents.indexOf(c.indent)));
      return `<button class="toc-item lvl-${lvl}" data-jump-idx="${c.idx}">${Engine.escapeHTML(c.text)}</button>`;
    });
    elSidebarBody.innerHTML = parts.join('');
  }

  function renderStudyDashboard() {
    const filterBtns = [
      ['all', '全部'],
      ['bookmarks', '★ 書籤'],
      ['notes', '📝 註解'],
      ['links', '🔗 自訂連結'],
      ['yellow', '🟡 重點'],
      ['pink', '🩷 爭點'],
      ['green', '🟢 要件'],
      ['blue', '🔵 實務'],
      ['orange', '🟠 例外']
    ];

    const st = Storage.state;
    const keys = new Set();
    const f = app.studyFilter;

    if (f === 'all' || f === 'bookmarks') {
      for (const k of Object.keys(st.bookmarks)) keys.add(k);
    }
    if (f === 'all' || f === 'notes') {
      for (const k of Object.keys(st.notes)) keys.add(k);
    }
    if (f === 'all' || f === 'links') {
      for (const l of st.customLinks) { keys.add(l.from); keys.add(l.to); }
    }
    if (f === 'all' || COLOR_META[f]) {
      for (const [k, list] of Object.entries(st.highlights)) {
        if (f === 'all' || list.some((h) => h.color === f)) keys.add(k);
      }
    }

    let html = '<div class="study-filters">';
    for (const [id, lbl] of filterBtns) {
      html += `<button class="filter-chip${app.studyFilter === id ? ' active' : ''}" data-study-filter="${id}">${lbl}</button>`;
    }
    html += '</div>';

    if (keys.size === 0) {
      html += `<div class="empty-hint">尚無符合條件的學習紀錄。<br>選取條文文字即可畫重點，或點條文右上角 📝 加註解、★ 加書籤！</div>`;
      elSidebarBody.innerHTML = html;
      return;
    }

    const cards = Array.from(keys).map((key) => {
      const [lid, aid] = key.split(':');
      const law = app.lawMap.get(lid);
      const lawName = law ? law.name : lid;
      const ti = getDisplayTitle(lid, aid);
      const hls = Storage.getHighlights(key).filter((h) => !COLOR_META[f] || h.color === f);
      const note = Storage.getNote(key);
      const star = Storage.isBookmarked(key) ? ' ★' : '';
      const clinks = Storage.getCustomLinksFor(key);

      let preview = '';
      if (note && note.content) preview = `📝 ${note.content}`;
      else if (hls.length) preview = `🖍 「${hls[0].text}」${hls[0].note ? ' — ' + hls[0].note : ''}`;
      else if (clinks.length) preview = `🔗 已連結 ${clinks.length} 條相關法條`;

      return `
        <button class="study-card" data-jump-key="${key}">
          <div class="study-card-head">
            <span>${Engine.escapeHTML(lawName)} 第 ${Engine.escapeHTML(aid)} 條${star}</span>
            <span style="font-size:11px;color:var(--text-muted);">${hls.length ? `🖍${hls.length}` : ''}</span>
          </div>
          ${ti ? `<div class="study-card-title">【${Engine.escapeHTML(ti)}】</div>` : ''}
          ${preview ? `<div class="study-card-text">${Engine.escapeHTML(preview)}</div>` : ''}
        </button>
      `;
    });

    elSidebarBody.innerHTML = html + cards.join('');
  }

  // =========================================================================
  // Main Reading Pane: Load & Progressive Render
  // =========================================================================
  const CHUNK_SIZE = 180;

  async function openLaw(lawId, targetArtId = null, targetIdx = null) {
    try {
      const law = await Engine.loadLaw(lawId);
      const isSameLaw = app.currentLaw && app.currentLaw.id === lawId;
      app.currentLaw = law;
      Storage.updateSettings({ lastLawId: lawId, lastArtId: targetArtId });

      if (!isSameLaw) {
        app.articleFilter = 'all';
        app.inLawQuery = '';
        app.expandedHistory.clear();
        const inLawInp = $('inLawFilterInput');
        if (inLawInp) inLawInp.value = '';
        document.querySelectorAll('[data-art-filter]').forEach((b) =>
          b.classList.toggle('active', b.dataset.artFilter === 'all')
        );
      }

      // Show/hide history filter chip for laws with legislative history (民法, 勞動基準法)
      const histChip = $('btnFilterHistory');
      if (histChip) histChip.style.display = law.hasHistory ? 'inline-block' : 'none';

      $('currentLawName').textContent = law.name;
      $('currentLawMeta').textContent = `${law.activeCount} 條有效條文 · ${formatDate(law.modifiedDate)}`
        + (law.hasHistory ? ' · 含修法理由' : '');
      const noteEl = $('currentLawNote');
      if (law.note) {
        noteEl.textContent = law.note;
        noteEl.style.display = 'inline-block';
      } else {
        noteEl.style.display = 'none';
      }

      // Preload history in background if available
      if (law.hasHistory) {
        Engine.loadHistory(lawId).catch(() => {});
      }

      rebuildFilteredItemsAndRender(targetArtId, targetIdx);

      if (app.sidebarTab === 'laws' || app.sidebarTab === 'toc') {
        renderSidebar();
      }

      // Close mobile sidebar after selecting law
      if (window.innerWidth <= 860) {
        elSidebar.classList.add('collapsed');
        updateBackdrop();
      }
    } catch (err) {
      showToast(`載入法規失敗：${err.message}`);
    }
  }

  function isFilterActive() {
    return app.articleFilter !== 'all' || (app.inLawQuery && app.inLawQuery.trim().length > 0);
  }

  function computeFilteredItems() {
    const law = app.currentLaw;
    if (!law) return [];
    if (!isFilterActive()) return law.items;

    const parsedQ = Engine.parseMultiQuery(app.inLawQuery);
    const f = app.articleFilter;
    const hideDel = Storage.getSettings().hideDeleted;
    const out = [];
    for (const it of law.items) {
      if (it.t !== 'A') continue;
      if (hideDel && it.d) continue;
      const key = `${law.id}:${it.id}`;
      if (f === 'bookmarks' && !Storage.isBookmarked(key)) continue;
      if (f === 'highlights' && Storage.getHighlights(key).length === 0) continue;
      if (f === 'notes' && !Storage.getNote(key)) continue;
      if (f === 'history' && !it.hr && !it.ho) continue;
      if (f === 'links' && Storage.getCustomLinksFor(key).length === 0) continue;

      if (parsedQ.includes.length || parsedQ.excludes.length) {
        const ti = getDisplayTitle(law.id, it.id, it.ti);
        const note = Storage.getNote(key);
        const hay = `${it.no} ${it.id} ${ti} ${it.c} ${note ? note.content : ''}`;
        if (!Engine.matchesMultiQuery(hay, parsedQ)) continue;
      }
      out.push(it);
    }
    return out;
  }

  function rebuildFilteredItemsAndRender(targetArtId = null, targetIdx = null) {
    const law = app.currentLaw;
    if (!law) return;
    const items = computeFilteredItems();
    app.filteredItems = items;

    const badge = $('filterCountBadge');
    if (badge) {
      if (isFilterActive()) {
        badge.textContent = `符合 ${items.length} 條`;
      } else {
        badge.textContent = '';
      }
    }

    let initialLimit = Math.min(items.length, CHUNK_SIZE);
    if (targetArtId) {
      const idx = items.findIndex((it) => it.t === 'A' && it.id === targetArtId);
      if (idx >= 0) initialLimit = Math.min(items.length, Math.max(initialLimit, idx + 60));
    } else if (typeof targetIdx === 'number' && !isFilterActive()) {
      initialLimit = Math.min(items.length, Math.max(initialLimit, targetIdx + 60));
    }

    elReadingContainer.innerHTML = '';
    app.renderedCount = 0;

    if (items.length === 0) {
      elReadingContainer.innerHTML = `<div class="empty-hint">目前篩選條件在《${Engine.escapeHTML(law.name)}》中無符合條文。<br><button class="btn-secondary" id="btnResetArtFilter" style="margin-top:10px;">重置篩選</button></div>`;
      $('btnResetArtFilter')?.addEventListener('click', () => {
        app.articleFilter = 'all';
        app.inLawQuery = '';
        if ($('inLawFilterInput')) $('inLawFilterInput').value = '';
        document.querySelectorAll('[data-art-filter]').forEach((b) =>
          b.classList.toggle('active', b.dataset.artFilter === 'all')
        );
        rebuildFilteredItemsAndRender();
      });
      return;
    }

    appendLawItems(initialLimit);

    if (targetArtId) {
      scrollToArticle(targetArtId);
    } else if (typeof targetIdx === 'number' && !isFilterActive()) {
      const el = elReadingContainer.querySelector(`[data-item-idx="${targetIdx}"]`);
      if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
    } else {
      elReadingScroll.scrollTop = 0;
    }
  }

  function appendLawItems(upToIndex) {
    const law = app.currentLaw;
    const items = app.filteredItems || (law ? law.items : []);
    if (!law) return;
    const end = Math.min(items.length, upToIndex);
    if (end <= app.renderedCount) return;

    // Remove existing load-more bar if any
    const oldMore = elReadingContainer.querySelector('.load-more-bar');
    if (oldMore) oldMore.remove();

    const frag = document.createDocumentFragment();
    const minIndent = law.chapters && law.chapters.length
      ? Math.min(...law.chapters.map((c) => c.indent))
      : 0;

    for (let i = app.renderedCount; i < end; i++) {
      const it = items[i];
      if (it.t === 'C') {
        const div = document.createElement('div');
        div.className = 'chapter-heading' + (it.i > minIndent + 1 ? ' indent-deep' : '');
        div.dataset.itemIdx = i;
        div.textContent = it.x;
        frag.appendChild(div);
      } else {
        frag.appendChild(buildArticleCardElement(law.id, it, i));
      }
    }

    app.renderedCount = end;
    elReadingContainer.appendChild(frag);

    if (app.renderedCount < items.length) {
      const moreBar = document.createElement('div');
      moreBar.className = 'load-more-bar';
      moreBar.innerHTML = `<button class="btn-secondary" id="btnLoadMore">載入更多條文（已顯示 ${app.renderedCount} / ${items.length}）</button>`;
      moreBar.querySelector('button').addEventListener('click', () => {
        appendLawItems(app.renderedCount + CHUNK_SIZE);
      });
      elReadingContainer.appendChild(moreBar);
    }
  }

  function formatHistoryHTML(entries, currentText) {
    if (!entries || !entries.length) {
      return '<div style="font-size:13px;color:var(--text-muted);">此條文尚無立法院歷史沿革紀錄。</div>';
    }
    return entries.map((e, idx) => {
      const isEnact = e.a === '制定';
      const badgeCls = isEnact ? 'act-enact' : 'act-amend';
      const reasonTitle = isEnact ? '立法理由' : '修正理由';
      const isLatest = idx === 0;
      const newerEntry = idx > 0 ? entries[idx - 1] : null;

      let textBlock = '';
      if (!isLatest && e.c) {
        // Show pre-amendment old text with diff against the newer version!
        const compareAgainst = newerEntry ? newerEntry.c : currentText;
        const diff = Engine.renderSimpleDiff(e.c, compareAgainst || '');
        textBlock = `
          <div class="hist-subhead">修正前舊條文（紅線為修正刪除處）</div>
          <div class="hist-old-text">${diff.oldHTML}</div>
        `;
      } else if (isLatest && entries.length > 1 && e.c) {
        const prevOld = entries[1].c || '';
        const diff = Engine.renderSimpleDiff(prevOld, e.c);
        textBlock = `
          <div class="hist-subhead">現行條文修正異動對照（綠線為新增／修正處）</div>
          <div class="hist-old-text">${diff.newHTML}</div>
        `;
      }

      return `
        <div class="hist-entry">
          <div class="hist-meta">
            <span class="hist-badge ${badgeCls}">${Engine.escapeHTML(e.a)}</span>
            <span>${Engine.escapeHTML(e.d || '')}</span>
            ${isLatest ? '<span style="font-size:11.5px;color:var(--text-muted);">（最新沿革）</span>' : '<span style="font-size:11.5px;color:var(--danger);">（修正前舊法）</span>'}
          </div>
          ${e.r ? `<div class="hist-subhead">${reasonTitle}</div><div class="hist-reason">${Engine.escapeHTML(e.r)}</div>` : '<div style="font-size:12px;color:var(--text-muted);margin-bottom:4px;">（立法院系統未收錄該次文字理由）</div>'}
          ${textBlock}
        </div>
      `;
    }).join('');
  }

  function buildArticleCardElement(lawId, art, itemIdx) {
    const key = `${lawId}:${art.id}`;
    const s = Storage.getSettings();
    const highlights = Storage.getHighlights(key);
    const note = Storage.getNote(key);
    const bookmarked = Storage.isBookmarked(key);
    const customLinks = Storage.getCustomLinksFor(key);
    const title = getDisplayTitle(lawId, art.id, art.ti);

    const outCount = (art.r ? art.r.length : 0);
    const inCount = (art.b ? art.b.length : 0);
    const totalLinks = outCount + inCount + customLinks.length;
    const hlMemos = highlights.filter((h) => h.note && h.note.trim());
    const hasHist = Boolean(art.hc && (art.hr || art.ho));
    const isHistOpen = app.expandedHistory.has(key);
    const isMastered = app.reciteMode && app.reciteMastered.has(key);
    const isArtRevealed = app.reciteRevealAll || app.reciteRevealedArts.has(key);

    const card = document.createElement('article');
    card.className = 'article-card'
      + (art.d ? ' is-deleted' : '')
      + (bookmarked ? ' is-bookmarked' : '')
      + (isMastered ? ' is-mastered' : '');
    card.dataset.lawId = lawId;
    card.dataset.artId = art.id;
    card.dataset.artKey = key;
    if (typeof itemIdx === 'number') card.dataset.itemIdx = itemIdx;

    let bodyHTML;
    if (art.d) {
      bodyHTML = `<span class="para-line">${Engine.escapeHTML(art.c)}</span>`;
    } else if (app.reciteMode) {
      bodyHTML = Engine.renderClozeBodyHTML(art.c, highlights, {
        mode: app.reciteStyle,
        typingMode: app.reciteTyping,
        showParaNums: s.showParaNums,
        articleRevealed: isArtRevealed,
        revealedIds: app.reciteRevealedBlanks,
        artKey: key
      });
    } else {
      bodyHTML = Engine.renderArticleBodyHTML(art.c, art.r || [], highlights, s.showParaNums);
    }

    let extrasHTML = '';
    if (!art.d && (note || hlMemos.length || customLinks.length)) {
      const blocks = [];
      const tiles = [];

      if (note && note.content) {
        const nCol = note.color || 'indigo';
        const nLabel = COLOR_META[nCol] ? `📝 條文註解・${COLOR_META[nCol].name}` : '📝 條文註解';
        tiles.push(`
          <div class="note-tile nc-${Engine.escapeHTML(nCol)}" data-open-note="${key}">
            <div class="note-tile-head">
              <span class="note-tile-badge">${nLabel}</span>
              <span style="font-size:11px;opacity:0.65;">編輯</span>
            </div>
            <div class="note-tile-body">${Engine.renderNoteHTML(note.content, app.catalog)}</div>
          </div>
        `);
      }

      for (const h of hlMemos) {
        const cm = COLOR_META[h.color] || COLOR_META.yellow;
        const colKey = COLOR_META[h.color] ? h.color : 'yellow';
        tiles.push(`
          <div class="note-tile nc-${colKey}" data-open-hl-memo="${h.id}" data-art-key="${key}">
            <div class="note-tile-head">
              <span class="note-tile-badge">🖍 ${cm.name}註解</span>
              <span style="font-size:11px;opacity:0.65;">編輯</span>
            </div>
            <div class="note-tile-quote">「${Engine.escapeHTML(h.text.slice(0, 44))}${h.text.length > 44 ? '…' : ''}」</div>
            <div class="note-tile-body">${Engine.renderNoteHTML(h.note, app.catalog)}</div>
          </div>
        `);
      }

      if (tiles.length) {
        blocks.push(`<div class="note-cards-grid">${tiles.join('')}</div>`);
      }

      if (customLinks.length) {
        blocks.push('<div class="custom-links-row">' + customLinks.map((cl) => {
          const [pl, pa] = cl.peer.split(':');
          const plName = (app.lawMap.get(pl) && app.lawMap.get(pl).name) || pl;
          return `
            <button class="custom-link-chip" data-peek-law="${pl}" data-peek-art="${pa}">
              <span>🔗 ${Engine.escapeHTML(plName)} 第 ${Engine.escapeHTML(pa)} 條</span>
              ${cl.label ? `<span class="custom-link-tag">${Engine.escapeHTML(cl.label)}</span>` : ''}
            </button>
          `;
        }).join('') + '</div>');
      }
      extrasHTML = `<div class="article-extras">${blocks.join('')}</div>`;
    }

    let histInlineHTML = '';
    if (isHistOpen && hasHist) {
      const cachedH = window.__LAW_HISTORY__ && window.__LAW_HISTORY__[lawId] && window.__LAW_HISTORY__[lawId][art.id];
      histInlineHTML = `
        <div class="history-box" data-hist-box="${key}">
          <div class="history-box-head">
            <span>📜 修法沿革・舊條文與立法／修正理由（共 ${art.hc} 次紀錄）</span>
            <div style="display:flex;gap:6px;">
              <button class="hl-popover-btn" data-action="history-drawer" data-art-key="${key}">在右側展開</button>
              <button class="hl-popover-btn" data-action="history" data-art-key="${key}">收合</button>
            </div>
          </div>
          <div class="history-box-content">${cachedH ? formatHistoryHTML(cachedH, art.c) : '<div style="font-size:13px;color:var(--text-muted);">載入修法沿革與立法理由中...</div>'}</div>
        </div>
      `;
    }

    const reciteBtns = app.reciteMode ? `
      <button class="art-btn${isArtRevealed ? ' has-data' : ''}" data-action="recite-reveal" data-art-key="${key}" title="顯示/遮罩本條全文">👁</button>
      <button class="art-btn${isMastered ? ' has-data' : ''}" data-action="recite-master" data-art-key="${key}" title="標記本條已熟記">✓</button>
    ` : '';

    card.innerHTML = `
      <div class="article-header">
        <div class="article-id-group">
          <span class="article-no">${Engine.escapeHTML(art.no)}</span>
          ${!art.d ? `<span class="article-subject" data-edit-title="${key}" title="點擊可自訂條文主旨">【${Engine.escapeHTML(title)}】</span>` : ''}
        </div>
        ${!art.d ? `
        <div class="article-actions">
          ${reciteBtns}
          ${hasHist ? `<button class="art-btn${isHistOpen ? ' has-data' : ''}" data-action="history" data-art-key="${key}" title="查看修正前舊條文、立法理由與修正理由">📜${art.ho ? ' 修法' : ' 理由'}</button>` : ''}
          <button class="art-btn" data-action="copy" data-art-key="${key}" title="複製條文（按住 Shift 點擊可連同註解複製）">📋</button>
          <button class="art-btn${bookmarked ? ' bookmarked' : ''}" data-action="bookmark" data-art-key="${key}" title="加入/取消重點書籤">★</button>
          <button class="art-btn${(note || highlights.length) ? ' has-data' : ''}" data-action="note" data-art-key="${key}" title="編輯條文註解與畫線清單">📝${(note || highlights.length) ? ` ${highlights.length + (note ? 1 : 0)}` : ''}</button>
          <button class="art-btn${totalLinks ? ' has-data' : ''}" data-action="links" data-art-key="${key}" title="檢視引用、被引用與新增自訂互連">🔗${totalLinks ? ` ${totalLinks}` : ''}</button>
        </div>` : ''}
      </div>
      <div class="article-body" data-art-key="${key}">${bodyHTML}</div>
      ${histInlineHTML}
      ${extrasHTML}
    `;
    return card;
  }

  function rerenderArticleCard(lawId, artId) {
    if (!app.currentLaw || app.currentLaw.id !== lawId) return;
    const art = app.currentLaw._artMap.get(artId);
    if (!art) return;
    const existing = elReadingContainer.querySelector(`.article-card[data-art-key="${lawId}:${artId}"]`);
    if (!existing) return;
    const idx = existing.dataset.itemIdx ? Number(existing.dataset.itemIdx) : undefined;
    const fresh = buildArticleCardElement(lawId, art, idx);
    existing.replaceWith(fresh);
    if (app.sidebarTab === 'laws' || app.sidebarTab === 'study') renderSidebar();
  }

  function scrollToArticle(artId) {
    const law = app.currentLaw;
    if (!law) return;
    let items = app.filteredItems || law.items;
    let idx = items.findIndex((it) => it.t === 'A' && it.id === artId);
    if (idx < 0 && isFilterActive() && law._artMap.has(artId)) {
      // Auto-reset filter if user explicitly jumped to a valid article
      app.articleFilter = 'all';
      app.inLawQuery = '';
      if ($('inLawFilterInput')) $('inLawFilterInput').value = '';
      document.querySelectorAll('[data-art-filter]').forEach((b) =>
        b.classList.toggle('active', b.dataset.artFilter === 'all')
      );
      rebuildFilteredItemsAndRender(artId);
      return;
    }
    if (idx < 0) {
      showToast(`本法查無第 ${artId} 條`);
      return;
    }
    if (idx >= app.renderedCount) {
      appendLawItems(idx + 60);
    }
    const card = elReadingContainer.querySelector(`.article-card[data-art-id="${artId}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.remove('flash-focus');
      void card.offsetWidth;
      card.classList.add('flash-focus');
      setTimeout(() => card.classList.remove('flash-focus'), 2200);
    }
  }

  async function copyArticleText(lawId, artId, includeNotes = false) {
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;
    const title = getDisplayTitle(lawId, artId, art.ti);
    const lines = [`${law.name} ${art.no}${title ? `【${title}】` : ''}`, art.c];
    if (includeNotes) {
      const key = `${lawId}:${artId}`;
      const hls = Storage.getHighlights(key);
      const note = Storage.getNote(key);
      if (hls.length) {
        lines.push('', '【畫線重點】');
        hls.forEach((h) => lines.push(`- ${h.text}${h.note ? `（${h.note}）` : ''}`));
      }
      if (note && note.content) {
        lines.push('', '【個人註解】', note.content);
      }
    }
    const ok = await Engine.copyTextSafe(lines.join('\n'));
    showToast(ok ? (includeNotes ? '📋 已複製條文與個人註解' : `📋 已複製 ${law.name} ${art.no}`) : '複製失敗');
  }

  function updateReciteStat() {
    const el = $('reciteStat');
    if (!el) return;
    if (!app.reciteMode || !app.currentLaw) { el.textContent = ''; return; }
    const prefix = app.currentLaw.id + ':';
    let cnt = 0;
    for (const k of app.reciteMastered) if (k.startsWith(prefix)) cnt++;
    el.textContent = `本法已熟記 ${cnt} 條`;
  }

  // =========================================================================
  // Text Selection & Highlighting (Mac Floating Popover + iPad Bottom Bar)
  // =========================================================================
  let selDebounce = null;

  function hideSelectionUI() {
    elHlPopover.classList.remove('open');
    elTouchHlBar.classList.remove('open');
    app.pendingSel = null;
  }

  function hideEditHighlightPopover() {
    elHlEditPopover.classList.remove('open');
    app.editingHl = null;
  }

  function inspectCurrentSelection(isPointerUp = false) {
    if (app.reciteMode) {
      hideSelectionUI();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideSelectionUI();
      return;
    }
    const range = sel.getRangeAt(0);
    const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const endNode = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
    if (!startNode || !endNode) return;

    const bodyEl = startNode.closest('.article-body');
    if (!bodyEl || bodyEl !== endNode.closest('.article-body')) {
      hideSelectionUI();
      return;
    }

    const artKey = bodyEl.dataset.artKey;
    if (!artKey) return;
    const [lawId, artId] = artKey.split(':');
    const offsets = Engine.getSelectionOffsets(bodyEl, range);
    if (!offsets) {
      hideSelectionUI();
      return;
    }

    const law = app.currentLaw;
    const art = law && law.id === lawId ? law._artMap.get(artId) : null;
    if (!art) return;

    const text = art.c.slice(offsets.start, offsets.end);
    if (!text.trim()) {
      hideSelectionUI();
      return;
    }

    app.pendingSel = { lawId, artId, start: offsets.start, end: offsets.end, text };

    // Instant Highlighter Mode on desktop mouseup
    if (app.hlMode && isPointerUp && !app.isCoarsePointer) {
      commitPendingHighlight(app.hlPresetColor, false);
      return;
    }

    hideEditHighlightPopover();

    // iPad / Touch devices: show fixed bottom bar so iOS native Copy menu never collides!
    if (app.isCoarsePointer || window.innerWidth <= 900) {
      elHlPopover.classList.remove('open');
      elTouchHlBar.classList.add('open');
    } else {
      const rect = range.getBoundingClientRect();
      elTouchHlBar.classList.remove('open');
      elHlPopover.classList.add('open');
      const popW = elHlPopover.offsetWidth || 310;
      const popH = elHlPopover.offsetHeight || 42;
      let left = rect.left + rect.width / 2 - popW / 2;
      left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
      let top = rect.top - popH - 10;
      if (top < 64) top = rect.bottom + 10;
      elHlPopover.style.left = `${left}px`;
      elHlPopover.style.top = `${top}px`;
    }
  }

  function commitPendingHighlight(color, openMemoAfter = false) {
    if (!app.pendingSel) return;
    const { lawId, artId, start, end, text } = app.pendingSel;
    const key = `${lawId}:${artId}`;
    const created = Storage.addHighlight(key, { start, end, text, color });
    window.getSelection().removeAllRanges();
    hideSelectionUI();
    rerenderArticleCard(lawId, artId);
    if (app.drawerOpen && app.drawerTab === 'note' && app.activeInspectorKey === key) {
      renderDrawer();
    }
    showToast(`已畫上${(COLOR_META[color] || COLOR_META.yellow).name}重點`);

    if (openMemoAfter && created) {
      openHighlightMemoModal(key, created.id);
    }
  }

  function openEditHighlightPopover(markEl, artKey) {
    const hlId = markEl.dataset.hlId;
    const [lawId, artId] = artKey.split(':');
    app.editingHl = { lawId, artId, hlId };
    hideSelectionUI();

    const rect = markEl.getBoundingClientRect();
    elHlEditPopover.classList.add('open');
    const popW = elHlEditPopover.offsetWidth || 290;
    const popH = elHlEditPopover.offsetHeight || 42;
    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
    let top = rect.top - popH - 10;
    if (top < 64) top = rect.bottom + 10;
    elHlEditPopover.style.left = `${left}px`;
    elHlEditPopover.style.top = `${top}px`;
  }

  function openHighlightMemoModal(artKey, hlId) {
    const hls = Storage.getHighlights(artKey);
    const hl = hls.find((h) => h.id === hlId);
    if (!hl) return;
    const [lawId, artId] = artKey.split(':');
    app.memoEditingHl = { lawId, artId, hlId, color: hl.color || 'yellow' };
    $('hlMemoQuote').textContent = `「${hl.text}」`;
    $('hlMemoTextarea').value = hl.note || '';
    document.querySelectorAll('#hlMemoColorPicker [data-memo-color]').forEach((b) =>
      b.classList.toggle('selected', b.dataset.memoColor === app.memoEditingHl.color)
    );
    openModal('hlMemoModal');
    setTimeout(() => $('hlMemoTextarea').focus(), 50);
  }

  // =========================================================================
  // Right Drawer: Split-View Peek / Notes / Bidirectional Cross-Links
  // =========================================================================
  function openDrawer(tab) {
    app.drawerOpen = true;
    if (tab) app.drawerTab = tab;
    elRightDrawer.classList.remove('closed');
    updateBackdrop();
    renderDrawer();
  }

  function closeDrawer() {
    app.drawerOpen = false;
    elRightDrawer.classList.add('closed');
    updateBackdrop();
  }

  async function peekArticle(lawId, artId, pushHistory = true) {
    const key = `${lawId}:${artId}`;
    if (pushHistory) {
      if (app.peekCursor < app.peekHistory.length - 1) {
        app.peekHistory = app.peekHistory.slice(0, app.peekCursor + 1);
      }
      if (app.peekHistory[app.peekCursor] !== key) {
        app.peekHistory.push(key);
        app.peekCursor = app.peekHistory.length - 1;
      }
    }
    app.activeInspectorKey = key;
    openDrawer('peek');
  }

  function openInspector(artKey, tab = 'note') {
    app.activeInspectorKey = artKey;
    openDrawer(tab);
  }

  async function renderDrawer() {
    document.querySelectorAll('.drawer-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.dtab === app.drawerTab)
    );

    if (app.drawerTab === 'peek') {
      await renderPeekTab();
    } else if (app.drawerTab === 'note') {
      await renderNoteTab();
    } else if (app.drawerTab === 'links') {
      await renderLinksTab();
    } else if (app.drawerTab === 'history') {
      await renderHistoryTab();
    }
  }

  async function renderPeekTab() {
    let key = app.peekCursor >= 0 ? app.peekHistory[app.peekCursor] : app.activeInspectorKey;
    // Default comparison law when user opens Split-View directly without clicking a link
    if (!key && app.currentLaw) {
      const defaultCompareLaw = app.currentLaw.id === 'civil' ? 'civ_proc' : 'civil';
      const loadedDef = await Engine.loadLaw(defaultCompareLaw);
      const firstArt = loadedDef._artList.find((a) => !a.d);
      if (firstArt) {
        key = `${defaultCompareLaw}:${firstArt.id}`;
        app.peekHistory.push(key);
        app.peekCursor = app.peekHistory.length - 1;
      }
    }
    if (!key) {
      elDrawerBody.innerHTML = `<div class="empty-hint">請於上方選擇欲對照的法規與條號，或點擊條文中的<span style="color:var(--link);border-bottom:1px dotted;">法條連結</span>！</div>`;
      return;
    }

    const [lawId, artId] = key.split(':');
    const lawOptions = app.catalog.map((l) =>
      `<option value="${l.id}"${l.id === lawId ? ' selected' : ''}>${Engine.escapeHTML(l.name)}</option>`
    ).join('');

    elDrawerBody.innerHTML = '<div class="empty-hint">載入對照條文中...</div>';
    try {
      const law = await Engine.loadLaw(lawId);
      const art = law._artMap.get(artId) || law._artList.find((a) => !a.d);
      if (!art) {
        elDrawerBody.innerHTML = `<div class="empty-hint">找不到 ${Engine.escapeHTML(law.name)} 第 ${Engine.escapeHTML(artId)} 條</div>`;
        return;
      }
      const effArtId = art.id;
      const effKey = `${lawId}:${effArtId}`;
      const title = getDisplayTitle(lawId, effArtId, art.ti);
      const highlights = Storage.getHighlights(effKey);
      const note = Storage.getNote(effKey);
      const customLinks = Storage.getCustomLinksFor(effKey);
      const bodyHTML = Engine.renderArticleBodyHTML(art.c, art.r || [], highlights, Storage.getSettings().showParaNums);

      const activeList = law._artList.filter((a) => !a.d);
      const curPos = activeList.findIndex((a) => a.id === effArtId);
      const prevArt = curPos > 0 ? activeList[curPos - 1] : null;
      const nextArt = curPos >= 0 && curPos + 1 < activeList.length ? activeList[curPos + 1] : null;
      const canBack = app.peekCursor > 0;
      const canFwd = app.peekCursor >= 0 && app.peekCursor < app.peekHistory.length - 1;

      elDrawerBody.innerHTML = `
        <div class="compare-bar">
          <div class="compare-bar-row">
            <select id="compareLawSelect" class="select-input" title="選擇對照法規">${lawOptions}</select>
            <input type="text" id="compareArtInput" class="text-input" value="${Engine.escapeHTML(effArtId)}" placeholder="條號">
            <button class="btn-primary" id="btnCompareGo" style="padding:5px 10px;height:32px;">跳</button>
          </div>
          <div class="compare-bar-row" style="justify-content:space-between;flex-wrap:wrap;">
            <div style="display:flex;gap:4px;">
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnPeekBack" ${canBack ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'} title="瀏覽紀錄上一筆">←</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnPeekFwd" ${canFwd ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'} title="瀏覽紀錄下一筆">→</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnComparePrev" ${prevArt ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'}>▲ 上條</button>
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnCompareNext" ${nextArt ? '' : 'disabled style="opacity:0.4;padding:4px 8px;font-size:12px;"'}>▼ 下條</button>
            </div>
            <div style="display:flex;gap:4px;">
              <button class="btn-secondary" style="padding:4px 8px;font-size:12px;" id="btnCompareSwap" title="將主視窗與對照視窗法條互換">⇄ 對調</button>
              <button class="btn-primary" style="padding:4px 9px;font-size:12px;" id="btnPeekOpenMain">主視窗開啟 ↗</button>
            </div>
          </div>
        </div>

        <div class="peek-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div class="peek-law-name">${Engine.escapeHTML(law.name)}</div>
            <button class="art-btn" id="btnPeekCopy" title="複製對照條文">📋 複製</button>
          </div>
          <div class="peek-head">
            <span class="article-no">${Engine.escapeHTML(art.no)}</span>
            ${title ? `<span class="article-subject" style="cursor:default;">【${Engine.escapeHTML(title)}】</span>` : ''}
          </div>
          <div class="peek-body">${bodyHTML}</div>
        </div>

        ${note ? `
          <div class="inline-note-box" data-open-note="${effKey}" style="margin-bottom:12px;">
            <div class="inline-note-label"><span>📝 此條筆記</span></div>
            <div class="inline-note-content">${Engine.renderNoteHTML(note.content, app.catalog)}</div>
          </div>
        ` : ''}

        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-secondary" id="btnPeekEditNote">📝 註解</button>
          <button class="btn-secondary" id="btnPeekShowLinks">🔗 關聯 (${(art.r ? art.r.length : 0) + (art.b ? art.b.length : 0) + customLinks.length})</button>
          ${art.hc ? `<button class="btn-secondary" id="btnPeekShowHist">📜 修法理由 (${art.hc})</button>` : ''}
        </div>
      `;

      const jumpCompare = async () => {
        const lid = $('compareLawSelect').value;
        const rawA = $('compareArtInput').value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
        const targetLaw = await Engine.loadLaw(lid);
        if (rawA && targetLaw._artMap.has(rawA)) {
          peekArticle(lid, rawA);
        } else if (!rawA) {
          const first = targetLaw._artList.find((a) => !a.d);
          if (first) peekArticle(lid, first.id);
        } else {
          showToast(`${targetLaw.name} 查無第 ${rawA} 條`);
        }
      };

      $('compareLawSelect').addEventListener('change', async () => {
        const lid = $('compareLawSelect').value;
        const targetLaw = await Engine.loadLaw(lid);
        const first = targetLaw._artList.find((a) => !a.d);
        if (first) peekArticle(lid, first.id);
      });
      $('btnCompareGo').addEventListener('click', jumpCompare);
      $('compareArtInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') jumpCompare(); });
      $('btnComparePrev')?.addEventListener('click', () => { if (prevArt) peekArticle(lawId, prevArt.id); });
      $('btnCompareNext')?.addEventListener('click', () => { if (nextArt) peekArticle(lawId, nextArt.id); });
      $('btnCompareSwap')?.addEventListener('click', () => {
        if (!app.currentLaw) return;
        const mainLawId = app.currentLaw.id;
        // Find top visible article in main pane
        const firstVisible = Array.from(elReadingContainer.querySelectorAll('.article-card'))
          .find((c) => c.getBoundingClientRect().bottom > 120);
        const mainArtId = firstVisible ? firstVisible.dataset.artId : (app.currentLaw._artList[0] && app.currentLaw._artList[0].id);
        openLaw(lawId, effArtId);
        if (mainArtId) peekArticle(mainLawId, mainArtId);
      });
      $('btnPeekCopy')?.addEventListener('click', () => copyArticleText(lawId, effArtId, false));

      $('btnPeekBack')?.addEventListener('click', () => {
        if (app.peekCursor > 0) {
          app.peekCursor--;
          app.activeInspectorKey = app.peekHistory[app.peekCursor];
          renderPeekTab();
        }
      });
      $('btnPeekFwd')?.addEventListener('click', () => {
        if (app.peekCursor < app.peekHistory.length - 1) {
          app.peekCursor++;
          app.activeInspectorKey = app.peekHistory[app.peekCursor];
          renderPeekTab();
        }
      });
      $('btnPeekOpenMain')?.addEventListener('click', () => openLaw(lawId, effArtId));
      $('btnPeekEditNote')?.addEventListener('click', () => {
        app.activeInspectorKey = effKey;
        app.drawerTab = 'note';
        renderDrawer();
      });
      $('btnPeekShowLinks')?.addEventListener('click', () => {
        app.activeInspectorKey = effKey;
        app.drawerTab = 'links';
        renderDrawer();
      });
      $('btnPeekShowHist')?.addEventListener('click', () => {
        app.activeInspectorKey = effKey;
        app.drawerTab = 'history';
        renderDrawer();
      });
    } catch (e) {
      elDrawerBody.innerHTML = `<div class="empty-hint">載入失敗：${Engine.escapeHTML(e.message)}</div>`;
    }
  }

  async function renderHistoryTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">請在《民法》或《勞動基準法》點擊任一條文右上角的「📜 修法／理由」檢視修正前舊條文、立法理由與修正理由。</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;
    const title = getDisplayTitle(lawId, artId, art.ti);

    if (!law.hasHistory) {
      elDrawerBody.innerHTML = `
        <div style="margin-bottom:12px;">
          <div style="font-size:12.5px;color:var(--text-muted);">${Engine.escapeHTML(law.name)}</div>
          <div style="font-size:16px;font-weight:700;color:var(--accent);">第 ${Engine.escapeHTML(artId)} 條 ${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
        </div>
        <div class="empty-hint">目前修法沿革、舊法條與立法／修正理由功能收錄於《民法》與《勞動基準法》。</div>
      `;
      return;
    }

    elDrawerBody.innerHTML = '<div class="empty-hint">載入立法院修法沿革與立法理由中...</div>';
    const histMap = await Engine.loadHistory(lawId);
    const entries = histMap[artId] || [];

    elDrawerBody.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="font-size:12.5px;color:var(--text-muted);">${Engine.escapeHTML(law.name)} · 立法院官方沿革</div>
        <div style="font-size:16px;font-weight:700;color:var(--accent);">第 ${Engine.escapeHTML(artId)} 條 ${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
      </div>
      ${formatHistoryHTML(entries, art.c)}
    `;
  }

  async function renderNoteTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">請點擊任一條文右上角的「📝」來新增或編輯註解與重點。</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const lawMeta = app.lawMap.get(lawId);
    const lawName = lawMeta ? lawMeta.name : lawId;
    const title = getDisplayTitle(lawId, artId);
    const note = Storage.getNote(key);
    const highlights = Storage.getHighlights(key);

    const curNoteColor = (note && note.color) || 'indigo';

    elDrawerBody.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="font-size:12.5px;color:var(--text-muted);">${Engine.escapeHTML(lawName)}</div>
        <div style="font-size:16px;font-weight:700;color:var(--accent);">第 ${Engine.escapeHTML(artId)} 條 ${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
      </div>

      <label class="form-label">條文註解 / 爭點整理（輸入 [[民法:184]] 或 [[刑271]] 會自動變成可點擊連結）</label>
      <div class="note-color-picker" id="drawerNoteColorPicker">
        <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">註解方塊顏色：</span>
        <button type="button" class="color-dot c-indigo${curNoteColor === 'indigo' ? ' selected' : ''}" data-note-color="indigo" title="預設藍"></button>
        <button type="button" class="color-dot c-yellow${curNoteColor === 'yellow' ? ' selected' : ''}" data-note-color="yellow" title="黃色：重點"></button>
        <button type="button" class="color-dot c-pink${curNoteColor === 'pink' ? ' selected' : ''}" data-note-color="pink" title="粉色：爭點"></button>
        <button type="button" class="color-dot c-green${curNoteColor === 'green' ? ' selected' : ''}" data-note-color="green" title="綠色：要件"></button>
        <button type="button" class="color-dot c-blue${curNoteColor === 'blue' ? ' selected' : ''}" data-note-color="blue" title="藍色：實務"></button>
        <button type="button" class="color-dot c-orange${curNoteColor === 'orange' ? ' selected' : ''}" data-note-color="orange" title="橘色：例外"></button>
      </div>
      <div class="snippet-bar">
        <button class="snippet-btn" data-insert="【爭點】">+爭點</button>
        <button class="snippet-btn" data-insert="【實務見解】">+實務</button>
        <button class="snippet-btn" data-insert="【學說】">+學說</button>
        <button class="snippet-btn" data-insert="【構成要件】">+要件</button>
        <button class="snippet-btn" data-insert="[[民法:]]">+插入法條</button>
      </div>
      <textarea id="drawerNoteArea" class="text-area" placeholder="寫下您對本條的筆記、考點、實務字號或比較條文...">${Engine.escapeHTML(note ? note.content : '')}</textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
        <span style="font-size:12px;color:var(--text-muted);" id="noteSaveStatus">自動儲存或按按鈕儲存</span>
        <button class="btn-primary" id="btnSaveDrawerNote">儲存註解</button>
      </div>

      <div class="section-heading">
        <span>本條畫線重點 (${highlights.length})</span>
      </div>
      ${highlights.length === 0
        ? '<div style="font-size:13px;color:var(--text-muted);">尚未畫重點。選取條文文字即可單純畫重點（不須填註解），或點「加註解」附上彩色小方塊筆記。</div>'
        : highlights.map((h) => `
          <div class="peek-card" style="padding:10px 12px;margin-bottom:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">
              <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;">
                <span class="hl-memo-dot" style="margin:0;background:${(COLOR_META[h.color] || COLOR_META.yellow).hex};"></span>
                ${(COLOR_META[h.color] || COLOR_META.yellow).name}
              </span>
              <div style="display:flex;gap:6px;">
                <button class="hl-popover-btn" data-open-hl-memo="${h.id}" data-art-key="${key}">💬 ${h.note ? '編輯註解' : '加註解'}</button>
                <button class="hl-popover-btn danger" data-del-hl="${h.id}" data-art-key="${key}">刪除</button>
              </div>
            </div>
            <div style="font-size:13.5px;margin-bottom:${h.note ? '6px' : '0'};">「${Engine.escapeHTML(h.text)}」</div>
            ${h.note ? `<div style="font-size:13px;color:var(--text-secondary);padding-top:5px;border-top:1px dashed var(--border);">${Engine.renderNoteHTML(h.note, app.catalog)}</div>` : ''}
          </div>
        `).join('')
      }
    `;

    const area = $('drawerNoteArea');
    let selectedColor = curNoteColor;
    const saveNoteNow = (silent = false) => {
      Storage.setNote(key, area.value, selectedColor);
      rerenderArticleCard(lawId, artId);
      $('noteSaveStatus').textContent = '已儲存 ✓';
      if (!silent) showToast('註解已儲存');
    };

    $('drawerNoteColorPicker')?.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-note-color]');
      if (!dot) return;
      selectedColor = dot.dataset.noteColor;
      document.querySelectorAll('#drawerNoteColorPicker [data-note-color]').forEach((b) =>
        b.classList.toggle('selected', b === dot)
      );
      if (area.value.trim()) saveNoteNow(true);
    });

    $('btnSaveDrawerNote').addEventListener('click', () => saveNoteNow(false));
    let autoTimer = null;
    area.addEventListener('input', () => {
      $('noteSaveStatus').textContent = '編輯中...';
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => saveNoteNow(true), 600);
    });

    elDrawerBody.querySelectorAll('[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const txt = btn.dataset.insert;
        const start = area.selectionStart;
        const end = area.selectionEnd;
        area.value = area.value.slice(0, start) + txt + area.value.slice(end);
        area.focus();
        const cursor = txt.endsWith(']]') ? start + txt.length - 2 : start + txt.length;
        area.setSelectionRange(cursor, cursor);
        saveNoteNow(true);
      });
    });

    elDrawerBody.querySelectorAll('[data-del-hl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage.deleteHighlight(key, btn.dataset.delHl);
        rerenderArticleCard(lawId, artId);
        renderNoteTab();
        showToast('已刪除畫線');
      });
    });
  }

  async function renderLinksTab() {
    const key = app.activeInspectorKey;
    if (!key) {
      elDrawerBody.innerHTML = '<div class="empty-hint">請點擊任一條文右上角的「🔗」檢視自動引用、被引用條文，或新增自訂雙向互連！</div>';
      return;
    }
    const [lawId, artId] = key.split(':');
    const law = await Engine.loadLaw(lawId);
    const art = law._artMap.get(artId);
    if (!art) return;

    const title = getDisplayTitle(lawId, artId, art.ti);
    const customLinks = Storage.getCustomLinksFor(key);

    // Deduplicate outgoing auto-refs
    const outSeen = new Set();
    const outRefs = [];
    for (const r of (art.r || [])) {
      const k = `${r[2]}:${r[3]}`;
      if (!outSeen.has(k)) {
        outSeen.add(k);
        outRefs.push(k);
      }
    }
    const backlinks = art.b || [];

    const lawOptions = app.catalog.map((l) =>
      `<option value="${l.id}"${l.id === lawId ? ' selected' : ''}>${Engine.escapeHTML(l.name)}</option>`
    ).join('');

    const renderLinkRow = (targetKey, extraTag = '', deleteId = null) => {
      const [tl, ta] = targetKey.split(':');
      const tlName = (app.lawMap.get(tl) && app.lawMap.get(tl).name) || tl;
      const tTitle = getDisplayTitle(tl, ta);
      return `
        <div class="link-list-item">
          <button class="link-item-main" data-peek-law="${tl}" data-peek-art="${ta}" style="text-align:left;">
            <div class="link-item-top">
              ${Engine.escapeHTML(tlName)} 第 ${Engine.escapeHTML(ta)} 條
              ${extraTag ? `<span class="custom-link-tag" style="margin-left:4px;">${Engine.escapeHTML(extraTag)}</span>` : ''}
            </div>
            ${tTitle ? `<div class="link-item-sub">【${Engine.escapeHTML(tTitle)}】</div>` : ''}
          </button>
          ${deleteId ? `<button class="art-btn" data-del-custom-link="${deleteId}" title="移除連結" style="color:var(--danger);">✕</button>` : ''}
        </div>
      `;
    };

    elDrawerBody.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="font-size:12.5px;color:var(--text-muted);">${Engine.escapeHTML(law.name)}</div>
        <div style="font-size:16px;font-weight:700;color:var(--accent);">第 ${Engine.escapeHTML(artId)} 條 ${title ? `【${Engine.escapeHTML(title)}】` : ''}</div>
      </div>

      <div class="peek-card" style="padding:12px;">
        <div style="font-size:13px;font-weight:700;margin-bottom:8px;">➕ 新增自訂雙向互連</div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <select id="linkTargetLaw" class="select-input">${lawOptions}</select>
          <div style="display:flex;gap:6px;">
            <input type="text" id="linkTargetArt" class="text-input" placeholder="條號（如 277 或 191-3）" style="flex:1;">
            <input type="text" id="linkRelationTag" class="text-input" placeholder="關聯標籤（如 舉證責任）" style="flex:1;">
          </div>
          <button class="btn-primary" id="btnAddCustomLink">建立雙向連結</button>
        </div>
      </div>

      <div class="section-heading"><span>我的自訂雙向連結 (${customLinks.length})</span></div>
      ${customLinks.length
        ? customLinks.map((cl) => renderLinkRow(cl.peer, cl.label, cl.id)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">尚無自訂連結，可於上方建立跨法條雙向關聯。</div>'
      }

      <div class="section-heading"><span>本條主動引用 (${outRefs.length})</span></div>
      ${outRefs.length
        ? outRefs.map((k) => renderLinkRow(k)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">本條內文未直接引用其他條文。</div>'
      }

      <div class="section-heading"><span>被以下條文引用・反向連結 (${backlinks.length})</span></div>
      ${backlinks.length
        ? backlinks.map((k) => renderLinkRow(k)).join('')
        : '<div style="font-size:13px;color:var(--text-muted);">目前法典中無其他條文直接引用本條。</div>'
      }
    `;

    $('btnAddCustomLink').addEventListener('click', async () => {
      const targetLawId = $('linkTargetLaw').value;
      const targetArtRaw = $('linkTargetArt').value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
      const relLabel = $('linkRelationTag').value.trim();
      if (!targetArtRaw) {
        showToast('請輸入目標條號');
        return;
      }
      const targetLaw = await Engine.loadLaw(targetLawId);
      if (!targetLaw._artMap.has(targetArtRaw)) {
        showToast(`${targetLaw.name} 查無第 ${targetArtRaw} 條`);
        return;
      }
      const targetKey = `${targetLawId}:${targetArtRaw}`;
      if (targetKey === key) {
        showToast('不能連結到同一條文');
        return;
      }
      Storage.addCustomLink(key, targetKey, relLabel);
      rerenderArticleCard(lawId, artId);
      rerenderArticleCard(targetLawId, targetArtRaw);
      renderLinksTab();
      showToast(`已建立雙向連結 ⇄ ${targetLaw.name} 第 ${targetArtRaw} 條`);
    });

    elDrawerBody.querySelectorAll('[data-del-custom-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lidToDel = btn.dataset.delCustomLink;
        const found = Storage.state.customLinks.find((l) => l.id === lidToDel);
        Storage.deleteCustomLink(lidToDel);
        rerenderArticleCard(lawId, artId);
        if (found) {
          const peer = found.from === key ? found.to : found.from;
          const [pl, pa] = peer.split(':');
          rerenderArticleCard(pl, pa);
        }
        renderLinksTab();
        showToast('已移除自訂連結');
      });
    });
  }

  // =========================================================================
  // Omni-Search (Shorthand + Law Names + 8,216 條文主旨 + Full Text)
  // =========================================================================
  let searchTimer = null;

  function renderOmniSearch(rawQuery) {
    const q = (rawQuery || '').trim();
    elClearSearch.classList.toggle('visible', q.length > 0);
    if (!q) {
      elSearchDropdown.classList.remove('open');
      return;
    }

    const sections = [];
    const parsedQ = Engine.parseMultiQuery(q);
    const isMulti = parsedQ.includes.length > 1 || parsedQ.excludes.length > 0;
    const primaryTok = parsedQ.includes[0] || q.toLowerCase();

    // 1. Direct shorthand jump (e.g. "民184", "刑訴95", "191-3")
    const sh = Engine.parseShorthand(q, app.catalog);
    if (sh) {
      const ti = getDisplayTitle(sh.lawId, sh.artId);
      sections.push(`
        <div class="search-group-title">⚡ 條號速跳</div>
        <button class="search-item" data-search-go="${sh.lawId}:${sh.artId}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.escapeHTML(sh.lawName)} 第 ${Engine.escapeHTML(sh.artId)} 條</span>
            ${ti ? `<span class="search-item-title">【${Engine.escapeHTML(ti)}】</span>` : ''}
          </div>
          <div class="search-item-snippet">按 Enter 或點擊立即跳轉</div>
        </button>
      `);
    } else if (/^\d+(?:-\d+)?$/.test(q) && app.currentLaw && app.currentLaw._artMap.has(q)) {
      const ti = getDisplayTitle(app.currentLaw.id, q);
      sections.push(`
        <div class="search-group-title">⚡ 本法條號</div>
        <button class="search-item" data-search-go="${app.currentLaw.id}:${q}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.escapeHTML(app.currentLaw.name)} 第 ${Engine.escapeHTML(q)} 條</span>
            ${ti ? `<span class="search-item-title">【${Engine.escapeHTML(ti)}】</span>` : ''}
          </div>
        </button>
      `);
    }

    // 2. Law name / alias matches
    const lawHits = app.catalog.filter((l) =>
      Engine.matchesMultiQuery(`${l.name} ${(l.shorts || []).join(' ')} ${l.note || ''}`, parsedQ)
    ).slice(0, 6);
    if (lawHits.length) {
      sections.push('<div class="search-group-title">📚 法規名稱</div>' + lawHits.map((l) => `
        <button class="search-item" data-search-law="${l.id}">
          <div class="search-item-head">
            <span class="search-item-law">${Engine.highlightQueryHTML(l.name, parsedQ.includes)}</span>
            <span style="font-size:12px;color:var(--text-muted);">${l.activeCount} 條</span>
          </div>
          ${l.note ? `<div class="search-item-snippet">${Engine.escapeHTML(l.note)}</div>` : ''}
        </button>
      `).join(''));
    }

    // 3. 條文主旨 matches across all 8,216 active articles (supports multi-keyword AND!)
    if (q.length >= 2) {
      const titleHits = [];
      for (let i = 0; i < app.searchIndex.length; i++) {
        const [lid, aid, ti] = app.searchIndex[i];
        const effTi = Storage.getCustomTitle(`${lid}:${aid}`) || ti;
        const ln = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
        if (effTi && Engine.matchesMultiQuery(`${ln} 第${aid}條 ${effTi}`, parsedQ)) {
          titleHits.push([lid, aid, effTi]);
          if (titleHits.length >= 16) break;
        }
      }
      if (titleHits.length) {
        sections.push(`<div class="search-group-title">🏷 條文主旨符合${isMulti ? '（多關鍵字 AND）' : ''}</div>` + titleHits.map(([lid, aid, ti]) => {
          const ln = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
          return `
            <button class="search-item" data-search-go="${lid}:${aid}">
              <div class="search-item-head">
                <span class="search-item-law">${Engine.highlightQueryHTML(ln, parsedQ.includes)} 第 ${Engine.escapeHTML(aid)} 條</span>
                <span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>
              </div>
            </button>
          `;
        }).join(''));
      }

      // 4. Current law multi-keyword full-text search
      if (app.currentLaw) {
        const curHits = [];
        for (const art of app.currentLaw._artList) {
          if (art.d) continue;
          const ti = getDisplayTitle(app.currentLaw.id, art.id, art.ti);
          if (Engine.matchesMultiQuery(`${ti} ${art.c}`, parsedQ)) {
            const idx = art.c.toLowerCase().indexOf(primaryTok);
            const s = idx >= 0 ? Math.max(0, idx - 18) : 0;
            const snip = (s > 0 ? '…' : '') + art.c.slice(s, s + 64).replace(/\n/g, ' ');
            curHits.push([art.id, ti, snip]);
            if (curHits.length >= 12) break;
          }
        }
        if (curHits.length) {
          sections.push(`<div class="search-group-title">📄 《${Engine.escapeHTML(app.currentLaw.name)}》全文檢索${isMulti ? '（多關鍵字）' : ''}</div>` + curHits.map(([aid, ti, snip]) => `
            <button class="search-item" data-search-go="${app.currentLaw.id}:${aid}">
              <div class="search-item-head">
                <span class="search-item-law">第 ${Engine.escapeHTML(aid)} 條</span>
                <span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>
              </div>
              <div class="search-item-snippet">${Engine.highlightQueryHTML(snip, parsedQ.includes)}</div>
            </button>
          `).join(''));
        }
      }

      // 5. Button to run deep multi-keyword full-text search across ALL 56 laws
      sections.push(`
        <div style="padding:8px 12px;text-align:center;background:var(--bg-subtle);">
          <button class="btn-secondary" id="btnDeepFullText" style="width:100%;">🔎 在全部 56 部法典內文搜尋「${Engine.escapeHTML(q)}」</button>
        </div>
      `);
    }

    elSearchDropdown.innerHTML = sections.length
      ? sections.join('')
      : '<div class="empty-hint" style="padding:18px;">找不到符合項目（提示：多關鍵字請用空白隔開，-詞 可排除）</div>';
    elSearchDropdown.classList.add('open');

    const deepBtn = $('btnDeepFullText');
    if (deepBtn) {
      deepBtn.addEventListener('click', () => runGlobalFullTextSearch(q));
    }
  }

  async function runGlobalFullTextSearch(q) {
    const parsedQ = Engine.parseMultiQuery(q);
    const primaryTok = parsedQ.includes[0] || q.toLowerCase();
    elSearchDropdown.innerHTML = '<div class="empty-hint" style="padding:20px;">正在多關鍵字檢索全部 56 部法典全文...</div>';
    const hits = [];
    for (const lawMeta of app.catalog) {
      const law = await Engine.loadLaw(lawMeta.id);
      for (const art of law._artList) {
        if (art.d) continue;
        const ti = getDisplayTitle(law.id, art.id, art.ti);
        if (Engine.matchesMultiQuery(`${law.name} ${ti} ${art.c}`, parsedQ)) {
          const idx = art.c.toLowerCase().indexOf(primaryTok);
          const s = idx >= 0 ? Math.max(0, idx - 16) : 0;
          const snip = (s > 0 ? '…' : '') + art.c.slice(s, s + 64).replace(/\n/g, ' ');
          hits.push([law.id, law.name, art.id, ti, snip]);
          if (hits.length >= 60) break;
        }
      }
      if (hits.length >= 60) break;
    }
    if (!hits.length) {
      elSearchDropdown.innerHTML = `<div class="empty-hint" style="padding:20px;">全部 56 部法典內文均無同時符合「${Engine.escapeHTML(q)}」的條文</div>`;
      return;
    }
    elSearchDropdown.innerHTML = `<div class="search-group-title">🌐 全 56 部法典多關鍵字全文符合（顯示前 ${hits.length} 條）</div>` + hits.map(([lid, ln, aid, ti, snip]) => `
      <button class="search-item" data-search-go="${lid}:${aid}">
        <div class="search-item-head">
          <span class="search-item-law">${Engine.escapeHTML(ln)} 第 ${Engine.escapeHTML(aid)} 條</span>
          <span class="search-item-title">【${Engine.highlightQueryHTML(ti, parsedQ.includes)}】</span>
        </div>
        <div class="search-item-snippet">${Engine.highlightQueryHTML(snip, parsedQ.includes)}</div>
      </button>
    `).join('');
  }

  // =========================================================================
  // Modals & Responsive Backdrop
  // =========================================================================
  function openModal(id) {
    $(id).classList.add('open');
  }
  function closeModal(id) {
    $(id).classList.remove('open');
  }
  function updateBackdrop() {
    const w = window.innerWidth;
    const sidebarOverlay = w <= 860 && !elSidebar.classList.contains('collapsed');
    // iPad Landscape (>900px): true side-by-side split view -> no backdrop!
    // Mobile (<=760px): bottom preview sheet leaves top half interactive unless expanded!
    const drawerOverlay = (w <= 900 && w > 760 && app.drawerOpen)
      || (w <= 760 && app.drawerOpen && elRightDrawer.classList.contains('expanded'));
    elMobileBackdrop.classList.toggle('open', sidebarOverlay || drawerOverlay);
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    // Sidebar Toggle
    $('btnToggleSidebar').addEventListener('click', () => {
      elSidebar.classList.toggle('collapsed');
      updateBackdrop();
    });

    $('btnToggleDrawer').addEventListener('click', () => {
      if (app.drawerOpen) closeDrawer();
      else openDrawer();
    });
    $('btnCloseDrawer').addEventListener('click', closeDrawer);

    // Mobile Bottom Preview Sheet Expand/Collapse
    const toggleSheetExpand = () => {
      elRightDrawer.classList.toggle('expanded');
      updateBackdrop();
    };
    $('drawerSheetHandle')?.addEventListener('click', toggleSheetExpand);
    $('btnExpandSheet')?.addEventListener('click', toggleSheetExpand);

    elMobileBackdrop.addEventListener('click', () => {
      if (window.innerWidth <= 860) elSidebar.classList.add('collapsed');
      if (window.innerWidth <= 900) {
        if (window.innerWidth <= 760 && elRightDrawer.classList.contains('expanded')) {
          elRightDrawer.classList.remove('expanded');
        } else {
          closeDrawer();
        }
      }
      updateBackdrop();
    });

    // Sidebar Tabs
    document.querySelectorAll('.sidebar-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.sidebarTab = btn.dataset.stab;
        renderSidebar();
      });
    });

    elSidebarLawFilter.addEventListener('input', () => renderLawsList());

    // Sidebar Delegation
    elSidebarBody.addEventListener('click', (e) => {
      const catBtn = e.target.closest('[data-toggle-cat]');
      if (catBtn) {
        const cat = catBtn.dataset.toggleCat;
        if (app.closedCats.has(cat)) app.closedCats.delete(cat);
        else app.closedCats.add(cat);
        catBtn.closest('.cat-group').classList.toggle('closed');
        return;
      }
      const lawBtn = e.target.closest('[data-open-law]');
      if (lawBtn) {
        openLaw(lawBtn.dataset.openLaw);
        return;
      }
      const tocBtn = e.target.closest('[data-jump-idx]');
      if (tocBtn) {
        const idx = Number(tocBtn.dataset.jumpIdx);
        if (idx >= app.renderedCount) appendLawItems(idx + 60);
        const el = elReadingContainer.querySelector(`[data-item-idx="${idx}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (window.innerWidth <= 860) {
          elSidebar.classList.add('collapsed');
          updateBackdrop();
        }
        return;
      }
      const sfBtn = e.target.closest('[data-study-filter]');
      if (sfBtn) {
        app.studyFilter = sfBtn.dataset.studyFilter;
        renderStudyDashboard();
        return;
      }
      const jumpKeyBtn = e.target.closest('[data-jump-key]');
      if (jumpKeyBtn) {
        const [lid, aid] = jumpKeyBtn.dataset.jumpKey.split(':');
        openLaw(lid, aid);
      }
    });

    // Infinite scroll chunk loader
    elReadingScroll.addEventListener('scroll', () => {
      const items = app.filteredItems || (app.currentLaw ? app.currentLaw.items : []);
      if (!app.currentLaw || app.renderedCount >= items.length) return;
      const dist = elReadingScroll.scrollHeight - elReadingScroll.scrollTop - elReadingScroll.clientHeight;
      if (dist < 900) {
        appendLawItems(app.renderedCount + CHUNK_SIZE);
      }
    }, { passive: true });

    // Article Filter Bar (Current Law)
    $('lawFilterBar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-art-filter]');
      if (!btn) return;
      app.articleFilter = btn.dataset.artFilter;
      document.querySelectorAll('[data-art-filter]').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      rebuildFilteredItemsAndRender();
    });
    let inLawTimer = null;
    $('inLawFilterInput')?.addEventListener('input', (e) => {
      clearTimeout(inLawTimer);
      inLawTimer = setTimeout(() => {
        app.inLawQuery = e.target.value;
        rebuildFilteredItemsAndRender();
      }, 140);
    });

    // Recitation & Cloze Mode Controls
    const rerenderAllVisible = () => {
      if (!app.currentLaw) return;
      const savedScroll = elReadingScroll.scrollTop;
      const prevCount = Math.max(app.renderedCount, CHUNK_SIZE);
      elReadingContainer.innerHTML = '';
      app.renderedCount = 0;
      appendLawItems(prevCount);
      elReadingScroll.scrollTop = savedScroll;
      updateReciteStat();
    };

    $('btnReciteMode')?.addEventListener('click', () => {
      app.reciteMode = !app.reciteMode;
      $('btnReciteMode').classList.toggle('active', app.reciteMode);
      $('reciteBar').classList.toggle('open', app.reciteMode);
      if (app.reciteMode) {
        hideSelectionUI();
        showToast('🧠 已開啟背誦填空模式（點空格顯示答案）');
      } else {
        showToast('已關閉背誦模式');
      }
      rerenderAllVisible();
    });

    $('segReciteMode')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      app.reciteStyle = btn.dataset.rmode;
      app.reciteRevealAll = false;
      $('btnReciteRevealAll')?.classList.remove('active');
      document.querySelectorAll('#segReciteMode .seg-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      rerenderAllVisible();
    });

    $('btnReciteTyping')?.addEventListener('click', () => {
      app.reciteTyping = !app.reciteTyping;
      $('btnReciteTyping').classList.toggle('active', app.reciteTyping);
      rerenderAllVisible();
    });

    $('btnReciteRevealAll')?.addEventListener('click', () => {
      app.reciteRevealAll = !app.reciteRevealAll;
      $('btnReciteRevealAll').classList.toggle('active', app.reciteRevealAll);
      $('btnReciteRevealAll').textContent = app.reciteRevealAll ? '🙈 恢復遮罩' : '👁 全部顯示';
      rerenderAllVisible();
    });

    $('btnReciteReset')?.addEventListener('click', () => {
      app.reciteRevealAll = false;
      app.reciteRevealedBlanks.clear();
      app.reciteRevealedArts.clear();
      $('btnReciteRevealAll')?.classList.remove('active');
      if ($('btnReciteRevealAll')) $('btnReciteRevealAll').textContent = '👁 全部顯示';
      rerenderAllVisible();
      showToast('已重新遮罩全部填空');
    });

    // Live check for Cloze Typing Inputs
    elReadingContainer.addEventListener('input', (e) => {
      const inp = e.target.closest('.cloze-input');
      if (!inp) return;
      const val = inp.value.trim();
      const ans = inp.dataset.answer || '';
      if (!val) {
        inp.classList.remove('correct', 'wrong');
      } else if (val === ans) {
        inp.classList.add('correct');
        inp.classList.remove('wrong');
      } else if (ans.startsWith(val)) {
        inp.classList.remove('correct', 'wrong');
      } else {
        inp.classList.add('wrong');
        inp.classList.remove('correct');
      }
    });

    // Law Subbar Controls
    $('jumpArtInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const raw = e.target.value.trim().replace(/[第條\s]/g, '').replace(/之/g, '-');
        if (raw) scrollToArticle(raw);
      }
    });

    $('btnToggleTitles').addEventListener('click', () => {
      const next = !Storage.getSettings().showTitles;
      Storage.updateSettings({ showTitles: next });
      applySettingsToDOM();
    });

    $('btnToggleDeleted').addEventListener('click', () => {
      const next = !Storage.getSettings().hideDeleted;
      Storage.updateSettings({ hideDeleted: next });
      applySettingsToDOM();
    });

    // Highlighter Mode Topbar Controls
    $('btnHlMode').addEventListener('click', () => {
      app.hlMode = !app.hlMode;
      $('hlModePill').classList.toggle('active', app.hlMode);
      showToast(app.hlMode ? `螢光筆模式已開啟（選字即畫${COLOR_META[app.hlPresetColor].name}色）` : '已關閉自動螢光筆模式');
    });

    document.querySelectorAll('[data-hl-preset]').forEach((dot) => {
      dot.addEventListener('click', () => {
        app.hlPresetColor = dot.dataset.hlPreset;
        document.querySelectorAll('[data-hl-preset]').forEach((d) =>
          d.classList.toggle('selected', d === dot)
        );
        if (!app.hlMode) {
          app.hlMode = true;
          $('hlModePill').classList.add('active');
        }
        showToast(`已切換螢光筆：${COLOR_META[app.hlPresetColor].name}`);
      });
    });

    // Omni-Search Events
    elOmniSearch.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => renderOmniSearch(elOmniSearch.value), 100);
    });
    elOmniSearch.addEventListener('focus', () => {
      if (elOmniSearch.value.trim()) renderOmniSearch(elOmniSearch.value);
    });
    elOmniSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = elSearchDropdown.querySelector('.search-item');
        if (first) first.click();
      } else if (e.key === 'Escape') {
        elSearchDropdown.classList.remove('open');
        elOmniSearch.blur();
      }
    });
    elClearSearch.addEventListener('click', () => {
      elOmniSearch.value = '';
      elClearSearch.classList.remove('visible');
      elSearchDropdown.classList.remove('open');
      elOmniSearch.focus();
    });
    elSearchDropdown.addEventListener('click', (e) => {
      const go = e.target.closest('[data-search-go]');
      if (go) {
        const [lid, aid] = go.dataset.searchGo.split(':');
        elSearchDropdown.classList.remove('open');
        openLaw(lid, aid);
        return;
      }
      const goLaw = e.target.closest('[data-search-law]');
      if (goLaw) {
        elSearchDropdown.classList.remove('open');
        openLaw(goLaw.dataset.searchLaw);
      }
    });

    // Global Keyboard Shortcuts (Mac)
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        elOmniSearch.focus();
        elOmniSearch.select();
      } else if (e.key === 'Escape') {
        elSearchDropdown.classList.remove('open');
        hideSelectionUI();
        hideEditHighlightPopover();
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      }
    });

    // Reading Pane Click Delegation
    elReadingContainer.addEventListener('click', (e) => {
      // Cross-reference link click -> Open Split Peek Drawer
      const xref = e.target.closest('a.xref-link');
      if (xref) {
        e.preventDefault();
        elXrefTooltip.classList.remove('open');
        peekArticle(xref.dataset.law, xref.dataset.art);
        return;
      }

      // Custom link chip -> Open Split Peek Drawer
      const clChip = e.target.closest('[data-peek-law]');
      if (clChip) {
        peekArticle(clChip.dataset.peekLaw, clChip.dataset.peekArt);
        return;
      }

      // Existing highlight clicked (only when no active text selection)
      const mark = e.target.closest('mark.hl');
      if (mark && window.getSelection().isCollapsed) {
        const card = mark.closest('.article-card');
        if (card) {
          openEditHighlightPopover(mark, card.dataset.artKey);
          return;
        }
      }

      // Edit 條文主旨
      const subj = e.target.closest('[data-edit-title]');
      if (subj) {
        const key = subj.dataset.editTitle;
        const [lid, aid] = key.split(':');
        app.editingTitleTarget = { lawId: lid, artId: aid, key };
        const lawName = (app.lawMap.get(lid) && app.lawMap.get(lid).name) || lid;
        $('titleEditArtLabel').textContent = `${lawName} 第 ${aid} 條`;
        $('titleEditInput').value = getDisplayTitle(lid, aid);
        openModal('titleEditModal');
        setTimeout(() => $('titleEditInput').focus(), 50);
        return;
      }

      // Highlight memo chip click
      const hmChip = e.target.closest('[data-open-hl-memo]');
      if (hmChip) {
        openHighlightMemoModal(hmChip.dataset.artKey, hmChip.dataset.openHlMemo);
        return;
      }

      // Inline note box click
      const noteBox = e.target.closest('[data-open-note]');
      if (noteBox) {
        openInspector(noteBox.dataset.openNote, 'note');
        return;
      }

      // Cloze Mode: tap blank or eye to toggle reveal
      const blankBtn = e.target.closest('[data-reveal-blank]');
      if (blankBtn) {
        const bid = blankBtn.dataset.revealBlank;
        if (app.reciteRevealedBlanks.has(bid)) app.reciteRevealedBlanks.delete(bid);
        else app.reciteRevealedBlanks.add(bid);
        const card = blankBtn.closest('.article-card');
        if (card) rerenderArticleCard(card.dataset.lawId, card.dataset.artId);
        return;
      }
      const fullMask = e.target.closest('[data-toggle-full-reveal]');
      if (fullMask) {
        const k = fullMask.dataset.toggleFullReveal;
        app.reciteRevealedArts.add(k);
        const [lid, aid] = k.split(':');
        rerenderArticleCard(lid, aid);
        return;
      }

      // Article Action Buttons (📜 / 📋 / ★ / 📝 / 🔗 / 👁 / ✓)
      const actBtn = e.target.closest('[data-action]');
      if (actBtn) {
        const act = actBtn.dataset.action;
        const key = actBtn.dataset.artKey;
        const [lid, aid] = key.split(':');
        if (act === 'bookmark') {
          const on = Storage.toggleBookmark(key);
          rerenderArticleCard(lid, aid);
          showToast(on ? '★ 已加入重點書籤' : '已取消重點書籤');
        } else if (act === 'note') {
          openInspector(key, 'note');
        } else if (act === 'links') {
          openInspector(key, 'links');
        } else if (act === 'copy') {
          copyArticleText(lid, aid, e.shiftKey);
        } else if (act === 'history') {
          if (app.expandedHistory.has(key)) {
            app.expandedHistory.delete(key);
            rerenderArticleCard(lid, aid);
          } else {
            app.expandedHistory.add(key);
            rerenderArticleCard(lid, aid);
            Engine.loadHistory(lid).then((histMap) => {
              const box = elReadingContainer.querySelector(`.history-box[data-hist-box="${key}"] .history-box-content`);
              const art = app.currentLaw && app.currentLaw._artMap.get(aid);
              if (box && art) {
                box.innerHTML = formatHistoryHTML(histMap[aid] || [], art.c);
              }
            }).catch(() => {});
          }
        } else if (act === 'history-drawer') {
          openInspector(key, 'history');
        } else if (act === 'recite-reveal') {
          if (app.reciteRevealedArts.has(key)) app.reciteRevealedArts.delete(key);
          else app.reciteRevealedArts.add(key);
          rerenderArticleCard(lid, aid);
        } else if (act === 'recite-master') {
          if (app.reciteMastered.has(key)) app.reciteMastered.delete(key);
          else app.reciteMastered.add(key);
          rerenderArticleCard(lid, aid);
          updateReciteStat();
        }
      }
    });

    // Right Drawer Click Delegation (nested cross-ref links & memo chips)
    elDrawerBody.addEventListener('click', (e) => {
      const xref = e.target.closest('a.xref-link');
      if (xref) {
        e.preventDefault();
        peekArticle(xref.dataset.law, xref.dataset.art);
        return;
      }
      const pBtn = e.target.closest('[data-peek-law]');
      if (pBtn) {
        peekArticle(pBtn.dataset.peekLaw, pBtn.dataset.peekArt);
        return;
      }
      const hmBtn = e.target.closest('[data-open-hl-memo]');
      if (hmBtn) {
        openHighlightMemoModal(hmBtn.dataset.artKey, hmBtn.dataset.openHlMemo);
        return;
      }
      const noteBox = e.target.closest('[data-open-note]');
      if (noteBox) {
        openInspector(noteBox.dataset.openNote, 'note');
      }
    });

    // Drawer Tabs
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.drawerTab = btn.dataset.dtab;
        renderDrawer();
      });
    });

    // Desktop Hover Tooltip on Cross-Reference Links
    if (!app.isCoarsePointer) {
      elReadingContainer.addEventListener('mouseover', async (e) => {
        const xref = e.target.closest('a.xref-link');
        if (!xref) return;
        const lid = xref.dataset.law;
        const aid = xref.dataset.art;
        const lawMeta = app.lawMap.get(lid);
        if (!lawMeta) return;
        const title = getDisplayTitle(lid, aid);
        const cached = Engine.getCachedArticle(lid, aid);

        elXrefTooltip.innerHTML = `
          <div class="xref-tooltip-head">${Engine.escapeHTML(lawMeta.name)} 第 ${Engine.escapeHTML(aid)} 條</div>
          ${title ? `<div class="xref-tooltip-title">【${Engine.escapeHTML(title)}】</div>` : ''}
          <div class="xref-tooltip-body">${cached ? Engine.escapeHTML(cached.c) : '點擊即可於右側對照閱讀全文...'}</div>
        `;
        const rect = xref.getBoundingClientRect();
        elXrefTooltip.classList.add('open');
        const tw = elXrefTooltip.offsetWidth || 340;
        let left = Math.max(12, Math.min(window.innerWidth - tw - 12, rect.left));
        let top = rect.bottom + 8;
        if (top + 160 > window.innerHeight) top = Math.max(60, rect.top - elXrefTooltip.offsetHeight - 8);
        elXrefTooltip.style.left = `${left}px`;
        elXrefTooltip.style.top = `${top}px`;

        if (!cached) {
          Engine.loadLaw(lid).then((loaded) => {
            const a = loaded._artMap.get(aid);
            if (a && elXrefTooltip.classList.contains('open')) {
              const bodyDiv = elXrefTooltip.querySelector('.xref-tooltip-body');
              if (bodyDiv) bodyDiv.textContent = a.c;
            }
          }).catch(() => {});
        }
      });

      elReadingContainer.addEventListener('mouseout', (e) => {
        if (e.target.closest('a.xref-link')) {
          elXrefTooltip.classList.remove('open');
        }
      });
    }

    // Text Selection Listeners (Mac mouseup + iPad selectionchange)
    elReadingContainer.addEventListener('mouseup', () => {
      setTimeout(() => inspectCurrentSelection(true), 20);
    });
    document.addEventListener('selectionchange', () => {
      clearTimeout(selDebounce);
      selDebounce = setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          hideSelectionUI();
        } else if (app.isCoarsePointer || window.innerWidth <= 900) {
          inspectCurrentSelection(false);
        }
      }, 140);
    });

    // Highlight Popover & Touch Bar Color Pickers
    const onColorPick = (e) => {
      const btn = e.target.closest('[data-pick-color]');
      if (!btn) return;
      e.preventDefault();
      commitPendingHighlight(btn.dataset.pickColor, false);
    };
    elHlPopover.addEventListener('mousedown', (e) => e.preventDefault());
    elTouchHlBar.addEventListener('mousedown', (e) => e.preventDefault());
    elHlPopover.addEventListener('click', onColorPick);
    elTouchHlBar.addEventListener('click', onColorPick);

    $('btnHlAndNote').addEventListener('click', () => commitPendingHighlight(app.hlPresetColor, true));
    $('btnTouchHlNote').addEventListener('click', () => commitPendingHighlight(app.hlPresetColor, true));
    $('btnTouchHlCancel').addEventListener('click', () => {
      window.getSelection().removeAllRanges();
      hideSelectionUI();
    });
    $('btnHlCopy').addEventListener('click', () => {
      if (app.pendingSel) {
        Engine.copyTextSafe(app.pendingSel.text).then((ok) => showToast(ok ? '已複製選取文字' : '複製失敗'));
      }
      window.getSelection().removeAllRanges();
      hideSelectionUI();
    });

    // Existing Highlight Edit Popover
    elHlEditPopover.addEventListener('click', (e) => {
      const colBtn = e.target.closest('[data-edit-color]');
      if (colBtn && app.editingHl) {
        const { lawId, artId, hlId } = app.editingHl;
        Storage.updateHighlight(`${lawId}:${artId}`, hlId, { color: colBtn.dataset.editColor });
        rerenderArticleCard(lawId, artId);
        hideEditHighlightPopover();
        showToast('已變更畫線顏色');
      }
    });
    $('btnEditHlMemo').addEventListener('click', () => {
      if (!app.editingHl) return;
      const { lawId, artId, hlId } = app.editingHl;
      hideEditHighlightPopover();
      openHighlightMemoModal(`${lawId}:${artId}`, hlId);
    });
    $('btnDeleteHl').addEventListener('click', () => {
      if (!app.editingHl) return;
      const { lawId, artId, hlId } = app.editingHl;
      Storage.deleteHighlight(`${lawId}:${artId}`, hlId);
      rerenderArticleCard(lawId, artId);
      if (app.drawerOpen && app.drawerTab === 'note') renderNoteTab();
      hideEditHighlightPopover();
      showToast('已刪除畫線重點');
    });

    // Highlight Memo Modal Color Picker & Save
    $('hlMemoColorPicker')?.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-memo-color]');
      if (!dot || !app.memoEditingHl) return;
      app.memoEditingHl.color = dot.dataset.memoColor;
      document.querySelectorAll('#hlMemoColorPicker [data-memo-color]').forEach((b) =>
        b.classList.toggle('selected', b === dot)
      );
    });
    $('btnSaveHlMemo').addEventListener('click', () => {
      if (!app.memoEditingHl) return;
      const { lawId, artId, hlId, color } = app.memoEditingHl;
      const noteText = $('hlMemoTextarea').value.trim();
      Storage.updateHighlight(`${lawId}:${artId}`, hlId, { note: noteText, color });
      rerenderArticleCard(lawId, artId);
      if (app.drawerOpen && app.drawerTab === 'note') renderNoteTab();
      app.memoEditingHl = null;
      closeModal('hlMemoModal');
      showToast(noteText ? '重點註解已儲存' : '已更新畫線（無註解）');
    });

    // Custom 條文主旨 Modal Save & Reset
    $('btnSaveTitle').addEventListener('click', () => {
      if (!app.editingTitleTarget) return;
      const { lawId, artId, key } = app.editingTitleTarget;
      Storage.setCustomTitle(key, $('titleEditInput').value.trim());
      rerenderArticleCard(lawId, artId);
      closeModal('titleEditModal');
      showToast('已更新條文主旨');
    });
    $('btnResetTitle').addEventListener('click', () => {
      if (!app.editingTitleTarget) return;
      const { lawId, artId, key } = app.editingTitleTarget;
      Storage.setCustomTitle(key, '');
      rerenderArticleCard(lawId, artId);
      closeModal('titleEditModal');
      showToast('已恢復預設條文主旨');
    });

    // Close popovers when clicking outside
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.omni-search-wrap')) elSearchDropdown.classList.remove('open');
      if (elHlEditPopover.classList.contains('open') && !e.target.closest('#hlEditPopover') && !e.target.closest('mark.hl')) {
        hideEditHighlightPopover();
      }
    });

    // Settings Modal
    $('btnSettingsModal').addEventListener('click', () => openModal('settingsModal'));
    $('btnSyncModal').addEventListener('click', () => openModal('syncModal'));

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.remove('open');
      });
    });

    $('segTheme').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      Storage.updateSettings({ theme: btn.dataset.val });
      applySettingsToDOM();
    });
    $('segFont').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      Storage.updateSettings({ font: btn.dataset.val });
      applySettingsToDOM();
    });
    $('fontSizeSlider').addEventListener('input', (e) => {
      const sz = Number(e.target.value);
      Storage.updateSettings({ fontSize: sz });
      applySettingsToDOM();
    });
    $('chkParaNums').addEventListener('change', (e) => {
      Storage.updateSettings({ showParaNums: e.target.checked });
      applySettingsToDOM();
      if (app.currentLaw) openLaw(app.currentLaw.id);
    });

    // Offline Cache All 56 Laws
    $('btnCacheAllOffline').addEventListener('click', async () => {
      if (location.protocol === 'file:') {
        showToast('您已在本機離線開啟，無需快取！');
        return;
      }
      if (!('serviceWorker' in navigator)) {
        showToast('此瀏覽器不支援 Service Worker 離線快取');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const urls = app.catalog.map((l) => `./data/laws/${l.id}.json`);
      app.catalog.forEach((l) => {
        if (l.hasHistory) urls.push(`./data/history/${l.id}.json`);
      });
      if (reg.active) {
        reg.active.postMessage({ type: 'CACHE_ALL_LAWS', urls });
        $('offlineCacheDesc').textContent = '開始離線快取全部 56 部法規與修法理由...';
        showToast('開始快取全部 56 部法規與修法理由...');
      }
    });

    // Export Scope Selector
    $('segExportScope')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      app.exportScope = btn.dataset.escope;
      document.querySelectorAll('#segExportScope .seg-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    });

    // Backup, Import & Sync
    $('btnExportJSON').addEventListener('click', () => {
      Storage.exportJSON();
      showToast('已匯出 JSON 備份檔');
    });
    $('btnImportJSON').addEventListener('click', () => $('importFileInput').click());
    $('importFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          Storage.mergeIncoming(parsed, 'merge');
          applySettingsToDOM();
          if (app.currentLaw) openLaw(app.currentLaw.id);
          renderSidebar();
          closeModal('syncModal');
          showToast('✅ 筆記與重點已智慧合併匯入！');
        } catch (err) {
          showToast('匯入失敗：檔案格式錯誤');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('btnExportMD').addEventListener('click', () => {
      const onlyLaw = app.exportScope === 'current' && app.currentLaw ? app.currentLaw.id : null;
      Storage.exportMarkdown(app.lawMap, (lid, aid) => app.titleMap.get(`${lid}:${aid}`) || '', onlyLaw);
      showToast('已匯出 Markdown 學習筆記');
    });
    $('btnExportHTML')?.addEventListener('click', () => {
      const onlyLaw = app.exportScope === 'current' && app.currentLaw ? app.currentLaw.id : null;
      Storage.exportPrintableHTML(app.lawMap, (lid, aid) => app.titleMap.get(`${lid}:${aid}`) || '', onlyLaw);
      showToast('已匯出可列印複習講義（HTML）');
    });

    $('btnLocalSyncNow').addEventListener('click', async () => {
      try {
        await Storage.syncWithLocalServer();
        applySettingsToDOM();
        if (app.currentLaw) openLaw(app.currentLaw.id);
        renderSidebar();
        showToast('✅ 已與 Mac 完成雙向同步！');
      } catch (err) {
        showToast(`同步失敗：${err.message}`);
      }
    });

    window.addEventListener('resize', updateBackdrop);
  }

  init();
})();
