/* 勞動六法 L6（2026-12-25）：「考題」分頁——律師考試第二試選試科目「勞動社會法」考題。
   Arny 定案加回勞動社會法組考題，與「問答」（勞動部常見問答）分開呈現；
   只收勞動社會法一科（站內 data/exams/index.json subject==='勞動社會法'），
   不是全部考題；背誦、星級入口不加回。只在勞動版啟用（labor-l1 動態載入）。 */
(function () {
  var IS_LABOR = window.__EDITION__ === 'labor' || /\/labor(\/|$)/.test(location.pathname);
  if (!IS_LABOR) return;

  var SUBJECT = '勞動社會法';
  var state = { items: null, loading: false, error: null, kw: '', year: '', type: '', law: '', openId: null };
  var lawNames = {};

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
    if (document.getElementById('labor-exams-css')) return;
    var st = document.createElement('style');
    st.id = 'labor-exams-css';
    st.textContent =
      '.labor-exams-head{font-size:14px;font-weight:700;padding:10px 12px 4px}' +
      '.labor-exams-head span{display:block;font-size:12px;font-weight:400;color:var(--text-muted);margin-top:2px;line-height:1.55}' +
      '.labor-exams-q{width:calc(100% - 24px);margin:6px 12px;padding:7px 10px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:14px;background:var(--bg,#fff);color:inherit;box-sizing:border-box}' +
      '.labor-exams-filters{display:flex;gap:6px;margin:0 12px 2px;flex-wrap:wrap}' +
      '.labor-exams-filters select{flex:1;min-width:0;padding:6px 4px;border:1px solid var(--border,#cbbfa5);border-radius:8px;font-size:13px;background:var(--bg,#fff);color:inherit}' +
      '.labor-exams-count{font-size:12px;color:var(--text-muted);padding:6px 12px 0}' +
      '.labor-exams-group{font-size:12px;font-weight:700;color:var(--text-muted);padding:12px 12px 4px}' +
      '.labor-exams-item{margin:0 12px 6px;border:1px solid var(--border,#e7dcc4);border-radius:10px}' +
      '.labor-exams-item.open{border-color:var(--accent)}' +
      '.labor-exams-question{display:block;width:100%;text-align:left;border:0;background:none;color:inherit;padding:9px 11px;cursor:pointer;font-size:14px;line-height:1.55;box-sizing:border-box}' +
      '.labor-exams-question:hover{color:var(--accent)}' +
      '.labor-exams-meta{font-size:12px;color:var(--text-muted);margin-top:2px}' +
      '.labor-exams-answer{padding:2px 11px 10px;font-size:14px;line-height:1.65;overflow-wrap:anywhere;white-space:pre-wrap}' +
      '.labor-exams-refs{margin-top:8px;display:flex;flex-wrap:wrap;gap:5px}' +
      '.labor-exams-ref{border:1px solid var(--border,#cbbfa5);background:none;color:var(--accent);border-radius:999px;padding:3px 9px;font-size:12px;cursor:pointer}' +
      '.labor-exams-ref:hover{border-color:var(--accent)}' +
      '.labor-exams-empty,.labor-exams-status{padding:16px 12px;color:var(--text-muted);font-size:14px;line-height:1.6}' +
      '.labor-exams-retry{margin-top:8px;border:1px solid var(--border,#cbbfa5);background:none;color:inherit;border-radius:8px;padding:6px 14px;font-size:14px;cursor:pointer}';
    document.head.appendChild(st);
  }

  function injectTab() {
    var tabs = document.querySelector('.sidebar-tabs');
    if (!tabs || tabs.querySelector('[data-stab="labor-exams"]')) return !!tabs;
    var faq = tabs.querySelector('[data-stab="faq"]');
    var problems = tabs.querySelector('[data-stab="problems"]');
    var anchor = faq || problems;
    if (!anchor) return false; // 等問題/問答分頁注入後再插在其後
    var tab = document.createElement('button');
    tab.className = 'sidebar-tab';
    tab.dataset.stab = 'labor-exams';
    tab.title = '左欄列出律師考試第二試選試科目「勞動社會法」考題；可搜尋、依年份與法規篩選，點題展開';
    tab.textContent = '考題';
    if (anchor.nextSibling) tabs.insertBefore(tab, anchor.nextSibling);
    else tabs.appendChild(tab);
    return true;
  }

  function fetchJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function loadData() {
    if (state.items || state.loading) return Promise.resolve(state.items);
    state.loading = true;
    state.error = null;
    var names = fetchJSON('./data/index.json').then(function (d) {
      (d.laws || []).forEach(function (l) { lawNames[l.id] = l.name; });
    }).catch(function () {});
    var p = fetchJSON('./data/exams/index.json').then(function (idx) {
      var papers = idx.filter(function (x) { return x.subject === SUBJECT; })
        .sort(function (a, b) { return b.roc - a.roc; });
      return Promise.all(papers.map(function (paper) {
        return fetchJSON('./data/exams/' + paper.id + '.json');
      }));
    }).then(function (docs) {
      var items = [];
      docs.forEach(function (doc) {
        (doc.qs || []).forEach(function (q) {
          // 既有 refs 為自動掛載，含民法/公司法等噪音甚至誤掛；勞動版只呈現勞動法規掛載
          var LABOR_LAWS = { labor_std: 1, labor_union: 1, coll_agree: 1, labor_disp: 1,
            labor_inc: 1, labor_ins: 1, labor_occ_ins: 1, labor_pen: 1, osha: 1,
            gender_work: 1, emp_serv: 1, emp_ins: 1, labor_insp: 1, occ_victim: 1 };
          var refs = (q.refs || []).map(function (r) {
            var i = r.indexOf(':');
            return { law: r.slice(0, i), art: r.slice(i + 1) };
          }).filter(function (r) { return LABOR_LAWS[r.law]; });
          items.push({
            key: doc.id + '#' + q.n,
            roc: doc.roc, test: doc.test, subject: doc.subject, group: doc.group,
            n: q.n, type: q.opts ? '選擇' : '申論',
            q: q.q || '', opts: q.opts || null, ans: q.ans || null,
            refs: refs,
            _text: (doc.roc + ' ' + doc.subject + ' ' + (q.q || '')).replace(/\s/g, '').toLowerCase()
          });
        });
      });
      return names.then(function () { return items; });
    });
    return p.then(function (items) {
      state.items = items;
      state.loading = false;
      return items;
    }).catch(function (e) {
      state.loading = false;
      state.error = e;
      throw e;
    });
  }

  function filtered() {
    var kw = state.kw.replace(/\s/g, '').toLowerCase();
    return state.items.filter(function (it) {
      return (!state.year || String(it.roc) === state.year) &&
        (!state.type || it.type === state.type) &&
        (!state.law || it.refs.some(function (r) { return r.law === state.law; })) &&
        (!kw || it._text.indexOf(kw) >= 0);
    });
  }

  function firstLine(q) {
    var s = String(q).replace(/\s+/g, ' ').trim();
    return s.length > 90 ? s.slice(0, 90) + '…' : s;
  }

  function itemHTML(it) {
    var open = state.openId === it.key;
    var html = '<div class="labor-exams-item' + (open ? ' open' : '') + '" data-exam-key="' + esc(it.key) + '">' +
      '<button type="button" class="labor-exams-question" data-exam-toggle="' + esc(it.key) + '"' +
      ' aria-expanded="' + (open ? 'true' : 'false') + '">' +
      esc(it.roc + ' 年律師二試・' + it.subject + ' 第 ' + it.n + ' 題（' + it.type + '）') +
      '<div class="labor-exams-meta">' + esc(firstLine(it.q)) + '</div></button>';
    if (open) {
      html += '<div class="labor-exams-answer">' + esc(it.q);
      if (it.opts) {
        html += '\n' + it.opts.map(function (o, i) {
          return '(' + 'ABCD'[i] + ') ' + esc(o);
        }).join('\n');
      }
      if (it.ans) html += '\n\n【答案】' + esc(it.ans);
      if (it.refs.length) {
        html += '<div class="labor-exams-refs">' + it.refs.map(function (r) {
          return '<button type="button" class="labor-exams-ref" data-go-law="' + esc(r.law) +
            '" data-go-art="' + esc(r.art) + '">' + esc(lawNames[r.law] || r.law) +
            '第 ' + esc(r.art) + ' 條</button>';
        }).join('') + '</div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function renderSidebar(body) {
    if (!body) return;
    injectCSS();
    if (!state.items) {
      body.innerHTML = '<div class="labor-exams-status">' +
        (state.error
          ? '勞動社會法考題載入失敗（' + esc(state.error.message || state.error) + '）。<br>' +
            '<button type="button" class="labor-exams-retry">重試</button>'
          : '勞動社會法考題載入中…') + '</div>';
      var retry = body.querySelector('.labor-exams-retry');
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
    var items = state.items;
    var years = [];
    var lawCounts = {};
    items.forEach(function (it) {
      if (years.indexOf(it.roc) < 0) years.push(it.roc);
      var seen = {};
      it.refs.forEach(function (r) {
        if (!seen[r.law]) { seen[r.law] = 1; lawCounts[r.law] = (lawCounts[r.law] || 0) + 1; }
      });
    });
    years.sort(function (a, b) { return b - a; });
    var laws = Object.keys(lawCounts).sort(function (a, b) { return lawCounts[b] - lawCounts[a]; });
    var essay = items.filter(function (it) { return it.type === '申論'; }).length;
    var choice = items.length - essay;
    body.innerHTML =
      '<div class="labor-exams-head">勞動社會法考題（' + items.length + ' 題）' +
      '<span>律師考試第二試選試科目「勞動社會法」，民國 ' + years[years.length - 1] + '–' + years[0] +
      ' 年，申論 ' + essay + ' 題' + (choice ? '、選擇 ' + choice + ' 題' : '') +
      '。與「問答」分開：問答是勞動部官方答覆，考題是國考實例題。</span></div>' +
      '<input class="labor-exams-q" type="search" placeholder="搜尋題目關鍵字" aria-label="搜尋考題">' +
      '<div class="labor-exams-filters">' +
      '<select class="labor-exams-year" aria-label="年份"><option value="">全部年份</option>' +
      years.map(function (y) {
        return '<option value="' + y + '"' + (String(y) === state.year ? ' selected' : '') + '>' + y + ' 年</option>';
      }).join('') + '</select>' +
      '<select class="labor-exams-type" aria-label="題型"><option value="">全部題型</option>' +
      '<option value="申論"' + (state.type === '申論' ? ' selected' : '') + '>申論（' + essay + '）</option>' +
      '<option value="選擇"' + (state.type === '選擇' ? ' selected' : '') + '>選擇（' + choice + '）</option></select>' +
      '<select class="labor-exams-law" aria-label="掛載法規"><option value="">全部法規</option>' +
      laws.map(function (l) {
        return '<option value="' + esc(l) + '"' + (l === state.law ? ' selected' : '') + '>' +
          esc(lawNames[l] || l) + '（' + lawCounts[l] + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="labor-exams-count"></div><div class="labor-exams-list"></div>';
    var input = body.querySelector('.labor-exams-q');
    var countEl = body.querySelector('.labor-exams-count');
    var list = body.querySelector('.labor-exams-list');
    input.value = state.kw;
    function renderList() {
      var rs = filtered();
      countEl.textContent = '符合 ' + rs.length + ' 題';
      if (!rs.length) {
        list.innerHTML = '<div class="labor-exams-empty">沒有符合的考題，換個關鍵字或篩選試試。</div>';
        return;
      }
      var html = '';
      years.forEach(function (y) {
        var group = rs.filter(function (it) { return it.roc === y; });
        if (!group.length) return;
        html += '<div class="labor-exams-group">' + y + ' 年律師二試・勞動社會法（' + group.length + ' 題）</div>' +
          group.map(itemHTML).join('');
      });
      list.innerHTML = html;
    }
    input.addEventListener('input', function () { state.kw = input.value; renderList(); });
    body.querySelector('.labor-exams-year').addEventListener('change', function () {
      state.year = this.value; renderList();
    });
    body.querySelector('.labor-exams-type').addEventListener('change', function () {
      state.type = this.value; renderList();
    });
    body.querySelector('.labor-exams-law').addEventListener('change', function () {
      state.law = this.value; renderList();
    });
    list.addEventListener('click', function (e) {
      var ref = e.target.closest('[data-go-law]');
      if (ref) { go(ref.dataset.goLaw, ref.dataset.goArt || null); return; }
      var btn = e.target.closest('[data-exam-toggle]');
      if (btn) {
        state.openId = state.openId === btn.dataset.examToggle ? null : btn.dataset.examToggle;
        renderList();
        if (state.openId) {
          var el = list.querySelector('[data-exam-key="' + state.openId + '"]');
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      }
    });
    renderList();
  }

  window.SixLawsLaborExams = { renderSidebar: renderSidebar };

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
