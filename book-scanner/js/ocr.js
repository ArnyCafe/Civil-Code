// OCR：Tesseract.js（WebAssembly，完全在手機上執行，模型隨 App 內建、可離線）
/* global Tesseract */
import { cleanCJKSpacing } from './pdf.js';

const base = new URL('../vendor/tesseract/', import.meta.url).href;
import { langInfo } from './settings.js';

/**
 * 依原文語言與排版決定模型：
 *  - 中日韓橫排：該語言＋英文（書中常夾英文），單欄版面（PSM 4）
 *  - 中日直排：直排模型，直排文字區塊（PSM 5），由右往左
 *  - 西文：該語言模型，單欄版面
 */
export function ocrConfig(lang = 'chi_tra', vertical = false) {
  const info = langInfo(lang);
  if (vertical && info.vert) return { langs: [info.vert], psm: '5', vertical: true };
  return { langs: info.cjk && info.code !== 'eng' ? [info.code, 'eng'] : [info.code], psm: '4', vertical: false };
}

let current = null; // { key, worker }

async function loadLib() {
  if (globalThis.Tesseract) return;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = base + 'tesseract.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('無法載入 OCR 引擎'));
    document.head.appendChild(s);
  });
}

export async function getWorker(cfg, onProgress) {
  const key = cfg.langs.join('+');
  if (current && current.key === key) { current.onProgress = onProgress; return current.worker; }
  if (current) { await current.worker.terminate(); current = null; }
  await loadLib();
  const holder = { key, onProgress };
  const worker = await Tesseract.createWorker(cfg.langs, 1 /* LSTM */, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',
    langPath: base + 'lang',
    gzip: true,
    logger: (m) => holder.onProgress && holder.onProgress(m),
  });
  await worker.setParameters({ tessedit_pageseg_mode: cfg.psm, preserve_interword_spaces: '1' });
  holder.worker = worker;
  current = holder;
  return worker;
}

/**
 * 辨識一頁。image 可為 canvas / Blob / ImageData。
 * 回傳 { text, lines: [{ text, bbox, confidence }], width, height }
 */
export async function recognize(image, { lang = 'chi_tra', vertical, script, width, height, onProgress, psm } = {}) {
  const cfg = ocrConfig(lang, vertical ?? script === 'vertical');
  const worker = await getWorker(cfg, onProgress);
  const run = async (mode) => {
    await worker.setParameters({ tessedit_pageseg_mode: mode });
    return (await worker.recognize(image, {}, { text: true, blocks: true })).data;
  };
  let data = await run(psm || cfg.psm);
  // 版面分析失敗（整頁空白）時改用「單一文字區塊」再試一次
  const fallback = cfg.vertical ? '3' : '6';
  if ((data.text || '').replace(/\s/g, '').length < 2 && (psm || cfg.psm) !== fallback) data = await run(fallback);
  const lines = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const text = cleanCJKSpacing((line.text || '').trim());
        if (!text) continue;
        lines.push({
          text,
          bbox: line.bbox,
          confidence: Math.round(line.confidence),
          vertical: cfg.vertical ? true : undefined,
        });
      }
    }
  }
  // 段落間空一行，段內換行保留
  const paragraphs = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      const t = (para.lines || []).map((l) => cleanCJKSpacing((l.text || '').trim())).filter(Boolean).join('\n');
      if (t) paragraphs.push(t);
    }
  }
  return {
    text: paragraphs.join('\n\n') || cleanCJKSpacing(data.text || '').trim(),
    lines,
    confidence: Math.round(data.confidence || 0),
    width, height, lang,
  };
}

export async function terminate() {
  if (current) { await current.worker.terminate(); current = null; }
}
