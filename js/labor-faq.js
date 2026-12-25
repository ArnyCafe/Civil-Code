/* 勞動六法 L4（2026-12-25）：「問答」分頁——勞動部全球資訊網常見問答全收。
   只在勞動版啟用（由 labor-l1.js 動態載入）；與既有「問題」分頁並存。
   資料 data/labor-faq.json（tools/fetch_mol_faq.py 產生），答案為勞動部
   官方文字，呈現時標明來源與原文連結，不改寫內容。 */
(function () {
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  if (!IS_LABOR) return;

  var state = { data: null, loading: false, error: null, kw: '', main: '', sub: '', openId: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function go(law, art) {
    location.hash = '#' + law + (art ? ':' + art : '');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    if (window.innerWidth <= 860) {
      var sb = document.getElementById('sidebar');
      if (sb) sb.classList.add('collapsed');
      var bd = document.getElementById('mobileBackdrop');
      if (bd) bd.classList.remove('show');
    }
  }

  function injectCSS() {
    if (document.getElementById('labor-faq-css')) return;
    var st = document.createElement('style');
    st.id = 'labor-faq-css';
    st.textContent =
      '.labor-faq-head{font-size:14px;font-weight:700;padding:10px 12px 4px}' +
      '.labor-faq-head span{display:block;font-size:12px;font-weight:400;color:var(--text-muted);margin-top:2px;line-height:1.55}' +
      '.labor-faq-head a{color:var(--accent)}' +
      '.labor-faq-q{width:calc(100% - 24px);margin:6px 12px;padding:7px 10px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:14px;background:var(--bg,#fff);color:inherit;box-sizing:border-box}' +
      '.labor-faq-filters{display:flex;gap:6px;margin:0 12px 2px}' +
      '.labor-faq-filters select{flex:1;min-width:0;padding:6px 4px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:13px;background:var(--bg,#fff);color:inherit}' +
      '.labor-faq-count{font-size:12px;color:var(--text-muted);padding:6px 12px 0}' +
      '.labor-faq-group{font-size:12px;font-weight:700;color:var(--text-muted);padding:12px 12px 4px}' +
      '.labor-faq-item{margin:0 12px 6px;border:1px solid var(--border,#e7dcc4);border-radius:10px}' +
      '.labor-faq-item.open{border-color:var(--accent)}' +
      '.labor-faq-question{display:block;width:100%;text-align:left;border:0;background:none;color:inherit;padding:9px 11px;cursor:pointer;font-size:14px;line-height:1.55;box-sizing:border-box}' +
      '.labor-faq-question:hover{color:var(--accent)}' +
      '.labor-faq-answer{padding:2px 11px 10px;font-size:14px;line-height:1.65;overflow-wrap:anywhere}' +
      '.labor-faq-answer p{margin:0 0 8px}' +
      '.labor-faq-answer ul,.labor-faq-answer ol{margin:0 0 8px;padding-left:20px}' +
      '.labor-faq-answer a{color:var(--accent)}' +
      '.labor-faq-answer img{max-width:100%;height:auto}' +
      '.labor-faq-answer table{display:block;overflow-x:auto;border-collapse:collapse;margin:0 0 8px;font-size:13px}' +
      '.labor-faq-answer td,.labor-faq-answer th{border:1px solid var(--border,#e7dcc4);padding:5px 7px;text-align:left;vertical-align:top}' +
      '.labor-faq-meta{font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.6}' +
      '.labor-faq-refs{margin-top:6px;display:flex;flex-wrap:wrap;gap:5px}' +
      '.labor-faq-ref{border:1px solid var(--border,#cbbfa5);background:none;color:var(--accent);border-radius:999px;padding:3px 9px;font-size:12px;cursor:pointer}' +
      '.labor-faq-ref:hover{border-color:var(--accent)}' +
      '.labor-faq-empty,.labor-faq-status{padding:16px 12px;color:var(--text-muted);font-size:14px;line-height:1.6}' +
      '.labor-faq-retry{margin-top:8px;border:1px solid var(--border,#cbbfa5);background:none;color:inherit;border-radius:8px;padding:6px 14px;font-size:14px;cursor:pointer}';
    document.head.appendChild(st);
  }

  function injectTab() {
    var tabs = document.querySelector('.sidebar-tabs');
    if (!tabs || tabs.querySelector('[data-stab="faq"]')) return !!tabs;
    var problems = tabs.querySelector('[data-stab="problems"]');
    if (!problems) return false; // 等 labor-l1 注入「問題」後再插在其後
    var tab = document.createElement('button');
    tab.className = 'sidebar-tab';
    tab.dataset.stab = 'faq';
    tab.title = '左欄列出勞動部常見問答（官方問答全收）；可搜尋、依分類篩選，點問題展開答案';
    tab.textContent = '問答';
    if (problems.nextSibling) tabs.insertBefore(tab, problems.nextSibling);
    else tabs.appendChild(tab);
    return true;
  }

  function loadData() {
    if (state.data || state.loading) return Promise.resolve(state.data);
    state.loading = true;
    state.error = null;
    var viaScript = function () {
      return new Promise(function (resolve, reject) {
        if (window.__LABOR_FAQ__) return resolve(window.__LABOR_FAQ__);
        var s = document.createElement('script');
        s.src = './data/labor-faq.js';
        s.onload = function () {
          if (window.__LABOR_FAQ__) resolve(window.__LABOR_FAQ__);
          else reject(new Error('labor-faq.js 未提供資料'));
        };
        s.onerror = function () { reject(new Error('labor-faq.js 載入失敗')); };
        document.head.appendChild(s);
      });
    };
    var p = (location.protocol === 'file:')
      ? viaScript()
      : fetch('./data/labor-faq.json').then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).catch(viaScript);
    return p.then(function (data) {
      data.items.forEach(function (it, idx) {
        it._key = it.id + '#' + idx; // 官網清單有重複列，展開狀態以列為單位
        it._text = (it.q + ' ' + it.main + ' ' + it.sub + ' ' +
          String(it.a).replace(/<[^>]+>/g, ' ')).replace(/\s/g, '').toLowerCase();
      });
      state.data = data;
      state.loading = false;
      return data;
    }).catch(function (e) {
      state.loading = false;
      state.error = e;
      throw e;
    });
  }

  function filtered() {
    var kw = state.kw.replace(/\s/g, '').toLowerCase();
    return state.data.items.filter(function (it) {
      return (!state.main || it.main === state.main) &&
        (!state.sub || it.sub === state.sub) &&
        (!kw || it._text.indexOf(kw) >= 0);
    });
  }

  function itemHTML(it) {
    var open = state.openId === it._key;
    var html = '<div class="labor-faq-item' + (open ? ' open' : '') + '" data-faq-id="' + esc(it.id) + '" data-faq-key="' + esc(it._key) + '">' +
      '<button type="button" class="labor-faq-question" data-faq-toggle="' + esc(it._key) + '"' +
      ' aria-expanded="' + (open ? 'true' : 'false') + '">' + esc(it.q) + '</button>';
    if (open) {
      html += '<div class="labor-faq-answer">' + it.a +
        '<div class="labor-faq-meta">' + esc(it.main) + '／' + esc(it.sub) +
        (it.unit ? '・' + esc(it.unit) : '') +
        (it.updated ? '・更新 ' + esc(it.updated) : '') +
        '・<a href="' + esc(it.url) + '" target="_blank" rel="noopener">原文</a></div>';
      if (it.refs && it.refs.length) {
        html += '<div class="labor-faq-refs">' + it.refs.map(function (r) {
          return '<button type="button" class="labor-faq-ref" data-go-law="' + esc(r.law) +
            '" data-go-art="' + esc(r.art) + '">' + esc(r.lawName) + '第 ' + esc(r.art) + ' 條</button>';
        }).join('') + '</div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function renderSidebar(body) {
    if (!body) return;
    injectCSS();
    if (!state.data) {
      body.innerHTML = '<div class="labor-faq-status">' +
        (state.error
          ? '勞動部常見問答載入失敗（' + esc(state.error.message || state.error) + '）。<br>' +
            '<button type="button" class="labor-faq-retry">重試</button>'
          : '勞動部常見問答載入中…') + '</div>';
      var retry = body.querySelector('.labor-faq-retry');
      if (retry) retry.addEventListener('click', function () {
        state.error = null;
        renderSidebar(body);
      });
      if (!state.error) {
        loadData().then(function () {
          if (body.isConnected) renderSidebar(body);
        }).catch(function () {
          if (body.isConnected) renderSidebar(body);
        });
      }
      return;
    }

    var data = state.data;
    var mains = [];
    data.categories.forEach(function (c) {
      var m = mains.filter(function (x) { return x.name === c.main; })[0];
      if (!m) { m = { name: c.main, count: 0, subs: [] }; mains.push(m); }
      m.count += c.count;
      m.subs.push(c);
    });
    var curMain = mains.filter(function (m) { return m.name === state.main; })[0];

    body.innerHTML =
      '<div class="labor-faq-head">勞動部常見問答（' + data.count + ' 則）' +
      '<span>來源：<a href="' + esc(data.sourceUrl) + '" target="_blank" rel="noopener">勞動部全球資訊網常見問答</a>' +
      '，抓取於 ' + esc(data.fetchedAt) + '；答案為官方文字，最新內容點每則「原文」查。選取答案文字可畫重點、加筆記。</span></div>' +
      '<input type="search" class="labor-faq-q" placeholder="🔎 搜問答：試用期、加班費、資遣…" aria-label="搜尋問答">' +
      '<div class="labor-faq-filters">' +
      '<select class="labor-faq-main" aria-label="主分類"><option value="">全部主分類（' + data.count + '）</option>' +
      mains.map(function (m) {
        return '<option value="' + esc(m.name) + '"' + (state.main === m.name ? ' selected' : '') + '>' +
          esc(m.name) + '（' + m.count + '）</option>';
      }).join('') + '</select>' +
      '<select class="labor-faq-sub" aria-label="次分類"><option value="">全部次分類</option>' +
      (curMain ? curMain.subs : data.categories).map(function (c) {
        return '<option value="' + esc(c.sub) + '"' + (state.sub === c.sub ? ' selected' : '') + '>' +
          esc(c.sub) + '（' + c.count + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="labor-faq-count"></div>' +
      '<div class="labor-faq-list"></div>';

    var input = body.querySelector('.labor-faq-q');
    var mainSel = body.querySelector('.labor-faq-main');
    var subSel = body.querySelector('.labor-faq-sub');
    var countEl = body.querySelector('.labor-faq-count');
    var list = body.querySelector('.labor-faq-list');
    input.value = state.kw;

    function renderList() {
      var items = filtered();
      countEl.textContent = '符合 ' + items.length + ' 則';
      if (!items.length) {
        list.innerHTML = '<div class="labor-faq-empty">沒有符合的問答，換個關鍵字或分類試試。</div>';
        return;
      }
      var html = '';
      data.categories.forEach(function (c) {
        var group = items.filter(function (it) { return it.main === c.main && it.sub === c.sub; });
        if (!group.length) return;
        html += '<div class="labor-faq-group">' + esc(c.main) + '／' + esc(c.sub) + '</div>' +
          group.map(itemHTML).join('');
      });
      list.innerHTML = html;
    }

    input.addEventListener('input', function () { state.kw = input.value; renderList(); });
    mainSel.addEventListener('change', function () {
      state.main = mainSel.value;
      state.sub = '';
      renderSidebar(body);
    });
    subSel.addEventListener('change', function () { state.sub = subSel.value; renderList(); });
    list.addEventListener('click', function (e) {
      var ref = e.target.closest('[data-go-law]');
      if (ref) { go(ref.dataset.goLaw, ref.dataset.goArt || null); return; }
      var btn = e.target.closest('[data-faq-toggle]');
      if (btn) {
        state.openId = state.openId === btn.dataset.faqToggle ? null : btn.dataset.faqToggle;
        renderList();
        if (state.openId) {
          var el = list.querySelector('[data-faq-key="' + state.openId + '"]');
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      }
    });
    renderList();
  }

  // 筆記總覽跳回：開問答分頁、展開該則並捲到位置（L17）
  function openFaq(id) {
    injectCSS();
    document.querySelectorAll('.sidebar-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.stab === 'faq');
    });
    var fw = document.getElementById('sidebarFilterWrap');
    if (fw) fw.style.display = 'none';
    var sb = document.getElementById('sidebar');
    if (sb) sb.classList.remove('collapsed');
    var body = document.getElementById('sidebarBody');
    loadData().then(function (data) {
      var it = data.items.filter(function (x) { return String(x.id) === String(id); })[0];
      state.kw = ''; state.main = ''; state.sub = '';
      if (it) state.openId = it._key;
      renderSidebar(body);
      if (it) setTimeout(function () {
        var el = body.querySelector('[data-faq-key="' + it._key + '"]');
        if (el) el.scrollIntoView({ block: 'center' });
      }, 80);
    }).catch(function () { renderSidebar(body); });
  }

  window.SixLawsLaborFaq = { renderSidebar: renderSidebar, openFaq: openFaq };

  function boot() {
    injectCSS();
    if (injectTab()) return;
    var tries = 0;
    var timer = setInterval(function () {
      if (injectTab() || ++tries > 50) clearInterval(timer);
    }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
