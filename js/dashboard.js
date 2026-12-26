/* 儀表板：近日筆記速覽／讀書進度安排／修法／解釋／近日重要判決
   點頁首「儀表」才開，不自動跳出，不干擾閱讀與思考。
   筆記只讀本機 sixlaws_userdata_v1 與 sixlaws_my_v1；安排存 sixlaws_dash_v1。 */
(function () {
  'use strict';
  var DASH_KEY = 'sixlaws_dash_v1';
  var cache = {}; // url -> Promise<json|null>

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadJSON(url) {
    if (!cache[url]) {
      cache[url] = fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }
    return cache[url];
  }
  function readLS(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch (e) { return {}; }
  }
  function fmtDay(ts) {
    if (!ts) return '';
    var d = new Date(ts), now = new Date();
    var same = d.toDateString() === now.toDateString();
    var y = new Date(now - 864e5).toDateString() === d.toDateString();
    var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    if (same) return '今天 ' + hm;
    if (y) return '昨天 ' + hm;
    return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function rocDate(yyyymmdd) {
    if (!yyyymmdd || yyyymmdd.length < 8) return yyyymmdd || '';
    return '民國' + (parseInt(yyyymmdd.slice(0, 4), 10) - 1911) + '.' +
      yyyymmdd.slice(4, 6) + '.' + yyyymmdd.slice(6, 8);
  }
  function artLabel(artId) {
    return '第' + String(artId).replace('-', '之') + '條';
  }

  var lawNames = {};
  var CIVIL_PARTS = {
    civil: '民法', civil_zongze: '民法總則', civil_zhaibian: '民法債編',
    civil_wuquan: '民法物權編', civil_qinshu: '民法親屬編', civil_jicheng: '民法繼承編'
  };
  function lawName(id) { return lawNames[id] || CIVIL_PARTS[id] || id; }

  function row(hash, main, sub, right) {
    return '<button type="button" class="dash-row" data-hash="' + esc(hash) + '">' +
      '<span class="dash-row-main">' + main + (sub ? '<span class="dash-row-sub">' + sub + '</span>' : '') + '</span>' +
      (right ? '<span class="dash-row-right">' + esc(right) + '</span>' : '') + '</button>';
  }
  function extRow(url, main, sub, right) {
    return '<a class="dash-row" href="' + esc(url) + '" target="_blank" rel="noopener">' +
      '<span class="dash-row-main">' + main + (sub ? '<span class="dash-row-sub">' + sub + '</span>' : '') + '</span>' +
      (right ? '<span class="dash-row-right">' + esc(right) + '</span>' : '') + '</a>';
  }
  function empty(t) { return '<div class="dash-empty">' + esc(t) + '</div>'; }

  /* ---------- 1. 近日筆記速覽 ---------- */
  function collectNotes() {
    var u = readLS('sixlaws_userdata_v1'), my = readLS('sixlaws_my_v1'), out = [];
    function push(key, kind, text, ts) {
      var i = key.lastIndexOf(':');
      if (i < 0 || !text) return;
      out.push({ law: key.slice(0, i), art: key.slice(i + 1), kind: kind, text: String(text).slice(0, 90), ts: ts || 0 });
    }
    Object.keys(u.notes || {}).forEach(function (k) { push(k, '筆記', (u.notes[k] || {}).content, (u.notes[k] || {}).updatedAt); });
    Object.keys(u.userIssues || {}).forEach(function (k) {
      (u.userIssues[k] || []).forEach(function (it) { push(k, '問題', it.text, it.updatedAt); });
    });
    Object.keys(u.highlights || {}).forEach(function (k) {
      (u.highlights[k] || []).forEach(function (h) { push(k, '畫線', h.note || h.text, h.updatedAt); });
    });
    Object.keys(u.stickies || {}).forEach(function (k) {
      (u.stickies[k] || []).forEach(function (s) { push(k, '便利貼', s.text, s.updatedAt); });
    });
    Object.keys(my.q || {}).forEach(function (k) {
      var q = my.q[k] || {};
      push(k, q.done ? '疑問✓' : '疑問', q.text, q.updatedAt);
    });
    Object.keys(my.titles || {}).forEach(function (t) {
      out.push({ law: '', art: '', kind: '標題', text: t + ((my.titles[t] || {}).keywords ? '：' + my.titles[t].keywords : ''), ts: (my.titles[t] || {}).updatedAt || 0 });
    });
    return out.sort(function (a, b) { return b.ts - a.ts; });
  }
  function notesHTML() {
    var list = collectNotes().slice(0, 12);
    if (!list.length) return empty('尚無筆記。在條文上寫筆記、畫線、提問題後，這裡依時間速覽。');
    return list.map(function (n) {
      var where = n.law ? lawName(n.law) + artLabel(n.art) : '我的標題';
      var main = '<b>' + esc(where) + '</b> ' + esc(n.text);
      return n.law ? row(n.law + ':' + n.art, main, '', n.kind + '・' + fmtDay(n.ts))
                   : '<div class="dash-row dash-row-static"><span class="dash-row-main">' + main + '</span>' +
                     '<span class="dash-row-right">' + esc(n.kind + '・' + fmtDay(n.ts)) + '</span></div>';
    }).join('');
  }

  /* ---------- 2. 讀書進度安排（一一一一） ---------- */
  function dashCfg() { return readLS(DASH_KEY); }
  function saveCfg(c) { try { localStorage.setItem(DASH_KEY, JSON.stringify(c)); } catch (e) {} }
  function progressHTML(index) {
    var u = readLS('sixlaws_userdata_v1'), my = readLS('sixlaws_my_v1'), cfg = dashCfg();
    var mastered = Object.keys(u.mastered || {}).length;
    var stars = Object.keys(u.bookmarks || {}).length;
    var notes = Object.keys(u.notes || {}).length;
    var exam = Object.keys(u.examMarks || {}).filter(function (k) { return (u.examMarks[k] || {}).answer; }).length;
    var openQ = Object.keys(my.q || {}).filter(function (k) { return !(my.q[k] || {}).done; }).length;
    var html = '<div class="dash-stats">' +
      '<span>熟記 <b>' + mastered + '</b> 條</span><span>★ <b>' + stars + '</b></span>' +
      '<span>筆記 <b>' + notes + '</b> 條</span><span>考題作答 <b>' + exam + '</b> 題</span>' +
      '<span>未解疑問 <b>' + openQ + '</b></span></div>';
    html += '<div class="dash-plan"><label>考試日 <input type="date" id="dashExamDate" value="' + esc(cfg.examDate || '') + '"></label>' +
      '<label>每日目標 <input type="number" id="dashDaily" min="1" max="999" value="' + esc(cfg.daily || 30) + '"> 條</label></div>';
    if (cfg.examDate) {
      var examDay = new Date(cfg.examDate + 'T00:00:00');
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var left = Math.round((examDay - today) / 864e5);
      function dstr(offset) {
        var d = new Date(examDay - offset * 864e5);
        return (d.getMonth() + 1) + '/' + d.getDate();
      }
      var phase = left > 30 ? '平日累積：筆記都做在法典上'
        : left > 7 ? '最後一個月：仔細看過所有要考法典，確定都懂'
        : left > 1 ? '最後一週：檢查筆記，確定看得懂、沒有疑問'
        : left === 1 ? '最後一天：第三次讀遍法典'
        : left === 0 ? '最後一小時：看完法條結構，第四次'
        : '考試日已過，改設下一個目標日';
      html += '<div class="dash-phase">距考試 <b>' + left + '</b> 天・' + esc(phase) + '</div>' +
        '<div class="dash-1111">' +
        '<span>一月前 ' + dstr(30) + ' 讀懂</span><span>一週前 ' + dstr(7) + ' 查筆記</span>' +
        '<span>前一天 ' + dstr(1) + ' 第三次</span><span>當天 結構第四次</span></div>';
      var daily = Math.max(1, parseInt(cfg.daily, 10) || 30);
      if (left > 0) html += '<div class="dash-empty">依每日 ' + daily + ' 條，考前可再讀約 ' + (daily * left) + ' 條次。</div>';
    } else {
      html += '<div class="dash-empty">設考試日後，這裡排一一一一四個節點：最後一個月讀懂、最後一週查筆記、最後一天第三次、最後一小時看結構。</div>';
    }
    // 各法進度：有筆記或熟記的法，熟記／有效條文
    var byLaw = {};
    function bump(key, field) {
      var law = key.slice(0, key.lastIndexOf(':'));
      byLaw[law] = byLaw[law] || { m: 0, n: 0 };
      byLaw[law][field]++;
    }
    Object.keys(u.mastered || {}).forEach(function (k) { bump(k, 'm'); });
    Object.keys(u.notes || {}).forEach(function (k) { bump(k, 'n'); });
    var totals = {};
    ((index && index.laws) || []).forEach(function (l) { totals[l.id] = l.activeCount; });
    var laws = Object.keys(byLaw).sort(function (a, b) {
      return (byLaw[b].m + byLaw[b].n) - (byLaw[a].m + byLaw[a].n);
    }).slice(0, 8);
    if (laws.length) {
      html += laws.map(function (id) {
        var t = totals[id] || 0, m = byLaw[id].m;
        var pct = t ? Math.min(100, Math.round(m / t * 100)) : 0;
        return '<button type="button" class="dash-row" data-hash="' + esc(id) + '">' +
          '<span class="dash-row-main"><b>' + esc(lawName(id)) + '</b>' +
          '<span class="dash-bar"><span style="width:' + pct + '%"></span></span></span>' +
          '<span class="dash-row-right">熟記 ' + m + (t ? '/' + t : '') + '・筆記 ' + byLaw[id].n + '</span></button>';
      }).join('');
    }
    return html;
  }

  /* ---------- 3. 修法儀表板 ---------- */
  var NOT_YET = [
    { hash: 'civil_jicheng:1223', t: '民法第1223條特留分新法', s: '已公布未施行，預設顯示現行條文', d: '116.02.17 施行' },
    { hash: 'civil_zhaibian:166-1', t: '民法第166-1條', s: '施行日期由行政院會同司法院另定，迄未定', d: '未施行' },
    { hash: 'emp_ins_rules', t: '就業保險法施行細則修正', s: '先標尚未施行，元旦後轉正', d: '116.01.01 施行' },
    { hash: 'gender_work', t: '性別平等工作法修正', s: '育兒友善新制配套子法預告中', d: '116.01.01 施行' }
  ];
  function isOrder(l) {
    // 命令：有母法(parent)、法規命令類、或名稱為細則/規則/辦法/準則/要點等
    return !!l.parent || /法規命令/.test(l.category || '') ||
      /(施行細則|細則|規則|辦法|準則|要點|標準|規程|綱要)$/.test(l.name || '');
  }
  function amendHTML(index) {
    var html = '<div class="dash-subhead">⏳ 已公布・尚未施行（先看這裡）</div>' + NOT_YET.map(function (x) {
      return row(x.hash, '<b>' + esc(x.t) + '</b>', esc(x.s), x.d);
    }).join('');
    var all = ((index && index.laws) || []).filter(function (l) { return l.modifiedDate; })
      .sort(function (a, b) { return b.modifiedDate.localeCompare(a.modifiedDate); });
    if (!all.length) return html + empty('法規索引載入失敗。');
    function col(title, cls, list) {
      return '<div class="dash-col"><div class="dash-subhead ' + cls + '">' + title + '</div>' +
        (list.length ? list.map(function (l) {
          return row(l.id, '<b>' + esc(l.name) + '</b>', esc(l.category || ''), rocDate(l.modifiedDate));
        }).join('') : empty('近期無')) + '</div>';
    }
    var laws = all.filter(function (l) { return !isOrder(l); }).slice(0, 8);
    var orders = all.filter(isOrder).slice(0, 8);
    return html + '<div class="dash-cols">' +
      col('⚖ 法律修正（立法院三讀・總統公布）', 'dash-law', laws) +
      col('🏛 命令修正（行政機關依授權發布）', 'dash-order', orders) + '</div>';
  }

  /* ---------- 4. 解釋儀表板 ---------- */
  function interpHTML(news, shizi) {
    var items = [];
    ((news && news.sources) || []).forEach(function (s) {
      (s.items || []).forEach(function (i) {
        if (i.category === '法規新訊' || i.category === '重要釋令') items.push(i);
      });
    });
    items.sort(function (a, b) { return String(b.rssDate || b.date || '').localeCompare(String(a.rssDate || a.date || '')); });
    var html = '';
    if (items.length) {
      html += '<div class="dash-subhead">重要釋令・法規新訊</div>' + items.slice(0, 8).map(function (i) {
        return i.url ? extRow(i.url, esc(i.title), esc(i.source || ''), i.rssDate || i.date || '')
                     : '<div class="dash-row dash-row-static"><span class="dash-row-main">' + esc(i.title) + '</span></div>';
      }).join('');
    }
    var sz = (Array.isArray(shizi) ? shizi : []).slice().sort(function (a, b) {
      function key(x) {
        var m = /(\d+)\s*年\s*(\d+)\s*月\s*(\d+)/.exec(x.date || '');
        return m ? (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]) : 0;
      }
      return key(b) - key(a);
    }).slice(0, 6);
    if (sz.length) {
      html += '<div class="dash-subhead">最新憲釋（站內收錄）</div>' + sz.map(function (x) {
        var gist = x.parts && x.parts[0] ? String(x.parts[0][1] || '').slice(0, 70) : '';
        var hash = x.arts && x.arts[0] ? x.arts[0] : '';
        var main = '<b>' + esc(x.no) + '</b> ' + esc(gist);
        return hash ? row(hash, main, '', x.date || '') : extRow(x.url || '#', main, '', x.date || '');
      }).join('');
    }
    return html || empty('解釋資料載入失敗。');
  }

  /* ---------- 5. 近日重要判決 ---------- */
  function casesHTML(news, featured) {
    var items = [];
    ((featured && featured.items) || []).forEach(function (i) {
      items.push({ title: i.title, sub: (i.court || '') + ' ' + (i.caseNo || '') + (i.arts ? '・' + i.arts : ''),
                   date: i.date || '', url: i.url || '', gist: i.gist || '' });
    });
    ((news && news.sources) || []).forEach(function (s) {
      (s.items || []).forEach(function (i) {
        if (i.category === '司法新聞' && /法院|判決|裁定/.test(i.title + (i.source || '')))
          items.push({ title: i.title, sub: i.source || '', date: i.date || i.rssDate || '', url: i.url || '', gist: i.summary || '' });
      });
    });
    items.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    if (!items.length) return empty('尚無精選判決。');
    return items.slice(0, 10).map(function (i) {
      var main = '<b>' + esc(i.title) + '</b>' +
        (i.gist ? '<span class="dash-row-sub">' + esc(String(i.gist).slice(0, 90)) + '</span>' : '');
      return i.url ? extRow(i.url, main, esc(i.sub), i.date)
                   : '<div class="dash-row dash-row-static"><span class="dash-row-main">' + main + '</span>' +
                     '<span class="dash-row-right">' + esc(i.date) + '</span></div>';
    }).join('');
  }

  /* ---------- 面板 ---------- */
  var SECTIONS = [
    { id: 'notes', title: '🗒 近日筆記速覽', wide: false,
      why: '為何看：筆記是自己累積的理解，考前複習讀的是它，不是重讀教科書。',
      exam: '考試連結：近日寫下的問題與疑問，就是還沒想通的爭點；未解疑問先清掉，散亂標題漸成中心、中心成核心。點一則回該條補完。' },
    { id: 'progress', title: '📈 讀書進度安排', wide: false,
      why: '為何看：進度看得見，才知道今天該讀哪一法、哪一條落後。',
      exam: '考試連結：一一一一——最後一個月讀懂所有要考法典、最後一週查筆記無疑問、最後一天第三次、最後一小時看結構第四次。設考試日後自動排節點。' },
    { id: 'amend', title: '📜 修法儀表板', wide: true,
      why: '為何看：條文會變，背舊法答錯。尤其「已公布未施行」——今天適用的仍是現行條文，新法施行日後才換。',
      exam: '考試連結：法律修正改變權利義務的要件與效果，是申論與選擇題直接考點，常考新舊法適用與施行日。命令修正位階不同：行政機關依法律授權訂的細節（程序、費率、表單），不得逾越母法；考點在授權明確性、法律保留、逾越授權是否無效。兩者不同格，故分欄看：法律先看，命令看它有沒有母法依據。' },
    { id: 'interp', title: '📩 解釋儀表板', wide: false,
      why: '為何看：法條文字抽象，解釋告訴你機關與憲法法庭實際怎麼讀它。',
      exam: '考試連結：憲釋有拘束力，是憲法題的答案來源；函釋是行政機關見解，不拘束法院，但實務照辦、命題常由此出爭點——寫答案時要分清位階，不能把函釋當法律。' },
    { id: 'cases', title: '⚖ 近日重要判決', wide: false,
      why: '為何看：判決是法條活的適用。新聞先指出社會正在吵的爭點，判決給法院的理由與結論。',
      exam: '考試連結：司法新聞連結判決，讓抽象條文有具體事實——申論舉例、實務見解、爭點意識都從這裡來。注意：新聞標題不等於判決理由，未確定判決還會變；點原文核對後，把要旨筆記回該條法條上。' }
  ];
  var modal = null;

  function build() {
    modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.id = 'dashModal';
    modal.innerHTML = '<div class="modal-card dash-card" role="dialog" aria-label="儀表板">' +
      '<div class="modal-head"><span style="font-weight:700;">📊 儀表板</span>' +
      '<span class="dash-head-sub">一眼看：我讀到哪、法變了什麼、法院怎麼判</span>' +
      '<button type="button" class="icon-btn" id="dashClose" aria-label="關閉儀表板">✕</button></div>' +
      '<div class="dash-kpis" id="dashKpis"></div>' +
      '<div class="dash-grid">' + SECTIONS.map(function (s) {
        return '<section class="dash-sec' + (s.wide ? ' dash-wide' : '') + '"><h3>' + s.title + '</h3>' +
          '<p class="dash-why">' + esc(s.why) + '</p>' +
          '<p class="dash-exam">🎯 ' + esc(s.exam) + '</p>' +
          '<div id="dash-' + s.id + '">' + empty('載入中…') + '</div></section>';
      }).join('') + '</div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal || e.target.id === 'dashClose') close();
      var r = e.target.closest ? e.target.closest('[data-hash]') : null;
      if (r) { close(); location.hash = r.getAttribute('data-hash'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
  }
  function close() { if (modal) modal.classList.remove('open'); }

  function kpisHTML() {
    var u = readLS('sixlaws_userdata_v1'), my = readLS('sixlaws_my_v1'), cfg = dashCfg();
    var openQ = Object.keys(my.q || {}).filter(function (k) { return !(my.q[k] || {}).done; }).length;
    var mastered = Object.keys(u.mastered || {}).length;
    var left = '—';
    if (cfg.examDate) {
      var today = new Date(); today.setHours(0, 0, 0, 0);
      left = Math.round((new Date(cfg.examDate + 'T00:00:00') - today) / 864e5);
    }
    function tile(v, label, sub) {
      return '<div class="dash-kpi"><span class="dash-kpi-v">' + esc(v) + '</span>' +
        '<span class="dash-kpi-l">' + esc(label) + '</span>' +
        (sub ? '<span class="dash-kpi-s">' + esc(sub) + '</span>' : '') + '</div>';
    }
    return tile(left, '距考試（天）', cfg.examDate ? '一一一一節點見進度卡' : '在進度卡設考試日') +
      tile(mastered, '熟記條文', '考前讀遍四次的底') +
      tile(openQ, '未解疑問', openQ ? '先清疑問再進新法' : '疑問已清') +
      tile(NOT_YET.length, '已公布未施行', '別背錯新舊法') +
      tile(collectNotes().length, '筆記・問題・畫線', '自己的理解累積');
  }
  function render() {
    document.getElementById('dashKpis').innerHTML = kpisHTML();
    document.getElementById('dash-notes').innerHTML = notesHTML();
    Promise.all([loadJSON('./data/index.json'), loadJSON('./data/news.json'),
                 loadJSON('./data/featured.json'), loadJSON('./data/shizi.json')])
      .then(function (r) {
        var index = r[0], news = r[1], featured = r[2], shizi = r[3];
        ((index && index.laws) || []).forEach(function (l) { lawNames[l.id] = l.name; });
        document.getElementById('dash-notes').innerHTML = notesHTML();
        document.getElementById('dash-progress').innerHTML = progressHTML(index);
        document.getElementById('dash-amend').innerHTML = amendHTML(index);
        document.getElementById('dash-interp').innerHTML = interpHTML(news, shizi);
        document.getElementById('dash-cases').innerHTML = casesHTML(news, featured);
        var dateEl = document.getElementById('dashExamDate');
        var dailyEl = document.getElementById('dashDaily');
        function onCfg() {
          var cfg = dashCfg();
          cfg.examDate = dateEl.value; cfg.daily = dailyEl.value;
          saveCfg(cfg);
          document.getElementById('dash-progress').innerHTML = progressHTML(index);
          var d2 = document.getElementById('dashExamDate'), n2 = document.getElementById('dashDaily');
          if (d2) d2.onchange = onCfg;
          if (n2) n2.onchange = onCfg;
        }
        if (dateEl) dateEl.onchange = onCfg;
        if (dailyEl) dailyEl.onchange = onCfg;
      });
  }

  function init() {
    var btn = document.getElementById('btnDashboard');
    if (!btn) return;
    build();
    btn.addEventListener('click', function () {
      modal.classList.add('open');
      render();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
