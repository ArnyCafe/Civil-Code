/* ==========================================================================
   SixLawsPalette - 十色螢光筆 / 便利貼色票（可自訂每色代表意義）
   ========================================================================== */
(function (global) {
  // 前五色沿用舊版 id，舊筆記可直接相容
  const COLORS = [
    { id: 'yellow', name: '黃', label: '重點', hex: '#ffe052', bg: 'rgba(255,224,82,0.52)', bd: '#d6a400', ink: '#7a5c00', dbg: 'rgba(250,204,21,0.32)', dbd: '#facc15' },
    { id: 'orange', name: '橘', label: '例外', hex: '#ffba76', bg: 'rgba(255,186,118,0.52)', bd: '#d46b1a', ink: '#8c4007', dbg: 'rgba(251,146,60,0.34)', dbd: '#fb923c' },
    { id: 'red', name: '紅', label: '實務重要意見', hex: '#ff8a80', bg: 'rgba(255,122,110,0.45)', bd: '#d32f2f', ink: '#8e1b1b', dbg: 'rgba(248,113,113,0.34)', dbd: '#f87171' },
    { id: 'pink', name: '粉', label: '爭點', hex: '#ffa0b8', bg: 'rgba(255,168,189,0.5)', bd: '#d14d72', ink: '#8c2344', dbg: 'rgba(244,114,182,0.34)', dbd: '#f472b6' },
    { id: 'purple', name: '紫', label: '學說', hex: '#c9a7ff', bg: 'rgba(196,160,255,0.48)', bd: '#7e57c2', ink: '#4a2a86', dbg: 'rgba(167,139,250,0.34)', dbd: '#a78bfa' },
    { id: 'blue', name: '藍', label: '實務', hex: '#8ac8ff', bg: 'rgba(142,202,255,0.5)', bd: '#2374ab', ink: '#134a73', dbg: 'rgba(96,165,250,0.32)', dbd: '#60a5fa' },
    { id: 'cyan', name: '青', label: '定義', hex: '#7fe3e0', bg: 'rgba(110,222,218,0.48)', bd: '#00897b', ink: '#00574f', dbg: 'rgba(45,212,191,0.3)', dbd: '#2dd4bf' },
    { id: 'green', name: '綠', label: '要件', hex: '#8ce09e', bg: 'rgba(144,224,160,0.48)', bd: '#2e8b57', ink: '#1a5e38', dbg: 'rgba(74,222,128,0.28)', dbd: '#4ade80' },
    { id: 'lime', name: '黃綠', label: '效果', hex: '#cdeb6b', bg: 'rgba(205,235,107,0.55)', bd: '#7c9a12', ink: '#4b5e05', dbg: 'rgba(190,227,80,0.28)', dbd: '#bef264' },
    { id: 'grassorange', name: '橘黃', label: '分類', hex: '#f0b84a', bg: 'rgba(240,184,74,0.5)', bd: '#b97a12', ink: '#6d4703', dbg: 'rgba(240,184,74,0.32)', dbd: '#f0b84a' },
    { id: 'gray', name: '灰', label: '補充', hex: '#c3c7cf', bg: 'rgba(180,186,196,0.5)', bd: '#6b7280', ink: '#374151', dbg: 'rgba(156,163,175,0.3)', dbd: '#9ca3af' }
  ];
  const BY_ID = new Map(COLORS.map((c) => [c.id, c]));
  let customLabels = {};

  function get(id) { return BY_ID.get(id) || BY_ID.get('yellow'); }
  function has(id) { return BY_ID.has(id); }
  function label(id) { const c = get(id); return (customLabels && customLabels[c.id]) || c.label; }
  function setLabels(obj) { customLabels = obj || {}; }

  function injectStyles() {
    const css = [];
    for (const c of COLORS) {
      css.push(`.color-dot.c-${c.id}{background:${c.hex};}`);
      css.push(`mark.hl.hl-${c.id}{background:${c.bg};border-bottom-color:${c.bd};}`);
      css.push(`[data-theme="dark"] mark.hl.hl-${c.id}{background:${c.dbg};border-bottom-color:${c.dbd};}`);
      css.push(`.note-tile.nc-${c.id}{background:${c.bg.replace(/0\.\d+\)/, '0.16)')};border-color:${c.bd}55;border-top:3px solid ${c.bd};}`);
      css.push(`.note-tile.nc-${c.id} .note-tile-badge{background:${c.bg};color:${c.ink};}`);
      css.push(`[data-theme="dark"] .note-tile.nc-${c.id}{background:${c.dbg.replace(/0\.\d+\)/, '0.12)')};border-color:${c.dbd}55;border-top-color:${c.dbd};}`);
      css.push(`[data-theme="dark"] .note-tile.nc-${c.id} .note-tile-badge{background:${c.dbg};color:${c.dbd};}`);
      css.push(`.sticky.sn-${c.id}{--sn-bg:${c.hex};--sn-bd:${c.bd};--sn-ink:${c.ink};}`);
      css.push(`.hl-swatch-${c.id}{background:${c.bg};border-bottom:2px solid ${c.bd};}`);
    }
    let el = document.getElementById('palette-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'palette-style';
      document.head.appendChild(el);
    }
    el.textContent = css.join('\n');
  }

  /**
   * Render 10 color dots. attr = data attribute name (e.g. 'data-pick-color').
   */
  function dotsHTML(attr, selected, opts = {}) {
    return COLORS.map((c) => {
      const t = `${c.name}：${label(c.id)}`;
      return `<button type="button" class="color-dot c-${c.id}${selected === c.id ? ' selected' : ''}" ${attr}="${c.id}" title="${t}" aria-label="${t}">${opts.withLabel ? `<span class="dot-lbl">${label(c.id)}</span>` : ''}</button>`;
    }).join('');
  }

  global.SixLawsPalette = { COLORS, get, has, label, setLabels, injectStyles, dotsHTML };
})(window);
