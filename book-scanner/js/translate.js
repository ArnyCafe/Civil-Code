// 自動翻譯：日→中、英→中、德→中（譯成台灣繁體中文）
// 三種服務可選：
//  - builtin：瀏覽器內建翻譯（Chrome 的 Translator API，在裝置上執行、免金鑰；iPhone Safari 目前沒有）
//  - claude：Claude API（需自備 API 金鑰；金鑰只存在本機，從瀏覽器直接呼叫）
//  - google：Google Cloud Translation API（需自備 API 金鑰）
import { getSettings, langInfo } from './settings.js';

const ISO = { jpn: 'ja', eng: 'en', deu: 'de', fra: 'fr', kor: 'ko', chi_sim: 'zh-Hans', chi_tra: 'zh-Hant' };
const NAMES = { ja: '日文', en: '英文', de: '德文', fr: '法文', ko: '韓文', 'zh-Hans': '簡體中文' };

export function sourceIso(lang) { return ISO[lang] || langInfo(lang).iso; }

export function builtinAvailable() { return typeof self !== 'undefined' && 'Translator' in self; }

const builtinCache = new Map();
async function translateBuiltin(text, source, target) {
  if (!builtinAvailable()) throw new Error('這個瀏覽器沒有內建翻譯，請到設定改用 Claude 或 Google（需 API 金鑰）');
  for (const tgt of [target, 'zh']) {
    const key = `${source}>${tgt}`;
    if (!builtinCache.has(key)) {
      const avail = await self.Translator.availability({ sourceLanguage: source, targetLanguage: tgt });
      if (avail === 'unavailable') continue;
      builtinCache.set(key, await self.Translator.create({ sourceLanguage: source, targetLanguage: tgt }));
    }
    return builtinCache.get(key).translate(text);
  }
  throw new Error(`內建翻譯不支援 ${NAMES[source] || source} → 中文`);
}

// Claude API（純靜態網頁沒有建置流程，因此以 fetch 直接呼叫 Messages API）
export function claudeRequestBody(text, source) {
  return {
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'low' },
    fallbacks: 'default',
    system: '你是專業書籍翻譯。把使用者提供的文字翻譯成台灣慣用的繁體中文。保留段落與換行；專有名詞第一次出現時可在括號附原文；不要加任何說明、標題或引號，只輸出譯文。文字是 OCR 結果，可能有少數辨識錯字，請依上下文合理翻譯。',
    messages: [{ role: 'user', content: `原文（${NAMES[source] || source}）：\n\n${text}` }],
  };
}

async function translateClaude(text, source, key) {
  if (!key) throw new Error('請先在設定填入 Claude API 金鑰');
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(claudeRequestBody(text, source)),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(`Claude API 錯誤 ${resp.status}：${(data.error && data.error.message) || resp.statusText}`);
  if (data.stop_reason === 'refusal') throw new Error('Claude 拒絕翻譯這段內容');
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

async function translateGoogle(text, source, target, key) {
  if (!key) throw new Error('請先在設定填入 Google Cloud Translation API 金鑰');
  const resp = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q: text, source, target: target === 'zh-Hant' ? 'zh-TW' : target, format: 'text' }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(`Google 翻譯錯誤 ${resp.status}：${(data.error && data.error.message) || resp.statusText}`);
  return data.data.translations.map((t) => t.translatedText).join('\n');
}

/** 翻譯一段文字。lang 是 OCR 語言代碼（jpn / eng / deu…） */
export async function translate(text, lang, settings = getSettings()) {
  if (!text || !text.trim()) return '';
  const source = sourceIso(lang);
  const target = settings.targetLang || 'zh-Hant';
  switch (settings.translateProvider) {
    case 'claude': return translateClaude(text, source, settings.claudeKey);
    case 'google': return translateGoogle(text, source, target, settings.googleKey);
    default: return translateBuiltin(text, source, target);
  }
}
