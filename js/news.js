/* 近期法令新訊及法律新聞（大六法/勞動六法共用）
   資料：data/news.json（tools/fetch_news.py 建置時抓取；靜態站不即時跨域抓取）
   勞動六法只呈現勞動相關（labor=true）；大六法全部。
   每日跳出狀態 localStorage 共用一份（大/勞動同源）：newsOff=系統關閉、newsSeen=今日不再顯示日期。 */
(function () {
  'use strict';
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  // 勞動六法殼有 <base href="../">，相對路徑已由 base 解析回站根；
  // 這裡再加 '../' 會變成站外 /data/news.json 而 404（v155 修復）。
  var BASE = './';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var cache = null;
  function fetchJSON(url) {
    // no-cache 避免舊快取；失敗（網路/404/JSON 壞）自動以 cache-bust 重試一次。
    function once(u) {
      return fetch(u, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    }
    return once(url).catch(function () {
      return once(url + (url.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now());
    });
  }
  function load() {
    if (cache) return cache;
    cache = Promise.all([
      fetchJSON(BASE + 'data/news.json').catch(function () { return null; }),
      fetchJSON(BASE + 'data/featured.json').catch(function () { return { items: [] }; })
    ]).then(function (res) {
      if (!res[0]) cache = null; // 失敗不快取，下次開啟重新載入
      return res;
    });
    return cache;
  }
  // 二種 RSS 分類標示（用戶定）：勞動六法版勞動案件寫「司法新聞」；
  // 大六法版勞動法欄勞動案件標「勞動法相關新聞」，非勞動法標「司法新聞」。
  function catLabel(i) {
    if (!i.category) return '';
    if (i.category === '司法新聞' && !IS_LABOR && i.labor) return '勞動法相關新聞';
    return i.category;
  }
  function rssNote(i) {
    if (!i.rssDate) return '';
    var p = String(i.rssDate).split('-');
    return '選用於' + p[0] + '年' + Number(p[1]) + '月' + Number(p[2]) + '日RSS';
  }
  function linksHTML(i) {
    if (!i.links || !i.links.length) return '';
    return '<div class="news-links">' + i.links.map(function (l) {
      return '<a class="news-link" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>';
    }).join('') + '</div>';
  }
  function itemHTML(i, srcName) {
    var meta = [i.date || '', i.source || srcName || '', rssNote(i)].filter(Boolean).join('・');
    var inner = '<div class="news-item-meta">' + esc(meta) +
      (catLabel(i) ? ' <span class="news-cat">' + esc(catLabel(i)) + '</span>' : '') +
      (i.ai ? ' <span class="news-ai">AI選入</span>' : '') + '</div>' +
      '<div class="news-title">' + esc(i.title) + '</div>' +
      (i.summary ? '<div class="news-sum">' + esc(i.summary) + '</div>' : '') +
      (i.gist ? '<div class="news-sum">' + esc(i.gist) + '</div>' : '') +
      (i.arts ? '<div class="news-sum">相關條文：' + esc(i.arts) + '</div>' : '') +
      linksHTML(i);
    if (i.content) {
      return '<div class="news-item">' + inner +
        '<details class="news-details"' + (i._open ? ' open' : '') + '><summary>展開總說明與修正條文全文</summary>' +
        '<pre class="news-content">' + esc(i.content) + '</pre></details>' +
        (i.url ? '<a class="news-link" href="' + esc(i.url) + '" target="_blank" rel="noopener">原始公告連結 ↗</a>' : '') + '</div>';
    }
    if (i.links && i.links.length) return '<div class="news-item">' + inner + '</div>';
    return i.url ? '<a class="news-item" href="' + esc(i.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<div class="news-item">' + inner + '</div>';
  }
  function itemsHTML(data, featured) {
    if (!data) return '<div class="empty-hint">新訊暫時載入不到，請檢查網路後關閉本視窗、再點頁首 🗞 重新開啟。</div>';
    // 順序（用戶定）：當日 RSS 在最前（依分類）、重點新訊、AI選入最多3則、自動抓取收「更多」。
    // 來源只寫原始來源，不標提供者；AI選入標示保留。
    var all = [];
    (data.sources || []).forEach(function (s) {
      (s.items || []).forEach(function (i) { all.push(Object.assign({}, i, { _src: s.name })); });
    });
    var fAll = ((featured && featured.items) || []).map(function (i) {
      return Object.assign({}, i, { category: i.category || '精選判決',
        title: [i.court, i.caseNo, i.title].filter(Boolean).join(' '), source: '精選判決' });
    });
    var rssDate = all.concat(fAll).reduce(function (m, i) {
      return i.rssDate && String(i.rssDate) > m ? String(i.rssDate) : m;
    }, '');
    var inEdition = function (i) { return !IS_LABOR || i.labor; };
    var rss = all.concat(fAll).filter(function (i) { return rssDate && i.rssDate === rssDate && inEdition(i); });
    rss.sort(function (a, b) { return (a.rssOrder || 99) - (b.rssOrder || 99); });
    var user = [], ai = [], rest = [];
    all.forEach(function (it) {
      if (!inEdition(it) || (rssDate && it.rssDate === rssDate)) return;
      if (it.ai || /^AI選入/.test(it.summary || '')) ai.push(it);
      else if (it.manual) user.push(it);
      else rest.push(it);
    });
    var byDate = function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); };
    user.sort(byDate); ai.sort(byDate); rest.sort(byDate);
    var f = fAll.filter(function (i) { return !(rssDate && i.rssDate === rssDate) && (!IS_LABOR || i.labor !== false); });
    var html = '<div class="news-meta">資料更新：' + esc(data.updatedAt || '') + (IS_LABOR ? '・勞動六法只顯示勞動相關' : '') + '</div>';
    if (rss.length) {
      // 二種 RSS：勞動六法版三類；大六法版勞動法為一欄，非勞動法司法新聞只進大六法。
      var groups = IS_LABOR
        ? [['法規新訊', function (i) { return i.category === '法規新訊'; }],
           ['司法新聞', function (i) { return i.category === '司法新聞'; }],
           ['精選判決', function (i) { return i.category === '精選判決'; }]]
        : [['勞動法欄・法規新訊', function (i) { return i.labor && i.category === '法規新訊'; }],
           ['勞動法相關新聞', function (i) { return i.labor && i.category === '司法新聞'; }],
           ['勞動法欄・精選判決', function (i) { return i.labor && i.category === '精選判決'; }],
           ['司法新聞', function (i) { return !i.labor && i.category === '司法新聞'; }],
           ['法規新訊', function (i) { return !i.labor && i.category === '法規新訊'; }],
           ['精選判決', function (i) { return !i.labor && i.category === '精選判決'; }]];
      html += '<div class="news-src">今日RSS（' + esc(rssNote({ rssDate: rssDate })) + '，' + rss.length + '則）</div>';
      groups.forEach(function (g) {
        var gi = rss.filter(g[1]);
        if (!gi.length) return;
        html += '<div class="news-src news-cat-head">' + esc(g[0]) + '（' + gi.length + '）</div>';
        html += gi.map(function (i) { return itemHTML(i, i._src); }).join('');
      });
    }
    html += '<div class="news-src">重點新訊（' + (user.length + f.length) + '）</div>';
    html += user.map(function (i) { return itemHTML(i, i._src); }).join('');
    html += f.map(function (i) { return itemHTML(i); }).join('');
    if (ai.length) {
      html += '<div class="news-src">AI選入（' + Math.min(ai.length, 3) + '）</div>';
      html += ai.slice(0, 3).map(function (i) { i.ai = true; return itemHTML(i, i._src); }).join('');
    }
    if (rest.length) {
      html += '<details class="news-more"><summary>更多法令新訊（' + rest.length + '）</summary>';
      (data.sources || []).forEach(function (s) {
        var items = rest.filter(function (i) { return i._src === s.name; });
        if (!items.length) return;
        html += '<div class="news-src">' + esc(s.name) + '（' + items.length + '）</div>';
        if (s.error) html += '<div class="news-err">⚠ ' + esc(s.error) + '</div>';
        html += items.map(function (i) { return itemHTML(i, s.name); }).join('');
      });
      html += '</details>';
    }
    return html;
  }
  function open(daily, lawId) {
    load().then(function (res) {
      if (lawId && res[0]) (res[0].sources || []).forEach(function (s) { (s.items || []).forEach(function (i) { i._open = !!(i.lawIds && i.lawIds.indexOf(lawId) >= 0); }); });
      var old = document.getElementById('newsModal'); if (old) old.remove();
      var wrap = document.createElement('div');
      wrap.id = 'newsModal'; wrap.className = 'news-backdrop';
      wrap.innerHTML = '<div class="news-card" role="dialog" aria-modal="true" aria-label="近期法令新訊及法律新聞">' +
        '<div class="news-head"><b>🗞 近期法令新訊及法律新聞</b><button class="news-x" data-news="close" aria-label="關閉">✕</button></div>' +
        '<div class="news-body">' + itemsHTML(res[0], res[1]) + '</div>' +
        '<div class="news-foot">' +
        (daily ? '<button data-news="today">今日不再顯示</button><button data-news="off">系統關閉（不再跳出）</button>' : '') +
        '<button data-news="close" class="news-primary">關閉</button></div></div>';
      document.body.appendChild(wrap);
      wrap.addEventListener('click', function (e) {
        var b = e.target.closest('[data-news]');
        if (e.target === wrap || (b && b.dataset.news === 'close')) wrap.remove();
        else if (b && b.dataset.news === 'today') { localStorage.setItem('sixlaws.newsSeen', today()); wrap.remove(); }
        else if (b && b.dataset.news === 'off') { localStorage.setItem('sixlaws.newsOff', '1'); wrap.remove(); }
      });
    });
  }
  function syncToggle() {
    var btn = document.getElementById('newsToggleBtn'); if (!btn) return;
    var off = localStorage.getItem('sixlaws.newsOff') === '1';
    btn.textContent = off ? '目前關閉・點此重新開啟' : '目前開啟・點此關閉';
    btn.onclick = function () {
      if (localStorage.getItem('sixlaws.newsOff') === '1') { localStorage.removeItem('sixlaws.newsOff'); localStorage.removeItem('sixlaws.newsSeen'); }
      else localStorage.setItem('sixlaws.newsOff', '1');
      syncToggle();
    };
  }
  function lawBanner() {
    var lawId = decodeURIComponent((location.hash || '').replace(/^#/, '').split(':')[0]);
    if (!lawId) return;
    load().then(function (res) {
      var hit = null;
      if (res[0]) (res[0].sources || []).forEach(function (s) { (s.items || []).forEach(function (i) { if (i.draft && i.lawIds && i.lawIds.indexOf(lawId) >= 0) hit = i; }); });
      var old = document.getElementById('draftBanner'); if (old) old.remove();
      if (!hit) return;
      var host = document.getElementById('readingContainer') || document.getElementById('mainPane');
      if (!host || document.getElementById('draftBanner')) return;
      var b = document.createElement('button');
      b.id = 'draftBanner'; b.className = 'draft-banner'; b.type = 'button';
      b.textContent = hit.bannerText || ('⚠ 本法有修正草案預告（' + (hit.date || '') + '，尚未發布施行）— 點此看總說明與修正條文');
      b.onclick = function () { open(false, lawId); };
      host.insertBefore(b, host.firstChild);
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    lawBanner();
    window.addEventListener('hashchange', function () { setTimeout(lawBanner, 600); });
    var rc = document.getElementById('readingContainer');
    if (rc && window.MutationObserver) new MutationObserver(function () {
      if (!document.getElementById('draftBanner')) lawBanner();
    }).observe(rc, { childList: true });
    var btn = document.getElementById('btnNews');
    if (btn) btn.addEventListener('click', function () { open(false); });
    syncToggle();
    if (localStorage.getItem('sixlaws.newsOff') !== '1' && localStorage.getItem('sixlaws.newsSeen') !== today()) {
      setTimeout(function () { open(true); }, 900);
    }
  });
  window.SixLawsNews = { open: open, _itemsHTML: itemsHTML };
})();
