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
  function itemHTML(i, srcName) {
    var meta = [i.date || '', i.source || srcName || ''].filter(Boolean).join('・');
    var inner = '<div class="news-item-meta">' + esc(meta) +
      (i.ai ? ' <span class="news-ai">AI選入</span>' : '') + '</div>' +
      '<div class="news-title">' + esc(i.title) + '</div>' +
      (i.summary ? '<div class="news-sum">' + esc(i.summary) + '</div>' : '') +
      (i.gist ? '<div class="news-sum">' + esc(i.gist) + '</div>' : '') +
      (i.arts ? '<div class="news-sum">相關條文：' + esc(i.arts) + '</div>' : '');
    if (i.content) {
      return '<div class="news-item">' + inner +
        '<details class="news-details"' + (i._open ? ' open' : '') + '><summary>展開總說明與修正條文全文</summary>' +
        '<pre class="news-content">' + esc(i.content) + '</pre></details>' +
        (i.url ? '<a class="news-link" href="' + esc(i.url) + '" target="_blank" rel="noopener">原始公告連結 ↗</a>' : '') + '</div>';
    }
    return i.url ? '<a class="news-item" href="' + esc(i.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<div class="news-item">' + inner + '</div>';
  }
  function itemsHTML(data, featured) {
    if (!data) return '<div class="empty-hint">新訊暫時載入不到，請檢查網路後關閉本視窗、再點頁首 🗞 重新開啟。</div>';
    // 順序（用戶定）：重點新訊在前、AI選入最多3則在後、自動抓取來源收「更多」。
    // 來源只寫原始來源，不標提供者；AI選入標示保留。
    var user = [], ai = [], rest = [];
    (data.sources || []).forEach(function (s) {
      (s.items || []).forEach(function (i) {
        if (IS_LABOR && !i.labor) return;
        var it = Object.assign({}, i, { _src: s.name });
        if (i.ai || /^AI選入/.test(i.summary || '')) ai.push(it);
        else if (i.manual) user.push(it);
        else rest.push(it);
      });
    });
    var byDate = function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); };
    user.sort(byDate); ai.sort(byDate); rest.sort(byDate);
    var f = (featured && featured.items) || [];
    var html = '<div class="news-meta">資料更新：' + esc(data.updatedAt || '') + (IS_LABOR ? '・勞動六法只顯示勞動相關' : '') + '</div>';
    html += '<div class="news-src">重點新訊（' + (user.length + f.length) + '）</div>';
    html += user.map(function (i) { return itemHTML(i, i._src); }).join('');
    html += f.map(function (i) {
      return itemHTML({ date: i.date, source: '精選判決', title: [i.court, i.caseNo, i.title].filter(Boolean).join(' '),
        gist: i.gist, arts: i.arts, url: i.url });
    }).join('');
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
  window.SixLawsNews = { open: open };
})();
