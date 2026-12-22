// 書籍資料模型的純函式：頁碼、目錄、文字輸出（不依賴 DOM，可測試）

/**
 * book.numbering = { bodyStart: 正文第 1 頁是第幾張掃描頁（1 起算）, startNumber: 該頁印刷頁碼, frontStyle: 'r'|'R'|'D'|'none' }
 * 回傳每張掃描頁的顯示頁碼（字串）
 */
export function printedLabels(pageCount, numbering = {}) {
  const bodyStart = Math.max(1, numbering.bodyStart || 1);
  const startNumber = numbering.startNumber ?? 1;
  const frontStyle = numbering.frontStyle || 'r';
  const labels = [];
  for (let i = 0; i < pageCount; i++) {
    if (i < bodyStart - 1) {
      labels.push(frontStyle === 'none' ? '' : formatNumber(i + 1, frontStyle));
    } else {
      labels.push(String(startNumber + i - (bodyStart - 1)));
    }
  }
  return labels;
}

export function formatNumber(n, style) {
  if (style === 'r' || style === 'R') {
    const table = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    let s = '';
    for (const [v, r] of table) while (n >= v) { s += r; n -= v; }
    return style === 'R' ? s.toUpperCase() : s;
  }
  return String(n);
}

/** PDF /PageLabels 區段；frontPages = 產生的書名頁、目錄頁數 */
export function pdfPageLabels(pageCount, numbering = {}, frontPages = []) {
  const ranges = [];
  frontPages.forEach((name, i) => ranges.push({ startIndex: i, prefix: name }));
  const off = frontPages.length;
  const bodyStart = Math.max(1, numbering.bodyStart || 1);
  const frontStyle = numbering.frontStyle || 'r';
  if (bodyStart > 1 && pageCount > 0) {
    ranges.push(frontStyle === 'none' ? { startIndex: off, prefix: '前' } : { startIndex: off, style: frontStyle });
  }
  if (bodyStart - 1 < pageCount) {
    ranges.push({ startIndex: off + bodyStart - 1, style: 'D', start: numbering.startNumber ?? 1 });
  }
  return ranges;
}

/** 由印刷頁碼找出掃描頁索引（0 起算）；找不到回傳 -1 */
export function scanIndexForPrinted(printed, pageCount, numbering = {}) {
  const labels = printedLabels(pageCount, numbering);
  const key = String(printed).trim().toLowerCase();
  return labels.findIndex((l) => l.toLowerCase() === key);
}

/**
 * 目錄項目 toc: [{ title, page（印刷頁碼）, level }] → PDF 書籤
 * frontCount：PDF 前面額外產生的頁數（書名頁、目錄頁）
 */
export function outlineFromToc(toc, pageCount, numbering, frontCount = 0) {
  return (toc || [])
    .map((e) => ({ title: e.title, level: e.level || 1, pageIndex: scanIndexForPrinted(e.page, pageCount, numbering) }))
    .filter((e) => e.pageIndex >= 0)
    .map((e) => ({ ...e, pageIndex: e.pageIndex + frontCount }));
}

// OCR 常把標題中的全形空白誤認成引號（例如「第一章”總則」），夾在兩個漢字間的單獨引號換成空白
const CJK = '\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af';
const STRAY_QUOTE = new RegExp(`([${CJK}])\\s*[”“"'‘’'\`]\\s*(?=[${CJK}])`, 'gu');
export const fixStrayQuotes = (t) => ((t.match(/[”“"'‘’`]/g) || []).length === 1 ? t.replace(STRAY_QUOTE, '$1 ') : t);

const NUM_RE = /^(.*?)[\s.·．…‧\-—_]*([0-9０-９]{1,4})\s*$/;
const ROMAN_RE = /^(.*?)[\s.·．…‧\-—_]+([ivxlcdm]{1,6})\s*$/i;
const toAscii = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/**
 * 從 OCR 的目錄頁文字解析目錄。每行「標題 …… 頁碼」即成一筆；
 * 以「第X章／篇／部」「Chapter」開頭者視為第 1 層，「第X節」或縮排者視為第 2 層。
 */
export function parseTocText(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = line.match(NUM_RE) || line.match(ROMAN_RE);
    if (!m) continue;
    let title = fixStrayQuotes(m[1]).replace(/[\s.·．…‧\-—_]+$/u, '').trim();
    if (!title || /^[0-9ivxlcdm]+$/i.test(title)) continue;
    const page = toAscii(m[2]);
    let level = 1;
    if (/^\s{2,}|^　/.test(line) || /^第\s*[一二三四五六七八九十百0-9]+\s*節/.test(title) || /^\d+\.\d+/.test(title)) level = 2;
    out.push({ title, page, level });
  }
  return out;
}

/** 全書純文字（含頁碼分隔） */
export function bookPlainText(book, pages, labels = printedLabels(pages.length, book.numbering)) {
  const head = [
    book.title && `書名：${book.title}`,
    book.author && `作者：${book.author}`,
    book.edition && `版次：${book.edition}`,
    book.publisher && `出版：${book.publisher}`,
    book.year && `出版年：${book.year}`,
  ].filter(Boolean).join('\n');
  const toc = (book.toc || []).length
    ? '\n\n目錄\n' + book.toc.map((e) => `${'  '.repeat((e.level || 1) - 1)}${e.title}  ${e.page}`).join('\n')
    : '';
  const body = pages.map((p, i) => {
    const label = labels[i] ? `第 ${labels[i]} 頁` : `掃描第 ${i + 1} 張`;
    return `\n\n===== ${label} =====\n\n${(p.ocr && p.ocr.text) || '（未辨識）'}`;
  }).join('');
  return (head + toc + body).trim() + '\n';
}

/** 安全檔名 */
export function safeFileName(name, fallback = 'book') {
  const s = (name || '').replace(/[\\/:*?"<>|\n\r\t]+/g, '_').trim().slice(0, 80);
  return s || fallback;
}

/** 把書 B 的頁面接到書 A 之後（回傳重新編號後的頁面陣列，不修改原物件） */
export function mergePageLists(pagesA, pagesB, targetBookId) {
  const a = [...pagesA].sort((x, y) => x.order - y.order);
  const b = [...pagesB].sort((x, y) => x.order - y.order);
  return [...a, ...b].map((p, i) => ({ ...p, bookId: targetBookId, order: i }));
}

/** 日期時間編號：20261212-150512 */
export function dateCode(t = Date.now()) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/**
 * 從第一頁 OCR 結果猜主題：頁面上半部、字最大的一行（標題通常字最大）；
 * 沒有行座標時取第一個有意義的行。
 */
export function topicFromOcr(ocr) {
  if (!ocr) return '';
  const clean = (t) => fixStrayQuotes(t).replace(/^[\s\d.．、,，:：;；·•\-—_|]+|[\s.．、,，:：;；·•\-—_|]+$/g, '').replace(/\s+/g, ' ').trim();
  const ok = (t) => t.length >= 2 && /[\p{L}]/u.test(t) && !/^[\divxlcdm]+$/i.test(t);
  const lines = (ocr.lines || []).filter((l) => l.bbox && ok(clean(l.text || '')));
  if (lines.length) {
    const maxY = Math.max(...lines.map((l) => l.bbox.y1));
    const upper = lines.filter((l) => l.bbox.y0 < maxY * 0.45);
    const pool = upper.length ? upper : lines;
    const sizeOf = (l) => (l.vertical ? l.bbox.x1 - l.bbox.x0 : l.bbox.y1 - l.bbox.y0);
    const best = pool.reduce((a, b) => (sizeOf(b) > sizeOf(a) * 1.15 ? b : a));
    return clean(best.text).slice(0, 40);
  }
  const first = (ocr.text || '').split(/\n/).map(clean).find(ok);
  return first ? first.slice(0, 40) : '';
}

/** 頁面文字（content：original 原文｜translation 譯文｜both 對照） */
export function pageText(page, content = 'original') {
  const orig = (page.ocr && page.ocr.text) || '';
  const tr = (page.translation && page.translation.text) || '';
  if (content === 'translation') return tr || orig;
  if (content === 'both') return tr ? `${orig}\n\n【譯文】\n${tr}` : orig;
  return orig;
}

/**
 * 切成章節（EPUB 用）：有目錄就依目錄頁碼切，否則每 10 頁一章。
 * 回傳 [{ title, pages: [index...] }]
 */
export function chapterRanges(book, pageCount) {
  const entries = outlineFromToc((book.toc || []).filter((e) => e.title), pageCount, book.numbering || {}, 0)
    .filter((e) => (e.level || 1) === 1)
    .sort((a, b) => a.pageIndex - b.pageIndex);
  const labels = printedLabels(pageCount, book.numbering || {});
  const out = [];
  if (entries.length) {
    if (entries[0].pageIndex > 0) out.push({ title: '前言', start: 0 });
    entries.forEach((e) => out.push({ title: e.title, start: e.pageIndex }));
  } else {
    for (let s = 0; s < pageCount; s += 10) {
      const e = Math.min(pageCount, s + 10) - 1;
      out.push({ title: `第 ${labels[s] || s + 1}–${labels[e] || e + 1} 頁`, start: s });
    }
  }
  return out.map((c, i) => {
    const end = i + 1 < out.length ? out[i + 1].start : pageCount;
    return { title: c.title, pages: Array.from({ length: Math.max(0, end - c.start) }, (_, k) => c.start + k) };
  }).filter((c) => c.pages.length);
}
