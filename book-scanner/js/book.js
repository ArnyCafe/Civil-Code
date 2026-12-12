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
    let title = m[1].replace(/[\s.·．…‧\-—_]+$/u, '').trim();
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
