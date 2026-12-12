import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPdf, jpegInfo, cleanCJKSpacing } from '../js/pdf.js';
import { makeZip, crc32 } from '../js/zip.js';

const jpeg = new Uint8Array(readFileSync(new URL('./fixtures/page.jpg', import.meta.url)));
const has = (cmd) => { try { execFileSync('which', [cmd]); return true; } catch { return false; } };

test('解析 JPEG 尺寸', () => {
  assert.deepEqual(jpegInfo(jpeg), { width: 400, height: 600, components: 1 });
});

test('去除中文字間多餘空白', () => {
  assert.equal(cleanCJKSpacing('民 法 第 一 條 Civil Code'), '民法第一條Civil Code');
  assert.equal(cleanCJKSpacing('民法第一條 : 民事 , 法律所 ; 共 1,000 元 (註)'), '民法第一條：民事，法律所；共1,000元（註）');
});

test('產生可搜尋 PDF：文字層、書目資訊、書籤、頁碼', async () => {
  const lines = [
    { text: '民法第一條', bbox: { x0: 40, y0: 60, x1: 360, y1: 74 } },
    { text: 'Civil Code', bbox: { x0: 40, y0: 90, x1: 120, y1: 104 } },
  ];
  const vertical = [{ text: '直排文字', bbox: { x0: 300, y0: 60, x1: 320, y1: 300 } }];
  const bytes = await buildPdf({
    pages: [{ jpeg, lines }, { jpeg, lines: vertical }, { jpeg }],
    info: { title: '民法概要', author: '王小明', edition: '第三版' },
    outline: [{ title: '第一章 總則', pageIndex: 0, level: 1 }, { title: '第一節', pageIndex: 1, level: 2 }, { title: '第二章', pageIndex: 2, level: 1 }],
    pageLabels: [{ startIndex: 0, prefix: '書名頁' }, { startIndex: 1, style: 'D', start: 5 }],
  });
  const dir = mkdtempSync(join(tmpdir(), 'pdf-'));
  const file = join(dir, 'book.pdf');
  writeFileSync(file, bytes);
  const head = new TextDecoder().decode(bytes.slice(0, 8));
  assert.equal(head, '%PDF-1.7');
  if (has('pdftotext')) {
    const txt = execFileSync('pdftotext', ['-f', '1', '-l', '2', file, '-']).toString();
    assert.match(txt, /民法第一條/);
    assert.match(txt, /Civil Code/);
    assert.match(txt.replace(/\s/g, ''), /直排文字/);
  }
  if (has('pdfinfo')) {
    const info = execFileSync('pdfinfo', [file]).toString();
    assert.match(info, /Title:\s+民法概要/);
    assert.match(info, /Author:\s+王小明/);
    assert.match(info, /Subject:\s+版次：第三版/);
    assert.match(info, /Pages:\s+3/);
    assert.doesNotMatch(execFileSync('pdfinfo', [file], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(), /Syntax Error/);
  }
  let py = true;
  try { execFileSync('python3', ['-c', 'import pypdf']); } catch { py = false; }
  if (py) {
    const out = execFileSync('python3', ['-c', `
import pypdf, json, sys
r = pypdf.PdfReader(sys.argv[1], strict=True)
def walk(o, lvl=1):
    res = []
    for x in o:
        if isinstance(x, list): res += walk(x, lvl + 1)
        else: res.append([x.title, lvl, r.get_destination_page_number(x)])
    return res
print(json.dumps({"labels": r.page_labels, "outline": walk(r.outline)}, ensure_ascii=False))
`, file]).toString();
    const parsed = JSON.parse(out);
    assert.deepEqual(parsed.labels, ['書名頁', '5', '6']);
    assert.deepEqual(parsed.outline, [['第一章 總則', 1, 0], ['第一節', 2, 1], ['第二章', 1, 2]]);
  }
});

test('ZIP：中文檔名與 CRC', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = makeZip([{ name: '第1頁.txt', data: '內容' }, { name: 'b.txt', data: new Uint8Array([1, 2]) }]);
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  writeFileSync(join(dir, 'a.zip'), z);
  let py = true;
  try { execFileSync('python3', ['-c', '1']); } catch { py = false; }
  if (py) {
    const names = execFileSync('python3', ['-c', 'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); z.testzip(); print(json.dumps([z.namelist(), z.read(z.namelist()[0]).decode()], ensure_ascii=False))', join(dir, 'a.zip')]).toString();
    assert.deepEqual(JSON.parse(names), [['第1頁.txt', 'b.txt'], '內容']);
  }
});
