import test from 'node:test';
import assert from 'node:assert/strict';
import { printedLabels, pdfPageLabels, outlineFromToc, parseTocText, bookPlainText, mergePageLists, formatNumber } from '../js/book.js';

test('頁碼：前置頁用羅馬數字，正文從指定頁碼開始', () => {
  assert.deepEqual(printedLabels(6, { bodyStart: 3, startNumber: 1 }), ['i', 'ii', '1', '2', '3', '4']);
  assert.deepEqual(printedLabels(3, { bodyStart: 1, startNumber: 15 }), ['15', '16', '17']);
  assert.equal(formatNumber(14, 'R'), 'XIV');
});

test('PDF 頁碼標籤包含書名頁、目錄頁', () => {
  const r = pdfPageLabels(10, { bodyStart: 3, startNumber: 1 }, ['書名頁', '目錄']);
  assert.deepEqual(r, [
    { startIndex: 0, prefix: '書名頁' }, { startIndex: 1, prefix: '目錄' },
    { startIndex: 2, style: 'r' }, { startIndex: 4, style: 'D', start: 1 },
  ]);
});

test('目錄頁碼對應到 PDF 頁', () => {
  const toc = [{ title: '第一章', page: 1, level: 1 }, { title: '第一節', page: '3', level: 2 }, { title: '超出範圍', page: 99 }];
  const o = outlineFromToc(toc, 8, { bodyStart: 2 }, 2);
  assert.deepEqual(o, [{ title: '第一章', level: 1, pageIndex: 3 }, { title: '第一節', level: 2, pageIndex: 5 }]);
});

test('解析 OCR 目錄文字', () => {
  const text = `目　錄\n序 ........ iii\n第一章 總則 ………… 1\n第一節 法例　　　3\n  1.1 小節 12\n第二章 債 ０２５\n只是一行字\nPublic`;
  assert.deepEqual(parseTocText(text), [
    { title: '序', page: 'iii', level: 1 },
    { title: '第一章 總則', page: '1', level: 1 },
    { title: '第一節 法例', page: '3', level: 2 },
    { title: '1.1 小節', page: '12', level: 2 },
    { title: '第二章 債', page: '025', level: 1 },
  ]);
});

test('全書文字含書目資訊與頁碼分隔', () => {
  const t = bookPlainText({ title: '民法概要', author: '王某', edition: '三版', toc: [{ title: '總則', page: 1 }], numbering: { bodyStart: 1 } },
    [{ ocr: { text: '第一條' } }, {}]);
  assert.match(t, /書名：民法概要\n作者：王某\n版次：三版/);
  assert.match(t, /目錄\n總則  1/);
  assert.match(t, /===== 第 1 頁 =====\n\n第一條/);
  assert.match(t, /===== 第 2 頁 =====\n\n（未辨識）/);
});

test('合併兩次拍攝成一本書', () => {
  const m = mergePageLists([{ id: 'a2', order: 1 }, { id: 'a1', order: 0 }], [{ id: 'b1', order: 0 }], 'A');
  assert.deepEqual(m.map((p) => [p.id, p.order, p.bookId]), [['a1', 0, 'A'], ['a2', 1, 'A'], ['b1', 2, 'A']]);
});

test('日期時間編號與自動主題', async () => {
  const { dateCode, topicFromOcr } = await import('../js/book.js');
  assert.match(dateCode(new Date(2026, 11, 12, 15, 5, 9).getTime()), /^20261212-150509$/);
  const ocr = { lines: [
    { text: '12', bbox: { x0: 0, y0: 0, x1: 20, y1: 10 } },
    { text: '第一章　債之發生', bbox: { x0: 50, y0: 40, x1: 400, y1: 90 } },
    { text: '契約之成立，當事人互相表示意思一致者', bbox: { x0: 50, y0: 120, x1: 600, y1: 150 } },
    { text: '本文', bbox: { x0: 50, y0: 900, x1: 600, y1: 1000 } },
  ] };
  assert.equal(topicFromOcr(ocr), '第一章 債之發生');
  assert.equal(topicFromOcr({ text: '\n12\nIntroduction to Law\nmore' }), 'Introduction to Law');
  assert.equal(topicFromOcr({ text: '第一章”總則' }), '第一章 總則', '漢字間的單獨引號應視為空白');
  const { fixStrayQuotes } = await import('../js/book.js');
  assert.equal(fixStrayQuotes('他說“好”。'), '他說“好”。', '成對引號不動');
});

test('EPUB 章節：依目錄或每 10 頁', async () => {
  const { chapterRanges, pageText } = await import('../js/book.js');
  const r = chapterRanges({ toc: [{ title: '總則', page: 1, level: 1 }, { title: '小節', page: 2, level: 2 }, { title: '債', page: 3, level: 1 }], numbering: { bodyStart: 2 } }, 5);
  assert.deepEqual(r, [{ title: '前言', pages: [0] }, { title: '總則', pages: [1, 2] }, { title: '債', pages: [3, 4] }]);
  assert.deepEqual(chapterRanges({ toc: [] }, 12).map((c) => [c.title, c.pages.length]), [['第 1–10 頁', 10], ['第 11–12 頁', 2]]);
  assert.equal(pageText({ ocr: { text: 'Hallo' }, translation: { text: '你好' } }, 'both'), 'Hallo\n\n【譯文】\n你好');
});
