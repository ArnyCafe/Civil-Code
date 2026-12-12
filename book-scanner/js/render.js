// 瀏覽器端影像 I/O 與產生「書名頁」「目錄頁」（以系統中文字型繪製，並附隱形文字層座標）

const FONT = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", "Heiti TC", sans-serif';

/** 讀入照片（依 EXIF 轉正），縮到長邊 maxDim，回傳 ImageData */
export async function fileToImageData(file, maxDim = 2600) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('無法讀取圖片'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bmp.width, h = bmp.height;
  const s = Math.min(1, maxDim / Math.max(w, h));
  const c = makeCanvas(Math.round(w * s), Math.round(h * s));
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function imageDataToCanvas(img) {
  const c = makeCanvas(img.width, img.height);
  const data = img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height);
  c.getContext('2d').putImageData(data, 0, 0);
  return c;
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.85) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('影像編碼失敗'))), type, quality));
}

export async function blobToImageData(blob) {
  const bmp = await createImageBitmap(blob);
  const c = makeCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export function thumbnail(canvas, maxDim = 240) {
  const s = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
  const t = makeCanvas(Math.round(canvas.width * s), Math.round(canvas.height * s));
  t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.7);
}

/** 在 canvas 上寫字並記錄 bbox，供 PDF 隱形文字層使用 */
function writer(ctx, lines) {
  return (text, x, y, size, { weight = 'normal', align = 'left', color = '#111' } = {}) => {
    if (!text) return;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
    const w = ctx.measureText(text).width;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    lines.push({ text, bbox: { x0, y0: y - size * 0.88, x1: x0 + w, y1: y + size * 0.12 } });
  };
}

function blankPage(width, height) {
  const c = makeCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return { c, ctx };
}

/** 書名頁 */
export async function renderCoverPage(book, width, height) {
  const { c, ctx } = blankPage(width, height);
  const lines = [];
  const write = writer(ctx, lines);
  const u = width / 100;
  const wrap = (text, size, maxW) => {
    ctx.font = `bold ${size}px ${FONT}`;
    const out = [];
    let cur = '';
    for (const ch of text) {
      if (ctx.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  };
  let y = height * 0.3;
  for (const t of wrap(book.title || '未命名書籍', u * 7, width * 0.8)) {
    write(t, width / 2, y, u * 7, { weight: 'bold', align: 'center' });
    y += u * 9.5;
  }
  y += u * 4;
  ctx.fillStyle = '#999';
  ctx.fillRect(width * 0.35, y - u * 3, width * 0.3, Math.max(1, u * 0.25));
  y += u * 5;
  if (book.author) { write(book.author, width / 2, y, u * 4.2, { align: 'center' }); y += u * 7; }
  if (book.edition) { write(book.edition, width / 2, y, u * 3.4, { align: 'center', color: '#333' }); y += u * 5.5; }
  const pub = [book.publisher, book.year].filter(Boolean).join('　');
  if (pub) write(pub, width / 2, height * 0.86, u * 3.2, { align: 'center', color: '#333' });
  write(`掃描製作：${new Date().toLocaleDateString('zh-TW')}`, width / 2, height * 0.94, u * 2.2, { align: 'center', color: '#888' });
  return { canvas: c, lines };
}

/** 目錄頁（自動分頁）；entries: [{ title, label, level }] */
export async function renderTocPages(entries, width, height) {
  const u = width / 100;
  const size = u * 3.2;
  const lineH = size * 1.9;
  const top = height * 0.14, bottom = height * 0.92;
  const perPage = Math.max(1, Math.floor((bottom - top) / lineH));
  const out = [];
  for (let start = 0; start < Math.max(1, entries.length); start += perPage) {
    const { c, ctx } = blankPage(width, height);
    const lines = [];
    const write = writer(ctx, lines);
    write(start === 0 ? '目　錄' : '目　錄（續）', width / 2, height * 0.09, u * 5, { weight: 'bold', align: 'center' });
    let y = top + size;
    for (const e of entries.slice(start, start + perPage)) {
      const indent = (Math.max(1, e.level || 1) - 1) * u * 5;
      const left = width * 0.1 + indent, right = width * 0.9;
      write(e.title, left, y, size, { weight: (e.level || 1) === 1 ? 'bold' : 'normal' });
      const titleEnd = lines[lines.length - 1].bbox.x1;
      write(String(e.label ?? ''), right, y, size, { align: 'right' });
      const numStart = lines[lines.length - 1].bbox.x0;
      ctx.fillStyle = '#aaa';
      for (let x = titleEnd + u * 1.5; x < numStart - u * 1.5; x += u * 1.5) ctx.fillRect(x, y - size * 0.25, Math.max(1, u * 0.3), Math.max(1, u * 0.3));
      y += lineH;
    }
    out.push({ canvas: c, lines });
  }
  return out;
}

export function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/** iPhone 上優先用分享選單（可存到「檔案」、傳 AirDrop），否則直接下載 */
export async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  downloadBlob(blob, filename);
}
