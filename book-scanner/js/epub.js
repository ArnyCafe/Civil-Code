// EPUB 3 產生器（不依賴外部函式庫）：書名、作者、語言、目錄（nav）、封面、章節
import { makeZip } from './zip.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function xhtml(title, body, lang) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>
`;
}

/** 文字段落轉成 <p>；空行分段 */
export function paragraphsToHtml(text) {
  return String(text || '').split(/\n\s*\n/).map((para) => para.trim()).filter(Boolean)
    .map((para) => `<p>${esc(para).replace(/\n/g, '<br/>')}</p>`).join('\n');
}

/**
 * @param {object} book { title, author, publisher, edition, lang, id, vertical }
 * @param {Array<{title:string, html:string}>} chapters
 * @param {Uint8Array} [cover] JPEG
 */
export function buildEpub(book, chapters, cover) {
  const lang = book.lang || 'zh-Hant';
  const uid = `urn:uuid:${book.id || '00000000-0000-4000-8000-000000000000'}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: 'mimetype', data: 'application/epub+zip' }, // 必須是第一個檔案且不壓縮
    { name: 'META-INF/container.xml', data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
` },
    { name: 'OEBPS/style.css', data: `body { line-height: 1.8; margin: 0 4%; }
h1 { font-size: 1.4em; margin: 1.2em 0 0.8em; }
p { text-indent: 2em; margin: 0 0 0.6em; }
p.trans { color: #335; }
.page { color: #999; font-size: 0.75em; text-align: right; text-indent: 0; }
.cover { text-align: center; } .cover img { max-width: 100%; max-height: 95vh; }
${book.vertical ? 'html { writing-mode: vertical-rl; -epub-writing-mode: vertical-rl; }' : ''}
` },
  ];
  const manifest = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>', '<item id="css" href="style.css" media-type="text/css"/>'];
  const spine = [];
  if (cover) {
    files.push({ name: 'OEBPS/cover.jpg', data: cover });
    files.push({ name: 'OEBPS/cover.xhtml', data: xhtml('封面', `<div class="cover"><img src="cover.jpg" alt="${esc(book.title)}"/></div>`, lang) });
    manifest.push('<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>');
    manifest.push('<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
    spine.push('<itemref idref="cover"/>');
  }
  chapters.forEach((ch, i) => {
    const id = `ch${String(i + 1).padStart(3, '0')}`;
    files.push({ name: `OEBPS/${id}.xhtml`, data: xhtml(ch.title, `<h1>${esc(ch.title)}</h1>\n${ch.html}`, lang) });
    manifest.push(`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="${id}"/>`);
  });
  files.push({ name: 'OEBPS/nav.xhtml', data: xhtml('目錄', `<nav epub:type="toc" id="toc"><h1>目錄</h1><ol>
${chapters.map((ch, i) => `<li><a href="ch${String(i + 1).padStart(3, '0')}.xhtml">${esc(ch.title)}</a></li>`).join('\n')}
</ol></nav>`, lang) });
  const meta = [
    `<dc:identifier id="bookid">${esc(uid)}</dc:identifier>`,
    `<dc:title>${esc(book.title || '未命名')}</dc:title>`,
    `<dc:language>${esc(lang)}</dc:language>`,
    book.author && `<dc:creator>${esc(book.author)}</dc:creator>`,
    book.publisher && `<dc:publisher>${esc(book.publisher)}</dc:publisher>`,
    book.edition && `<dc:description>${esc(`版次：${book.edition}`)}</dc:description>`,
    `<meta property="dcterms:modified">${modified}</meta>`,
    cover && '<meta name="cover" content="cover-image"/>',
  ].filter(Boolean);
  files.splice(2, 0, { name: 'OEBPS/content.opf', data: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    ${meta.join('\n    ')}
  </metadata>
  <manifest>
    ${manifest.join('\n    ')}
  </manifest>
  <spine${book.vertical ? ' page-progression-direction="rtl"' : ''}>
    ${spine.join('\n    ')}
  </spine>
</package>
` });
  return makeZip(files);
}
