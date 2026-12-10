/**
 * 書籍管理（Google Apps Script）
 *
 * 流程：
 *   1. 手機打開網頁 → 拍照（或從相簿選，可多張）
 *   2. 照片交給 Claude 辨識書名、作者、出版社、ISBN，並判斷分類
 *   3. 照片存進雲端硬碟「書籍管理/<分類>」資料夾，並記到試算表「書籍清單」
 *   4. 認不出來的放進「書籍管理/待確認」，之後在網頁「待確認」分頁告訴程式這是什麼書
 *
 * 另外：把照片直接丟進雲端硬碟「書籍管理/收件匣」，按「處理收件匣」
 * （或用 installTrigger() 設定每 10 分鐘自動處理），程式會自動辨識並分類。
 *
 * 需要在「專案設定 → 指令碼屬性」加入 ANTHROPIC_API_KEY。
 */

// ======== 設定 ========
var ROOT_FOLDER_NAME = '書籍管理';
var UNKNOWN_FOLDER_NAME = '待確認';
var INBOX_FOLDER_NAME = '收件匣';
var SHEET_NAME = '書籍清單';
var MIN_CONFIDENCE = 0.6;          // 低於這個信心值就放「待確認」
var CLAUDE_MODEL = 'claude-opus-5-5';
var CLAUDE_EFFORT = 'low';         // low / medium / high：越高越仔細、越貴

var DEFAULT_CATEGORIES = [
  '文學小說', '商業理財', '心理勵志', '人文史地', '社會科學', '法律',
  '自然科普', '電腦資訊', '藝術設計', '生活風格', '飲食料理', '旅遊',
  '醫療保健', '親子童書', '語言學習', '宗教哲學', '漫畫', '考試用書', '其他'
];

var HEADERS = ['加入時間', '書名', '作者', '出版社', 'ISBN', '分類', '狀態',
               '檔名', '檔案連結', '檔案ID', '辨識說明'];
var COL = { time: 1, title: 2, author: 3, publisher: 4, isbn: 5, category: 6,
            status: 7, name: 8, url: 9, id: 10, note: 11 };

// ======== 網頁 ========
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('書籍管理')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 第一次使用時在編輯器手動執行一次，授權並建立資料夾與試算表。 */
function setup() {
  var root = getRootFolder_();
  getChildFolder_(root, UNKNOWN_FOLDER_NAME);
  getChildFolder_(root, INBOX_FOLDER_NAME);
  getSheet_();
  if (!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY')) {
    Logger.log('⚠️ 還沒設定 ANTHROPIC_API_KEY（專案設定 → 指令碼屬性）');
  }
  Logger.log('完成。資料夾：' + root.getUrl());
}

/** 每 10 分鐘自動處理收件匣（執行一次即可）。 */
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'processInbox') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('processInbox').timeBased().everyMinutes(10).create();
}

// ======== 給網頁呼叫的函式 ========

function getAppInfo() {
  var root = getRootFolder_();
  return {
    categories: getCategories_(),
    pendingCount: countFiles_(getChildFolder_(root, UNKNOWN_FOLDER_NAME)),
    inboxCount: countFiles_(getChildFolder_(root, INBOX_FOLDER_NAME)),
    rootUrl: root.getUrl(),
    sheetUrl: getSheet_().getParent().getUrl()
  };
}

/** 網頁上傳一張照片（data URL），辨識並歸檔。 */
function uploadPhoto(dataUrl, originalName) {
  var m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!m) throw new Error('照片格式不正確');
  var mime = m[1];
  var bytes = Utilities.base64Decode(m[2]);
  var blob = Utilities.newBlob(bytes, mime, originalName || ('photo.' + extOf_(mime)));
  var file = getChildFolder_(getRootFolder_(), INBOX_FOLDER_NAME).createFile(blob);
  return classifyFile_(file, m[2], mime, '');
}

/** 處理「收件匣」資料夾裡所有照片。 */
function processInbox() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { processed: 0, results: [], busy: true };
  var start = Date.now();
  var results = [];
  try {
    var files = getChildFolder_(getRootFolder_(), INBOX_FOLDER_NAME).getFiles();
    while (files.hasNext()) {
      if (Date.now() - start > 4.5 * 60 * 1000) break;   // Apps Script 單次最多 6 分鐘
      var file = files.next();
      if (!/^image\//.test(file.getMimeType())) continue;
      try {
        var img = imageForClaude_(file);
        results.push(classifyFile_(file, img.base64, img.mime, ''));
      } catch (e) {
        results.push({ ok: false, name: file.getName(), error: String(e.message || e) });
      }
    }
  } finally {
    lock.releaseLock();
  }
  return { processed: results.length, results: results };
}

/** 列出「待確認」的照片。 */
function listPending() {
  var folder = getChildFolder_(getRootFolder_(), UNKNOWN_FOLDER_NAME);
  var files = folder.getFiles();
  var out = [];
  while (files.hasNext()) {
    var f = files.next();
    var row = findRowByFileId_(f.getId());
    out.push({
      id: f.getId(),
      name: f.getName(),
      url: f.getUrl(),
      thumb: thumbnailDataUrl_(f),
      title: row ? row.title : '',
      author: row ? row.author : '',
      note: row ? row.note : ''
    });
  }
  return out;
}

/**
 * 使用者告訴程式這是什麼書。
 * info = { hint: '自由描述，例如：金庸的射鵰英雄傳', title, author, category }
 * 有 hint 就連同照片再請 Claude 判斷；手動填的欄位優先。
 */
function resolvePending(fileId, info) {
  info = info || {};
  var file = DriveApp.getFileById(fileId);
  var result = null;
  if (info.hint) {
    var img = imageForClaude_(file);
    result = recognize_(img.base64, img.mime, info.hint);
  }
  var title = info.title || (result && result.title) || '';
  var author = info.author || (result && result.author) || '';
  var category = info.category || (result && result.category) || '';
  if (!title) throw new Error('還是不知道書名，請直接填寫書名');
  if (!category) throw new Error('請選擇分類');
  addCategory(category);

  var book = {
    recognized: true,
    title: title,
    author: author,
    publisher: (result && result.publisher) || '',
    isbn: (result && result.isbn) || '',
    category: category,
    confidence: 1,
    reason: '使用者確認' + (info.hint ? '：' + info.hint : '')
  };
  return fileBook_(file, book);
}

/** 新增分類（網頁或手動呼叫）。 */
function addCategory(name) {
  name = String(name || '').trim();
  if (!name || name === UNKNOWN_FOLDER_NAME || name === INBOX_FOLDER_NAME) return getCategories_();
  var cats = getCategories_();
  if (cats.indexOf(name) < 0) {
    cats.push(name);
    PropertiesService.getScriptProperties().setProperty('CATEGORIES', JSON.stringify(cats));
  }
  return cats;
}

// ======== 辨識與歸檔 ========

function classifyFile_(file, base64, mime, hint) {
  var book;
  try {
    book = recognize_(base64, mime, hint);
  } catch (e) {
    book = { recognized: false, title: '', author: '', publisher: '', isbn: '',
             category: '', confidence: 0, reason: '辨識失敗：' + (e.message || e) };
  }
  return fileBook_(file, book);
}

/** 決定放哪個資料夾、改檔名、移動檔案、記錄到試算表。 */
function fileBook_(file, book) {
  var cats = getCategories_();
  var ok = book.recognized && book.title &&
           Number(book.confidence) >= MIN_CONFIDENCE &&
           cats.indexOf(book.category) >= 0;
  var root = getRootFolder_();
  var folderName = ok ? book.category : UNKNOWN_FOLDER_NAME;
  var folder = getChildFolder_(root, folderName);

  var ext = extOf_(file.getMimeType());
  if (ok) {
    var base = book.title + (book.author ? ' - ' + book.author : '');
    file.setName(safeName_(base) + '.' + ext);
  }
  file.moveTo(folder);

  var row = [
    new Date(), book.title || '', book.author || '', book.publisher || '',
    book.isbn || '', ok ? book.category : '', ok ? '已分類' : '待確認',
    file.getName(), file.getUrl(), file.getId(), book.reason || ''
  ];
  var sheet = getSheet_();
  var existing = findRowByFileId_(file.getId());
  if (existing) {
    sheet.getRange(existing.row, 1, 1, row.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }

  return {
    ok: true,
    classified: ok,
    folder: folderName,
    title: book.title || '',
    author: book.author || '',
    category: ok ? book.category : '',
    confidence: book.confidence,
    reason: book.reason || '',
    name: file.getName(),
    url: file.getUrl()
  };
}

/** 呼叫 Claude 辨識書籍。回傳 {recognized,title,author,publisher,isbn,category,confidence,reason} */
function recognize_(base64, mime, hint) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('尚未設定 ANTHROPIC_API_KEY');

  var cats = getCategories_();
  var prompt =
    '這是一張書的照片（可能是封面、書背、版權頁或條碼）。請辨識這本書。\n' +
    '- title：書名（照書上的寫法，中文書用繁體中文）\n' +
    '- author：作者（多位用「、」分隔，譯者不要放）\n' +
    '- publisher：出版社，看不到就留空\n' +
    '- isbn：看得到 ISBN 就填（只要數字），否則留空\n' +
    '- category：從這些分類選一個最適合的：' + cats.join('、') + '\n' +
    '- confidence：0 到 1，你對書名正確的把握\n' +
    '- recognized：照片能清楚看出是哪本書才填 true；模糊、不是書、看不到書名就填 false\n' +
    '- reason：一句話說明判斷依據（繁體中文）\n' +
    '不要猜測照片上看不到的書名。' +
    (hint ? '\n\n使用者補充說明：「' + hint + '」。請以使用者的說明為主，搭配照片判斷。' : '');

  var schema = {
    type: 'object',
    properties: {
      recognized: { type: 'boolean' },
      title: { type: 'string' },
      author: { type: 'string' },
      publisher: { type: 'string' },
      isbn: { type: 'string' },
      category: { type: 'string', enum: cats.concat(['']) },
      confidence: { type: 'number' },
      reason: { type: 'string' }
    },
    required: ['recognized', 'title', 'author', 'publisher', 'isbn', 'category', 'confidence', 'reason'],
    additionalProperties: false
  };

  var body = {
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    output_config: { effort: CLAUDE_EFFORT, format: { type: 'json_schema', schema: schema } },
    fallbacks: 'default',   // 若被安全機制拒絕，伺服器自動改用其他模型重試
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mime, data: base64 } },
        { type: 'text', text: prompt }
      ]
    }]
  };

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01'
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var data = JSON.parse(res.getContentText());
  if (code !== 200) {
    throw new Error('Claude API 錯誤 ' + code + '：' + (data.error && data.error.message || res.getContentText()));
  }
  if (data.stop_reason === 'refusal') throw new Error('Claude 拒絕處理這張照片');
  if (data.stop_reason === 'max_tokens') throw new Error('回應被截斷');

  var text = '';
  (data.content || []).forEach(function (b) { if (b.type === 'text') text += b.text; });
  var r = JSON.parse(text);
  r.title = String(r.title || '').trim();
  r.author = String(r.author || '').trim();
  return r;
}

/** 取得要送給 Claude 的圖片；太大或格式不支援時改用雲端硬碟產生的縮圖。 */
function imageForClaude_(file) {
  var mime = file.getMimeType();
  var supported = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (supported.indexOf(mime) >= 0 && file.getSize() < 3.5 * 1024 * 1024) {
    return { base64: Utilities.base64Encode(file.getBlob().getBytes()), mime: mime };
  }
  var thumb = driveThumbnail_(file.getId(), 1600);
  if (!thumb) throw new Error('照片太大或格式不支援（' + mime + '），且無法取得縮圖');
  return { base64: Utilities.base64Encode(thumb.getBytes()), mime: thumb.getContentType() || 'image/jpeg' };
}

function driveThumbnail_(fileId, size) {
  var token = ScriptApp.getOAuthToken();
  var meta = UrlFetchApp.fetch(
    'https://www.googleapis.com/drive/v3/files/' + fileId + '?fields=thumbnailLink',
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (meta.getResponseCode() !== 200) return null;
  var link = JSON.parse(meta.getContentText()).thumbnailLink;
  if (!link) return null;
  link = link.replace(/=s\d+$/, '=s' + size);
  var img = UrlFetchApp.fetch(link, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (img.getResponseCode() !== 200) return null;
  return img.getBlob();
}

function thumbnailDataUrl_(file) {
  try {
    var blob = driveThumbnail_(file.getId(), 400);
    if (!blob) return '';
    return 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' +
           Utilities.base64Encode(blob.getBytes());
  } catch (e) {
    return '';
  }
}

// ======== 雲端硬碟 / 試算表 輔助 ========

function getRootFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('ROOT_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 被刪了就重建 */ }
  }
  var it = DriveApp.getRootFolder().getFoldersByName(ROOT_FOLDER_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(ROOT_FOLDER_NAME);
  props.setProperty('ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function getChildFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  var ss = null;
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    DriveApp.getFileById(ss.getId()).moveTo(getRootFolder_());
    props.setProperty('SHEET_ID', ss.getId());
  }
  var sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function findRowByFileId_(fileId) {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var ids = sheet.getRange(2, COL.id, last - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (ids[i][0] === fileId) {
      var r = i + 2;
      var v = sheet.getRange(r, 1, 1, HEADERS.length).getValues()[0];
      return { row: r, title: v[COL.title - 1], author: v[COL.author - 1], note: v[COL.note - 1] };
    }
  }
  return null;
}

function getCategories_() {
  var raw = PropertiesService.getScriptProperties().getProperty('CATEGORIES');
  if (raw) {
    try { return JSON.parse(raw); } catch (e) { /* 用預設 */ }
  }
  return DEFAULT_CATEGORIES.slice();
}

function countFiles_(folder) {
  var n = 0, it = folder.getFiles();
  while (it.hasNext()) { it.next(); n++; }
  return n;
}

function safeName_(s) {
  return String(s).replace(/[\\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 120) || '未命名';
}

function extOf_(mime) {
  var map = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
              'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif' };
  return map[mime] || 'jpg';
}
