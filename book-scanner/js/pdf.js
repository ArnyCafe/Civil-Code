// 可搜尋 PDF 產生器（無外部依賴）
// 每頁：JPEG 影像鋪滿頁面 + OCR 文字以「隱形文字」(3 Tr) 疊在相同位置，可搜尋、選取、複製。
// 另支援：文件資訊（書名、作者、版次…）、書籤目錄（Outlines，可多層）、頁碼標籤（PageLabels）。

import { GLYPHLESS_TTF_BASE64 } from './glyphless-font.js';

const enc = new TextEncoder();

function base64ToBytes(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export async function deflate(bytes) {
  const cs = new CompressionStream('deflate'); // zlib 格式，即 PDF FlateDecode
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** PDF 文字字串：UTF-16BE（含 BOM）十六進位 */
export function pdfTextString(str) {
  let hex = 'FEFF';
  for (let i = 0; i < str.length; i++) hex += str.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

/** 解析 JPEG 的 SOF 取得尺寸與色版數 */
export function jpegInfo(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('不是 JPEG');
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return {
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
        components: bytes[i + 9],
      };
    }
    i += 2 + len;
  }
  throw new Error('JPEG 缺少 SOF');
}

/** 文字轉成 Identity-H 的 2 位元組 CID 十六進位（CID = UTF-16 碼元；代理對改為 U+FFFD） */
function cidHex(text) {
  let hex = '';
  for (const ch of text) {
    let c = ch.codePointAt(0);
    if (c > 0xffff) c = 0xfffd;
    hex += c.toString(16).padStart(4, '0');
  }
  return hex;
}

function toUnicodeCMap() {
  const ranges = [];
  for (let hi = 0; hi < 256; hi++) {
    if (hi >= 0xd8 && hi <= 0xdf) continue;
    const h = hi.toString(16).padStart(2, '0').toUpperCase();
    ranges.push(`<${h}00> <${h}FF> <${h}00>`);
  }
  const blocks = [];
  for (let i = 0; i < ranges.length; i += 100) {
    const part = ranges.slice(i, i + 100);
    blocks.push(`${part.length} beginbfrange\n${part.join('\n')}\nendbfrange`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

const fmt = (n) => (Math.round(n * 1000) / 1000).toString();
const isCJK = (ch) => /[⺀-鿿豈-﫿＀-￯　-〿]/.test(ch);

/**
 * 產生一行 OCR 文字的隱形文字指令。
 * line: { text, bbox: { x0, y0, x1, y1 }（影像像素，原點左上）, vertical? }
 */
export function textLineOps(line, scale, pageH) {
  const text = (line.text || '').replace(/\s+$/u, '').replace(/\n/g, ' ');
  if (!text.trim()) return '';
  const { x0, y0, x1, y1 } = line.bbox;
  const bw = (x1 - x0) * scale, bh = (y1 - y0) * scale;
  if (bw <= 0 || bh <= 0) return '';
  const chars = [...text];
  const vertical = line.vertical ?? (bh > bw * 1.5 && chars.length > 1);
  if (vertical) {
    // 直排：使用 Identity-V（/F2），字由上往下前進，每字前進量 = 字級
    const fs = Math.max(1, bh / chars.length);
    // 文字位置以 poppler／pdf.js 的直排實作為準：原點在字框左側、首字上緣下方一個字高
    return `BT 3 Tr /F2 ${fmt(fs)} Tf 1 0 0 1 ${fmt(x0 * scale)} ${fmt(pageH - y0 * scale - fs)} Tm <${cidHex(text)}> Tj ET\n`;
  }
  const fs = Math.max(1, bh);
  const tz = (100 * bw) / (chars.length * fs);
  const y = pageH - y1 * scale;
  return `BT 3 Tr /F1 ${fmt(fs)} Tf ${fmt(tz)} Tz 1 0 0 1 ${fmt(x0 * scale)} ${fmt(y)} Tm <${cidHex(text)}> Tj ET\n`;
}

const FULLWIDTH = { ',': '，', ':': '：', ';': '；', '?': '？', '!': '！', '(': '（', ')': '）' };

/** 整理 Tesseract 的中文輸出：去掉中文字之間的空白，中文旁的半形標點改為全形 */
export function cleanCJKSpacing(text) {
  let s = text.replace(/(\S) +(?=\S)/gu, (m, a, offset, str) => {
    const next = str[offset + m.length];
    return isCJK(a) || isCJK(next) ? a : m;
  });
  s = s.replace(/[,:;?!()]/g, (ch, i, str) => {
    const prev = str[i - 1] || '', next = str[i + 1] || '';
    if (/[0-9]/.test(prev) && /[0-9]/.test(next)) return ch; // 1,000、12:30
    return isCJK(prev) || isCJK(next) ? FULLWIDTH[ch] : ch;
  });
  return s;
}

/**
 * 建立 PDF。
 * @param {object} opts
 * @param {Array<{jpeg:Uint8Array, dpi?:number, lines?:Array}>} opts.pages
 * @param {{title?,author?,subject?,keywords?,edition?,publisher?}} opts.info
 * @param {Array<{title:string, pageIndex:number, level?:number}>} opts.outline 依序排列；level 1 為最上層
 * @param {Array<{startIndex:number, style?:'D'|'r'|'R'|'a'|'A', prefix?:string, start?:number}>} opts.pageLabels
 * @returns {Promise<Uint8Array>}
 */
export async function buildPdf({ pages, info = {}, outline = [], pageLabels = [], compress = true }) {
  const objects = []; // index = 物件編號 - 1
  const alloc = () => { objects.push(null); return objects.length; };
  const set = (n, body) => { objects[n - 1] = body; };
  const stream = async (dict, data, doCompress = compress) => {
    let bytes = typeof data === 'string' ? enc.encode(data) : data;
    let filter = '';
    if (doCompress) { bytes = await deflate(bytes); filter = ' /Filter /FlateDecode'; }
    return { dict: `<< ${dict}${filter} /Length ${bytes.length} >>`, bytes };
  };

  const catalog = alloc();
  const pagesRoot = alloc();

  // 字型（所有頁共用）
  const fontFile = alloc();
  const ttf = base64ToBytes(GLYPHLESS_TTF_BASE64);
  set(fontFile, await stream(`/Length1 ${ttf.length}`, ttf));
  const cidMap = alloc();
  const map = new Uint8Array(65536 * 2);
  for (let i = 0; i < 65536; i++) map[i * 2 + 1] = 1; // 全部 CID → glyph 1
  set(cidMap, await stream('', map, true));
  const toUni = alloc();
  set(toUni, await stream('', toUnicodeCMap()));
  const fontDesc = alloc();
  set(fontDesc, '<< /Type /FontDescriptor /FontName /GlyphLessFont /Flags 5 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 80 /FontFile2 ' + fontFile + ' 0 R >>');
  const cidFont = alloc();
  set(cidFont, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /GlyphLessFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fontDesc} 0 R /DW 1000 /DW2 [1000 -1000] /CIDToGIDMap ${cidMap} 0 R >>`);
  const font = alloc();
  set(font, `<< /Type /Font /Subtype /Type0 /BaseFont /GlyphLessFont /Encoding /Identity-H /DescendantFonts [${cidFont} 0 R] /ToUnicode ${toUni} 0 R >>`);
  const fontV = alloc();
  set(fontV, `<< /Type /Font /Subtype /Type0 /BaseFont /GlyphLessFont /Encoding /Identity-V /DescendantFonts [${cidFont} 0 R] /ToUnicode ${toUni} 0 R >>`);

  const pageRefs = [];
  for (const p of pages) {
    const ji = jpegInfo(p.jpeg);
    const dpi = p.dpi || 200;
    const scale = 72 / dpi;
    const W = ji.width * scale, H = ji.height * scale;
    // 若 OCR 是在不同解析度上做的，換算 bbox
    const ocrScale = scale * (p.ocrWidth ? ji.width / p.ocrWidth : 1);
    const img = alloc();
    const cs = ji.components === 1 ? '/DeviceGray' : ji.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    set(img, {
      dict: `<< /Type /XObject /Subtype /Image /Width ${ji.width} /Height ${ji.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`,
      bytes: p.jpeg,
    });
    let content = `q ${fmt(W)} 0 0 ${fmt(H)} 0 0 cm /Im0 Do Q\n`;
    for (const line of p.lines || []) content += textLineOps(line, ocrScale, H);
    const contents = alloc();
    set(contents, await stream('', content));
    const page = alloc();
    set(page, `<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${fmt(W)} ${fmt(H)}] /Resources << /XObject << /Im0 ${img} 0 R >> /Font << /F1 ${font} 0 R /F2 ${fontV} 0 R >> >> /Contents ${contents} 0 R >>`);
    pageRefs.push(page);
  }
  set(pagesRoot, `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`);

  // 書籤目錄（巢狀）
  let outlineRef = null;
  const entries = outline.filter((e) => e && e.title && e.pageIndex >= 0 && e.pageIndex < pageRefs.length);
  if (entries.length) {
    outlineRef = alloc();
    const nodes = entries.map((e) => ({ ...e, level: Math.max(1, e.level || 1), ref: alloc(), children: [] }));
    const root = { level: 0, children: [], ref: outlineRef };
    const stack = [root];
    for (const n of nodes) {
      while (stack.length > 1 && stack[stack.length - 1].level >= n.level) stack.pop();
      n.parent = stack[stack.length - 1];
      n.parent.children.push(n);
      stack.push(n);
    }
    const countAll = (n) => n.children.reduce((s, c) => s + 1 + countAll(c), 0);
    const emit = (parent) => {
      parent.children.forEach((n, i) => {
        const prev = parent.children[i - 1], next = parent.children[i + 1];
        let d = `<< /Title ${pdfTextString(n.title)} /Parent ${parent.ref} 0 R /Dest [${pageRefs[n.pageIndex]} 0 R /Fit]`;
        if (prev) d += ` /Prev ${prev.ref} 0 R`;
        if (next) d += ` /Next ${next.ref} 0 R`;
        if (n.children.length) d += ` /First ${n.children[0].ref} 0 R /Last ${n.children[n.children.length - 1].ref} 0 R /Count ${countAll(n)}`;
        set(n.ref, d + ' >>');
        emit(n);
      });
    };
    emit(root);
    set(outlineRef, `<< /Type /Outlines /First ${root.children[0].ref} 0 R /Last ${root.children[root.children.length - 1].ref} 0 R /Count ${countAll(root)} >>`);
  }

  // 頁碼標籤
  let labels = '';
  const ranges = pageLabels.filter((l) => l.startIndex >= 0 && l.startIndex < pageRefs.length).sort((a, b) => a.startIndex - b.startIndex);
  if (ranges.length) {
    if (ranges[0].startIndex !== 0) ranges.unshift({ startIndex: 0, style: 'D' });
    const nums = ranges.map((l) => {
      let d = '<<';
      if (l.style) d += ` /S /${l.style}`;
      if (l.prefix) d += ` /P ${pdfTextString(l.prefix)}`;
      if (l.start && l.start !== 1) d += ` /St ${l.start}`;
      return `${l.startIndex} ${d} >>`;
    });
    labels = ` /PageLabels << /Nums [${nums.join(' ')}] >>`;
  }

  const lang = info.lang ? ` /Lang (${info.lang})` : '';
  set(catalog, `<< /Type /Catalog /Pages ${pagesRoot} 0 R${outlineRef ? ` /Outlines ${outlineRef} 0 R /PageMode /UseOutlines` : ''}${labels}${lang} >>`);

  const infoRef = alloc();
  const subjectParts = [info.subject, info.edition && `版次：${info.edition}`, info.publisher && `出版：${info.publisher}`].filter(Boolean);
  const infoFields = {
    Title: info.title, Author: info.author, Subject: subjectParts.join('；') || undefined,
    Keywords: info.keywords, Creator: '書籍掃描器', Producer: 'Civil-Code book-scanner',
  };
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  set(infoRef, `<< ${Object.entries(infoFields).filter(([, v]) => v).map(([k, v]) => `/${k} ${pdfTextString(String(v))}`).join(' ')} /CreationDate (${date}) >>`);

  // 序列化
  const chunks = [];
  let offset = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); offset += b.length; };
  push('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n');
  const offsets = [];
  objects.forEach((o, i) => {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n`);
    if (typeof o === 'string') push(o);
    else { push(o.dict + '\nstream\n'); push(o.bytes); push('\nendstream'); }
    push('\nendobj\n');
  });
  const xref = offset;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  push(offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join(''));
  push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${infoRef} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(offset);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}
