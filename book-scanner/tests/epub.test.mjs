import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEpub, paragraphsToHtml } from '../js/epub.js';
import { claudeRequestBody, sourceIso } from '../js/translate.js';

test('EPUB 結構：mimetype 第一個且不壓縮、OPF、nav、章節', () => {
  const bytes = buildEpub({ id: '1234', title: '民法 & 債', author: '王某', lang: 'zh-Hant' },
    [{ title: '第一章', html: paragraphsToHtml('第一段\n\n第二段<script>') }, { title: '第二章', html: '<p>x</p>' }],
    new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  assert.equal(new TextDecoder().decode(bytes.slice(30, 38)), 'mimetype');
  assert.equal(new TextDecoder().decode(bytes.slice(38, 58)), 'application/epub+zip');
  const dir = mkdtempSync(join(tmpdir(), 'epub-'));
  const f = join(dir, 'b.epub');
  writeFileSync(f, bytes);
  const out = JSON.parse(execFileSync('python3', ['-c', `
import zipfile, sys, json, xml.dom.minidom as m
z = zipfile.ZipFile(sys.argv[1]); names = z.namelist()
for n in names:
    if n.endswith(('.xhtml', '.opf', '.xml')): m.parseString(z.read(n))  # 必須是合法 XML
print(json.dumps({"names": names, "opf": z.read("OEBPS/content.opf").decode(), "ch1": z.read("OEBPS/ch001.xhtml").decode()}, ensure_ascii=False))
`, f]).toString());
  assert.equal(out.names[0], 'mimetype');
  assert.ok(out.names.includes('OEBPS/nav.xhtml') && out.names.includes('OEBPS/cover.jpg'));
  assert.match(out.opf, /<dc:title>民法 &amp; 債<\/dc:title>/);
  assert.match(out.opf, /<itemref idref="ch002"\/>/);
  assert.match(out.ch1, /<p>第一段<\/p>/);
  assert.match(out.ch1, /第二段&lt;script&gt;/);
});

test('翻譯請求：日中／英中／德中，使用 Claude Opus 5.5', () => {
  assert.equal(sourceIso('jpn'), 'ja');
  assert.equal(sourceIso('deu'), 'de');
  const body = claudeRequestBody('Hallo Welt', 'de');
  assert.equal(body.model, 'claude-opus-5-5');
  assert.match(body.system, /繁體中文/);
  assert.match(body.messages[0].content, /德文/);
});
