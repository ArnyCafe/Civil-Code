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
  // 每則：內容重點＋考試關連
  function gistRel(gist, rel) {
    return (gist ? '<span class="dash-row-sub">重點：' + esc(String(gist).slice(0, 160)) + '</span>' : '') +
      '<span class="dash-row-sub dash-exam-rel">🎯 考試關連：' + esc(rel) + '</span>';
  }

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
  function dashCfg() {
    if (window.SixLawsStorage && window.SixLawsStorage.getDashCfg) return window.SixLawsStorage.getDashCfg();
    return readLS(DASH_KEY);
  }
  function saveCfg(c) {
    if (window.SixLawsStorage && window.SixLawsStorage.setDashCfg) { window.SixLawsStorage.setDashCfg(c); return; }
    try { localStorage.setItem(DASH_KEY, JSON.stringify(c)); } catch (e) {}
  }
  var FORMATS = [['grid', '卡片'], ['list', '清單'], ['large', '大字'], ['gauge', '儀表']];
  // 配色選項：配合法典各樣配色（紙張/明亮/靛藍/墨綠/暖橘/深色/墨水屏），預設跟隨法典
  var THEMES = [['follow', '跟隨法典'], ['paper', '紙張'], ['light', '明亮'], ['indigo', '靛藍'],
                ['forest', '墨綠'], ['orange', '暖橘'], ['dark', '深色'], ['eink', '墨水屏']];
  function dashTheme() {
    var t = dashCfg().dashTheme;
    return THEMES.some(function (x) { return x[0] === t; }) ? t : 'follow';
  }
  function dashFormat() {
    var f = dashCfg().dashFormat;
    return FORMATS.some(function (x) { return x[0] === f; }) ? f : 'grid';
  }
  function applyFormat() {
    if (!modal) return;
    var card = modal.querySelector('.dash-card');
    FORMATS.forEach(function (x) { card.classList.toggle('dash-fmt-' + x[0], x[0] === dashFormat()); });
    modal.querySelectorAll('[data-dash-fmt]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-dash-fmt') === dashFormat());
    });
    var sel = document.getElementById('dashFormatSelect');
    if (sel) sel.value = dashFormat();
    // 配色：follow 不覆寫（跟隨法典主題變數），其餘在儀表板卡片上套該配色
    if (dashTheme() === 'follow') card.removeAttribute('data-dash-theme');
    else card.setAttribute('data-dash-theme', dashTheme());
    modal.querySelectorAll('[data-dash-theme-btn]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-dash-theme-btn') === dashTheme());
    });
    var tsel = document.getElementById('dashThemeSelect');
    if (tsel) tsel.value = dashTheme();
  }
  // 116年律師/司法官預定日期（考選部期日計畫）：一試 2027-08-07、二試 2027-10-24 起；考生可自填覆蓋
  var EXAM1_DEFAULT = '2027-08-07', EXAM2_DEFAULT = '2027-10-24';
  function examDates() {
    var c = dashCfg();
    return { d1: c.exam1Date || EXAM1_DEFAULT, d2: c.exam2Date || EXAM2_DEFAULT,
             custom: !!(c.exam1Date || c.exam2Date) };
  }
  function daysLeft(dateStr) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((new Date(dateStr + 'T00:00:00') - today) / 864e5);
  }
  function weekStart() { // 本週一 00:00
    var d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }
  // 本週練習：examMarks 以 pid#n 為鍵、updatedAt 計時；民法實例=民法二試題、選擇=一試題
  function weeklyCounts(dashIndex) {
    var u = readLS('sixlaws_userdata_v1'), marks = u.examMarks || {}, ws = weekStart();
    var ex = (dashIndex && dashIndex.exams) || {};
    var civilEssay = {};
    (ex.civilEssayQids || []).forEach(function (q) { civilEssay[q] = 1; });
    var choicePapers = {};
    (ex.choicePaperIds || []).forEach(function (id) { choicePapers[id] = 1; });
    var choiceTotal = ex.choiceTotal || 0;
    var civilWeek = 0, choiceWeek = 0;
    Object.keys(marks).forEach(function (k) {
      var m = marks[k] || {};
      if (!m.updatedAt || m.updatedAt < ws) return;
      var pid = k.split('#')[0];
      if (civilEssay[k] && (m.answer || '').trim()) civilWeek++;
      if (choicePapers[pid] && m.pick) choiceWeek++;
    });
    // 分子：法典依考生寫過的作答代填；考生自填則以自填為準（只限本週，跨週重置）
    var ov = dashCfg().weekOverride || {};
    var wk = new Date(ws);
    var wkStr = wk.getFullYear() + '-' + ('0' + (wk.getMonth() + 1)).slice(-2) + '-' + ('0' + wk.getDate()).slice(-2);
    var civilSelf = ov.week === wkStr && ov.civil !== '' && ov.civil != null ? parseInt(ov.civil, 10) : null;
    var choiceSelf = ov.week === wkStr && ov.choice !== '' && ov.choice != null ? parseInt(ov.choice, 10) : null;
    return { civilWeek: civilSelf != null && !isNaN(civilSelf) ? civilSelf : civilWeek,
             civilAuto: civilWeek, civilSelf: civilSelf,
             civilTotal: Object.keys(civilEssay).length,
             choiceWeek: choiceSelf != null && !isNaN(choiceSelf) ? choiceSelf : choiceWeek,
             choiceAuto: choiceWeek, choiceSelf: choiceSelf,
             choiceTotal: choiceTotal, weekStr: wkStr };
  }
  function progressHTML(index, weekly) {
    var u = readLS('sixlaws_userdata_v1'), cfg = dashCfg(), ed = examDates();
    var html = '';
    html += '<div class="dash-plan">' +
      '<label>一試 <input type="date" id="dashExam1" value="' + esc(ed.d1) + '"></label>' +
      '<label>二試 <input type="date" id="dashExam2" value="' + esc(ed.d2) + '"></label>' +
      '<label>每日目標 <input type="number" id="dashDaily" min="1" max="999" value="' + esc(cfg.daily || 30) + '"> 條</label></div>';
    var w = weekly || {};
    html += '<div class="dash-plan">' +
      '<label>本週民法實例題分子 <input type="number" id="dashCivilWeek" min="0" placeholder="法典代填 ' + (w.civilAuto || 0) + '" value="' + esc(w.civilSelf != null ? w.civilSelf : '') + '">／' + (w.civilTotal || '…') + ' 題</label>' +
      '<label>本週選擇題分子 <input type="number" id="dashChoiceWeek" min="0" placeholder="法典代填 ' + (w.choiceAuto || 0) + '" value="' + esc(w.choiceSelf != null ? w.choiceSelf : '') + '">／' + (w.choiceTotal || '…') + ' 題</label></div>' +
      '<div class="dash-empty">分子由法典依你寫過的作答代填；也可自填覆蓋，清空即恢復代填。分母：民法實例題總數、一試選擇題總數（本法典收錄）。</div>';
    var left1 = daysLeft(ed.d1), left2 = daysLeft(ed.d2);
    html += '<div class="dash-phase">距離一試 <b>' + left1 + '</b> 天・距離二試 <b>' + left2 + '</b> 天' +
      (ed.custom ? '（自填日期）' : '（116年預定：8/7、10/24，以考選部公告為準，可自填）') + '</div>';
    var examDay = new Date(ed.d2 + 'T00:00:00');
    function dstr(offset) {
      var d = new Date(examDay - offset * 864e5);
      return (d.getMonth() + 1) + '/' + d.getDate();
    }
    var phase = left2 > 30 ? '平日累積：筆記都做在法典上'
      : left2 > 7 ? '最後一個月：仔細看過所有要考法典，確定都懂'
      : left2 > 1 ? '最後一週：檢查筆記，確定看得懂、沒有疑問'
      : left2 === 1 ? '最後一天：第三次讀遍法典'
      : left2 === 0 ? '最後一小時：看完法條結構，第四次'
      : '二試日期已過，請自填下一個目標日';
    html += '<div class="dash-phase">' + esc(phase) + '</div>' +
      '<div class="dash-subhead">一一一一倒數（目標：二試 ' + esc(ed.d2) + '）</div>' +
      '<div class="dash-1111">' +
      '<span>最後一個月 ' + dstr(30) + ' 讀懂・倒數 <b>' + Math.max(0, left2 - 30) + '</b> 天</span>' +
      '<span>最後一週 ' + dstr(7) + ' 查筆記・倒數 <b>' + Math.max(0, left2 - 7) + '</b> 天</span>' +
      '<span>最後一天 ' + dstr(1) + ' 第三次・倒數 <b>' + Math.max(0, left2 - 1) + '</b> 天</span>' +
      '<span>最後一小時 二試當天看結構第四次・倒數 <b>' + Math.max(0, left2) + '</b> 天</span></div>';
    var daily = Math.max(1, parseInt(cfg.daily, 10) || 30);
    if (left2 > 0) html += '<div class="dash-empty">依每日 ' + daily + ' 條，二試前可再讀約 ' + (daily * left2) + ' 條次。</div>';
    return html;
  }

  /* ---------- 3. 修法儀表板 ---------- */
  function isOrder(l) {
    return !!l.parent || /法規命令/.test(l.category || '') ||
      /(施行細則|細則|規則|辦法|準則|要點|標準|規程|綱要)$/.test(l.name || '');
  }
  function cleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function gistOf(entries) {
    // 修正重點：取修正理由首段精簡；無理由則以修正條號與主旨代之
    for (var i = 0; i < entries.length; i++) {
      var r = cleanText(entries[i].r).replace(/^（錄自[^）]*）/, '');
      if (r && !/^謹按/.test(r)) return r.length > 160 ? r.slice(0, 160) + '…' : r;
    }
    return '';
  }
  function amendDetailHTML(law, entries) {
    // entries: [{art, action, content, reason}] 最近一次修正
    var arts = entries.map(function (e) { return artLabel(e.art); }).join('、');
    var gist = gistOf(entries);
    var html = '<div class="dash-amend-gist">修正重點：' +
      esc(gist || ('修正 ' + entries.length + ' 條：' + arts)) + '</div>';
    if (entries.length <= 10) {
      html += '<details class="dash-amend-arts"><summary>修正條文 ' + entries.length + ' 條（條號與內容）</summary>' +
        entries.map(function (e) {
          return '<div class="dash-amend-art"><b>' + esc(artLabel(e.art)) + '</b>' +
            (e.action ? '（' + esc(e.action) + '）' : '') +
            '<div class="dash-amend-text">' + esc(e.content || '（刪除）') + '</div></div>';
        }).join('') + '</details>';
    } else {
      html += '<div class="dash-amend-gist">共修正 ' + entries.length + ' 條：' + esc(arts) + '</div>';
    }
    return html;
  }
  function amendItemHTML(law) {
    return '<div class="dash-amend-item" data-amend="' + esc(law.id) + '">' +
      row(law.id, '<b>' + esc(law.name) + '</b>', esc(law.category || ''), rocDate(law.modifiedDate)) +
      '<div class="dash-amend-body">' + empty('修正重點載入中…') + '</div></div>';
  }
  function fillAmend(law) {
    var el = modal.querySelector('[data-amend="' + law.id + '"] .dash-amend-body');
    if (!el) return;
    loadJSON('./data/history/' + law.id + '.json').then(function (hist) {
      if (hist && typeof hist === 'object') {
        var latest = '';
        Object.keys(hist).forEach(function (art) {
          (hist[art] || []).forEach(function (e) { if (e.d > latest) latest = e.d; });
        });
        var entries = [];
        Object.keys(hist).forEach(function (art) {
          (hist[art] || []).forEach(function (e) {
            if (e.d === latest) entries.push({ art: art, action: e.a, content: e.c, reason: e.r, r: e.r });
          });
        });
        entries.sort(function (a, b) { return parseFloat(a.art) - parseFloat(b.art); });
        if (entries.length) { el.innerHTML = amendDetailHTML(law, entries); return; }
      }
      // 無沿革檔：以法規 note 說明修正重點，並解析條號、≤10條列內容
      loadJSON('./data/laws/' + law.id + '.json').then(function (data) {
        if (!data) { el.innerHTML = empty('修正重點資料未收錄，點法名看條文。'); return; }
        var note = cleanText(data.note);
        var items = {};
        (data.items || []).forEach(function (it) { if (it.t === 'A') items[it.id] = it; });
        var nums = [], seen = {};
        var re = /第\s*([0-9]+(?:-[0-9]+)?)\s*條/g, m;
        var noteHead = note.split('。')[0];
        while ((m = re.exec(noteHead))) { if (!seen[m[1]]) { seen[m[1]] = 1; nums.push(m[1]); } }
        var entries = nums.filter(function (n) { return items[n]; }).map(function (n) {
          return { art: n, action: '', content: items[n].c, r: '' };
        });
        var html = '<div class="dash-amend-gist">修正重點：' + esc(note ? (note.length > 200 ? note.slice(0, 200) + '…' : note) : '見條文') + '</div>';
        if (entries.length && entries.length <= 10) {
          html += '<details class="dash-amend-arts"><summary>修正條文 ' + entries.length + ' 條（條號與內容）</summary>' +
            entries.map(function (e) {
              return '<div class="dash-amend-art"><b>' + esc(artLabel(e.art)) + '</b>' +
                '<div class="dash-amend-text">' + esc(e.content) + '</div></div>';
            }).join('') + '</details>';
        } else if (nums.length > 10) {
          html += '<div class="dash-amend-gist">共修正 ' + nums.length + ' 條：' +
            esc(nums.map(artLabel).join('、')) + '</div>';
        }
        el.innerHTML = html;
      });
    });
  }
  function amendHTML(dashIndex) {
    var am = (dashIndex && dashIndex.amendments) || {};
    function item(law, isOrder) {
      var entries = (law.articles || []).map(function (a) {
        return { art: a.art, action: a.action, content: a.content, r: '' };
      });
      var body;
      if (entries.length) {
        body = '<div class="dash-amend-gist">修正重點：' + esc(law.gist || ('修正 ' + law.count + ' 條')) + '</div>' +
          '<details class="dash-amend-arts"><summary>修正條文 ' + entries.length + ' 條（條號與內容）</summary>' +
          entries.map(function (e) {
            return '<div class="dash-amend-art"><b>' + esc(artLabel(e.art)) + '</b>' +
              (e.action ? '（' + esc(e.action) + '）' : '') +
              '<div class="dash-amend-text">' + esc(e.content || '（刪除）') + '</div></div>';
          }).join('') + '</details>';
      } else {
        body = '<div class="dash-amend-gist">修正重點：' + esc(law.gist || '見條文') + '</div>' +
          (law.artList ? '<div class="dash-amend-gist">共修正 ' + law.count + ' 條：' +
            esc(law.artList.map(artLabel).join('、')) + '</div>' : '');
      }
      var rel = (law.core ? '核心法典' : '考試相關') +
        (law.examCount ? '・本法典收錄考題掛載 ' + law.examCount + ' 題' : '') + '。' +
        (isOrder
        ? '命令位階：看母法授權依據、授權明確性與是否逾越母法，不必背太細的表單費率。'
        : '法律位階：新法改變要件與效果，申論與選擇都考；注意施行日與新舊法適用，點法名回條文做筆記。');
      return '<div class="dash-amend-item">' +
        row(law.id, '<b>' + esc(law.name) + '</b>', esc(law.category || ''), rocDate(law.modifiedDate)) +
        '<div class="dash-amend-body">' + body +
        '<div class="dash-amend-gist dash-exam-rel">🎯 考試關連：' + esc(rel) + '</div></div></div>';
    }
    function col(title, cls, list, isOrder) {
      return '<div class="dash-col"><div class="dash-subhead ' + cls + '">' + title + '</div>' +
        (list && list.length ? list.map(function (l) { return item(l, isOrder); }).join('') : empty('近期無')) + '</div>';
    }
    if (!am.laws && !am.orders) return empty('儀表板索引載入失敗，請跑 tools/build_dashboard.py 重新產生。');
    return '<div class="dash-cols">' +
      col('⚖ 法律修正（只列與考試最相關）', 'dash-law', am.laws, false) +
      col('🏛 命令修正（只列核心子法，不列太細）', 'dash-order', am.orders, true) + '</div>';
  }

  /* ---------- 4. 解釋儀表板 ---------- */
  function interpHTML(dashIndex) {
    var items = (dashIndex && dashIndex.interp) || [];
    var html = '';
    if (items.length) {
      html += '<div class="dash-subhead">重要釋令・法規新訊（全保留）</div>' + items.map(function (i) {
        var rel = i.category === '重要釋令'
          ? '函釋是行政見解、不拘束法院；命題常由此出爭點，答案要分清位階並提出法院可能的不同見解。'
          : '法規新訊是新法／新制上路訊號；先確認施行日與適用範圍，再回條文筆記，選擇題考新數字與新要件。';
        var main = '<b>' + esc(i.title) + '</b>' + gistRel(i.summary, rel);
        return i.url ? extRow(i.url, main, esc(i.source || ''), i.rssDate || i.date || '')
                     : '<div class="dash-row dash-row-static"><span class="dash-row-main">' + main + '</span></div>';
      }).join('');
    }
    var sz = (dashIndex && dashIndex.shizi) || [];
    if (sz.length) {
      html += '<div class="dash-subhead">最新憲釋（站內收錄）</div>' + sz.map(function (x) {
        var main = '<b>' + esc(x.no) + '</b>' +
          gistRel(x.gist, '憲釋有拘束力，是憲法申論的答案來源；記審查基準與結論，點入掛載條文做筆記。');
        return x.hash ? row(x.hash, main, '', x.date || '') : extRow(x.url || '#', main, '', x.date || '');
      }).join('');
    }
    return html || empty('解釋資料載入失敗。');
  }

  /* ---------- 5. 近日重要判決 ---------- */
  function casesHTML(dashIndex) {
    var items = (dashIndex && dashIndex.cases) || [];
    if (!items.length) return empty('尚無精選判決。');
    return items.map(function (i) {
      var main = '<b>' + esc(i.title) + '</b>' + gistRel(i.gist,
        '判決給爭點的事實與法院理由：申論舉例、實務見解由此來；新聞標題不等於判決理由，點原文核對後筆記回該條。');
      return i.url ? extRow(i.url, main, esc(i.sub || ''), i.date || '')
                   : '<div class="dash-row dash-row-static"><span class="dash-row-main">' + main + '</span>' +
                     '<span class="dash-row-right">' + esc(i.date || '') + '</span></div>';
    }).join('');
  }

  /* ---------- 面板 ---------- */
  var SECTIONS = [
    { id: 'notes', title: '🗒 近日筆記速覽', wide: false,
      why: '為何看：筆記是自己累積的理解，考前複習讀的是它，不是重讀教科書。',
      exam: '考試連結：近日寫下的問題，就是還沒想通的爭點；散亂標題漸成中心、中心成核心。點一則回該條補完。' },
    { id: 'progress', title: '📈 讀書進度安排', wide: false,
      why: '為何看：進度看得見，才知道今天該讀哪一法、哪一條落後。',
      exam: '考試連結：一一一一——最後一個月讀懂所有要考法典、最後一週查筆記無疑問、最後一天第三次、最後一小時看結構第四次。設考試日後自動排節點。' },
    { id: 'amend', title: '📜 修法儀表板', wide: true,
      why: '為何看：條文會變，背舊法答錯。只列與考試最相關者（核心法典＋考題掛載＋近期修正排序），太細的內部規範與表單費率不列；每部列修正重點，修正十條以下者條號與內容直接寫出。',
      exam: '考試連結：法律修正改變權利義務的要件與效果，是申論與選擇題直接考點，常考新舊法適用與施行日。命令修正位階不同：行政機關依法律授權訂的細節（程序、費率、表單），不得逾越母法；考點在授權明確性、法律保留、逾越授權是否無效。兩者不同格，故分欄看：法律先看修正重點，命令看它有沒有母法依據。' },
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
      '<span class="dash-fmt-bar" role="group" aria-label="儀表板格式">' +
      FORMATS.map(function (f) {
        return '<button type="button" class="seg-btn" data-dash-fmt="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '</span>' +
      '<span class="dash-theme-bar" role="group" aria-label="儀表板配色">' +
      THEMES.map(function (t) {
        return '<button type="button" class="dash-swatch dash-sw-' + t[0] + '" data-dash-theme-btn="' + t[0] +
          '" title="配色：' + t[1] + '" aria-label="配色：' + t[1] + '"></button>';
      }).join('') + '</span>' +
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
      var fb = e.target.closest ? e.target.closest('[data-dash-fmt]') : null;
      if (fb) {
        var cfg = dashCfg(); cfg.dashFormat = fb.getAttribute('data-dash-fmt'); saveCfg(cfg);
        applyFormat(); render(); return;
      }
      var tb = e.target.closest ? e.target.closest('[data-dash-theme-btn]') : null;
      if (tb) {
        var cfg2 = dashCfg(); cfg2.dashTheme = tb.getAttribute('data-dash-theme-btn'); saveCfg(cfg2);
        applyFormat(); return;
      }
      if (e.target === modal || e.target.id === 'dashClose') close();
      var r = e.target.closest ? e.target.closest('[data-hash]') : null;
      if (r) { close(); location.hash = r.getAttribute('data-hash'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  var autoPushed = false;
  function close() {
    if (!modal) return;
    modal.classList.remove('open');
    if (autoPushed) { // 考生自己關閉後，當日不再提醒；隔天再推送
      var cfg = dashCfg(); cfg.dashLastClosed = todayStr(); saveCfg(cfg);
      autoPushed = false;
    }
  }

  function kpisHTML(weekly) {
    var ed = examDates(), w = weekly || {};
    function tile(v, label, sub) {
      return '<div class="dash-kpi"><span class="dash-kpi-v">' + esc(v) + '</span>' +
        '<span class="dash-kpi-l">' + esc(label) + '</span>' +
        (sub ? '<span class="dash-kpi-s">' + esc(sub) + '</span>' : '') + '</div>';
    }
    var d1 = daysLeft(ed.d1), d2 = daysLeft(ed.d2), notes = collectNotes().length;
    if (dashFormat() === 'gauge') {
      // 儀表式：半圓刻度＋指針；倒數以一年為滿格、題數以分母為滿格
      function gauge(pct, v, label, sub) {
        pct = Math.max(0, Math.min(1, pct || 0));
        var ang = -90 + pct * 180, len = 34, cx = 50, cy = 46;
        var x = (cx + len * Math.sin(ang * Math.PI / 180)).toFixed(1);
        var y = (cy - len * Math.cos(ang * Math.PI / 180)).toFixed(1);
        var arc = (pct * 125.7).toFixed(1);
        return '<div class="dash-kpi dash-gauge">' +
          '<svg viewBox="0 0 100 54" class="dash-gauge-svg" aria-hidden="true">' +
          '<path d="M10 46 A40 40 0 0 1 90 46" fill="none" class="dash-gauge-track"/>' +
          '<path d="M10 46 A40 40 0 0 1 90 46" fill="none" class="dash-gauge-arc" stroke-dasharray="' + arc + ' 999"/>' +
          '<line x1="' + cx + '" y1="' + cy + '" x2="' + x + '" y2="' + y + '" class="dash-gauge-needle"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="3.2" class="dash-gauge-hub"/></svg>' +
          '<span class="dash-kpi-v">' + esc(v) + '</span>' +
          '<span class="dash-kpi-l">' + esc(label) + '</span>' +
          (sub ? '<span class="dash-kpi-s">' + esc(sub) + '</span>' : '') + '</div>';
      }
      return gauge(1 - d1 / 365, d1, '距離一試（天）', ed.d1 + (ed.custom ? '（自填）' : '（116年預定）')) +
        gauge(1 - d2 / 365, d2, '距離二試（天）', ed.d2 + (ed.custom ? '（自填）' : '（116年預定）')) +
        gauge(w.civilTotal ? (w.civilWeek || 0) / w.civilTotal : 0,
          (w.civilWeek || 0) + '／' + (w.civilTotal || '…'), '本週民法實例題', '分母為本法典民法實例題總數') +
        gauge(w.choiceTotal ? (w.choiceWeek || 0) / w.choiceTotal : 0,
          (w.choiceWeek || 0) + '／' + (w.choiceTotal || '…'), '本週選擇題', '分母為本法典一試選擇題總數') +
        gauge(notes / 100, notes, '筆記・問題・畫線', '自己的理解累積（滿格100）');
    }
    return tile(d1, '距離一試（天）', ed.d1 + (ed.custom ? '（自填）' : '（116年預定）')) +
      tile(d2, '距離二試（天）', ed.d2 + (ed.custom ? '（自填）' : '（116年預定）')) +
      tile((w.civilWeek || 0) + '／' + (w.civilTotal || '…'), '本週民法實例題', '分母為本法典民法實例題總數') +
      tile((w.choiceWeek || 0) + '／' + (w.choiceTotal || '…'), '本週選擇題', '分母為本法典一試選擇題總數') +
      tile(notes, '筆記・問題・畫線', '自己的理解累積');
  }
  function render() {
    applyFormat();
    document.getElementById('dashKpis').innerHTML = kpisHTML(null);
    document.getElementById('dash-notes').innerHTML = notesHTML();
    var pre = window.__DASHBOARD_INDEX__ || null;
    (pre ? Promise.resolve(pre) : loadJSON('./data/dashboard-index.json'))
      .then(function (dashIndex) {
        var weekly = weeklyCounts(dashIndex);
        lawNames = (dashIndex && dashIndex.lawNames) || lawNames;
        document.getElementById('dashKpis').innerHTML = kpisHTML(weekly);
        document.getElementById('dash-notes').innerHTML = notesHTML();
        document.getElementById('dash-progress').innerHTML = progressHTML(null, weekly);
        document.getElementById('dash-amend').innerHTML = amendHTML(dashIndex);
        document.getElementById('dash-interp').innerHTML = interpHTML(dashIndex);
        document.getElementById('dash-cases').innerHTML = casesHTML(dashIndex);
        function bindCfg() {
          var e1 = document.getElementById('dashExam1'), e2 = document.getElementById('dashExam2'),
              dailyEl = document.getElementById('dashDaily'),
              civilEl = document.getElementById('dashCivilWeek'),
              choiceEl = document.getElementById('dashChoiceWeek');
          function onCfg() {
            var cfg = dashCfg();
            cfg.exam1Date = e1.value; cfg.exam2Date = e2.value; cfg.daily = dailyEl.value;
            cfg.weekOverride = { week: weekly.weekStr,
              civil: civilEl ? civilEl.value : '', choice: choiceEl ? choiceEl.value : '' };
            saveCfg(cfg);
            weekly = weeklyCounts(dashIndex);
            document.getElementById('dashKpis').innerHTML = kpisHTML(weekly);
            document.getElementById('dash-progress').innerHTML = progressHTML(null, weekly);
            bindCfg();
          }
          [e1, e2, dailyEl, civilEl, choiceEl].forEach(function (el) { if (el) el.onchange = onCfg; });
        }
        bindCfg();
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
    // 設定開關（Aa 設定）：預設開，非考生可關閉
    var chk = document.getElementById('chkDashDaily');
    if (chk) {
      chk.checked = dashCfg().dashDaily !== false;
      chk.addEventListener('change', function () {
        var cfg = dashCfg(); cfg.dashDaily = chk.checked; saveCfg(cfg);
      });
    }
    // 每日推送：預設開，每天第一次開啟跳出，考生關閉後當日不再提醒
    var cfg0 = dashCfg();
    if (cfg0.dashDaily !== false && cfg0.dashLastClosed !== todayStr()) {
      setTimeout(function () {
        if (modal.classList.contains('open')) return;
        autoPushed = true;
        modal.classList.add('open');
        render();
      }, 600);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
