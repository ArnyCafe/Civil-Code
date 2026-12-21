/* 近期法令新訊及法律新聞（大六法/勞動六法共用）
   資料：data/news.json（tools/fetch_news.py 建置時抓取；靜態站不即時跨域抓取）
   勞動六法只呈現勞動相關（labor=true）；大六法全部。
   每日跳出狀態 localStorage 共用一份（大/勞動同源）：newsOff=系統關閉、newsSeen=今日不再顯示日期。 */
(function () {
  'use strict';
  var IS_LABOR = /\/labor(\/|$)/.test(location.pathname);
  var BASE = IS_LABOR ? '../' : './';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var cache = null;
  function load() {
    if (cache) return cache;
    cache = Promise.all([
      fetch(BASE + 'data/news.json').then(function (r) { return r.json(); }).catch(function () { return null; }),
      fetch(BASE + 'data/featured.json').then(function (r) { return r.json(); }).catch(function () { return { items: [] }; })
    ]);
    return cache;
  }
  function itemsHTML(data, featured) {
    if (!data) return '<div class="empty-hint">新訊資料載入失敗，請稍後再開（舊資料日期見交接手冊更新機制）。</div>';
    var html = '<div class="news-meta">資料更新：' + esc(data.updatedAt || '') + (IS_LABOR ? '・勞動六法只顯示勞動相關' : '') + '</div>';
    (data.sources || []).forEach(function (s) {
      var items = (s.items || []).filter(function (i) { return !IS_LABOR || i.labor; });
      html += '<div class="news-src">' + esc(s.name) + '（' + items.length + '）</div>';
      if (s.error) html += '<div class="news-err">⚠ ' + esc(s.error) + '</div>';
      if (!items.length) html += '<div class="news-err">目前無' + (IS_LABOR ? '勞動相關' : '') + '項目。</div>';
      html += items.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }).map(function (i) {
        var head = '<span class="news-date">' + esc(i.date || '—') + '</span><span class="news-title">' + esc(i.title) +
          (i.summary ? '<span class="news-sum">' + esc(i.summary) + '</span>' : '') + '</span>';
        if (i.content) {
          return '<div class="news-item news-item-full">' + head +
            '<details class="news-details"' + (i._open ? ' open' : '') + '><summary>展開總說明與修正條文全文</summary>' +
            '<pre class="news-content">' + esc(i.content) + '</pre></details>' +
            (i.url ? '<a class="news-link" href="' + esc(i.url) + '" target="_blank" rel="noopener">原始公告連結 ↗</a>' : '') + '</div>';
        }
        return '<a class="news-item" href="' + esc(i.url) + '" target="_blank" rel="noopener">' + head + '</a>';
      }).join('');
    });
    var f = (featured && featured.items) || [];
    html += '<div class="news-src">精選判決（' + f.length + '）</div>';
    html += f.length ? f.map(function (i) {
      var inner = '<span class="news-date">' + esc(i.date || '') + '</span><span class="news-title">' +
        esc([i.court, i.caseNo, i.title].filter(Boolean).join(' ')) + '</span>' +
        (i.gist ? '<span class="news-sum">' + esc(i.gist) + '</span>' : '') +
        (i.arts ? '<span class="news-sum">相關條文：' + esc(i.arts) + '</span>' : '');
      return i.url ? '<a class="news-item" href="' + esc(i.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
        : '<div class="news-item">' + inner + '</div>';
    }).join('') : '<div class="news-err">尚無精選判決；提供判決（標題、案號、要旨、連結）後加入 data/featured.json 即顯示。</div>';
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
