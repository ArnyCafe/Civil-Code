// IndexedDB 儲存：書籍、頁面、影像（Blob）。資料只存在本機，可分多次拍攝後繼續。

const DB_NAME = 'book-scanner';
const DB_VERSION = 2;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('pages')) {
        const s = db.createObjectStore('pages', { keyPath: 'id' });
        s.createIndex('bookId', 'bookId');
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' }); // v2
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function tx(stores, mode, fn) {
  const db = await open();
  const t = db.transaction(stores, mode);
  const finished = new Promise((resolve, reject) => { t.oncomplete = resolve; t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
  const result = await fn(...[].concat(stores).map((s) => t.objectStore(s)));
  await finished;
  return result;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function listBooks({ includeDeleted = false } = {}) {
  const books = await tx('books', 'readonly', (s) => done(s.getAll()));
  return books.filter((b) => includeDeleted || !b.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export const getBook = (id) => tx('books', 'readonly', (s) => done(s.get(id)));

export function saveBook(book) {
  book.updatedAt = Date.now();
  return tx('books', 'readwrite', (s) => done(s.put(book)));
}

import { getSettings } from './settings.js';
import { dateCode } from './book.js';

/** 新文件：預設名稱為日期時間編號，OCR 後自動補上主題 */
export function newBook(fields = {}) {
  const st = getSettings();
  const now = Date.now();
  const book = {
    id: uid(), code: dateCode(now), topic: '', kind: 'book', folderId: null, deletedAt: null,
    title: '', author: '', edition: '', publisher: '', year: '',
    layout: st.layout, mode: st.mode, lang: st.lang, script: st.vertical ? 'vertical' : 'horizontal', rtl: !!st.vertical,
    dewarp: st.dewarp, removeFingers: st.removeFingers,
    numbering: { bodyStart: 1, startNumber: 1, frontStyle: 'r' },
    toc: [], sessions: [], addCover: true, addTocPage: true,
    createdAt: now, ...fields,
  };
  return saveBook(book).then(() => book);
}

export const displayName = (b) => b.title || [b.code || dateCode(b.createdAt || Date.now()), b.topic].filter(Boolean).join(' ');

// ---- 資料夾 ----
export async function listFolders() {
  const f = await tx('folders', 'readonly', (s) => done(s.getAll()));
  return f.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
}
export const saveFolder = (f) => tx('folders', 'readwrite', (s) => done(s.put(f)));
export const deleteFolder = (id) => tx('folders', 'readwrite', (s) => done(s.delete(id)));

// ---- 最近刪除（30 天後自動永久刪除） ----
export async function trashBook(id) {
  const b = await getBook(id);
  if (!b) return;
  b.deletedAt = Date.now();
  await tx('books', 'readwrite', (s) => done(s.put(b)));
}
export async function restoreBook(id) {
  const b = await getBook(id);
  if (!b) return;
  b.deletedAt = null;
  await saveBook(b);
}
export async function purgeTrash(maxAgeDays = 30) {
  const cutoff = Date.now() - maxAgeDays * 86400000;
  for (const b of await listBooks({ includeDeleted: true })) if (b.deletedAt && b.deletedAt < cutoff) await deleteBook(b.id);
}

export async function listPages(bookId) {
  const pages = await tx('pages', 'readonly', (s) => done(s.index('bookId').getAll(bookId)));
  return pages.sort((a, b) => a.order - b.order);
}

export const savePage = (page) => tx('pages', 'readwrite', (s) => done(s.put(page)));

export function savePages(pages) {
  return tx('pages', 'readwrite', (s) => Promise.all(pages.map((p) => done(s.put(p)))));
}

export const putBlob = (key, blob) => tx('blobs', 'readwrite', (s) => done(s.put(blob, key)));
export const getBlob = (key) => tx('blobs', 'readonly', (s) => done(s.get(key)));

export async function deletePage(page) {
  await tx(['pages', 'blobs'], 'readwrite', (ps, bs) => Promise.all([
    done(ps.delete(page.id)),
    page.imageKey && done(bs.delete(page.imageKey)),
    // 原始照片可能被跨頁的另一半共用：只有沒有其他頁使用時才刪
  ].filter(Boolean)));
  if (page.sourceKey) {
    const others = (await listPages(page.bookId)).some((p) => p.sourceKey === page.sourceKey);
    if (!others) await tx('blobs', 'readwrite', (s) => done(s.delete(page.sourceKey)));
  }
}

export async function deleteBook(bookId) {
  const pages = await listPages(bookId);
  await tx(['pages', 'blobs', 'books'], 'readwrite', (ps, bs, books) => Promise.all([
    ...pages.map((p) => done(ps.delete(p.id))),
    ...pages.flatMap((p) => [p.imageKey, p.sourceKey]).filter(Boolean).map((k) => done(bs.delete(k))),
    done(books.delete(bookId)),
  ]));
}

/** 估計已使用空間 */
export async function usage() {
  if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
  return null;
}

export async function persist() {
  if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
  return false;
}
