/* 行政函釋（勞動部法令查詢系統）：依條文顯示相關函釋
 * 資料：data/interp/<法規 id>.json（或 .js），由 tools/build_interp.py 產生。
 * 結構：{ docs: { id: {unit,no,date,subject,body,src} }, arts: { 條號: [id, …] } }
 */
(function () {
  const cache = {};   // lid → Promise
  const values = {};  // lid → 已載入的資料
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function load(lid) {
    if (cache[lid]) return cache[lid];
    cache[lid] = (async () => {
      try {
        const r = await fetch(`./data/interp/${lid}.json`);
        if (!r.ok) throw new Error(String(r.status));
        return await r.json();
      } catch (_) {
        // file:// 或離線時，改用 .js 版
        await loadScript(`./data/interp/${lid}.js`);
        return (window.__INTERP__ || {})[lid] || { docs: {}, arts: {} };
      }
    })().then((d) => { values[lid] = d; return d; })
      .catch(() => { delete cache[lid]; return { docs: {}, arts: {} }; });
    return cache[lid];
  }

  function data(lid) {
    return values[lid] || null;
  }

  function idsFor(lid, artId) {
    const d = data(lid);
    return (d && d.arts && d.arts[artId]) || [];
  }

  function countFor(lid, artId) {
    return idsFor(lid, artId).length;
  }

  function regsFor(lid, artId) {
    const d = data(lid);
    return (d && d.regs && d.regs[artId]) || [];
  }

  function regsCountFor(lid, artId) {
    return regsFor(lid, artId).length;
  }

  function regsPanelHTML(lid, artId) {
    const list = regsFor(lid, artId);
    if (!list.length) return '<div class="empty-hint" style="padding:10px;">本條目前沒有其他法規命令引用。</div>';
    const rows = list.map((r) => `<li><button class="ip-reg" data-open-reg="${esc(r.law)}:${esc(r.art)}">${esc(r.name)} ${esc(r.no)} ›</button></li>`).join('');
    return `<div class="ip-note">下列勞動部命令的條文引用了本條（依 App 內的條文交叉參照）：</div><ul class="ip-reglist">${rows}</ul>`;
  }

  function panelHTML(lid, artId) {
    const d = data(lid);
    const ids = idsFor(lid, artId);
    if (!d || !ids.length) return '<div class="empty-hint" style="padding:10px;">本條目前沒有勞動部行政函釋。</div>';
    const items = ids.map((id) => {
      const x = d.docs[id] || {};
      const body = esc(x.body || '（無內容，請按原文連結）').replace(/\n/g, '<br>');
      return `<details class="ip-item">
        <summary><span class="ip-date">${esc(x.date || '')}</span> <span class="ip-no">${esc(x.no || '')}</span>
          <div class="ip-subj">${esc(x.subject || '')}</div></summary>
        <div class="ip-body">${body}</div>
        <div class="ip-foot">${esc(x.unit || '')}　${x.src ? `<a href="${esc(x.src)}" target="_blank" rel="noopener">原文連結 ↗</a>` : ''}</div>
      </details>`;
    }).join('');
    return `<div class="ip-note">勞動部行政函釋（${ids.length} 份，依發文日期由新到舊）。內容摘自勞動部法令查詢系統；點開可看主旨與說明。</div>${items}`;
  }

  window.SixLawsInterp = { load, countFor, panelHTML, regsCountFor, regsPanelHTML };
})();
